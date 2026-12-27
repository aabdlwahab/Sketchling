// Reads a script with a Mac system voice and notes when every word starts.
// Used by record.py. Usage: swift record.swift "text" folder
import AVFoundation
let script = CommandLine.arguments[1], folder = URL(fileURLWithPath:CommandLine.arguments[2])
let engine = AVSpeechSynthesizer(), utterance = AVSpeechUtterance(string:script)
utterance.voice = AVSpeechSynthesisVoice(identifier:"com.apple.voice.compact.en-US.Samantha") ?? AVSpeechSynthesisVoice(language:"en-US")
utterance.rate = 0.49
var file:AVAudioFile?, samples = 0, rate = 22050.0, done = false, words:[[Any]] = []
engine.write(utterance,toBufferCallback:{buffer in
    guard let b = buffer as? AVAudioPCMBuffer else {return}
    if b.frameLength == 0 {done = true;return}
    if file == nil {
        rate = b.format.sampleRate
        file = try! AVAudioFile(forWriting:folder.appendingPathComponent("speech.caf"),settings:b.format.settings,commonFormat:b.format.commonFormat,interleaved:b.format.isInterleaved)
    }
    try! file?.write(from:b)
    samples += Int(b.frameLength)
},toMarkerCallback:{markers in
    for m in markers where m.mark == .word && NSMaxRange(m.textRange) <= script.utf16.count {
        words.append([m.byteSampleOffset,m.textRange.location,m.textRange.length,(script as NSString).substring(with:m.textRange)])
    }
})
let limit = Date().addingTimeInterval(60)
while !done && Date() < limit {RunLoop.main.run(until:Date().addingTimeInterval(0.1))}
file = nil
guard done else {fatalError("The voice did not finish.")}
try JSONSerialization.data(withJSONObject:["words":words,"samples":samples,"rate":rate]).write(to:folder.appendingPathComponent("words.json"))
