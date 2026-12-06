import SwiftUI
import MapKit
import CoreLocation

private let navy = Color(red: 8/255, green: 34/255, blue: 59/255)
private let cream = Color(red: 245/255, green: 242/255, blue: 233/255)
private let gold = Color(red: 224/255, green: 187/255, blue: 114/255)
private func date(_ s: String?) -> Date? {
    guard let s = s else { return nil }
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s) ?? ISO8601DateFormatter().date(from: s)
}
private func recent(_ d: Date?, minutes: Double) -> Bool {
    guard let d = d else { return false }
    let a = Date().timeIntervalSince(d)
    return a >= -300 && a <= minutes * 60
}
private func stage(_ raw: String?) -> String {
    switch (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased().replacingOccurrences(of: "_", with: " ") {
    case "NORMAL", "BLUE", "BELOW WARNING", "BELOW WARNING LEVEL": return "normal"
    case "WARNING", "ORANGE", "ABOVE WARNING", "ABOVE WARNING LEVEL": return "warning"
    case "DANGER", "RED", "ABOVE DANGER", "ABOVE DANGER LEVEL": return "danger"
    case "WATCH", "ALERT", "YELLOW": return "watch"
    default: return "unknown"
    }
}
private func stageColor(_ s: String) -> Color {
    switch s { case "normal": return .cyan; case "watch": return .yellow; case "warning": return .orange; case "danger": return .red; default: return .gray }
}
struct Gauge: Decodable, Identifiable {
    let id: String
    let name: String
    let lat: Double
    let lon: Double
    let district: String?
    let basin: String?
    let warning: Double?
    let danger: Double?
    let level: Double?
    let observed: String?
    let status: String?
    let reportedStatus: String?
    let measurementSource: String?
    let lastReportedValue: Double?
    let lastReportedAt: String?
    var coordinate: CLLocationCoordinate2D { .init(latitude: lat, longitude: lon) }
}
struct Feed: Decodable {
    let status: String
    let activeObservationSource: String?
    let measurementVerified: Bool?
    let watchCount: Int?
    let stations: [Gauge]
    let watchStations: [Gauge]?
}
struct CurrentWeather: Decodable {
    let temperature_2m: Double?
    let relative_humidity_2m: Double?
    let precipitation: Double?
    let wind_speed_10m: Double?
    let time: Int?
}
struct Weather: Decodable { let current: CurrentWeather }
@MainActor final class Model: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var feed: Feed?
    @Published var gauges: [Gauge] = []
    @Published var reports: [String: Gauge] = [:]
    @Published var connected = false
    @Published var weather: CurrentWeather?
    @Published var location: CLLocation?
    @Published var locationMessage = ""
    @Published var weatherError = false
    @Published var lastCheck: Date?
    private let manager = CLLocationManager()
    private var loading = false
    private var weatherTask: Task<Void, Never>?
    override init() { super.init(); manager.delegate = self; manager.desiredAccuracy = kCLLocationAccuracyHundredMeters }
    func requestLocation() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        default: locationMessage = "Location permission unavailable / स्थान अनुमति उपलब्ध छैन"
        }
    }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            if self.manager.authorizationStatus == .authorizedWhenInUse || self.manager.authorizationStatus == .authorizedAlways { self.manager.requestLocation() }
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last, loc.horizontalAccuracy >= 0, abs(loc.timestamp.timeIntervalSinceNow) <= 120 else { return }
        Task { @MainActor in self.location = loc; self.locationMessage = ""; self.loadWeather(loc.coordinate) }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.locationMessage = "Location unavailable / स्थान उपलब्ध छैन" }
    }
    func loadWeather(_ c: CLLocationCoordinate2D) {
        weatherTask?.cancel(); weather = nil; weatherError = false
        weatherTask = Task {
            var u = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
            u.queryItems = [URLQueryItem(name:"latitude",value:String(c.latitude)),URLQueryItem(name:"longitude",value:String(c.longitude)),URLQueryItem(name:"current",value:"temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m"),URLQueryItem(name:"timeformat",value:"unixtime"),URLQueryItem(name:"timezone",value:"auto")]
            do {
                let (data,response) = try await URLSession.shared.data(from:u.url!)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let w = try JSONDecoder().decode(Weather.self,from:data).current
                guard let t=w.time, recent(Date(timeIntervalSince1970:Double(t)),minutes:45), w.temperature_2m != nil else { throw URLError(.cannotParseResponse) }
                if !Task.isCancelled { weather=w }
            } catch { if !Task.isCancelled { weatherError=true } }
        }
    }
    func refresh() async {
        guard !loading else { return }
        loading=true; defer { loading=false }
        let endpoints=["https://tbsbocnqaufrlgbsnzrf.supabase.co/functions/v1/official-telemetry-v101?kind=stations","https://pjbuilts.com/api/floodsafe-live-preview?kind=stations"]
        for endpoint in endpoints {
            do {
                var req=URLRequest(url:URL(string:endpoint)!,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15)
                req.setValue("application/json",forHTTPHeaderField:"Accept")
                let (data,response)=try await URLSession.shared.data(for:req)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { continue }
                let f=try JSONDecoder().decode(Feed.self,from:data)
                guard f.status=="catalog_available", ["bipad","dhm"].contains(f.activeObservationSource ?? ""), !f.stations.isEmpty else { continue }
                var seen=Set<String>()
                let rows=f.stations.filter { !$0.id.isEmpty && $0.lat >= 26.1 && $0.lat <= 30.8 && $0.lon >= 79.8 && $0.lon <= 88.5 && seen.insert($0.id).inserted }
                guard !rows.isEmpty else { continue }
                feed=f; gauges=rows; reports=[:]
                if f.activeObservationSource=="bipad" { for g in f.watchStations ?? [] { reports[g.id]=g } }
                connected=true; lastCheck=Date(); return
            } catch { continue }
        }
        connected=false
    }
    func isFresh(_ g: Gauge) -> Bool {
        guard connected, recent(lastCheck,minutes:2), feed?.measurementVerified==true, g.status=="observed", let l=g.level, l.isFinite, l>=0, l<=200 else { return false }
        let source=feed?.activeObservationSource
        return ((source=="bipad" && g.measurementSource=="BIPAD official realtime") || (source=="dhm" && g.measurementSource=="DHM official telemetry")) && recent(date(g.observed),minutes:30)
    }
    func reportStage(_ g: Gauge) -> String {
        guard connected,recent(lastCheck,minutes:2) else { return "unknown" }
        return stage(reports[g.id]?.reportedStatus ?? (isFresh(g) ? g.reportedStatus : nil))
    }
    var watchCount: Int? { feed?.activeObservationSource=="bipad" && (feed?.watchCount ?? -1)>=0 ? feed?.watchCount : nil }
}
@main struct FloodSafeApp: App {
    @StateObject private var model=Model()
    var body: some Scene { WindowGroup { Dashboard().environmentObject(model) } }
}
struct Dashboard: View {
    @EnvironmentObject var m: Model
    @AppStorage("english") private var english=false
    @Environment(\.scenePhase) private var phase
    @State private var page=0
    @State private var selected: Gauge?
    @State private var region=MKCoordinateRegion(center:.init(latitude:28.35,longitude:84.1),span:.init(latitudeDelta:5.4,longitudeDelta:10.1))
    @State private var query=""
    private func t(_ ne:String,_ en:String)->String { english ? en : ne }
    private func fmt(_ n:Double?,_ suffix:String="")->String { n.map { String(format:"%.1f",$0)+suffix } ?? "—" }
    private func label(_ s:String)->String {
        switch s { case "normal": return t("सामान्य","Normal"); case "watch": return t("निगरानी","Watch"); case "warning":return t("चेतावनी","Warning");case "danger":return t("खतरा","Danger");default:return t("अज्ञात","Unknown") }
    }
    private var summary: some View {
        VStack(alignment:.leading,spacing:7) {
            Text("BIPAD / DHM").font(.headline)
            Text(t("निगरानी स्टेशन","River Watch")+": "+(m.watchCount.map(String.init) ?? "—")).font(.title2.bold())
            Text(t("कुल स्टेशन","Catalogue")+": \(m.gauges.count) · "+t("ताजा मापन","Readings ≤30 min")+": \(m.gauges.filter{m.isFresh($0)}.count)").font(.caption)
            Text(m.connected && recent(m.lastCheck,minutes:2) ? t("आधिकारिक स्रोत","Official source") : t("स्रोत उपलब्ध छैन · पछिल्लो सूची","Source unavailable · cached catalogue")).font(.caption).foregroundColor(.secondary)
        }.frame(maxWidth:.infinity,alignment:.leading).padding().background(.white,in:RoundedRectangle(cornerRadius:16))
    }
    private var map: some View {
        Map(coordinateRegion:$region,annotationItems:m.gauges) { g in
            MapAnnotation(coordinate:g.coordinate) {
                Button { selected=g } label: {
                    Circle().fill(m.isFresh(g) ? stageColor(m.reportStage(g)) : Color.gray).overlay(Circle().stroke(stageColor(m.reportStage(g)),lineWidth:2)).frame(width:12,height:12).padding(5)
                }.buttonStyle(.plain).accessibilityLabel(g.name)
            }
        }.clipShape(RoundedRectangle(cornerRadius:16))
    }
    var body: some View {
        VStack(spacing:0) {
            HStack {
                Image(systemName:"water.waves").font(.title2).foregroundColor(.cyan)
                Text("FloodSafe Nepal").font(.title3.bold()).foregroundColor(.white)
                Spacer()
                Button(english ? "नेपाली" : "English") { english.toggle() }.font(.caption.bold()).padding(9).background(Color.white.opacity(0.14),in:Capsule()).foregroundColor(.white)
            }.padding().background(navy)
            if page==1 {
                VStack { summary; map; Button(t("पूरा नेपाल","Reset Nepal")) { region=MKCoordinateRegion(center:.init(latitude:28.35,longitude:84.1),span:.init(latitudeDelta:5.4,longitudeDelta:10.1)) }.padding(8) }.padding(10)
            } else {
                ScrollView {
                    VStack(spacing:12) {
                        if page==0 {
                            VStack(alignment:.leading,spacing:12) {
                                Text(t("स्थानीय मौसम","Local weather")).font(.headline)
                                Text(fmt(m.weather?.temperature_2m,"°C")).font(.system(size:50,weight:.semibold))
                                HStack { VStack { Text(fmt(m.weather?.precipitation," mm")).bold(); Text(t("वर्षा","Rain")) }; Spacer(); VStack { Text(fmt(m.weather?.relative_humidity_2m,"%")).bold();Text(t("आर्द्रता","Humidity")) }; Spacer(); VStack { Text(fmt(m.weather?.wind_speed_10m," km/h")).bold();Text(t("हावा","Wind")) } }.font(.caption)
                                Text("Open-Meteo "+t("पूर्वानुमान","forecast")).font(.caption)
                                if m.weatherError { Text(t("मौसम उपलब्ध छैन","Weather unavailable")).font(.caption) }
                                if !m.locationMessage.isEmpty { Text(m.locationMessage).font(.caption) }
                                Button { m.requestLocation() } label: { Label(t("मेरो हालको स्थान","My current location"),systemImage:"location.fill").frame(maxWidth:.infinity).padding(10).background(.white.opacity(0.15),in:RoundedRectangle(cornerRadius:12)) }.buttonStyle(.plain)
                            }.padding().foregroundColor(.white).background(LinearGradient(colors:[navy,Color(red:0.1,green:0.35,blue:0.45)],startPoint:.top,endPoint:.bottom),in:RoundedRectangle(cornerRadius:20))
                            summary
                            VStack(alignment:.leading) { HStack { Text(t("नेपाल नदी नक्सा","Nepal river map")).bold(); Spacer(); Button(t("पूरा नक्सा","Full map")) { page=1 } };map.frame(height:240) }.padding(10).background(.white,in:RoundedRectangle(cornerRadius:16))
                        } else if page==3 {
                            summary
                            TextField(t("स्टेशन खोज्नुहोस्","Search stations"),text:$query).textFieldStyle(.roundedBorder)
                            ForEach(m.gauges.filter{query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)}) { g in
                                Button { selected=g } label: { HStack { Circle().fill(stageColor(m.reportStage(g))).frame(width:11,height:11); VStack(alignment:.leading){Text(g.name).bold();Text(m.isFresh(g) ? fmt(g.level," m") : t("ताजा मापन छैन","No fresh reading")).font(.caption).foregroundColor(.secondary)};Spacer();Image(systemName:"chevron.right") }.padding().background(.white,in:RoundedRectangle(cornerRadius:12)) }.buttonStyle(.plain)
                            }
                        } else if page==2 {
                            Text(t("आधिकारिक सूचना","Official information")).font(.title2.bold())
                            Link("DHM Nepal",destination:URL(string:"https://www.dhm.gov.np/")!)
                            Link("BIPAD Portal",destination:URL(string:"https://bipadportal.gov.np/")!)
                        } else {
                            Text(t("अन्य सुविधाहरू","More features")).font(.title2.bold())
                            Link(t("गोपनीयता नीति","Privacy policy"),destination:URL(string:"https://pjbuilts.com/floodsafe-nepal/v25/privacy.html")!)
                            Text(t("यो प्रारम्भिक परीक्षण संस्करण हो। आपत्कालीन सूचना सक्रिय छैनन्।","Early test build. Emergency notifications are not enabled.")).foregroundColor(.secondary)
                        }
                    }.padding(12)
                }.refreshable { await m.refresh() }
            }
            HStack(spacing:4) {
                ForEach(0..<5) { i in
                    Button { page=i } label: { VStack(spacing:5) { Image(systemName:["house","map","newspaper","water.waves","square.grid.2x2"][i]).font(.title3);Text([t("गृह","Home"),t("नक्सा","Map"),t("सूचना","News"),t("नदी","Rivers"),t("थप","More")][i]).font(.caption2.bold()) }.frame(maxWidth:.infinity).padding(.vertical,12).background(page==i ? gold : Color.white.opacity(0.06),in:RoundedRectangle(cornerRadius:14)).foregroundColor(page==i ? navy : .white) }.buttonStyle(.plain)
                }
            }.padding(8).background(navy)
        }.background(cream)
        .sheet(item:$selected) { g in
            ScrollView {
                VStack(alignment:.leading,spacing:15) {
                    Text(t("आधिकारिक नदी स्टेशन","Official river gauge")).font(.caption.bold()).foregroundColor(.secondary)
                    Text(g.name).font(.title2.bold())
                    let report=m.reportStage(g)
                    Label(label(report)+(m.isFresh(g) ? "" : t(" · पछिल्लो स्थिति"," · last reported")),systemImage:"circle.fill").foregroundColor(stageColor(report)).font(.headline)
                    let latest=m.reports[g.id]
                    let oldLevel: Double? = (date(latest?.lastReportedAt) != nil && latest?.lastReportedValue?.isFinite==true) ? latest?.lastReportedValue : (date(g.observed) != nil && g.status=="observed" ? g.level : nil)
                    Text(t("पानीको सतह","Water level")).font(.caption)
                    Text(fmt(m.isFresh(g) ? g.level : oldLevel," m")).font(.largeTitle.bold())
                    if !m.isFresh(g) { Text(t("पछिल्लो मापन · हालको होइन","Last available reading · not live")).font(.caption).foregroundColor(.secondary) }
                    Text((m.isFresh(g) ? g.observed : (latest?.lastReportedAt ?? g.observed)) ?? "—").font(.caption)
                    let conflict = g.warning != nil && g.danger != nil && g.danger! <= g.warning!
                    HStack { threshold(t("चेतावनी","Warning"),conflict ? nil : g.warning,.orange); threshold(t("खतरा","Danger"),conflict ? nil : g.danger,.red) }
                    if conflict { Text(t("आधिकारिक सीमाहरू विरोधाभासी छन्।","Official thresholds conflict.")).font(.caption) }
                    Text("ID: "+g.id).font(.caption)
                    Text([g.district,g.basin].compactMap{$0}.joined(separator:" · ")).font(.caption)
                    Text("BIPAD / DHM").font(.caption).foregroundColor(.secondary)
                    Button(t("नक्सामा फर्कनुहोस्","Back to map")) { selected=nil }.frame(maxWidth:.infinity).padding().background(navy,in:RoundedRectangle(cornerRadius:12)).foregroundColor(.white)
                }.padding(22)
            }.background(cream).presentationDetents([.medium,.large]).presentationDragIndicator(.visible)
        }
        .task(id:phase) {
            guard phase == .active else { return }
            while !Task.isCancelled { await m.refresh(); try? await Task.sleep(nanoseconds:15_000_000_000) }
        }
    }
    private func threshold(_ title:String,_ value:Double?,_ color:Color)->some View {
        VStack(alignment:.leading) { Text(title).font(.caption.bold()).foregroundColor(color); Text(fmt(value," m")).font(.title2.bold()) }.frame(maxWidth:.infinity,alignment:.leading).padding().background(.white,in:RoundedRectangle(cornerRadius:14))
    }
}
