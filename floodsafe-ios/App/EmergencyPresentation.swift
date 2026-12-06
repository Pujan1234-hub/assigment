import SwiftUI
import Foundation
import AVFoundation
import UserNotifications

// iOS playback is foreground-only until signed APNs and background capability
// integration is tested. Stopping the sound never changes the river incident.
@MainActor final class EmergencyPresentation:ObservableObject {
    struct Incident:Codable,Identifiable {
        let id:String
        let name:String
        let level:Double
        let observedAt:Date
    }
    @Published private(set) var incidents:[Incident]=[]
    @Published private(set) var sounding=false
    private var player:AVAudioPlayer?
    private var timeout:Task<Void,Never>?
    private let storage="floodsafe.ios.verified.active.v1"
    init(){
        if let data=UserDefaults.standard.data(forKey:storage),let rows=try? JSONDecoder().decode([Incident].self,from:data){incidents=rows}
    }
    private func save()->Bool {
        guard let data=try? JSONEncoder().encode(incidents) else{return false}
        UserDefaults.standard.set(data,forKey:storage);return true
    }
    // Call only after the authenticated official feed and RiverEmergencyPolicy
    // decide on the canonical station. No demo or unverified payload may call this.
    func applyVerified(_ decision:RiverEmergencyPolicy.Action,incident:Incident,active:Bool){
        let before=incidents
        if active {
            incidents.removeAll{$0.id==incident.id};incidents.append(incident)
        }else if decision == .allClear {incidents.removeAll{$0.id==incident.id}}
        guard save() else{incidents=before;return}
        if decision == .alarm && active {playForegroundAlarm()}
        if decision == .allClear && incidents.isEmpty{stopAlarm()}
    }
    func stopAlarm(){
        timeout?.cancel();timeout=nil
        player?.stop();player=nil;sounding=false
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
    private func alarmWAV()->Data{
        let rate=22050,count=rate*2
        var data=Data()
        func str(_ s:String){data.append(contentsOf:s.utf8)}
        func u32(_ n:UInt32){var v=n.littleEndian;withUnsafeBytes(of:&v){data.append(contentsOf:$0)}}
        func u16(_ n:UInt16){var v=n.littleEndian;withUnsafeBytes(of:&v){data.append(contentsOf:$0)}}
        str("RIFF");u32(UInt32(36+2*count));str("WAVE");str("fmt ");u32(16);u16(1);u16(1)
        u32(UInt32(rate));u32(UInt32(rate*2));u16(2);u16(16);str("data");u32(UInt32(count*2))
        for i in 0..<count {
            let t=Double(i)/Double(rate)
            let frequency=t<1 ? 740.0:960.0
            let edge=min(1,min(t,2-t)*35)
            let amp=sin(2*Double.pi*frequency*t)*0.45*edge
            u16(UInt16(bitPattern:Int16(amp*32767)))
        }
        return data
    }
    private func playForegroundAlarm(){
        stopAlarm()
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback,mode:.default)
            try AVAudioSession.sharedInstance().setActive(true)
            let p=try AVAudioPlayer(data:alarmWAV());p.numberOfLoops = -1
            guard p.play() else{stopAlarm();return}
            player=p;sounding=true
            timeout=Task { @MainActor in
                do{try await Task.sleep(nanoseconds:30_000_000_000)}catch{return}
                stopAlarm()
            }
        }catch{stopAlarm()}
    }
}
struct EmergencyBanner:View {
    @ObservedObject var safety:EmergencyPresentation
    let english:Bool
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    var body:some View{
        if !safety.incidents.isEmpty{
            VStack(alignment:.leading,spacing:8){
                Text(t("नदी खतरा · आधिकारिक पुष्टि पर्खँदै","River danger · awaiting official confirmation")).font(.headline)
                ForEach(safety.incidents){i in
                    Text(i.name+" · "+String(format:"%.2f m",i.level)).font(.subheadline.bold())
                    Text(i.observedAt,style:.date).font(.caption)
                }
                Button(t("अलार्म रोक्नुहोस्","Stop Alarm")){safety.stopAlarm()}.buttonStyle(.bordered)
            }.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(Color.red.opacity(0.10),in:RoundedRectangle(cornerRadius:14))
        }
    }
}
