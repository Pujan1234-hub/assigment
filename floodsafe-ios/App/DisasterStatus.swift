import Foundation
import SwiftUI

struct DisasterSummary {
    let incidents:Int
    let deaths:Int?
    let injured:Int?
    let missing:Int?
    let rescued:Int?
}
enum DisasterReader {
    private static func text(_ row:[String:Any],_ keys:[String])->String {
        for k in keys {
            if let s=row[k] as? String,!s.isEmpty{return s}
            if let n=row[k] as? NSNumber{return n.stringValue}
        }
        return ""
    }
    private static func timestamp(_ raw:String)->Date? {
        let f=ISO8601DateFormatter();f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        return f.date(from:raw) ?? ISO8601DateFormatter().date(from:raw)
    }
    private static func rows(_ path:String) async throws -> [[String:Any]] {
        let u=URL(string:"https://bipadportal.gov.np/api/v1/"+path)!
        let (data,res)=try await URLSession.shared.data(for:URLRequest(url:u,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15))
        guard (res as? HTTPURLResponse)?.statusCode==200,
              let root=try JSONSerialization.jsonObject(with:data) as? [String:Any],
              let rows=root["results"] as? [[String:Any]] else {throw URLError(.cannotParseResponse)}
        return rows
    }
    static func fetch() async throws -> DisasterSummary {
        async let incidents=rows("incident/?limit=500&ordering=-incidentOn")
        async let people=rows("loss-people/?limit=1000&ordering=-createdOn")
        let (ir,lr)=try await (incidents,people)
        let now=Date()
        var ids=Set<String>()
        for row in ir {
            guard let time=timestamp(text(row,["incidentOn","incident_on","createdOn","created_at","modifiedOn","updated_at","date"])),
                time<=now,now.timeIntervalSince(time)<=10*86400,
                let raw=try? JSONSerialization.data(withJSONObject:row),
                let txt=String(data:raw,encoding:.utf8)?.lowercased() else{continue}
            let hazard=["flood","landslide","earthquake","avalanche","glacial","glof","fire","lightning","storm","heavy rain","inundation","बाढी","पहिरो","भूकम्प","हिमपहिरो","डढेलो","आगलागी","चट्याङ","डुबान"]
            let excluded=["road accident","vehicle accident","traffic accident","दुर्घटना","राजनीति","खेलकुद","निर्वाचन"]
            guard hazard.contains(where:{txt.contains($0)}),!excluded.contains(where:{txt.contains($0)}) else{continue}
            let id=text(row,["id"]);if !id.isEmpty{ids.insert(id)}
        }
        var values:[String:Int]=[:],seen=Set<String>()
        for row in lr {
            var incident=text(row,["incident_id","incidentId","incident"])
            if incident.isEmpty,let nested=row["incident"] as? [String:Any]{incident=text(nested,["id"])}
            // Never include an unmatched person record in a disaster total.
            guard ids.contains(incident) else{continue}
            let id=text(row,["id"])
            guard !id.isEmpty,seen.insert(id).inserted,
                  let number=Int(text(row,["count","people","peopleCount","people_count","number","total","value","noOfPeople","no_of_people"])),
                  number>=0,number<=1_000_000,
                  let raw=try? JSONSerialization.data(withJSONObject:row),let txt=String(data:raw,encoding:.utf8)?.lowercased() else{continue}
            let kinds:[(String,[String])]=[("deaths",["dead","death","deceased","fatal","मृत्यु"]),("injured",["injur","घाइते"]),("missing",["missing","बेपत्ता"]),("rescued",["rescued","rescue","उद्धार"])]
            let matches=kinds.filter{kind in kind.1.contains{txt.contains($0)}}
            guard matches.count==1 else{continue}
            values[matches[0].0,default:0]+=number
        }
        return DisasterSummary(incidents:ids.count,deaths:values["deaths"],injured:values["injured"],missing:values["missing"],rescued:values["rescued"])
    }
}
struct DisasterStatusCard:View {
    let english:Bool
    @State private var result:DisasterSummary?
    @State private var failed=false
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    var body:some View {
        VStack(alignment:.leading,spacing:10){
            Text(t("विपद् विवरण","Disaster status")).font(.headline)
            if let r=result {
                Text(t("BIPAD · पछिल्लो १० दिनका उपलब्ध अभिलेख","BIPAD · available records from the last 10 days")).font(.caption)
                Text(t("घटना: ","Incidents: ")+String(r.incidents)).font(.subheadline.bold())
                HStack{
                    metric(t("मृत्यु","Deaths"),r.deaths)
                    metric(t("घाइते","Injured"),r.injured)
                    metric(t("बेपत्ता","Missing"),r.missing)
                    metric(t("उद्धार","Rescued"),r.rescued)
                }
                Text(t("उपलब्ध अभिलेख मात्र। पूर्ण राष्ट्रिय तथ्याङ्क होइन।","Available records only; not a complete national total.")).font(.caption2).foregroundColor(.secondary)
            }else if failed {Text(t("आधिकारिक तथ्याङ्क उपलब्ध छैन","Official data unavailable")).font(.caption)}
            else{ProgressView()}
        }.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:14))
        .task{do{result=try await DisasterReader.fetch();failed=false}catch{failed=true}}
    }
    private func metric(_ title:String,_ value:Int?)->some View{
        VStack{Text(value.map{String($0)} ?? "—").font(.headline);Text(title).font(.caption2)}.frame(maxWidth:.infinity).padding(.vertical,8).background(Color.blue.opacity(0.07),in:RoundedRectangle(cornerRadius:9))
    }
}
