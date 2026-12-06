import SwiftUI
import WebKit
import Foundation

struct QuakeHistoryItem:Decodable {
    let lat:Double
    let lon:Double
    let mag:Double?
    let depth:Double?
    let time:String?
    let place:String?
    let sourceUrl:String?
    let url:String?
    var recordedAt:Date? {
        guard let time=time else{return nil}
        let f=ISO8601DateFormatter();f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        return f.date(from:time) ?? ISO8601DateFormatter().date(from:time)
    }
}
struct QuakeHistoryFeed:Decodable {let status:String?;let items:[QuakeHistoryItem]?}
struct QuakeHistoryView:View {
    let english:Bool
    @State private var items:[QuakeHistoryItem]=[]
    @State private var available=false
    @State private var loading=true
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    var body:some View {
        VStack(alignment:.leading,spacing:10){
            Text(t("नेपालका रेकर्ड भएका भूकम्प","Recorded earthquakes in Nepal")).font(.headline)
            if loading {ProgressView()}
            else if !available {Text(t("भूकम्पको स्रोत उपलब्ध छैन।","Earthquake source unavailable.")).font(.caption)}
            else if items.isEmpty {Text(t("पछिल्लो १४ दिनमा रेकर्ड भेटिएन। यो खतरा नभएको प्रमाण होइन।","No records loaded within 14 days. Not an all-clear.")).font(.caption)}
            ForEach(Array(items.prefix(15).enumerated()),id:\.offset){_,e in
                VStack(alignment:.leading,spacing:5){
                    Text(t("नेपालमा भूकम्प","Earthquake in Nepal")+" · M "+(e.mag.map{String(format:"%.1f",$0)} ?? "—")).bold()
                    Text(e.time ?? "—").font(.caption)
                    Text(t("गहिराइ: ","Depth: ")+(e.depth.map{String(format:"%.1f km",$0)} ?? "—")).font(.caption)
                    Text(String(format:"%.3f, %.3f",e.lat,e.lon)).font(.caption)
                    if let p=e.place{Text(p).font(.caption)}
                    if let raw=e.sourceUrl ?? e.url,let u=URL(string:raw),u.scheme=="https"{Link(t("मूल स्रोत","Original source"),destination:u).font(.caption)}
                }.padding(10).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:12))
            }
            Text(t("रेकर्ड भएको घटना हो, पूर्वानुमान होइन।","Recorded events, not predictions.")).font(.caption2)
        }.task{
            loading=true
            defer{loading=false}
            do {
                let result=try await OfficialInformation.get(QuakeHistoryFeed.self,url:URL(string:"https://pjbuilts.com/api/floodsafe-live-feeds?kind=quake")!)
                guard !Task.isCancelled,result.status != "unavailable",let rows=result.items else{return}
                let now=Date()
                items=rows.filter{ e in
                    guard let at=e.recordedAt,at<=now,now.timeIntervalSince(at)<=14*86400 else{return false}
                    return NepalSafetyBoundary.contains(lat:e.lat,lon:e.lon)
                }.sorted{($0.recordedAt ?? .distantPast)>($1.recordedAt ?? .distantPast)}
                available=true
            }catch{available=false}
        }
    }
}
struct NasaSatellitePage:UIViewRepresentable {
    let english:Bool
    func makeUIView(context:Context)->WKWebView {
        let config=WKWebViewConfiguration()
        let controller=WKUserContentController()
        if let folder=Bundle.main.url(forResource:"NASA",withExtension:nil) {
            var data:[String:String]=[:]
            for filename in ["nepal-districts.geojson","nepal-locations.json"] {
                if let text=try? String(contentsOf:folder.appendingPathComponent(filename),encoding:.utf8){data[filename]=text}
            }
            if let json=try? JSONSerialization.data(withJSONObject:data),let encoded=String(data:json,encoding:.utf8) {
                let js="""
                window.__fsLocalNASAData = \(encoded);
                (()=>{const original=window.fetch.bind(window);window.fetch=(input,options)=>{
                const u=typeof input==='string'?input:input.url;
                const key=(u||'').split('?')[0].split('/').pop();
                if(Object.prototype.hasOwnProperty.call(window.__fsLocalNASAData,key))
                    return Promise.resolve(new Response(window.__fsLocalNASAData[key],{headers:{'Content-Type':'application/json'}}));
                return original(input,options);};})();
                """
                controller.addUserScript(WKUserScript(source:js,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            }
        }
        config.userContentController=controller
        config.websiteDataStore = .nonPersistent()
        let web=WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate=context.coordinator
        if let folder=Bundle.main.url(forResource:"NASA",withExtension:nil) {
            let u=folder.appendingPathComponent("satellite.html")
            if var parts=URLComponents(url:u,resolvingAgainstBaseURL:false) {
                parts.queryItems=[.init(name:"lang",value:english ? "en":"ne")]
                web.loadFileURL(parts.url ?? u,allowingReadAccessTo:folder)
            }
        }
        return web
    }
    func updateUIView(_ view:WKWebView,context:Context){}
    func makeCoordinator()->Coordinator{Coordinator()}
    final class Coordinator:NSObject,WKNavigationDelegate {
        func webView(_ webView:WKWebView,decidePolicyFor navigationAction:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
            guard let u=navigationAction.request.url else{decisionHandler(.cancel);return}
            if u.isFileURL {decisionHandler(.allow);return}
            if navigationAction.navigationType == .linkActivated,u.scheme=="https"{UIApplication.shared.open(u);decisionHandler(.cancel);return}
            decisionHandler(.cancel)
        }
    }
}
struct AdvancedView:View {
    @EnvironmentObject var m:Model
    @Environment(\.dismiss) private var dismiss
    let english:Bool
    @State private var mode=0
    @State private var query=""
    @State private var showNASA=false
    @State private var allRain:[RainObservation]=[]
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    var body:some View {
        VStack(spacing:10){
            HStack{
                Button(t("← गृह","← Home")){dismiss()}
                Spacer()
                Text(t("उन्नत जानकारी","Advanced")).font(.title2.bold())
            }.padding(12)
            ScrollView {
                LazyVStack(alignment:.leading,spacing:10){
                    LazyVGrid(columns:[GridItem(.flexible()),GridItem(.flexible())]){
                        ForEach(0..<6){i in
                            Button {
                                if i==5{showNASA=true}else{mode=i;query=""}
                            } label:{
                                Text([t("नदी स्टेशन","Rivers"),t("वर्षा स्टेशन","Rainfall"),t("७ दिनको पूर्वानुमान","7-day forecast"),t("सरकारी चेतावनी","Govt warning"),t("नेपालका भूकम्प","Nepal earthquakes"),"🛰 NASA"][i]).font(.subheadline.bold()).frame(maxWidth:.infinity,minHeight:40).padding(5).background(mode==i ? Color.cyan.opacity(0.18):.white,in:RoundedRectangle(cornerRadius:12))
                            }.buttonStyle(.plain)
                        }
                    }
                    if mode==0 || mode==1 {TextField(t("स्टेशन खोज्नुहोस्","Search station"),text:$query).textFieldStyle(.roundedBorder)}
                    if mode==0 {
                        let rows=m.gauges.filter{query.isEmpty || ($0.name+" "+($0.district ?? "")+" "+($0.basin ?? "")).localizedCaseInsensitiveContains(query)}
                        Text(t("कुल स्टेशन: ","Stations: ")+String(rows.count)).font(.caption)
                        ForEach(rows){g in
                            VStack(alignment:.leading,spacing:6){
                                Text(g.name).bold()
                                Text(g.district ?? "").font(.caption2)
                                Text(m.isFresh(g) ? g.level.map{String(format:"%.2f m",$0)} ?? "—":t("ताजा मापन छैन","No fresh reading")).font(.headline)
                                Text(g.observed ?? "—").font(.caption)
                                let conflict=g.warning != nil && g.danger != nil && g.danger!<=g.warning!
                                Text(t("चेतावनी: ","Warning: ")+(conflict ? "—":g.warning.map{String(format:"%.2f m",$0)} ?? "—")+" · "+t("खतरा: ","Danger: ")+(conflict ? "—":g.danger.map{String(format:"%.2f m",$0)} ?? "—")).font(.caption)
                            }.padding(10).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:12))
                        }
                    }else if mode==1 {
                        let rows=allRain.filter{$0.fresh && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query))}
                        if rows.isEmpty{Text(t("ताजा आधिकारिक वर्षा मापन उपलब्ध छैन।","Current official rain observations unavailable.")).font(.caption)}
                        ForEach(Array(rows.enumerated()),id:\.offset){_,g in
                            VStack(alignment:.leading,spacing:6){Text(g.name).bold();Text(String(format:"%.1f mm",g.value)).font(.title2);Text(g.observedAt).font(.caption);Text(g.source ?? "BIPAD / DHM").font(.caption2)}
                                .padding(10).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:12))
                        }
                    }else if mode==2{ForecastCard(forecast:m.sevenDay,english:english,outdated:m.forecastOutdated)}
                    else if mode==3{GovernmentCard(notices:m.government,available:m.governmentAvailable,english:english)}
                    else if mode==4{QuakeHistoryView(english:english)}
                }.padding(12)
            }
        }.background(Color(red:245/255,green:242/255,blue:233/255))
        .task(id:mode){if mode==1{allRain=await RainReader.fetch()}}
        .fullScreenCover(isPresented:$showNASA){
            VStack(spacing:8){
                HStack{Button(t("बन्द","Close")){showNASA=false};Spacer();Text("NASA · Nepal").bold();Spacer();Link("Worldview",destination:URL(string:"https://worldview.earthdata.nasa.gov/?v=79.8,26.1,88.5,30.8")!)}
                    .padding(12)
                NasaSatellitePage(english:english)
                Text(t("NASA मोडेल तह सरकारी बाढी चेतावनी होइन।","NASA model layers are not official flood warnings.")).font(.caption2).padding(8)
            }
        }
    }
}
