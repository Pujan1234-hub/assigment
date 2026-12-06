import SwiftUI
import Foundation
import CoreLocation

struct KnowledgeLesson: Decodable {
    let category: String
    let neTitle: String
    let enTitle: String
    let neBody: String
    let enBody: String
    let source: String
    static let all: [KnowledgeLesson] = {
        guard let url=Bundle.main.url(forResource:"GyanKnowledge",withExtension:"json"),
              let data=try? Data(contentsOf:url),
              let lessons=try? JSONDecoder().decode([KnowledgeLesson].self,from:data) else {return []}
        return lessons
    }()
}
struct NewsArticle: Identifiable {
    let title:String
    let source:String
    let url:URL
    let published:Date
    var id:String {url.absoluteString.components(separatedBy:"#")[0]}
}
enum NewsReader {
    private static func rows(_ root:[String:Any])->[[String:Any]]? {
        for key in ["items","results","news","articles","stories","posts"] {
            if let a=root[key] as? [[String:Any]] {return a}
        }
        return (root["data"] as? [String:Any]).flatMap {rows($0)}
    }
    private static func value(_ row:[String:Any],_ keys:[String])->String {
        for key in keys {
            if let s=row[key] as? String,!s.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {return s.trimmingCharacters(in:.whitespacesAndNewlines)}
            if let n=row[key] as? NSNumber {return n.stringValue}
        }
        return ""
    }
    private static func timestamp(_ s:String)->Date? {
        if let n=Double(s),n.isFinite,n>0 {return Date(timeIntervalSince1970:n<10_000_000_000 ? n : n/1000)}
        let f=ISO8601DateFormatter();f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        return f.date(from:s) ?? ISO8601DateFormatter().date(from:s)
    }
    private static func publisher(_ raw:String)->String? {
        let s=raw.lowercased().trimmingCharacters(in:.whitespacesAndNewlines)
        if s.contains("routine of nepal") || s.contains("ronb"){return "RONB Post"}
        if s.contains("radio nepal") || s.contains("रेडियो नेपाल"){return "Radio Nepal"}
        if s.contains("news24") || s.contains("news 24") || s.contains("न्यूज२४"){return "News24 Nepal"}
        return ["onlinekhabar":"OnlineKhabar","onlinekhabar english":"OnlineKhabar English","the kathmandu post":"The Kathmandu Post","nepal news":"Nepal News","gorkhapatra":"Gorkhapatra","himal press":"Himal Press"][s]
    }
    static func parse(_ root:[String:Any],now:Date=Date())->(articles:[NewsArticle],available:Bool) {
        var seen=Set<String>(),out:[NewsArticle]=[]
        for row in rows(root) ?? [] {
            let title=value(row,["title","headline","heading","text","name"])
            let urlString=value(row,["url","link","articleUrl","article_url","permalink"])
            var raw=value(row,["source","publisher","sourceName","source_name","publication","outlet"])
            if raw.isEmpty,let p=row["publisher"] as? [String:Any] {raw=value(p,["name","title"])}
            guard !title.isEmpty,let source=publisher(raw),let url=URL(string:urlString),url.scheme=="https",url.host != nil,
                let at=timestamp(value(row,["published_at","publishedAt","published","published_on","publishedOn","pubDate","created_at","createdAt","date","timestamp","time"])),
                now.timeIntervalSince(at)<=1800,at.timeIntervalSince(now)<=300 else {continue}
            let article=NewsArticle(title:title,source:source,url:url,published:at)
            if seen.insert(article.id).inserted {out.append(article)}
        }
        let available:Bool
        if let checks=root["sourceChecks"] as? [[String:Any]] {available=checks.contains{($0["available"] as? Bool)==true}}
        else if let sources=root["sources"] as? [String:[String:Any]] {available=sources.values.contains{($0["ok"] as? Bool)==true}}
        else {available=(root["status"] as? String)?.lowercased() != "error" && rows(root) != nil}
        return (Array(out.sorted{$0.published>$1.published}.prefix(15)),available)
    }
    static func fetch() async -> (articles:[NewsArticle],available:Bool) {
        var available=false
        for base in ["https://tbsbocnqaufrlgbsnzrf.supabase.co/functions/v1/news-live-three","https://pjbuilts.com/api/floodsafe-news","https://raw.githubusercontent.com/Pujan1234-hub/assigment/main/data/floodsafe-news.json"] {
            guard !Task.isCancelled else {break}
            do {
                let u=URL(string:base)!
                let (data,response)=try await URLSession.shared.data(for:URLRequest(url:u,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:12))
                guard (response as? HTTPURLResponse)?.statusCode==200,let root=try JSONSerialization.jsonObject(with:data) as? [String:Any] else {continue}
                let result=parse(root);available=available || result.available
                if !result.articles.isEmpty {return (result.articles,true)}
            } catch {continue}
        }
        return ([],available)
    }
}
struct NewsKnowledgeCard:View {
    let articles:[NewsArticle]
    let available:Bool
    let english:Bool
    @State private var index=0
    private func t(_ n:String,_ e:String)->String {english ? e:n}
    var body:some View {
        TimelineView(.periodic(from:.now,by:15)) { context in
            let fresh=articles.filter {context.date.timeIntervalSince($0.published)<=1800 && $0.published.timeIntervalSince(context.date)<=300}
            VStack(alignment:.leading,spacing:9) {
                if !fresh.isEmpty {
                    Text(t("नेपालका पछिल्ला समाचार","Latest Nepal news")).font(.headline)
                    ForEach(fresh) { a in
                        Link(destination:a.url) {
                            VStack(alignment:.leading,spacing:5) {
                                Text(a.title).font(.subheadline.bold())
                                HStack {Text(a.source);Spacer();Text(a.published,style:.relative)}.font(.caption2).foregroundColor(.secondary)
                            }.frame(maxWidth:.infinity,alignment:.leading).padding(10).background(Color.blue.opacity(0.06),in:RoundedRectangle(cornerRadius:10))
                        }
                    }
                } else {
                    Text(t("📚 ज्ञानका कुरा","📚 Knowledge for Life")).font(.headline)
                    Text(available ? t("३० मिनेटभित्र नयाँ समाचार छैन","No fresh news within 30 minutes") : t("समाचार स्रोत उपलब्ध छैन","News source unavailable")).font(.caption2).foregroundColor(.secondary)
                    if !KnowledgeLesson.all.isEmpty {
                        let entry=KnowledgeLesson.all[index % KnowledgeLesson.all.count]
                        Text(english ? entry.enTitle:entry.neTitle).font(.subheadline.bold())
                        Text(english ? entry.enBody:entry.neBody).font(.subheadline)
                        Text(entry.source).font(.caption2).foregroundColor(.secondary)
                        Button(t("अर्को ज्ञान","Next lesson")){index=(index+7)%KnowledgeLesson.all.count}.font(.caption.bold())
                    }
                }
            }.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:14))
        }.task(id:articles.isEmpty) {
            while !Task.isCancelled {
                do {try await Task.sleep(nanoseconds:15_000_000_000)}catch{break}
                if !KnowledgeLesson.all.isEmpty {index=(index+7)%KnowledgeLesson.all.count}
            }
        }
    }
}
struct RainObservation:Decodable {
    let name:String
    let lat:Double
    let lon:Double
    let value:Double
    let observedAt:String
    let source:String?
    var time:Date? {
        let f=ISO8601DateFormatter();f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        return f.date(from:observedAt) ?? ISO8601DateFormatter().date(from:observedAt)
    }
    var fresh:Bool {
        guard let t=time,value.isFinite,value>=0,(26.1...30.8).contains(lat),(79.8...88.5).contains(lon) else {return false}
        return Date().timeIntervalSince(t)<=1800 && t.timeIntervalSinceNow<=300
    }
}
struct RainFeed:Decodable {
    let status:String
    let activeObservationSource:String?
    let observedCount:Int?
    let items:[RainObservation]
}
enum RainReader {
    static func fetch() async -> [RainObservation] {
        for endpoint in ["https://tbsbocnqaufrlgbsnzrf.supabase.co/functions/v1/official-telemetry-v101?kind=rain","https://pjbuilts.com/api/floodsafe-live-preview?kind=rain"] {
            guard !Task.isCancelled else {return []}
            do {
                let feed=try await OfficialInformation.get(RainFeed.self,url:URL(string:endpoint)!)
                guard feed.status=="live",["bipad","dhm"].contains(feed.activeObservationSource ?? ""),(feed.observedCount ?? 0)>0 else {continue}
                let fresh=feed.items.filter{$0.fresh}
                if !fresh.isEmpty {return fresh}
            } catch {continue}
        }
        return []
    }
}
struct RainGaugeCard:View {
    let location:CLLocation?
    let rows:[RainObservation]
    let english:Bool
    private func t(_ n:String,_ e:String)->String {english ? e:n}
    var body:some View {
        VStack(alignment:.leading,spacing:9) {
            Text(t("GPS नजिकको वर्षामापक","Nearest official rain gauge")).font(.headline)
            if let loc=location {
                let distances=rows.filter{$0.fresh}.map {g in (g,loc.distance(from:CLLocation(latitude:g.lat,longitude:g.lon))/1000)}
                if let nearest=distances.min(by:{$0.1<$1.1}) {
                    Text(nearest.0.name+" · "+String(format:"%.1f km",nearest.1)).bold()
                    Text(String(format:"%.1f mm",nearest.0.value)).font(.title2.bold())
                    Text((nearest.0.source ?? "BIPAD / DHM")+" · "+nearest.0.observedAt).font(.caption)
                    if nearest.1>50 {Text(t("यो स्टेशन ५० किमिभन्दा टाढा छ; यहाँको सटीक वर्षा होइन।","Gauge is over 50 km away; not your exact local rainfall.")).font(.caption).foregroundColor(.secondary)}
                    Text(t("Open-Meteo अनुमानबाट छुट्टै वास्तविक मापन।","Observed rain, distinct from modelled GPS rainfall.")).font(.caption2)
                } else {Text(t("ताजा आधिकारिक वर्षा मापन उपलब्ध छैन।","Current official rainfall observation unavailable.")).font(.caption)}
            } else {Text(t("नेपालभित्र GPS हुँदा मात्र नजिकको वर्षामापक देखिन्छ।","Nearest official rain gauge requires a current Nepal GPS location.")).font(.caption)}
        }.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:14))
    }
}
