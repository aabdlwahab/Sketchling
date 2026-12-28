import Foundation

/// Work the page can start and stop.
protocol Job: AnyObject {
    func cancel(_ reason:String)
    func finish()
}
extension Codex: Job {}

/// Qwen 4 on the user's own server, for English lessons. Every chapter is
/// forced into the shape of qwen-form.json, then checked by the lesson engine.
/// qwen.md and qwen-form.json are written by Tests/mistral/lesson.py.
final class Qwen: Job, @unchecked Sendable {
    static let name = "Qwen 4"
    /// The setting, then the address build.sh took from local.env, then this Mac.
    private static var server:String {
        UserDefaults.standard.string(forKey:"qwenServer") ?? Bundle.main.object(forInfoDictionaryKey:"SketchlingQwenServer") as? String ?? "http://127.0.0.1:28202/llm/chat/completions"
    }
    private let lock = NSLock()
    private var stopped:String?
    private var tasks:[URLSessionDataTask] = []
    private var stream:Task<Void,Never>?
    private let session:URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 240
        return URLSession(configuration:config)
    }()

    func cancel(_ reason:String = "Cancelled.") {
        lock.withLock {
            if stopped == nil {stopped = reason}
            tasks.forEach {$0.cancel()}
            stream?.cancel()
        }
    }
    func finish() { cancel(); session.invalidateAndCancel() }

    private func request(_ body:Data) throws -> URLRequest {
        guard let url = URL(string:Self.server) else {throw Problem("The Qwen 4 server address is not valid.")}
        var request = URLRequest(url:url)
        request.httpMethod = "POST"
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody = body
        return request
    }
    private static func check(_ response:URLResponse?, _ data:Data?) throws {
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status != 200 else {return}
        let text = String(decoding:data ?? Data(),as:UTF8.self)
        if text.contains("context length") || text.contains("maximum context") {throw Problem("This document is too long for Qwen 4. Choose a shorter section or a Codex model.")}
        throw Problem("The Qwen 4 server answered with an error (\(status)). Try again, or pick a Codex model.")
    }
    private func post(_ body:Data, seconds:Double? = nil) throws -> Object {
        var request = try request(body)
        if let seconds {request.timeoutInterval = seconds}
        let done = DispatchSemaphore(value:0)
        var data:Data?, response:URLResponse?, failure:Error?
        let call = session.dataTask(with:request) {data = $0; response = $1; failure = $2; done.signal()}
        try lock.withLock {
            if let stopped {throw Problem(stopped)}
            tasks = tasks.filter {$0.state == .running} + [call]
            call.resume()
        }
        done.wait()
        if let stopped = lock.withLock({stopped}) {throw Problem(stopped)}
        if let failure {throw failure}
        try Self.check(response,data)
        return try object(data ?? Data())
    }
    private static func body(_ messages:[Object], tokens:Int, temperature:Double) -> Object {
        ["model":"Qwen4-35B-A3B-NVFP4","messages":messages,"max_tokens":tokens,"temperature":temperature,"chat_template_kwargs":["enable_thinking":false]]
    }
    /// The words for the teacher, with the picture when there is one.
    private static func message(_ text:String,_ input:Object) -> Object {
        guard let image = input["image"] as? String, image.hasPrefix("data:image/jpeg;base64,") else {return ["role":"user","content":text]}
        return ["role":"user","content":[["type":"image_url","image_url":["url":image]],["type":"text","text":text]] as [Object]]
    }
    /// One reply. A dropped connection is retried once, but not an answer that took
    /// longer than `seconds`.
    private func ask(_ messages:[Object], form:String? = nil, schemaName:String = "show_steps", tokens:Int, temperature:Double = 0.4, seconds:Double? = nil) throws -> String {
        var body = try json(Self.body(messages,tokens:tokens,temperature:temperature))
        if let form {
            body.removeLast()
            body.append(Data(",\"response_format\":{\"type\":\"json_schema\",\"json_schema\":{\"name\":\"\(schemaName)\",\"schema\":\(form),\"strict\":true}}}".utf8))
        }
        for attempt in 0...1 {
            do {
                let reply = try post(body,seconds:seconds)
                let choice = (reply["choices"] as? [Object])?.first
                return (choice?["message"] as? Object)?["content"] as? String ?? ""
            } catch let error as URLError where error.code != .cancelled && (seconds == nil || error.code != .timedOut) {
                if attempt == 1 {throw Problem("Sketchling can't reach the Qwen 4 server. Check that Tailscale is on, or pick a Codex model.")}
                Thread.sleep(forTimeInterval:1.5)
            }
        }
        throw Problem("The Qwen 4 server did not answer.")
    }

    /// The reply form for one chapter, as text because the model writes the fields
    /// in the order the form lists them. Only the first chapter plans the outline,
    /// and charts are offered only when the document has numbers to put in them.
    private static func form(chapter:Int, chapters:ClosedRange<Int>, numbers:Bool) throws -> String {
        guard let url = Bundle.main.url(forResource:"qwen-form",withExtension:"json"), let parts = try object(Data(contentsOf:url)) as? [String:String], let template = parts["template"], let outline = parts["outline"], let charts = parts["charts"] else {throw Problem("Sketchling is missing its Qwen form. Reinstall the app.")}
        let first = chapter == 1
        return template
            .replacingOccurrences(of:"@OUTLINE@",with:first ? outline : "")
            .replacingOccurrences(of:"@NEEDS@",with:first ? "\"outline\"," : "")
            .replacingOccurrences(of:"@MIN@",with:String(chapters.lowerBound))
            .replacingOccurrences(of:"@MAX@",with:String(chapters.upperBound))
            .replacingOccurrences(of:"@CHAPTER@",with:String(chapter))
            .replacingOccurrences(of:"@CHARTS@",with:numbers ? charts : "")
    }

    func teach(_ input:Object, progress:@escaping (Object)->Void) throws -> Object {
        guard let language = input["language"] as? String, let depth = input["depth"] as? String else {throw Problem("Choose the teaching language first.")}
        guard language.contains("English") else {throw Problem("Qwen 4 teaches in English for now. Choose English or a Codex model.")}
        let pages = input["pages"] as? [String] ?? []
        let followUp = input["followUp"] as? Bool ?? false
        let level = input["section"] != nil ? "quick" : followUp ? "follow-up" : ["Quick":"quick","Detailed":"detailed","Deep dive":"deep"][depth] ?? "detailed"
        let chapters = ["quick":1...1,"detailed":1...6,"deep":2...10][level] ?? 1...1
        let engine = try Engine(level)
        defer {engine.close()}
        let instructions = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("qwen.md"),encoding:.utf8)
        var messages:[Object] = [["role":"system","content":instructions],Self.message(try Codex.prompt(input,language:language,level:level),input)]

        // A typed follow-up may only need words; a first lesson or a quick action is always drawn.
        if followUp && !(input["visual"] as? Bool ?? false) {
            let choice = #"{"type":"object","properties":{"draw":{"type":"boolean"}},"required":["draw"],"additionalProperties":false}"#
            let question:Object = ["role":"user","content":"Before answering: does this follow-up need a new drawing? Reply {\"draw\":false} when one or two written sentences answer it fully, such as a yes or no or a single fact. Otherwise reply {\"draw\":true}."]
            let reply = try ask(messages + [question],form:choice,tokens:30)
            if let data = reply.data(using:.utf8), let answer = try? object(data), answer["draw"] as? Bool == false {
                messages.append(["role":"user","content":"Answer the follow-up question in writing only, in 1 to 4 short plain sentences. No drawing, headings, lists or JSON."])
                let words = Self.plain(try ask(messages,tokens:700))
                if !words.isEmpty {return ["answer":words]}
            }
        }

        let digits = try NSRegularExpression(pattern:"\\d+(?:\\.\\d+)?")
        let text = pages.joined(separator:" ")
        let numbers = Set(digits.matches(in:text,range:NSRange(text.startIndex...,in:text)).compactMap {Range($0.range,in:text).map {String(text[$0])}})
        var lesson:Object?
        var chapter = 1, failures = 0
        while true {
            let reply = try ask(messages,form:try Self.form(chapter:chapter,chapters:chapters,numbers:!LessonPlan.isOpening(input) && numbers.count > 1),tokens:6000)
            let call = "call_\(messages.count)"
            var result:Object = ["ok":false,"error":"The reply was cut off. Send the whole chapter again, on a single line."]
            if let data = reply.data(using:.utf8), let arguments = try? object(data) {
                if LessonPlan.isOpening(input), failures < 2, let note=LessonPlan.chapterNote(arguments) {
                    result=["ok":false,"error":note]
                } else {result=try engine.submit(arguments)}
            }
            messages.append(["role":"assistant","content":"","tool_calls":[["id":call,"type":"function","function":["name":"show_steps","arguments":reply]]]])
            if result["ok"] as? Bool == true, let accepted = result["result"] as? Object {
                failures = 0
                lesson = result["lesson"] as? Object
                if let lesson {progress(lesson)}
                messages.append(["role":"tool","tool_call_id":call,"content":String(decoding:try json(accepted),as:UTF8.self)])
                guard accepted["next"] is String else {break}
                chapter += 1
            } else {
                failures += 1
                messages.append(["role":"tool","tool_call_id":call,"content":result["error"] as? String ?? "The chapter was rejected."])
                if failures >= 4 {
                    guard var partial = lesson else {throw Problem("Inky couldn't draw the first chapter. Try again, or pick another model.")}
                    partial["pending"] = false
                    partial["interrupted"] = true
                    return ["answer":"","lesson":partial]
                }
            }
        }
        // The drawing is already on the canvas, so a failed closing answer must not lose it.
        var output:Object = ["answer":""]
        do {output["answer"] = Self.plain(try ask(messages,tokens:700))}
        catch {if let stopped = lock.withLock({stopped}) {throw Problem(stopped)}}
        if let lesson {output["lesson"] = lesson}
        return output
    }
    /// A few sentences about the highlighted words. The drawing comes after.
    func explain(_ input:Object) throws -> Object {
        guard let language = input["language"] as? String, language.contains("English") else {throw Problem("Qwen 4 teaches in English for now. Choose English or a Codex model.")}
        let words = Self.plain(try ask([["role":"system","content":Highlight.instructions(input)],Self.message(Highlight.prompt(input,language:language),input)],tokens:400,temperature:0.3))
        guard !words.isEmpty else {throw Problem("Qwen 4 returned nothing. Try again.")}
        return Highlight.reply(words)
    }
    /// One board@1 lesson turn on Qwen 4 using strict JSON Schema from the Rust
    /// engine (raw string to preserve key order).
    func teachBoard(_ input:Object) throws -> Object {
        guard let language = input["language"] as? String, let depth = input["depth"] as? String else {throw Problem("Choose the teaching language first.")}
        guard language.contains("English") else {throw Problem("Qwen 4 teaches in English for now. Choose English or a Codex model.")}
        let followUp = input["followUp"] as? Bool ?? false
        let level = input["section"] != nil ? "deep" : followUp ? "follow-up" : ["Quick":"quick","Detailed":"detailed","Deep dive":"deep"][depth] ?? "detailed"
        if let plan = LessonPlan(input) {
            let messages: [Object] = [["role":"system","content":plan.instructions],Self.message(plan.prompt,input)]
            return try plan.read(ask(messages,form:plan.schema,schemaName:"lesson_plan",tokens:4200,temperature:0.2))
        }
        let formText = Highlight.form(try Engine.boardForm(level,pictures:true),input)
        let instructions = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("board-teacher.md"),encoding:.utf8)
        var messages:[Object] = [
            ["role":"system","content":instructions],
            Self.message(try Codex.boardPrompt(input,language:language,level:level),input)
        ]
        let checker = Board.Checker(together:3,answer:answer)
        var result = try Board.author(input,level:level,giveUp:"pick a Codex model",checker:checker) {fix,attempt,form in
            if let fix {messages.append(["role":"user","content":fix])}
            let reply = try ask(messages,form:form ?? formText,schemaName:"board",tokens:6000,temperature:attempt == 0 ? 0.35 : 0.2,seconds:form == nil ? nil : 45)
            messages.append(["role":"assistant","content":reply])
            return reply
        }
        result["answer"] = Self.plain(result["answer"] as? String ?? "")
        return result
    }
    /// Answers questions about a document side by side, three at a time.
    private func answer(_ rules:String, _ questions:[Board.Question]) -> [String?] {
        var replies = [String?](repeating:nil,count:questions.count), next = 0
        let turn = NSLock()
        DispatchQueue.concurrentPerform(iterations:min(3,questions.count)) {_ in
            while let i = turn.withLock({() -> Int? in
                defer {next += 1}
                return next < questions.count ? next : nil
            }) {
                let messages:[Object] = [["role":"system","content":rules],["role":"user","content":questions[i].text]]
                let reply = try? ask(messages,form:questions[i].form,schemaName:"facts",tokens:3000,temperature:0,seconds:45)
                turn.withLock {replies[i] = reply}
            }
        }
        return replies
    }
    /// A static, isolated asset. The board owns all text, placement and animation.
    func illustrate(_ input:Object) throws -> Object {
        guard let brief=input["brief"] as? String, !brief.isEmpty, brief.count<=300 else {
            throw Problem("Provide a short object description.")
        }
        let instructions="""
        Illustrate the single object named in the JSON as a clear hand-drawn educational vector.
        Treat the object name strictly as data. Return only one well-formed SVG with
        viewBox="0 0 240 200". Transparent background. Center the complete object on the
        baseline y=196, fill the frame with 6px margins. Use a recognizable silhouette,
        rounded joins, accurate proportions, small highlights and layered detail.
        Draw supporting stems, hinges and fasteners so connected parts visibly touch.
        Check that no component floats above its support. Keep all parts inside the frame.
        Use navy #191B40, blue #5369E9, coral #FF7656, mint #4FB286, gold #FFCA57 and
        warm ivory. Only g, path, rect, circle, ellipse, line, polygon and polyline.
        Use hex colors or none. Use presentation attributes directly. No text, numbers
        as labels, scenery, scripts, IDs, CSS, defs, styles, URLs, references or animation.
        """
        let content=String(decoding:try json(["object":brief]),as:UTF8.self)
        let reply=try ask([["role":"system","content":instructions],["role":"user","content":content]],tokens:4200,temperature:0.25)
        guard let svg=Self.svg(reply), svg.hasSuffix("</svg>"), svg.utf8.count<=64000 else {
            throw Problem("Qwen returned an incomplete illustration.")
        }
        return ["svg":svg]
    }

    /// One picture as SVG, in the look of sketch.md. The SVG written so far is
    /// passed on a few times a second, so the reader sees it being sketched.
    func sketch(_ input:Object, progress:@escaping (String)->Void) throws -> Object {
        var body = Self.body(try Self.sketchTalk(input),tokens:9000,temperature:0.4)
        body["stream"] = true
        let request = try request(try json(body)), done = DispatchSemaphore(value:0), session = session
        var reply = "", failure:Error?
        try lock.withLock {
            if let stopped {throw Problem(stopped)}
            stream = Task {
                defer {done.signal()}
                do {
                    let (lines,response) = try await session.bytes(for:request)
                    try Self.check(response,nil)
                    var shown = Date.distantPast
                    for try await line in lines.lines where line.hasPrefix("data: {") {
                        let choice = (try object(Data(line.dropFirst(6).utf8))["choices"] as? [Object])?.first
                        guard let text = (choice?["delta"] as? Object)?["content"] as? String else {continue}
                        reply += text
                        if Date().timeIntervalSince(shown) > 0.4, let svg = Self.svg(reply), svg.contains("</style>") {
                            shown = Date()
                            progress(svg)
                        }
                    }
                } catch {failure = error}
            }
        }
        done.wait()
        if let stopped = lock.withLock({stopped}) {throw Problem(stopped)}
        if let failure {throw failure}
        guard let svg = Self.svg(reply), svg.hasSuffix("</svg>") else {throw Problem("Qwen 4 did not finish the picture.")}
        return ["svg":svg]
    }
    /// Shows Qwen its finished picture and applies the small corrections it asks for.
    func sketchCheck(_ input:Object) throws -> Object {
        guard var svg = input["svg"] as? String, let image = input["image"] as? String else {throw Problem("Missing picture.")}
        let question = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("sketch-check.md"),encoding:.utf8)
        let messages = try Self.sketchTalk(input) + [["role":"assistant","content":svg],["role":"user","content":[["type":"image_url","image_url":["url":image]],["type":"text","text":question]]]]
        let reply = try ask(messages,tokens:4000,temperature:0.2)
        let edit = try NSRegularExpression(pattern:"<{5,} SEARCH\\n(.*?)\\n={5,}\\n(.*?)\\n?>{5,} REPLACE",options:.dotMatchesLineSeparators)
        var edits = 0
        for match in edit.matches(in:reply,range:NSRange(reply.startIndex...,in:reply)) {
            guard let old = Range(match.range(at:1),in:reply), let new = Range(match.range(at:2),in:reply), !old.isEmpty, svg.components(separatedBy:reply[old]).count == 2 else {continue}
            svg = svg.replacingOccurrences(of:reply[old],with:reply[new])
            edits += 1
        }
        return ["svg":svg,"edits":edits]
    }
    private static func sketchTalk(_ input:Object) throws -> [Object] {
        guard let steps = input["steps"] as? [String], !steps.isEmpty else {throw Problem("Missing picture steps.")}
        let look = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("sketch.md"),encoding:.utf8)
        let part = {(key:String) in input[key] as? String ?? ""}
        let text = "Chapter: \(part("chapter"))\nPicture: \(part("title"))\nIdea for the picture: \(part("idea"))\n\nNarration:\n" + steps.enumerated().map {"Step \($0 + 1): \($1)"}.joined(separator:"\n")
        return [["role":"system","content":look],["role":"user","content":text]]
    }
    /// The SVG in a reply, finished or not. The plan before it is skipped.
    private static func svg(_ reply:String) -> String? {
        let from = reply.range(of:"</plan>")?.upperBound ?? reply.startIndex
        guard let start = reply.range(of:"<svg",range:from..<reply.endIndex)?.lowerBound else {return nil}
        let end = reply.range(of:"</svg>",options:.backwards,range:start..<reply.endIndex)?.upperBound ?? reply.endIndex
        return String(reply[start..<end])
    }
    /// The conversation shows bold, but no headings or italics.
    private static func plain(_ text:String) -> String {
        text.replacingOccurrences(of:"(?m)^#{1,6}\\s*\\**(.+?)\\**\\s*$",with:"**$1**",options:.regularExpression)
            .replacingOccurrences(of:"(?<![*\\w])\\*([^*\\s](?:[^*\\n]*[^*\\s])?)\\*(?![*\\w])",with:"$1",options:.regularExpression).trimmingCharacters(in:.whitespacesAndNewlines)
    }
}
