import SwiftUI
import Foundation

struct DailyEstimate: Decodable {
    let date: String
    let value: Double?
    let probability: Double?
}
struct ForecastSources: Decodable {
    let rainfall: String?
    let flow: String?
}
struct SevenDayForecast: Decodable {
    let rainfall: [DailyEstimate]?
    let flow: [DailyEstimate]?
    let sources: ForecastSources?
}
struct GovernmentNotice: Decodable {
    let agency: String
    let status: String
    let validFrom: String
    let validUntil: String
    let issuedAt: String
    let sourceUrl: String
    let titleNe: String?
    let titleEn: String?
    let summaryNe: String?
    let summaryEn: String?
    private func timestamp(_ value:String)->Date? {
        let f=ISO8601DateFormatter()
        f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        return f.date(from:value) ?? ISO8601DateFormatter().date(from:value)
    }
    func isActive(now:Date=Date())->Bool {
        guard ["DHM","NDRRMA"].contains(agency),status=="in_effect",
              let from=timestamp(validFrom),let until=timestamp(validUntil),let issued=timestamp(issuedAt),
              from<=now,now<until,until>from,issued.timeIntervalSince(now)<=300,
              now.timeIntervalSince(issued)<=12*86400,
              let u=URLComponents(string:sourceUrl),u.scheme?.lowercased()=="https",u.user==nil,u.password==nil,
              let host=u.host?.lowercased() else {return false}
        let dhm=["dhm.gov.np","www.dhm.gov.np","hydrology.gov.np","www.hydrology.gov.np"]
        let ndrrma=["ndrrma.gov.np","www.ndrrma.gov.np","bipad.gov.np","bipadportal.gov.np"]
        if (agency=="DHM" ? dhm : ndrrma).contains(host){return true}
        if ["x.com","twitter.com"].contains(host) {
            let pattern=agency=="DHM" ? "^/(nmd_weather|dhm_floodews)/status/[0-9]+/?$" : "^/ndrrma_nepal/status/[0-9]+/?$"
            return u.path.lowercased().range(of:pattern,options:.regularExpression) != nil
        }
        return false
    }
}
struct GovernmentFeed: Decodable { let items:[GovernmentNotice] }
enum OfficialInformation {
    static func get<T:Decodable>(_ type:T.Type,url:URL) async throws -> T {
        let request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15)
        let (data,response)=try await URLSession.shared.data(for:request)
        guard (response as? HTTPURLResponse)?.statusCode==200 else {throw URLError(.badServerResponse)}
        return try JSONDecoder().decode(type,from:data)
    }
}
struct ForecastCard:View {
    let forecast:SevenDayForecast?
    let english:Bool
    let outdated:Bool
    @State private var flow=false
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    private var rows:[DailyEstimate] {
        Array(((flow ? forecast?.flow : forecast?.rainfall) ?? []).prefix(7))
    }
    var body:some View {
        VStack(alignment:.leading,spacing:12) {
            Text(t("७ दिनको वर्षा पूर्वानुमान","7-day rainfall forecast")).font(.headline)
            Button {flow.toggle()} label: {
                VStack(alignment:.leading,spacing:8) {
                    Text(flow ? t("अनुमानित नदी बहाव (m³/s)","Modelled river flow (m³/s)") : t("वर्षा (mm)","Rainfall (mm)")).font(.caption.bold())
                    if rows.isEmpty {
                        Text(t("पूर्वानुमान उपलब्ध छैन","Forecast unavailable")).font(.caption).frame(height:100)
                    } else {
                        let high=max(0.01,rows.compactMap{$0.value}.filter{$0.isFinite && $0>=0}.max() ?? 0)
                        HStack(alignment:.bottom,spacing:5) {
                            ForEach(Array(rows.enumerated()),id:\.offset) { _,d in
                                VStack(spacing:4) {
                                    if let v=d.value,v.isFinite,v>=0 {
                                        Text(String(format:"%.1f",v)).font(.system(size:9))
                                        RoundedRectangle(cornerRadius:3).fill(Color.cyan).frame(height:max(1,CGFloat(v/high)*70))
                                    } else {Text("—").font(.caption2)}
                                    Text(String(d.date.suffix(5))).font(.system(size:8))
                                }.frame(maxWidth:.infinity)
                            }
                        }.frame(height:110,alignment:.bottom)
                    }
                    Text(t("चार्ट थिचेर वर्षा वा बहाव हेर्नुहोस्","Tap chart to switch rain / flow")).font(.caption2)
                }.padding(12).foregroundColor(.white).frame(maxWidth:.infinity,alignment:.leading)
                 .background(Color(red:19/255,green:53/255,blue:77/255),in:RoundedRectangle(cornerRadius:15))
            }.buttonStyle(.plain)
            if outdated && forecast != nil {Text(t("पछिल्लो उपलब्ध पूर्वानुमान","Last available forecast")).font(.caption).foregroundColor(.secondary)}
            ForEach(Array((forecast?.rainfall ?? []).prefix(7).enumerated()),id:\.offset) { _,d in
                HStack {
                    Text(d.date)
                    Spacer()
                    Text(d.value.map{String(format:"%.1f mm",$0)} ?? "—")
                    if let p=d.probability,p>=0,p<=100 {Text(String(format:"%.0f%%",p)).foregroundColor(.secondary)}
                }.font(.caption)
            }
            Text(t("Open-Meteo / GloFAS मोडेलको अनुमान। नदीको आधिकारिक पानीको सतह होइन।","Open-Meteo / GloFAS model estimates, not official measured water levels.")).font(.caption2).foregroundColor(.secondary)
        }.padding(12).background(.white,in:RoundedRectangle(cornerRadius:14))
    }
}
struct GovernmentCard:View {
    let notices:[GovernmentNotice]
    let available:Bool
    let english:Bool
    @State private var expanded=false
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            Text(t("नेपाल सरकारका मौसम तथा बाढी सूचना","Government weather and flood advisories")).font(.headline)
            let valid=notices.filter{$0.isActive()}
            if !available {Text(t("पुष्टि गरिएका सूचना उपलब्ध छैनन्। DHM मा जाँच्नुहोस्।","Verified advisories unavailable. Check DHM directly.")).font(.caption)}
            else if valid.isEmpty {Text(t("हाल पुष्टि भएको सक्रिय सूचना भेटिएन।","No verified active advisory found.")).font(.caption)}
            ForEach(Array((expanded ? valid : Array(valid.prefix(3))).enumerated()),id:\.offset) { _,n in
                VStack(alignment:.leading,spacing:5) {
                    Text(n.agency+" · "+((english ? n.titleEn : n.titleNe) ?? n.titleEn ?? n.titleNe ?? "")).bold()
                    Text(n.validFrom+" – "+n.validUntil).font(.caption2)
                    if expanded {Text((english ? n.summaryEn : n.summaryNe) ?? "").font(.caption)}
                    if let url=URL(string:n.sourceUrl) {Link(t("आधिकारिक स्रोत","Official source"),destination:url).font(.caption)}
                }.padding(9).frame(maxWidth:.infinity,alignment:.leading).background(Color.orange.opacity(0.09),in:RoundedRectangle(cornerRadius:10))
            }
            if valid.count>3 || !valid.isEmpty {Button(expanded ? t("कम देखाउनुहोस्","Show less") : t("सबै सरकारी सूचना","All government advisories")) {expanded.toggle()}.font(.caption.bold())}
            Link(t("DHM वेबसाइट खोल्नुहोस्","Open official DHM website"),destination:URL(string:"https://www.dhm.gov.np/")!).font(.caption)
        }.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:14))
    }
}
