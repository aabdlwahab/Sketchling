import Foundation

/// Narration in a cloned voice, for English lessons. The voices and the program
/// that speaks them are on this Mac, in ~/.local/share/phonon.
enum LocalVoice {
    private static let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".local/share/phonon")
    private static let server = "http://127.0.0.1:8880"
    private static let starting = NSLock()
    /// The voices that can narrate, and the one picked last. Works while the program is off.
    static func status(testing:Bool) -> Object {
        var voices:[String] = []
        if FileManager.default.isExecutableFile(atPath:home.appendingPathComponent("start").path) {
            let files = (try? FileManager.default.contentsOfDirectory(at:home.appendingPathComponent("voices"),includingPropertiesForKeys:nil)) ?? []
            voices = files.filter {$0.pathExtension == "json"}.map {$0.deletingPathExtension().lastPathComponent}.sorted()
        }
        return ["voices":voices,"chosen":testing ? "" : UserDefaults.standard.string(forKey:"localVoice") ?? ""]
    }
    /// Gets the program ready, so the first sentence comes sooner.
    static func warm() throws {
        try start()
        _ = try? call("/warm",[:],wait:10)
    }
    /// The recording, and the second at which every word starts.
    static func speak(_ input:Object) throws -> Object {
        guard let text = input["text"] as? String, !text.isEmpty, let voice = input["voice"] as? String else {throw Problem("Nothing to read.")}
        try start()
        let (status,reply) = try call("/narrate",["input":String(text.prefix(4000)),"voice":voice],wait:180)
        guard status == 200, let audio = reply["audio"] as? String, let mime = reply["mime"] as? String, let starts = reply["starts"] as? [NSNumber] else {
            throw Problem("\(voice)’s voice: \((reply["error"] as? Object)?["message"] as? String ?? "error \(status)")")
        }
        return ["audio":audio,"mime":mime,"starts":starts]
    }
    /// Starts the voice program if it isn't running.
    private static func start() throws {
        try starting.withLock {
            if (try? call("/health",nil,wait:3))?.0 == 200 {return}
            let run = Process()
            run.executableURL = home.appendingPathComponent("start")
            run.arguments = ["--quiet"]
            run.standardInput = FileHandle.nullDevice
            run.standardOutput = FileHandle.nullDevice
            run.standardError = FileHandle.nullDevice
            do {try run.run()} catch {throw Problem("The voice program on this Mac is missing.")}
            run.waitUntilExit()
            guard run.terminationStatus == 0 else {throw Problem("The voice program on this Mac didn't start.")}
        }
    }
    private static func call(_ path:String, _ body:Object?, wait:Double) throws -> (Int,Object) {
        var request = URLRequest(url:URL(string:server+path)!,timeoutInterval:wait)
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody = try json(body)
        }
        let done = DispatchSemaphore(value:0)
        var data:Data?, response:URLResponse?, failure:Error?
        URLSession.shared.dataTask(with:request) {data = $0; response = $1; failure = $2; done.signal()}.resume()
        done.wait()
        if failure != nil {throw Problem("The voice program on this Mac stopped answering. Press ▶ to try again.")}
        return ((response as? HTTPURLResponse)?.statusCode ?? 0,(try? object(data ?? Data())) ?? [:])
    }
}
