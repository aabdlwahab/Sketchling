import Foundation

/// A teacher that is asked in one go. Codex is set up by the bridge instead.
protocol Teacher: Job {
    func explain(_ input:Object) throws -> Object
    func teach(_ input:Object, progress:@escaping (Object)->Void) throws -> Object
    func teachBoard(_ input:Object) throws -> Object
}
extension Qwen: Teacher {}

/// Claude, through the Claude Code program the reader installed and signed in
/// to. Sketchling runs it as it is, without tools, and never sees the sign-in.
final class Claude: Teacher, @unchecked Sendable {
    /// The names in lesson.js, and what Claude Code calls these models.
    static let models = ["Claude Opus 5.6":"claude-opus-5-6","Claude Sonnet 5.6":"claude-sonnet-5-6","Claude Haiku 5.5":"claude-haiku-5-5"]
    static func handles(_ input:Object) -> Bool {models[input["model"] as? String ?? ""] != nil}

    private static func executable() -> URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return [ProcessInfo.processInfo.environment["SKETCHLING_CLAUDE"] ?? "",home + "/.local/bin/claude","/opt/homebrew/bin/claude","/usr/local/bin/claude",home + "/.claude/local/claude"]
            .first {FileManager.default.isExecutableFile(atPath:$0)}.map {URL(fileURLWithPath:$0)}
    }
    /// Always the same empty folder, so Claude Code has nothing of the reader's around it.
    private static func folder() throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("Sketchling-Claude")
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        return folder
    }
    /// Whether Claude Code is there and who is signed in. It answers without the network.
    static func status() -> Object {
        guard let program = executable() else {return ["installed":false,"ready":false]}
        let process = Process(), out = Pipe()
        process.executableURL = program
        process.arguments = ["auth","status"]
        process.currentDirectoryURL = try? folder()
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = out
        process.standardError = FileHandle.nullDevice
        guard (try? process.run()) != nil else {return ["installed":false,"ready":false]}
        DispatchQueue.global().asyncAfter(deadline:.now()+10) {if process.isRunning {process.terminate()}}
        let said = (try? object(out.fileHandleForReading.readDataToEndOfFile())) ?? [:]
        return ["installed":true,"ready":said["loggedIn"] as? Bool ?? false,"email":said["email"] as? String ?? "","plan":said["authMethod"] as? String == "claude.ai" ? said["subscriptionType"] as? String ?? "" : ""]
    }

    // MARK: One conversation with Claude Code

    private let process = Process()
    private let stdin = Pipe(), stdout = Pipe()
    private let lock = NSLock()
    private var stopped:String?
    private var pending = Data()
    private var timeout:DispatchWorkItem?
    /// Short conversations next to this one, each for one question.
    private var helpers:[Claude] = []
    /// When the plan's limit opens again, once Claude Code said it is reached.
    private var opens:Date?

    func cancel(_ reason:String = "Cancelled.") {
        lock.withLock {
            if stopped == nil {stopped = reason}
            if process.isRunning {process.terminate()}
            helpers.forEach {$0.cancel(reason)}
        }
    }
    func finish() {
        timeout?.cancel()
        cancel()
        try? stdin.fileHandleForWriting.close()
        try? stdout.fileHandleForReading.close()
    }
    private func start(_ input:Object,_ instructions:String, form:String? = nil, seconds:Double = 900) throws {
        guard let model = Self.models[input["model"] as? String ?? ""] else {throw Problem("Choose the model and teaching language first.")}
        guard let program = Self.executable() else {throw Problem("Install Claude Code and sign in to it, then try again.")}
        process.executableURL = program
        process.currentDirectoryURL = try Self.folder()
        process.arguments = ["-p","--input-format","stream-json","--output-format","stream-json","--verbose","--model",model,"--effort","low",
            "--tools","","--strict-mcp-config","--safe-mode","--disable-slash-commands","--no-session-persistence","--system-prompt",instructions] + (form.map {["--json-schema",$0]} ?? [])
        var environment = ProcessInfo.processInfo.environment
        environment["CLAUDE_CODE_MAX_RETRIES"] = "3" // The reader is waiting.
        process.environment = environment
        process.standardInput = stdin
        process.standardOutput = stdout
        process.standardError = FileHandle.nullDevice
        try lock.withLock {
            if let stopped {throw Problem(stopped)}
            try process.run()
        }
        let timer = DispatchWorkItem {[weak self] in self?.cancel("Claude did not respond in time. Please try again.")}
        timeout = timer
        DispatchQueue.global().asyncAfter(deadline:.now()+seconds,execute:timer)
    }
    private func read() throws -> Object {
        while true {
            if let end = pending.firstIndex(of:10) {
                let line = Data(pending[..<end])
                pending.removeSubrange(...end)
                if let message = try? object(line) {return message}
                continue
            }
            let chunk = stdout.fileHandleForReading.availableData
            if let stopped = lock.withLock({stopped}) {throw Problem(stopped)}
            if chunk.isEmpty {throw Problem("Claude Code stopped before it answered. Open it once in Terminal to check that it works.")}
            pending.append(chunk)
        }
    }
    /// Sends one message and waits for the answer: the filled form, or else the words.
    private func say(_ text:String,_ input:Object = [:]) throws -> (words:String,form:Object?) {
        var content:[Object] = [["type":"text","text":text]]
        let start = "data:image/jpeg;base64,"
        if let image = input["image"] as? String, image.hasPrefix(start) {
            content.insert(["type":"image","source":["type":"base64","media_type":"image/jpeg","data":String(image.dropFirst(start.count))]],at:0)
        }
        var line = try json(["type":"user","message":["role":"user","content":content]])
        line.append(10)
        // When Claude Code is gone already, reading says why.
        try? stdin.fileHandleForWriting.write(contentsOf:line)
        while true {
            let message = try read()
            if let limit = message["rate_limit_info"] as? Object {
                opens = limit["status"] as? String == "rejected" ? Date(timeIntervalSince1970:(limit["resetsAt"] as? NSNumber)?.doubleValue ?? 0) : nil
            }
            guard message["type"] as? String == "result" else {continue}
            let words = message["result"] as? String ?? ""
            // It tried several times to fill in the form. The lesson checks ask once more.
            if message["subtype"] as? String == "error_max_structured_output_retries" {return ("",nil)}
            if message["is_error"] as? Bool == true {
                if let opens {throw Problem("Your Claude plan's limit is used up" + (opens > Date() ? " until \(opens.formatted(date:Calendar.current.isDateInToday(opens) ? .omitted : .abbreviated,time:.shortened))" : "") + ". Pick another model, or wait.")}
                throw Problem(words.isEmpty ? "Claude could not answer. Try again." : "Claude: \(words.prefix(300))")
            }
            return (words.trimmingCharacters(in:.whitespacesAndNewlines),message["structured_output"] as? Object)
        }
    }

    /// One question with a form of its own. A conversation keeps the form it was
    /// started with, so this takes a new one.
    private func once(_ input:Object,_ instructions:String,_ question:Board.Question) throws -> String {
        let helper = Claude()
        try lock.withLock {
            if let stopped {throw Problem(stopped)}
            helpers.append(helper)
        }
        defer {
            lock.withLock {helpers.removeAll {$0 === helper}}
            helper.finish()
        }
        try helper.start(["model":input["model"] ?? ""],instructions,form:question.form,seconds:75)
        let reply = try helper.say(question.text)
        return try reply.form.map {String(decoding:try json($0),as:UTF8.self)} ?? reply.words
    }

    // MARK: Teaching

    private static func instructions(_ name:String) throws -> String {
        try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent(name),encoding:.utf8)
    }
    private static func choices(_ input:Object) throws -> (language:String,depth:String) {
        guard let language = input["language"] as? String, let depth = input["depth"] as? String else {throw Problem("Choose the model and teaching language first.")}
        return (language,["Quick":"quick","Detailed":"detailed","Deep dive":"deep"][depth] ?? "detailed")
    }

    /// A few sentences about the highlighted words. The drawing comes after.
    func explain(_ input:Object) throws -> Object {
        let (language,_) = try Self.choices(input)
        try start(input,Highlight.instructions(input))
        let words = try say(Highlight.prompt(input,language:language),input).words
        guard !words.isEmpty else {throw Problem("Claude returned nothing. Try again.")}
        return Highlight.reply(words)
    }

    /// One Board lesson turn, or the plan of a long lesson.
    func teachBoard(_ input:Object) throws -> Object {
        let (language,depth) = try Self.choices(input)
        func written(_ text:String,_ input:Object = [:]) throws -> String {
            let reply = try say(text,input)
            return try reply.form.map {String(decoding:try json($0),as:UTF8.self)} ?? reply.words
        }
        if let plan = LessonPlan(input) {
            try start(input,plan.instructions,form:plan.schema)
            return try plan.read(written(plan.prompt,input))
        }
        let level = input["section"] != nil ? "deep" : input["followUp"] as? Bool ?? false ? "follow-up" : depth
        let instructions = try Self.instructions("board-teacher.md")
        try start(input,instructions,form:Highlight.form(try Engine.boardForm(level,pictures:true),input))
        // All questions of a round in one go, because they count toward the reader's plan.
        let checker = Board.Checker(together:1) {rules,questions in questions.map {try? self.once(input,rules,$0)}}
        let first = try Codex.boardPrompt(input,language:language,level:level)
        var lesson = ""
        return try Board.author(input,level:level,giveUp:"pick another model",checker:checker) {fix,_,form in
            if let fix, let form {return try once(input,instructions,(first + "\nYour lesson:\n" + lesson + "\n\n" + fix,form))}
            if let fix {lesson = try written(fix)} else {lesson = try written(first,input)}
            return lesson
        }
    }

    /// One Chapters lesson turn. Every reply is one chapter for show_steps or the
    /// closing words. The engine checks a chapter, and the page gets it at once.
    func teach(_ input:Object, progress:@escaping (Object)->Void) throws -> Object {
        let (language,depth) = try Self.choices(input), followUp = input["followUp"] as? Bool ?? false
        let level = input["section"] != nil ? "quick" : followUp ? "follow-up" : depth
        let engine = try Engine(level)
        defer {engine.close()}
        guard let tool = (try Engine.tools() as? [Object])?.first, let chapterForm = tool["inputSchema"] else {throw Problem("Sketchling is missing its lesson engine. Reinstall the app.")}
        let form:Object = ["type":"object","additionalProperties":false,"properties":["chapter":chapterForm,"answer":["type":"string","description":"The closing words."]]]
        try start(input,Self.instructions("teacher.md") + """
        \n\nHow you call show_steps here: put its arguments in the field chapter of your reply, one chapter in each reply. The next message brings its result. \(tool["description"] as? String ?? "")
        When all planned chapters are accepted, or when a follow-up needs no drawing, reply with the field answer alone: the short written answer.
        """,form:String(decoding:try json(form),as:UTF8.self))
        // A first lesson or a quick action must be drawn; a simple follow-up may be text only.
        var missing:String? = !followUp || input["visual"] as? Bool ?? false ? "Send chapter 1 with the outline." : nil
        var introChecks = LessonPlan.isOpening(input) ? 2 : 0, failures = 0
        var lesson:Object?, answer = ""
        var reply = try say(Codex.prompt(input,language:language,level:level),input)
        while true {
            var next:String
            if let chapter = reply.form?["chapter"] as? Object {
                var result:Object = [:]
                if introChecks > 0, let note = LessonPlan.chapterNote(chapter) {introChecks -= 1;result["error"] = note}
                else {result = try engine.submit(chapter)}
                if result["ok"] as? Bool == true, let accepted = result["result"] as? Object {
                    failures = 0
                    missing = accepted["next"] as? String
                    lesson = result["lesson"] as? Object
                    if let lesson {progress(lesson)}
                    next = "Result of show_steps: " + String(decoding:try json(accepted),as:UTF8.self) + (missing == nil ? "\nReply with the closing answer now." : "")
                } else {
                    failures += 1
                    next = "show_steps rejected this chapter: \(result["error"] as? String ?? "unknown problem"). Send the whole corrected chapter."
                }
            } else {
                answer = reply.form?["answer"] as? String ?? reply.words
                guard let missing else {break}
                failures += 1
                next = "Continue the lesson. \(missing) Send only the missing chapter with two different diagram kinds and an illustration."
            }
            if failures >= 4 {
                guard var partial = lesson else {throw Problem("Inky couldn't draw the first chapter. Try again, or pick another model.")}
                partial["pending"] = false
                partial["interrupted"] = true
                lesson = partial
                break
            }
            // The drawing is already on the canvas, so a failed closing answer must not lose it.
            do {reply = try say(next)}
            catch {
                if lesson == nil || missing != nil || lock.withLock({stopped}) != nil {throw error}
                break
            }
        }
        guard lesson != nil || !answer.isEmpty else {throw Problem("Claude returned nothing. Try again.")}
        var output:Object = ["answer":answer]
        if let lesson {output["lesson"] = lesson}
        return output
    }
}
