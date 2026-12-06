import SwiftUI

// Lightweight home preview, matching the Android home/interactive-map split.
// Geometry is for display only; not an authoritative geofence.
struct NepalStationPreview: View {
    struct Marker: Identifiable {
        let id: String
        let lat: Double
        let lon: Double
        let color: Color
        let fresh: Bool
    }
    let markers: [Marker]
    private static let rings: [[[Double]]] = {
        guard let url = Bundle.main.url(forResource: "NepalDistrictRings", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let rings = try? JSONDecoder().decode([[[Double]]].self, from: data) else { return [] }
        return rings
    }()
    var body: some View {
        Canvas { context, size in
            let west = 79.8, east = 88.5, south = 26.1, north = 30.8
            let padding = 10.0
            let scale = min((size.width - 2*padding)/(east-west), (size.height-2*padding)/(north-south))
            let dx = (size.width-(east-west)*scale)/2
            let dy = (size.height-(north-south)*scale)/2
            func point(_ lon: Double, _ lat: Double) -> CGPoint {
                CGPoint(x: dx+(lon-west)*scale, y: dy+(north-lat)*scale)
            }
            for ring in Self.rings {
                var path = Path()
                for (index, p) in ring.enumerated() where p.count >= 2 {
                    let v=point(p[0],p[1])
                    if index==0 { path.move(to:v) } else { path.addLine(to:v) }
                }
                path.closeSubpath()
                context.fill(path,with:.color(Color(red:0.18,green:0.37,blue:0.31)))
                context.stroke(path,with:.color(.white.opacity(0.7)),lineWidth:0.6)
            }
            for m in markers {
                let p=point(m.lon,m.lat)
                let radius:CGFloat=m.fresh ? 3.2 : 2.4
                let dot=Path(ellipseIn:CGRect(x:p.x-radius,y:p.y-radius,width:2*radius,height:2*radius))
                context.fill(dot,with:.color(m.fresh ? m.color : .gray))
                context.stroke(dot,with:.color(m.color),lineWidth:0.9)
            }
        }.background(Color(red:0.07,green:0.22,blue:0.24))
         .clipShape(RoundedRectangle(cornerRadius:12))
         .accessibilityLabel("Nepal river station overview")
    }
}
