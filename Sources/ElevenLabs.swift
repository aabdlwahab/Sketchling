import Foundation
import Security

/// Narration by ElevenLabs, for English lessons. The key lives in the Mac's
/// Keychain and never goes back to the page.
enum ElevenLabs {
    private static let service = "app.sketchling.elevenlabs"
    private static let lock = NSLock()
    private static var known:String?
    /// Voices from ElevenLabs' list of replacements for its old default voices.
    private static let american = "OZ0L6eISlOejga3XjDFt", british = "6WwXjDDEMyNmFG95zycZ"
    private static var server:String {
        return ProcessInfo.processInfo.arguments.contains("--test-window") ? ProcessInfo.processInfo.environment["SKETCHLING_TEST_ELEVEN"] ?? "https://api.elevenlabs.io" : "https://api.elevenlabs.io"
    }
    private static func query() -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:"api-key"]
    }
    private static func key() -> String? {
        lock.withLock {
            if let known {return known}
            // Tests read a throwaway file and never touch the Keychain.
            if ProcessInfo.processInfo.arguments.contains("--test-window") {
                guard let path = ProcessInfo.processInfo.environment["SKETCHLING_TEST_ELEVEN_KEY"], let text = try? String(contentsOfFile:path,encoding:.utf8) else {return nil}
                known = text.trimmingCharacters(in:.whitespacesAndNewlines)
                return known
            }
            var search = query(), item:CFTypeRef?
            search[kSecReturnData as String] = true
            guard SecItemCopyMatching(search as CFDictionary,&item) == errSecSuccess, let data = item as? Data else {return nil}
            known = String(decoding:data,as:UTF8.self)
            return known
        }
    }
    /// Whether a key is saved, without reading it: reading can make macOS ask for permission.
    static func status() -> Object {
        let testing = ProcessInfo.processInfo.arguments.contains("--test-window")
        let saved = testing ? key() != nil : lock.withLock {known != nil} || SecItemCopyMatching(query() as CFDictionary,nil) == errSecSuccess
        return ["ready":saved,"chosen":!testing && UserDefaults.standard.bool(forKey:"elevenChosen"),"voice":UserDefaults.standard.string(forKey:"elevenVoice") ?? ""]
    }
    static func remove() {
        lock.withLock {known = nil}
        SecItemDelete(query() as CFDictionary)
    }
    /// Tries the key on one short sentence and keeps it only if that works.
    static func save(_ input:Object) throws -> Object {
        let typed = (input["key"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        let voice = (input["voice"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        guard voice.range(of:"^[A-Za-z0-9]{0,40}$",options:.regularExpression) != nil else {throw Problem("A voice ID has only letters and numbers.")}
        guard let secret = typed.isEmpty ? key() : typed else {throw Problem("Paste your ElevenLabs API key.")}
        let sample = try speak("Hi, I'm Inky. Let's learn something.",british:input["british"] as? Bool ?? false,voice:voice,key:secret)
        if !typed.isEmpty {
            SecItemDelete(query() as CFDictionary)
            var item = query()
            item[kSecValueData as String] = Data(typed.utf8)
            item[kSecAttrLabel as String] = "Sketchling · ElevenLabs"
            let status = SecItemAdd(item as CFDictionary,nil)
            guard status == errSecSuccess else {throw Problem("The Keychain did not save the key (\(status)).")}
            lock.withLock {known = typed}
        }
        UserDefaults.standard.set(voice,forKey:"elevenVoice")
        return sample
    }
    static func speak(_ input:Object) throws -> Object {
        guard let text = input["text"] as? String, !text.isEmpty else {throw Problem("Nothing to read.")}
        guard let key = key() else {throw Problem("Add your ElevenLabs API key first.")}
        return try speak(text,british:input["british"] as? Bool ?? false,voice:UserDefaults.standard.string(forKey:"elevenVoice") ?? "",key:key)
    }
    /// The recording, and the second at which every word starts.
    private static func speak(_ text:String, british:Bool, voice:String, key:String) throws -> Object {
        let id = voice.isEmpty ? (british ? Self.british : american) : voice
        guard let url = URL(string:"\(server)/v1/text-to-speech/\(id)/with-timestamps?output_format=mp3_44100_128") else {throw Problem("That voice ID is not valid.")}
        // This model rejects previous_text and next_text, so every request stands alone.
        let body:Object = ["text":String(text.prefix(5000)),"model_id":"eleven_v3_conversational"]
        var request = URLRequest(url:url,timeoutInterval:90)
        request.httpMethod = "POST"
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.setValue(key,forHTTPHeaderField:"xi-api-key")
        request.httpBody = try json(body)
        let done = DispatchSemaphore(value:0)
        var data:Data?, response:URLResponse?, failure:Error?
        URLSession.shared.dataTask(with:request) {data = $0; response = $1; failure = $2; done.signal()}.resume()
        done.wait()
        if failure != nil {throw Problem("ElevenLabs can't be reached. Check your internet connection.")}
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let reply = (try? object(data ?? Data())) ?? [:]
        guard status == 200, let audio = reply["audio_base64"] as? String else {
            let detail = (reply["detail"] as? Object)?["message"] as? String ?? reply["detail"] as? String
            if status == 401, detail == nil {throw Problem("ElevenLabs did not accept the key.")}
            throw Problem("ElevenLabs: \(detail ?? "error \(status)")")
        }
        let timing = reply["alignment"] as? Object
        let letters = timing?["characters"] as? [String] ?? []
        let times = (timing?["character_start_times_seconds"] as? [NSNumber] ?? []).map(\.doubleValue)
        var starts:[Double] = [], inWord = false
        for (letter,time) in zip(letters,times) {
            let space = letter.allSatisfy(\.isWhitespace)
            if !space && !inWord {starts.append(time)}
            inWord = !space
        }
        return ["audio":audio,"starts":starts]
    }
}
