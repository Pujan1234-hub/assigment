import SwiftUI
import MapKit

struct RiverMapRecord:Decodable {
    let id:String
    let name:String
    let nameNe:String
    let pts:[[Double]]
    static let all:[RiverMapRecord] = {
        (0..<12).flatMap { i -> [RiverMapRecord] in
            guard let u=Bundle.main.url(forResource:"RiverOverview-"+String(i),withExtension:"json"),
                  let data=try? Data(contentsOf:u),let rows=try? JSONDecoder().decode([RiverMapRecord].self,from:data) else{return []}
            return rows
        }
    }()
}
final class RiverGaugeAnnotation:NSObject,MKAnnotation {
    let id:String
    @objc dynamic var coordinate:CLLocationCoordinate2D
    var title:String?
    var status:String
    var fresh:Bool
    init(g:Gauge,status:String,fresh:Bool){id=g.id;coordinate=g.coordinate;title=g.name;self.status=status;self.fresh=fresh}
}
struct NativeRiverMap:UIViewRepresentable {
    struct Item {let gauge:Gauge;let status:String;let fresh:Bool}
    let items:[Item]
    let satellite:Bool
    let terrain:Bool
    let glow:Bool
    let resetToken:Int
    let userLocation:CLLocation?
    let selected:(String)->Void
    func makeCoordinator()->Coordinator{Coordinator(parent:self)}
    func makeUIView(context:Context)->MKMapView {
        let map=MKMapView()
        map.delegate=context.coordinator
        map.showsCompass=true;map.showsScale=true
        map.isPitchEnabled=true;map.isRotateEnabled=true
        map.pointOfInterestFilter = .excludingAll
        map.setRegion(MKCoordinateRegion(center:.init(latitude:28.35,longitude:84.1),span:.init(latitudeDelta:5.4,longitudeDelta:10.1)),animated:false)
        context.coordinator.apply(map)
        return map
    }
    func updateUIView(_ map:MKMapView,context:Context){context.coordinator.parent=self;context.coordinator.apply(map)}
    static func dismantleUIView(_ uiView:MKMapView,coordinator:Coordinator){coordinator.stopGlow();uiView.delegate=nil}
    final class Coordinator:NSObject,MKMapViewDelegate {
        var parent:NativeRiverMap
        var annotations:[String:RiverGaugeAnnotation]=[:]
        var signature=""
        var reset:Int?
        var lastSatellite:Bool?
        var lastTerrain:Bool?
        var lastGlow:Bool?
        var gpsPin:MKPointAnnotation?
        private var glowTimer:Timer?
        private var moving=false
        private var phase:CGFloat=0
        func stopGlow(){glowTimer?.invalidate();glowTimer=nil}
        private func startGlow(_ map:MKMapView){
            stopGlow();guard parent.glow else{return}
            glowTimer=Timer.scheduledTimer(withTimeInterval:1,repeats:true){[weak self,weak map] _ in
                guard let self=self,let map=map,!self.moving,let h=self.halo,let renderer=map.renderer(for:h) as? MKMultiPolylineRenderer else{return}
                self.phase=(self.phase+1).truncatingRemainder(dividingBy:12)
                renderer.lineDashPhase=self.phase;renderer.setNeedsDisplay()
            }
        }
        func mapView(_ mapView:MKMapView,regionWillChangeAnimated animated:Bool){moving=true}
        func mapView(_ mapView:MKMapView,regionDidChangeAnimated animated:Bool){moving=false}
        var main:MKMultiPolyline?
        var halo:MKMultiPolyline?
        init(parent:NativeRiverMap){self.parent=parent}
        private func color(_ status:String)->UIColor{
            switch status{case "normal":return .systemCyan;case "watch":return .systemYellow;case "warning":return .systemOrange;case "danger":return .systemRed;default:return .systemGray}
        }
        private func installWaterways(_ map:MKMapView){
            if let m=main {map.removeOverlay(m)}
            if let h=halo {map.removeOverlay(h)}
            let polylines=RiverMapRecord.all.compactMap { way -> MKPolyline? in
                let coords=way.pts.filter{$0.count>=2 && $0[0].isFinite && $0[1].isFinite}.map{CLLocationCoordinate2D(latitude:$0[1],longitude:$0[0])}
                guard coords.count>=2 else{return nil}
                return MKPolyline(coordinates:coords,count:coords.count)
            }
            if parent.glow {let h=MKMultiPolyline(polylines);halo=h;map.addOverlay(h,level:.aboveRoads)}
            else {halo=nil}
            let m=MKMultiPolyline(polylines);main=m;map.addOverlay(m,level:.aboveRoads)
        }
        func apply(_ map:MKMapView){
            if lastSatellite != parent.satellite || lastTerrain != parent.terrain {
                map.mapType=parent.satellite ? (parent.terrain ? .hybridFlyover:.hybrid) : .standard
                var camera=map.camera
                camera.pitch=parent.terrain ? 45:0
                map.setCamera(camera,animated:false)
                lastSatellite=parent.satellite;lastTerrain=parent.terrain
            }
            if lastGlow != parent.glow {lastGlow=parent.glow;installWaterways(map);startGlow(map)}
            if reset != parent.resetToken {
                reset=parent.resetToken
                map.setRegion(MKCoordinateRegion(center:.init(latitude:28.35,longitude:84.1),span:.init(latitudeDelta:5.4,longitudeDelta:10.1)),animated:false)
            }
            if let loc=parent.userLocation,loc.horizontalAccuracy>=0,abs(loc.timestamp.timeIntervalSinceNow)<=120,NepalSafetyBoundary.contains(lat:loc.coordinate.latitude,lon:loc.coordinate.longitude){
                if let pin=gpsPin{pin.coordinate=loc.coordinate}
                else {let pin=MKPointAnnotation();pin.title="GPS";pin.coordinate=loc.coordinate;gpsPin=pin;map.addAnnotation(pin)}
            }else if let pin=gpsPin{map.removeAnnotation(pin);gpsPin=nil}
            let sig=parent.items.map { i in i.gauge.id+"|"+String(i.gauge.lat)+"|"+String(i.gauge.lon)+"|"+i.status+"|"+String(i.fresh) }.sorted().joined(separator:";")
            guard sig != signature else{return};signature=sig
            let ids=Set(parent.items.map{$0.gauge.id})
            for id in Array(annotations.keys) where !ids.contains(id){if let a=annotations.removeValue(forKey:id){map.removeAnnotation(a)}}
            for i in parent.items {
                if let a=annotations[i.gauge.id]{
                    if a.coordinate.latitude != i.gauge.lat || a.coordinate.longitude != i.gauge.lon {a.coordinate=i.gauge.coordinate}
                    a.status=i.status;a.fresh=i.fresh
                    if let v=map.view(for:a){style(v,a)}
                }else{
                    let a=RiverGaugeAnnotation(g:i.gauge,status:i.status,fresh:i.fresh);annotations[a.id]=a;map.addAnnotation(a)
                }
            }
        }
        private func style(_ v:MKAnnotationView,_ a:RiverGaugeAnnotation){
            v.bounds=CGRect(x:0,y:0,width:16,height:16)
            v.layer.cornerRadius=8;v.layer.borderWidth=2.5
            v.layer.borderColor=color(a.status).cgColor
            v.backgroundColor=a.fresh ? color(a.status):UIColor.systemGray
            v.canShowCallout=false;v.accessibilityLabel=a.title
        }
        func mapView(_ mapView:MKMapView,viewFor annotation:MKAnnotation)->MKAnnotationView?{
            if let pin=gpsPin,annotation === pin {let v=MKMarkerAnnotationView(annotation:pin,reuseIdentifier:"gps");v.markerTintColor = .systemBlue;v.glyphImage=UIImage(systemName:"location.fill");return v}
            guard let a=annotation as? RiverGaugeAnnotation else{return nil}
            let v=mapView.dequeueReusableAnnotationView(withIdentifier:"gauge") ?? MKAnnotationView(annotation:a,reuseIdentifier:"gauge")
            v.annotation=a;style(v,a);return v
        }
        func mapView(_ mapView:MKMapView,didSelect view:MKAnnotationView){
            guard let a=view.annotation as? RiverGaugeAnnotation else{return}
            mapView.deselectAnnotation(a,animated:false);parent.selected(a.id)
        }
        func mapView(_ mapView:MKMapView,rendererFor overlay:MKOverlay)->MKOverlayRenderer {
            guard let p=overlay as? MKMultiPolyline else{return MKOverlayRenderer(overlay:overlay)}
            let r=MKMultiPolylineRenderer(multiPolyline:p)
            if p===halo{r.strokeColor=UIColor.systemCyan.withAlphaComponent(0.23);r.lineWidth=5;r.lineDashPattern=[3,9];r.lineDashPhase=phase}
            else{r.strokeColor=UIColor(red:0.13,green:0.67,blue:1,alpha:0.9);r.lineWidth=1.4}
            r.lineCap = .round;r.lineJoin = .round
            return r
        }
    }
}
