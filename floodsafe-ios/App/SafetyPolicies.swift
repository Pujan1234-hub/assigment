import Foundation
import CoreLocation

enum NepalSafetyBoundary {
    struct Polygon:Decodable {let district:String;let rings:[[[Double]]]}
    static let polygons:[Polygon] = {
        guard let u=Bundle.main.url(forResource:"NepalSafetyBoundary",withExtension:"json"),let data=try? Data(contentsOf:u),let p=try? JSONDecoder().decode([Polygon].self,from:data),p.count>=77 else{return []}
        return p
    }()
    private static func inside(_ x:Double,_ y:Double,_ ring:[[Double]])->Bool {
        guard ring.count>=4,ring.allSatisfy({$0.count>=2}) else{return false}
        var hit=false,j=ring.count-1
        for i in ring.indices {
            let a=ring[i],b=ring[j]
            if (a[1]>y) != (b[1]>y),x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0] {hit.toggle()}
            j=i
        }
        return hit
    }
    static func contains(lat:Double,lon:Double)->Bool {
        guard lat.isFinite,lon.isFinite else{return false}
        return polygons.contains{p in
            guard let shell=p.rings.first,inside(lon,lat,shell) else{return false}
            return !p.rings.dropFirst().contains{inside(lon,lat,$0)}
        }
    }
}
struct QuakeRecord: Codable {
    let source:String
    let sourceId:String
    let canonical:String
    let occurredAt:Date
    let lat:Double
    let lon:Double
    let magnitude:Double
    func valid(now:Date=Date())->Bool {
        ["USGS","EMSC","NEMRC"].contains(source) && !sourceId.isEmpty && sourceId.count<=256 &&
        magnitude.isFinite && (0...10).contains(magnitude) && occurredAt<=now &&
        now.timeIntervalSince(occurredAt)<=7200 && NepalSafetyBoundary.contains(lat:lat,lon:lon)
    }
    func duplicates(_ old:QuakeRecord)->Bool {
        if !canonical.isEmpty && canonical==old.canonical{return true}
        if source==old.source{return sourceId==old.sourceId}
        let km=CLLocation(latitude:lat,longitude:lon).distance(from:CLLocation(latitude:old.lat,longitude:old.lon))/1000
        return abs(occurredAt.timeIntervalSince(old.occurredAt))<=45 && km<=35 && abs(magnitude-old.magnitude)<=0.7
    }
}
enum RiverEmergencyPolicy {
    enum Stage:String,Codable {case normal,watch,warning,danger,unknown}
    enum Action {case none,alarm,allClear}
    struct State:Codable {
        var active=false
        var observedAt=Date.distantPast
        var lastAlarmLevel:Double?
        var lastStage:Stage = .unknown
    }
    // Source port only. Do not dispatch until authenticated feed, exact river
    // geometry matching, durable state and device notification tests are connected.
    static let maxAlarmSeconds:TimeInterval=30
    static func evaluate(_ old:State,stage:Stage,verified:Bool,withinRiverRadius:Bool,observedAt:Date,now:Date,level:Double,warning:Double?,danger:Double?)->(State,Action) {
        guard verified,stage != .unknown,level.isFinite,level>=0,observedAt>old.observedAt,observedAt.timeIntervalSince(now)<=300,now.timeIntervalSince(observedAt)<=600 else{return(old,.none)}
        if let w=warning,let d=danger,w.isFinite,d.isFinite,d<=w{return(old,.none)}
        if stage == .danger {
            guard withinRiverRadius else{return(old,.none)}
            let rise=old.lastAlarmLevel.map{level-$0>=0.20-1e-9} ?? false
            let alarm = !old.active || rise || old.lastStage == .warning || old.lastStage == .watch
            return (State(active:true,observedAt:observedAt,lastAlarmLevel:alarm ? level:old.lastAlarmLevel,lastStage:.danger),alarm ? .alarm:.none)
        }
        if stage == .normal && old.active {
            guard !(warning.map{$0>0 && level >= $0} ?? false),!(danger.map{$0>0 && level >= $0} ?? false) else{return(old,.none)}
            return (State(active:false,observedAt:observedAt,lastAlarmLevel:nil,lastStage:.normal),.allClear)
        }
        return (State(active:old.active,observedAt:observedAt,lastAlarmLevel:old.lastAlarmLevel,lastStage:stage),.none)
    }
}
