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
    let cloud_cover: Double?
    let weather_code: Int?
    let time: Int?
}
struct HourlyWeather: Decodable {
    let time:[Int]?
    let precipitation_probability:[Double?]?
    let precipitation:[Double?]?
}
struct Weather: Decodable { let current: CurrentWeather; let hourly: HourlyWeather? }
@MainActor final class Model: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var feed: Feed?
    @Published var gauges: [Gauge] = []
    @Published var reports: [String: Gauge] = [:]
    @Published var connected = false
    @Published var weather: CurrentWeather?
    @Published var hourly: HourlyWeather?
    @Published var location: CLLocation?
    @Published var locationMessage = ""
    @Published var weatherError = false
    @Published var sevenDay: SevenDayForecast?
    @Published var forecastOutdated = false
    @Published var government: [GovernmentNotice] = []
    @Published var governmentAvailable = false
    @Published var news: [NewsArticle] = []
    @Published var newsAvailable = false
    @Published var rainRows: [RainObservation] = []
    @Published var lastCheck: Date?
    private let manager = CLLocationManager()
    private var loading = false
    private var weatherTask: Task<Void, Never>?
    private var forecastTask: Task<Void, Never>?
    private var lastGovernmentCheck: Date?
    private var governmentLoading = false
    private var lastNewsCheck: Date?
    private var lastRainCheck: Date?
    private var newsLoading = false
    private var rainLoading = false
    private var lastWeatherRequest: Date?
    private var weatherCoordinate: CLLocationCoordinate2D?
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
        let changed=weatherCoordinate.map { CLLocation(latitude:$0.latitude,longitude:$0.longitude).distance(from:CLLocation(latitude:c.latitude,longitude:c.longitude))>100 } ?? true
        if !changed,let last=lastWeatherRequest,Date().timeIntervalSince(last)<120 {return}
        if changed || sevenDay==nil {loadForecast(c)}
        weatherCoordinate=c;lastWeatherRequest=Date()
        weatherTask?.cancel()
        if changed {weather=nil;hourly=nil}
        weatherError=false
        weatherTask = Task {
            var u = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
            u.queryItems = [URLQueryItem(name:"latitude",value:String(c.latitude)),URLQueryItem(name:"longitude",value:String(c.longitude)),URLQueryItem(name:"current",value:"temperature_2m,relative_humidity_2m,precipitation,cloud_cover,weather_code,wind_speed_10m"),URLQueryItem(name:"hourly",value:"precipitation_probability,precipitation"),URLQueryItem(name:"forecast_hours",value:"6"),URLQueryItem(name:"timeformat",value:"unixtime"),URLQueryItem(name:"timezone",value:"auto")]
            do {
                let (data,response) = try await URLSession.shared.data(from:u.url!)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let decoded = try JSONDecoder().decode(Weather.self,from:data)
                let w = decoded.current
                guard let t=w.time, recent(Date(timeIntervalSince1970:Double(t)),minutes:45), w.temperature_2m != nil else { throw URLError(.cannotParseResponse) }
                if !Task.isCancelled { weather=w;hourly=decoded.hourly }
            } catch { if !Task.isCancelled { weatherError=true } }
        }
    }
    func refreshLocalWeather() {
        if let l=location,abs(l.timestamp.timeIntervalSinceNow)<=300 {loadWeather(l.coordinate)}
        else if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {manager.requestLocation()}
    }
    func loadForecast(_ c: CLLocationCoordinate2D) {
        forecastTask?.cancel()
        sevenDay=nil; forecastOutdated=false
        forecastTask=Task {
            var u=URLComponents(string:"https://pjbuilts.com/api/floodsafe-station-details")!
            u.queryItems=[.init(name:"kind",value:"hero"),.init(name:"lat",value:String(c.latitude)),.init(name:"lon",value:String(c.longitude))]
            do {
                let result=try await OfficialInformation.get(SevenDayForecast.self,url:u.url!)
                guard !Task.isCancelled else { return }
                sevenDay=result; forecastOutdated=false
            } catch {if !Task.isCancelled {forecastOutdated=true}}
        }
    }
    func refreshGovernment() async {
        guard !governmentLoading else {return}
        if let last=lastGovernmentCheck,Date().timeIntervalSince(last)<60 {return}
        governmentLoading=true;defer{governmentLoading=false}
        lastGovernmentCheck=Date()
        do {
            let result=try await OfficialInformation.get(GovernmentFeed.self,url:URL(string:"https://pjbuilts.com/api/floodsafe-official-weather")!)
            government=result.items.filter{$0.isActive()};governmentAvailable=true
        } catch { governmentAvailable=false;government=government.filter{$0.isActive()} }
    }
    func refreshNews() async {
        guard !newsLoading else {return}
        if let last=lastNewsCheck,Date().timeIntervalSince(last)<30 {return}
        newsLoading=true;defer{newsLoading=false};lastNewsCheck=Date()
        let result=await NewsReader.fetch()
        if Task.isCancelled {return}
        newsAvailable=result.available
        if result.available {news=result.articles}
        else {news=news.filter{recent($0.published,minutes:30)}}
    }
    func refreshRain() async {
        guard currentNepalLocation != nil else {rainRows=[];return}
        guard !rainLoading else {return}
        if let last=lastRainCheck,Date().timeIntervalSince(last)<60 {return}
        rainLoading=true;defer{rainLoading=false};lastRainCheck=Date()
        let result=await RainReader.fetch()
        if !Task.isCancelled {rainRows=result}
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
    var currentNepalLocation: CLLocation? {
        guard let l=location, l.horizontalAccuracy >= 0,
              abs(l.timestamp.timeIntervalSinceNow) <= 120,
              NepalSafetyBoundary.contains(lat:l.coordinate.latitude,lon:l.coordinate.longitude) else { return nil }
        return l
    }
    func distance(_ g: Gauge) -> Double? {
        currentNepalLocation.map { $0.distance(from: CLLocation(latitude:g.lat,longitude:g.lon))/1000 }
    }
    var nearby: [Gauge] {
        guard currentNepalLocation != nil else { return [] }
        return Array(gauges.filter { (distance($0) ?? .infinity) <= 30 }
            .sorted { (distance($0) ?? .infinity) < (distance($1) ?? .infinity) }.prefix(5))
    }
    func reportedCount(_ status: String) -> Int? {
        guard connected, recent(lastCheck,minutes:2) else { return nil }
        if feed?.activeObservationSource == "bipad" { return reports.values.filter { stage($0.reportedStatus)==status }.count }
        return gauges.filter { isFresh($0) && reportStage($0)==status }.count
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
    @State private var query=""
    @State private var district=""
    @State private var showForecast=false
    @State private var showRain=false
    @StateObject private var safety=EmergencyPresentation()
    @State private var showSathi=false
    @State private var showAdvanced=false
    @State private var satellite=true
    @State private var terrain=false
    @State private var riverGlow=true
    @State private var resetMap=0
    private func t(_ ne:String,_ en:String)->String { english ? en : ne }
    private func fmt(_ n:Double?,_ suffix:String="")->String { n.map { String(format:"%.1f",$0)+suffix } ?? "—" }
    private func label(_ s:String)->String {
        switch s { case "normal": return t("सामान्य","Normal"); case "watch": return t("निगरानी","Watch"); case "warning":return t("चेतावनी","Warning");case "danger":return t("खतरा","Danger");default:return t("अज्ञात","Unknown") }
    }
    private var weatherCondition: String {
        guard let w=m.weather else {return t("मौसम उपलब्ध छैन","Weather unavailable")}
        if (w.weather_code ?? -1)>=95 {return t("⛈ चट्याङको सम्भावना","⛈ Thunderstorm")}
        if let rain=w.precipitation,rain>=0.5 {return t("🌧 वर्षाको सम्भावना","🌧 Model indicates rain")}
        if let cloud=w.cloud_cover {
            if cloud>65 {return t("☁ बादल","☁ Cloudy")}
            if cloud>25 {return t("⛅ आंशिक बादल","⛅ Partly cloudy")}
            return t("सफा मौसम","Clear weather")
        }
        return t("मौसम पूर्वानुमान","Weather forecast")
    }
    private var rainTiming: String {
        guard let h=m.hourly,let times=h.time,let probabilities=h.precipitation_probability,let amounts=h.precipitation else {return t("वर्षाको समय अनुमान उपलब्ध छैन","Rain timing unavailable")}
        let now=Date().timeIntervalSince1970
        var valid=0
        for i in 0..<min(6,min(times.count,min(probabilities.count,amounts.count))) {
            let delta=Double(times[i])-now
            guard delta >= -3600, delta <= 21600, let p=probabilities[i], let mm=amounts[i],p.isFinite,mm.isFinite,p>=0,p<=100,mm>=0 else {continue}
            valid+=1
            if mm>=0.2 || p>=55 {
                let hours=max(1,Int(ceil(delta/3600)))
                let chance=Int(p.rounded())
                return t("🌧 आगामी "+String(hours)+" घण्टाभित्र वर्षाको सम्भावना "+String(chance)+"%","🌧 Rain chance "+String(chance)+"% within about "+String(hours)+"h")
            }
        }
        return valid>0 ? t("आगामी केही घण्टामा उल्लेख्य वर्षा संकेत छैन","No significant rain signal in the next few hours") : t("वर्षाको समय अनुमान उपलब्ध छैन","Rain timing unavailable")
    }
    private var summary: some View {
        VStack(alignment:.leading,spacing:7) {
            Text("BIPAD / DHM").font(.headline)
            Text(t("निगरानी स्टेशन","River Watch")+": "+(m.watchCount.map(String.init) ?? "—")).font(.title2.bold())
            Text(t("कुल स्टेशन","Catalogue")+": \(m.gauges.count) · "+t("ताजा मापन","Readings ≤30 min")+": \(m.gauges.filter{m.isFresh($0)}.count)").font(.caption)
            Text(m.connected && recent(m.lastCheck,minutes:2) ? t("आधिकारिक स्रोत","Official source") : t("स्रोत उपलब्ध छैन · पछिल्लो सूची","Source unavailable · cached catalogue")).font(.caption).foregroundColor(.secondary)
        }.frame(maxWidth:.infinity,alignment:.leading).padding().background(.white,in:RoundedRectangle(cornerRadius:16))
    }
    private func stat(_ title:String,_ value:Int?) -> some View {
        VStack(spacing:4) {
            Text(value.map { String($0) } ?? "—").font(.title3.bold()).foregroundColor(navy)
            Text(title).font(.caption2.bold()).foregroundColor(.secondary)
        }.frame(maxWidth:.infinity).padding(9)
         .background(Color(red:0.94,green:0.95,blue:0.91),in:RoundedRectangle(cornerRadius:14))
    }
    private var riskCard: some View {
        VStack(alignment:.leading,spacing:8) {
            HStack {
                Image(systemName:"shield").font(.title2).foregroundColor(.teal)
                VStack(alignment:.leading) {
                    Text(t("बाढी जोखिम स्थिति","Flood risk status")).font(.caption.bold())
                    Text(t("जोखिम पुष्टि भएको छैन","Risk not verified")).font(.headline)
                }
                Spacer()
            }
            Text(m.currentNepalLocation == nil ? t("नेपालभित्र स्थान सक्रिय गरेपछि नजिकको नदी अवस्था हेर्न सकिन्छ।","Enable a current location in Nepal to see nearby river conditions.") : t("स्थानीय मापन हेर्नुहोस्। आपत्कालीन निगरानी अझै सक्रिय छैन।","See local observations. Emergency monitoring is not enabled yet.")).font(.caption)
            Text(m.connected && recent(m.lastCheck,minutes:2) ? "BIPAD / DHM · "+t("पछिल्लो आधिकारिक स्थिति","Last reported status") : t("ताजा आधिकारिक स्रोत उपलब्ध छैन","Current official source unavailable")).font(.caption2)
            HStack {
                stat(t("निगरानी स्टेशन","Watch stations"),m.watchCount)
                stat(t("चेतावनी","Warning"),m.reportedCount("warning"))
                stat(t("खतरा","Danger"),m.reportedCount("danger"))
            }
        }.padding(12).frame(maxWidth:.infinity,alignment:.leading)
         .background(Color(red:0.92,green:0.94,blue:0.95),in:RoundedRectangle(cornerRadius:18))
    }
    private var homeMap: some View {
        VStack(alignment:.leading,spacing:8) {
            HStack {
                Text(t("🇳🇵 नदी स्टेशन नक्सा","🇳🇵 River station map")).font(.headline)
                Spacer()
                Button(t("पूरा नक्सा ↗","Full map ↗")) { page=1 }.font(.caption.bold())
                    .padding(9).background(Color.white.opacity(0.15),in:RoundedRectangle(cornerRadius:9))
            }
            Button { page=1 } label: {
                NepalStationPreview(markers:m.gauges.map { g in
                    .init(id:g.id,lat:g.lat,lon:g.lon,color:stageColor(m.reportStage(g)),fresh:m.isFresh(g))
                }).frame(height:190)
            }.buttonStyle(.plain)
            Text(t("🔴 खतरा  🟠 चेतावनी  🟡 निगरानी  🔵 सामान्य  ⚪ अज्ञात","🔴 Danger  🟠 Warning  🟡 Watch  🔵 Normal  ⚪ Unknown")).font(.caption2)
            Text(t("रङ्गीन घेरा: स्रोतको पछिल्लो स्थिति","Coloured ring: last reported source status")).font(.caption2)
        }.padding(12).foregroundColor(.white)
         .background(Color(red:10/255,green:42/255,blue:57/255),in:RoundedRectangle(cornerRadius:20))
    }
    private func stationRow(_ g:Gauge) -> some View {
        Button { selected=g } label: {
            HStack {
                Circle().fill(stageColor(m.reportStage(g))).frame(width:11,height:11)
                VStack(alignment:.leading,spacing:4) {
                    Text(g.name).bold()
                    Text((m.isFresh(g) ? fmt(g.level," m") : t("ताजा मापन छैन","No fresh reading"))+(m.distance(g).map { String(format:" · %.1f km",$0) } ?? "")).font(.caption).foregroundColor(.secondary)
                }
                Spacer()
                Image(systemName:"chevron.right")
            }.padding().background(.white,in:RoundedRectangle(cornerRadius:12))
        }.buttonStyle(.plain)
    }
    private var map: some View {
        NativeRiverMap(items:m.gauges.map { .init(gauge:$0,status:m.reportStage($0),fresh:m.isFresh($0)) },
                       satellite:satellite,terrain:terrain,glow:riverGlow,resetToken:resetMap,userLocation:m.location) { id in
            selected=m.gauges.first{$0.id==id}
        }.clipShape(RoundedRectangle(cornerRadius:16))
    }
    var body: some View {
        VStack(spacing:0) {
            HStack {
                Image(systemName:"water.waves").font(.title2).foregroundColor(.cyan)
                VStack(alignment:.leading,spacing:2) {
                    (Text("FloodSafe ").foregroundColor(.white)+Text("Nepal").foregroundColor(.cyan)).font(.title3.bold())
                    Text(t("नेपाल • नदी • बाढी","Nepal • Rivers • Floods")).font(.caption2).foregroundColor(.white.opacity(0.75))
                }
                Spacer()
                Button(english ? "NP · EN" : "EN · NP") { english.toggle() }.font(.caption.bold()).padding(9).background(Color.white.opacity(0.14),in:Capsule()).foregroundColor(.white)
                Button { Task { await m.refresh() } } label: { Image(systemName:"arrow.clockwise").foregroundColor(.white) }.accessibilityLabel(t("अद्यावधिक","Refresh"))
            }.padding().background(navy)
            if page==1 {
                VStack(spacing:8) {
                    summary
                    map
                    HStack {
                        Button(satellite ? t("सडक","Street"):t("उपग्रह","Satellite")){satellite.toggle()}
                        Button(terrain ? "2D":"3D"){terrain.toggle()}
                        Button(t("नदी glow","River glow")){riverGlow.toggle()}
                        Button(t("नेपाल","Nepal")){resetMap+=1}
                    }.font(.caption.bold()).buttonStyle(.bordered)
                    Text(t("नीलो रेखा नदीको नक्सा हो, ताजा बहाव मापन होइन।","Blue lines show mapped waterways, not measured live flow.")).font(.caption2)
                    Link("© OpenStreetMap contributors · ODbL",destination:URL(string:"https://www.openstreetmap.org/copyright")!).font(.caption2)
                }.padding(10)
            } else {
                ScrollView {
                    VStack(spacing:12) {
                        if page==0 {
                            VStack(alignment:.leading,spacing:12) {
                                Text(t("स्थानीय मौसम","Local weather")).font(.headline)
                                HStack {
                                    Text(fmt(m.weather?.temperature_2m,"°C")).font(.system(size:44,weight:.semibold))
                                    Spacer()
                                    Text(weatherCondition).font(.headline)
                                }
                                HStack { VStack { Text(fmt(m.weather?.precipitation," mm")).bold(); Text(t("वर्षा","Rain")) }; Spacer(); VStack { Text(fmt(m.weather?.relative_humidity_2m,"%")).bold();Text(t("आर्द्रता","Humidity")) }; Spacer(); VStack { Text(fmt(m.weather?.wind_speed_10m," km/h")).bold();Text(t("हावा","Wind")) } }.font(.caption)
                                Text(rainTiming).font(.caption.bold()).padding(8).frame(maxWidth:.infinity,alignment:.leading).background(Color.white.opacity(0.10),in:RoundedRectangle(cornerRadius:10))
                                Text("Open-Meteo "+t("पूर्वानुमान","forecast")).font(.caption)
                                if let w=m.weather,let at=w.time,!recent(Date(timeIntervalSince1970:Double(at)),minutes:45) {Text(t("पछिल्लो उपलब्ध मौसम","Last available weather")).font(.caption)}
                                if m.weatherError { Text(m.weather == nil ? t("मौसम उपलब्ध छैन","Weather unavailable") : t("मौसम जाँच असफल · पछिल्लो मान","Weather refresh failed · last values")).font(.caption) }
                                if !m.locationMessage.isEmpty { Text(m.locationMessage).font(.caption) }
                                Button { m.requestLocation() } label: { Label(t("मेरो हालको स्थान","My current location"),systemImage:"location.fill").frame(maxWidth:.infinity).padding(10).background(.white.opacity(0.15),in:RoundedRectangle(cornerRadius:12)) }.buttonStyle(.plain)
                            }.padding().foregroundColor(.white).background(LinearGradient(colors:[navy,Color(red:0.1,green:0.35,blue:0.45)],startPoint:.top,endPoint:.bottom),in:RoundedRectangle(cornerRadius:20))
                            EmergencyBanner(safety:safety,english:english)
                            riskCard
                            Button {showForecast.toggle()} label: {
                                Label(t("७ दिनको स्थानीय मौसम पूर्वानुमान","7-day local weather forecast"),systemImage:"chart.bar").font(.subheadline.bold()).frame(maxWidth:.infinity).padding(12).background(.white,in:RoundedRectangle(cornerRadius:12))
                            }.buttonStyle(.plain)
                            if showForecast {ForecastCard(forecast:m.sevenDay,english:english,outdated:m.forecastOutdated)}
                            if let loc=m.location, !NepalSafetyBoundary.contains(lat:loc.coordinate.latitude,lon:loc.coordinate.longitude) {
                                Text(t("नेपाल बाहिरको हालको स्थान • स्थानीय मौसम","Outside Nepal • local weather")).font(.caption.bold()).frame(maxWidth:.infinity,alignment:.leading).padding(10).background(Color.cyan.opacity(0.10),in:RoundedRectangle(cornerRadius:12))
                            }
                            HStack(spacing:8) {
                                Button { showRain.toggle(); Task { await m.refreshRain() } } label: { Label(t("वर्षा","Rain"),systemImage:"cloud.rain").frame(maxWidth:.infinity).padding(12).background(Color.cyan.opacity(0.12),in:RoundedRectangle(cornerRadius:14)) }
                                Button { page=3 } label: { Label(t("नदी","Rivers"),systemImage:"water.waves").frame(maxWidth:.infinity).padding(12).background(Color.green.opacity(0.13),in:RoundedRectangle(cornerRadius:14)) }
                                Button { showAdvanced=true } label: { Label(t("उन्नत","Advanced"),systemImage:"sparkles").frame(maxWidth:.infinity).padding(12).background(gold.opacity(0.25),in:RoundedRectangle(cornerRadius:14)) }
                            }.buttonStyle(.plain).font(.subheadline.bold())
                            if showRain {RainGaugeCard(location:m.currentNepalLocation,rows:m.rainRows,english:english)}
                            homeMap
                            GovernmentCard(notices:m.government,available:m.governmentAvailable,english:english)
                            NewsKnowledgeCard(articles:m.news,available:m.newsAvailable,english:english)
                            summary
                        } else if page==3 {
                            summary
                            if m.currentNepalLocation != nil {
                                Text(t("नजिकका नदी मापन केन्द्र","Nearby river gauges")).font(.headline).frame(maxWidth:.infinity,alignment:.leading)
                                if m.nearby.isEmpty { Text(t("३० किमिभित्र आधिकारिक स्टेशन भेटिएन।","No official station within 30 km.")).font(.caption) }
                                ForEach(m.nearby) { g in stationRow(g) }
                            }
                            Text(t("नेपालभरिका नदी स्टेशन","National river stations")).font(.headline).frame(maxWidth:.infinity,alignment:.leading)
                            let districts=Array(Set(m.gauges.compactMap { $0.district }.filter { !$0.isEmpty })).sorted()
                            Picker(t("जिल्ला","District"),selection:$district) {
                                Text(t("सबै जिल्ला","All districts")).tag("")
                                ForEach(districts,id:\.self) { d in Text(d).tag(d) }
                            }.pickerStyle(.menu)
                            TextField(t("स्टेशन खोज्नुहोस्","Search stations"),text:$query).textFieldStyle(.roundedBorder)
                            ForEach(m.gauges.filter { (district.isEmpty || $0.district==district) && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)) }) { g in stationRow(g) }
                        } else if page==2 {
                            GovernmentCard(notices:m.government,available:m.governmentAvailable,english:english)
                            NewsKnowledgeCard(articles:m.news,available:m.newsAvailable,english:english)
                            Link("DHM Nepal",destination:URL(string:"https://www.dhm.gov.np/")!)
                            Link("BIPAD Portal",destination:URL(string:"https://bipadportal.gov.np/")!)
                        } else {
                            Text(t("अन्य सुविधाहरू","More features")).font(.title2.bold())
                            Button("FloodSafe Sathi AI"){showSathi=true}.buttonStyle(.borderedProminent)
                            Button(t("उन्नत जानकारी","Advanced information")){showAdvanced=true}.buttonStyle(.bordered)
                            RainGaugeCard(location:m.currentNepalLocation,rows:m.rainRows,english:english)
                            ForecastCard(forecast:m.sevenDay,english:english,outdated:m.forecastOutdated)
                            NewsKnowledgeCard(articles:m.news,available:m.newsAvailable,english:english)
                            GovernmentCard(notices:m.government,available:m.governmentAvailable,english:english)
                            DisasterStatusCard(english:english)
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
        .overlay(alignment:.bottomTrailing) {
            if page==0 {
                Button {showSathi=true} label: {
                    Label("FloodSafe Sathi AI",systemImage:"sparkles").font(.caption.bold()).padding(13).foregroundColor(navy).background(cream,in:Capsule()).overlay(Capsule().stroke(gold,lineWidth:1)).shadow(radius:3)
                }.buttonStyle(.plain).padding(.trailing,14).padding(.bottom,80)
            }
        }
        .fullScreenCover(isPresented:$showSathi){SathiView(english:english).environmentObject(m)}
        .fullScreenCover(isPresented:$showAdvanced){AdvancedView(english:english).environmentObject(m)}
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
                    let observedTime = m.isFresh(g) ? g.observed : (latest?.lastReportedAt ?? g.observed)
                    Text(observedTime.flatMap { date($0) }.map { d in
                        let f=DateFormatter(); f.timeZone=TimeZone(identifier:"Asia/Kathmandu"); f.locale=Locale(identifier:english ? "en_GB":"ne_NP");f.dateFormat="dd MMM yyyy HH:mm";return f.string(from:d)+" NPT"
                    } ?? "—").font(.caption)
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
            guard phase == .active else { safety.stopAlarm(); return }
            while !Task.isCancelled {
                m.refreshLocalWeather()
                async let rivers: Void = m.refresh()
                async let notices: Void = m.refreshGovernment()
                async let news: Void = m.refreshNews()
                async let rain: Void = m.refreshRain()
                _ = await (rivers,notices,news,rain)
                do { try await Task.sleep(nanoseconds:15_000_000_000) } catch { break }
            }
        }
    }
    private func threshold(_ title:String,_ value:Double?,_ color:Color)->some View {
        VStack(alignment:.leading) { Text(title).font(.caption.bold()).foregroundColor(color); Text(fmt(value," m")).font(.title2.bold()) }.frame(maxWidth:.infinity,alignment:.leading).padding().background(.white,in:RoundedRectangle(cornerRadius:14))
    }
}
