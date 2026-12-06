import SwiftUI
import Speech
import AVFoundation

@MainActor final class SathiVoice:ObservableObject {
    @Published var listening=false
    @Published var error=false
    private let engine=AVAudioEngine()
    private let speaker=AVSpeechSynthesizer()
    private var request:SFSpeechAudioBufferRecognitionRequest?
    private var task:SFSpeechRecognitionTask?
    private var installed=false
    private var generation=0
    func stop(){
        generation+=1
        engine.stop()
        if installed{engine.inputNode.removeTap(onBus:0);installed=false}
        request?.endAudio();task?.cancel();task=nil;request=nil;listening=false
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
    func start(english:Bool,result:@escaping (String)->Void){
        stop();error=false
        let token=generation
        SFSpeechRecognizer.requestAuthorization{status in
            Task { @MainActor in
                guard self.generation==token else{return}
                guard status == .authorized else{self.error=true;return}
                AVAudioSession.sharedInstance().requestRecordPermission{allowed in
                    Task { @MainActor in
                        guard self.generation==token else{return}
                        guard allowed else{self.error=true;return}
                        self.record(english:english,result:result)
                    }
                }
            }
        }
    }
    private func record(english:Bool,result:@escaping (String)->Void){
        guard let recognizer=SFSpeechRecognizer(locale:Locale(identifier:english ? "en-GB":"ne-NP")),recognizer.isAvailable else{error=true;return}
        let token=generation
        do {
            speaker.stopSpeaking(at:.immediate)
            try AVAudioSession.sharedInstance().setCategory(.record,mode:.measurement,options:[])
            try AVAudioSession.sharedInstance().setActive(true)
            let r=SFSpeechAudioBufferRecognitionRequest();r.shouldReportPartialResults=true;request=r
            let input=engine.inputNode,format=input.outputFormat(forBus:0)
            guard format.sampleRate>0,format.channelCount>0 else{throw URLError(.cannotDecodeContentData)}
            input.installTap(onBus:0,bufferSize:1024,format:format){buffer,_ in r.append(buffer)}
            installed=true
            engine.prepare();try engine.start();listening=true
            task=recognizer.recognitionTask(with:r){answer,err in
                Task { @MainActor in
                    guard self.generation==token else{return}
                    if let a=answer,a.isFinal {
                        let text=a.bestTranscription.formattedString
                        self.stop();if !text.isEmpty{result(text)}
                    } else if err != nil {self.stop();self.error=true}
                }
            }
        }catch{stop();error=true}
    }
    func speak(_ text:String,english:Bool){
        let lang=english ? "en-GB":"ne-NP"
        guard let voice=AVSpeechSynthesisVoice(language:lang) else{error=true;return}
        speaker.stopSpeaking(at:.immediate)
        try? AVAudioSession.sharedInstance().setCategory(.playback,mode:.spokenAudio,options:.duckOthers)
        let u=AVSpeechUtterance(string:text);u.voice=voice;u.rate=0.48;speaker.speak(u)
    }
    func close(){stop();speaker.stopSpeaking(at:.immediate)}
}
struct SathiView:View {
    @EnvironmentObject var model:Model
    @Environment(\.dismiss) private var dismiss
    @StateObject private var voice=SathiVoice()
    let english:Bool
    @State private var question=""
    @State private var messages:[Message]=[]
    @State private var subject=""
    @State private var offset=0
    struct Message:Identifiable {let id=UUID();let question:String;let answer:String}
    private func t(_ n:String,_ e:String)->String{english ? e:n}
    private func has(_ q:String,_ terms:[String])->Bool{terms.contains{q.contains($0)}}
    private func answer(_ text:String)->String{
        let q=text.lowercased()
        let safety=has(q,["बाढीमा","बाढीबाट","flood safety","badhi ma","badhima","kasari bachne"])
        let weather=has(q,["weather","mausam","मौसम","rain","वर्षा","temperature","तापक्रम"])
        let river=has(q,["river","khola","नदी","खोला","gauge","station","स्टेशन","water level"])
        let news=has(q,["news","समाचार","khabar","खबर"])
        let govt=has(q,["government","notice","सरकारी","सूचना","warning","चेतावनी"])
        let categories:[(String,[String])]=[("gita",["gita","geeta","गीता","कृष्ण","karma","कर्म"]),("science",["science","विज्ञान","जलचक्र"]),("life",["life","जीवन","study","पढाइ"]),("general",["gyan","ज्ञान","general knowledge"]),("books",["book","पुस्तक"]),("digital",["password","पासवर्ड","phishing"])]
        if safety || categories.contains(where:{has(q,$0.1)}){
            let category=safety ? "flood":categories.first(where:{has(q,$0.1)})!.0
            let rows=KnowledgeLesson.all.filter{$0.category==category}
            if !rows.isEmpty {let e=rows[offset%rows.count];return (english ? e.enTitle+"\n"+e.enBody:e.neTitle+"\n"+e.neBody)+"\n"+e.source}
        }
        if weather && !river {
            // Never answer an arbitrary named location with phone GPS weather.
            guard has(q,["my weather","local weather","मेरो मौसम","gps weather","mero mausam"]),let w=model.weather,let temp=w.temperature_2m,let at=w.time,abs(Date().timeIntervalSince1970-Double(at))<=2700 else{return t("सोधिएको स्थानको पुष्टि भएको पूर्वानुमान उपलब्ध छैन। स्थानीय GPS मौसम छुट्टै हेर्नुहोस्।","A verified forecast for the requested place is unavailable. Phone GPS weather is separate.")}
            return t("स्थानीय GPS मौसम: ","Phone GPS weather: ")+String(format:"%.1f°C",temp)+" · Open-Meteo"
        }
        if news {
            let fresh=model.news.filter{Date().timeIntervalSince($0.published)<=1800}
            return fresh.isEmpty ? t("ताजा समाचार उपलब्ध छैन।","No recent source-linked stories loaded.") : fresh.prefix(4).map{$0.title+" ("+$0.source+")"}.joined(separator:"\n")
        }
        if govt && !river {
            let rows=model.government.filter{$0.isActive()}
            return rows.isEmpty ? t("पुष्टि भएको सक्रिय सूचना भेटिएन। यो खतरा नभएको प्रमाण होइन।","No active verified bulletin loaded. This is not an all-clear.") : rows.prefix(3).map{$0.agency+" · "+((english ? $0.titleEn:$0.titleNe) ?? "")}.joined(separator:"\n")
        }
        if river {
            let rows=model.gauges.filter{g in
                let district=(g.district ?? "").lowercased()
                let words=g.name.lowercased().components(separatedBy:CharacterSet.alphanumerics.inverted).filter{$0.count>=5 && !["river","khola","station","bridge","highway"].contains($0)}
                return (district.count>3 && q.contains(district)) || words.contains{q.contains($0)}
            }
            if rows.isEmpty{return t("नदीको नाम वा जिल्ला लेख्नुहोस्। कुल स्टेशन: ","Name a river or district. Loaded stations: ")+String(model.gauges.count)}
            return rows.prefix(5).map{g in
                let level=model.isFresh(g) ? g.level.map{String(format:"%.2f m",$0)} ?? "—":t("ताजा मापन छैन","No fresh reading")
                return g.name+" · "+level+" · "+(g.observed ?? "—")
            }.joined(separator:"\n")+t("\nआधिकारिक मापनको समय जाँच्नुहोस्।","\nCheck the official observation timestamp.")
        }
        return t("नदी, स्थानीय मौसम, सरकारी सूचना, समाचार वा ज्ञानको विषय सोध्नुहोस्।","Ask about a named river, local GPS weather, government notices, news or a knowledge topic.")
    }
    private func send(_ input:String,spoken:Bool=false){
        let q=input.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !q.isEmpty else{return}
        if !subject.isEmpty,q.count<50,has(q.lowercased(),["more","next","another","अझ","अरू","अर्को","aru"]){offset+=1}
        else {offset=q==subject ? offset+1:0;subject=q}
        let reply=answer(subject);messages.append(Message(question:q,answer:reply))
        if messages.count>40{messages.removeFirst(messages.count-40)}
        question=""
        if spoken{voice.speak(reply,english:english)}
    }
    var body:some View {
        VStack(spacing:12) {
            HStack{Text("FloodSafe Sathi AI").font(.title3.bold());Spacer();Button(t("बन्द","Close")){dismiss()}}
            ScrollViewReader{proxy in
                ScrollView{
                    VStack(alignment:.leading,spacing:12){
                        Text(t("नदी, मौसम र जीवनोपयोगी ज्ञान सोध्नुहोस्।","Ask about rivers, weather and practical knowledge.")).font(.caption)
                        ForEach(messages){m in
                            VStack(alignment:.leading,spacing:8){Text(m.question).bold();Text(m.answer).textSelection(.enabled)}.padding(12).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:13)).id(m.id)
                        }
                    }
                }.onChange(of:messages.count){_ in if let last=messages.last{proxy.scrollTo(last.id,anchor:.bottom)}}
            }
            HStack{ForEach([t("गीता ज्ञान","Gita lesson"),t("बाढीमा के गर्ने","Flood safety"),t("नदीको अवस्था","River status")],id:\.self){q in Button(q){send(q)}.font(.caption).buttonStyle(.bordered)}}
            TextField(t("प्रश्न लेख्नुहोस्","Type a question"),text:$question).textFieldStyle(.roundedBorder).submitLabel(.send).onSubmit{send(question)}
            HStack{
                Button(t("पठाउनुहोस्","Send")){send(question)}.buttonStyle(.borderedProminent)
                Button(voice.listening ? t("रोक्नुहोस्","Stop"):t("बोल्नुहोस्","Voice")){if voice.listening{voice.stop()}else{voice.start(english:english){send($0,spoken:true)}}}.buttonStyle(.bordered)
            }
            if voice.error{Text(t("आवाज सुविधा उपलब्ध छैन वा अनुमति दिइएको छैन।","Voice unavailable or permission not granted.")).font(.caption)}
        }.padding(16).background(Color(red:245/255,green:242/255,blue:233/255)).onDisappear{voice.close()}
    }
}
