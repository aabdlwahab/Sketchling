// Reads a script with a Mac system voice and notes when every word starts.
// Used by record.py. Usage: swift record.swift folder "first step" "second step"…
// Every step is spoken on its own, because the voice starts counting again
// somewhere inside a long text and its later words then get the wrong time.
import AVFoundation
let folder = URL(fileURLWithPath:CommandLine.arguments[1]), steps = CommandLine.arguments.dropFirst(2)
let voice = AVSpeechSynthesisVoice(identifier:"com.apple.voice.compact.en-US.Samantha") ?? AVSpeechSynthesisVoice(language:"en-US")
var file:AVAudioFile?, samples = 0, rate = 22050.0, words:[[Any]] = [], before = 0
func wait(_ seconds:Double,until ready:()->Bool) {
    let limit = Date().addingTimeInterval(seconds)
    while !ready() && Date() < limit {RunLoop.main.run(until:Date().addingTimeInterval(0.05))}
}
for (number,step) in steps.enumerated() {
    let engine = AVSpeechSynthesizer(), utterance = AVSpeechUtterance(string:step)
    utterance.voice = voice
    utterance.rate = 0.49
    var done = false, heard = 0
    let base = samples, length = step.utf16.count
    engine.write(utterance,toBufferCallback:{buffer in
        guard let b = buffer as? AVAudioPCMBuffer, !done else {return}
        if b.frameLength == 0 {done = true;return}
        if file == nil {
            rate = b.format.sampleRate
            file = try! AVAudioFile(forWriting:folder.appendingPathComponent("speech.caf"),settings:b.format.settings,commonFormat:b.format.commonFormat,interleaved:b.format.isInterleaved)
        }
        try! file?.write(from:b)
        samples += Int(b.frameLength)
    },toMarkerCallback:{markers in
        for m in markers where m.mark == .word && NSMaxRange(m.textRange) <= length {
            // Offsets are bytes of 32-bit samples.
            words.append([base + Int(m.byteSampleOffset) / 4,before + m.textRange.location,m.textRange.length,(step as NSString).substring(with:m.textRange)])
            heard = max(heard,NSMaxRange(m.textRange))
        }
    })
    // The words of the last sentence may arrive after its sound.
    wait(60) {done}
    guard done, let file else {fatalError("The voice did not finish step \(number + 1).")}
    wait(5) {heard >= length - 2}
    // A short breath between two steps.
    if number < steps.count - 1 {
        let quiet = AVAudioPCMBuffer(pcmFormat:file.processingFormat,frameCapacity:AVAudioFrameCount(rate * 0.35))!
        quiet.frameLength = quiet.frameCapacity
        try! file.write(from:quiet)
        samples += Int(quiet.frameLength)
    }
    before += length + 1
}
file = nil
try JSONSerialization.data(withJSONObject:["words":words,"samples":samples,"rate":rate]).write(to:folder.appendingPathComponent("words.json"))
