import Foundation
import JavaScriptCore

/// The shared part of a Board lesson. The teachers only differ in how a
/// message is sent; the facts and the picture are checked the same way.
enum Board {
    /// A question about the document, and the form of its answer.
    typealias Question = (text:String,form:String)
    /// Answers the questions of the fact check, `together` at a time. A question
    /// that could not be answered gives nil.
    struct Checker {
        let together:Int
        let answer:(_ rules:String, _ questions:[Question]) -> [String?]
    }
    /// `ask` gets nil for the first message, or a list of things to fix. Its form
    /// is nil for a whole board.
    static func author(_ input:Object, level:String, giveUp:String, checker:Checker, ask:(String?,Int,String?) throws -> String) throws -> Object {
        let engine = try Engine(boardContext:Codex.boardContext(input,level:level))
        defer {engine.close()}
        var problems:[String] = [], fix:String?
        // Why each earlier try was sent back, for the teacher comparison.
        var sentBack:[Object] = []
        // Only while testing: the rejected replies too, to see what was misunderstood.
        let keep = ProcessInfo.processInfo.environment["SKETCHLING_KEEP_REPLIES"] != nil
        func note(_ about:String,_ problems:[String],_ reply:String) {
            var entry:Object = ["about":about,"problems":problems]
            if keep {entry["reply"] = reply}
            sentBack.append(entry)
        }
        // A board with correct facts whose drawing could be clearer. It is kept,
        // so asking for a better drawing can never lose the lesson.
        var best:(board:Object,notes:[String],animated:Bool)?
        attempts: for attempt in 0...2 {
            let reply:String
            do {reply = try ask(fix,attempt,nil)}
            catch {
                if best == nil {throw error}
                break
            }
            if let request = Codex.extractJSONObject(reply) {
                let checked = try engine.checkBoard(request,lenient:attempt == 2)
                if checked["ok"] as? Bool == true, let unit = checked["unit"] as? Object {
                    var notes = look(at:unit)
                    let again = best != nil
                    if LessonPlan.isOpening(input), let note = LessonPlan.openingNote(unit) {
                        notes.insert(note, at:0)
                    }
                    // Never show a lesson that the window could not open.
                    if notes.contains(where:{$0.hasPrefix("the drawing cannot be opened")}) {
                        if again {break attempts}
                        problems = notes
                        note("drawing",notes,reply)
                        fix = message("This board could not be opened on screen:",notes)
                        continue
                    }
                    let animated = LessonPlan.isOpening(input) && LessonPlan.hasMotion(unit)
                    if best == nil || notes.count < best!.notes.count ||
                        (notes.count == best!.notes.count && animated && !best!.animated) {
                        var saved = request
                        saved["composition"] = "board@1"
                        best = (["answer":unit["answer"] as? String ?? "","unit":unit,"boardRequest":saved,"repairs":attempt,"sentBack":sentBack,"drawingNotes":notes],notes,animated)
                    }
                    // One round for the picture is enough. Waiting longer costs more than it adds.
                    // In the small panel the reader is waiting next to the text, so take the first.
                    if notes.isEmpty || again || attempt == 2 || input["small"] as? Bool == true {break attempts}
                    note("drawing",notes,reply)
                    fix = message("The facts are correct. Watching the lesson on screen showed these drawing problems:",notes)
                    continue
                }
                problems = checked["problems"] as? [String] ?? ["The board could not be verified."]
            } else {
                problems = ["The reply was not complete JSON. Return only the board JSON object."]
            }
            if best != nil {break}
            note("facts",problems,reply)
            fix = message("The board checker found these problems:",problems)
        }
        if var best {
            // Also counts a second look that did not turn out better.
            best.board["sentBack"] = sentBack
            return confirm(best.board,input,checker:checker,ask:ask) {request in
                for lenient in [false,true] {
                    if let checked = try? engine.checkBoard(request,lenient:lenient), checked["ok"] as? Bool == true, let unit = checked["unit"] as? Object {return unit}
                }
                return nil
            }
        }
        if keep, let lines = try? json(sentBack) {FileHandle.standardError.write(lines)}
        let detail = problems.first.map {" (\($0))"} ?? ""
        throw Problem("Inky couldn't build a verified board for this document\(detail). Try again, or \(giveUp).")
    }

    /// What a board is compared with, or nil when there is nothing to read. Then
    /// `gentle` says that only a contradiction counts, because the teacher knew more
    /// than these words.
    private static func evidence(_ input:Object) -> (pages:[String],gentle:Bool)? {
        var pages = input["original"] as? [String] ?? input["pages"] as? [String] ?? []
        let selected = (input["highlight"] as? Object)?["from"] as? String == "selection"
        if Highlight.isSnip(input) {
            // Words the computer read in a picture can be wrong. They prove nothing against it.
            if selected {return nil}
            if let own = (input["highlight"] as? Object)?["own"] as? Int, pages.indices.contains(own) {pages[own] = ""}
            if pages.allSatisfy({$0.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty}) {return nil}
        }
        return (pages,LessonPlan.isOpening(input) || selected || input["image"] is String)
    }

    /// Reads every claim of a finished board again, next to the original document.
    /// The teacher words what is wrong or missing again, and only better words are
    /// kept. What is still wrong after two rounds comes off the board. The lesson
    /// is never lost: without an answer in time it plays as it is, unchecked.
    private static func confirm(_ board:Object, _ input:Object, checker:Checker, ask:(String?,Int,String?) throws -> String, compile:(Object) -> Object?) -> Object {
        guard ProcessInfo.processInfo.environment["SKETCHLING_FACTS"] != "off", let unit = board["unit"] as? Object, let request = board["boardRequest"] as? Object, let evidence = evidence(input) else {return board}
        var best = board, result:Object = [:], log = board["sentBack"] as? [Object] ?? []
        // Next to the small panel the reader waits for the drawing.
        let began = Date(), limit = input["small"] as? Bool ?? false ? 30.0 : 90
        func list(_ key:String) -> [Object] {result[key] as? [Object] ?? []}
        // The new board, or nil when it would lose the drawing or make it less clear.
        // Clear drawings matter less than wrong statements, but more than open ones.
        func checked(_ request:Object) -> Object? {
            guard let unit = compile(request), unit["drawing"] != nil || (best["unit"] as? Object)?["drawing"] == nil else {return nil}
            let notes = look(at:unit) + (LessonPlan.isOpening(input) ? [LessonPlan.openingNote(unit)].compactMap {$0} : [])
            if notes.contains(where:{$0.hasPrefix("the drawing cannot be opened")}) || list("wrong").isEmpty && notes.count > (best["drawingNotes"] as? [String] ?? []).count {return nil}
            return ["unit":unit,"boardRequest":request,"answer":unit["answer"] ?? "","drawingNotes":notes]
        }
        // One new sentence that does not fit the board must not cost the others.
        func fitting(_ new:Object) -> Object? {
            if let all = checked(new) {return all}
            guard var board = best["boardRequest"] as? Object, let steps = board["steps"] as? [Any], let other = new["steps"] as? [Any], steps.count == other.count else {return nil}
            var found:Object?
            func use(_ change:(inout Object) -> Void) {
                var one = board
                change(&one)
                if !NSDictionary(dictionary:one).isEqual(to:board), let works = checked(one) {(found,board) = (works,one)}
            }
            for i in steps.indices {use {
                var all = $0["steps"] as? [Any] ?? []
                all[i] = other[i]
                $0["steps"] = all
            }}
            for key in ["answer","views"] {use {$0[key] = new[key]}}
            return found
        }
        do {
            let rules = try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("fact-check.md"),encoding:.utf8)
            let facts = try Engine(facts:["pages":evidence.pages,"question":LessonPlan.question(input),
                "goal":(input["section"] as? Object)?["goal"] ?? "","background":OnlineLookup.words(input) + "\n" + PictureSearch.words(input),"gentle":evidence.gentle,"together":checker.together])
            defer {facts.close()}
            // The engine asks until it has a result.
            func settle(_ message:Object) throws -> Object {
                var reply = try facts.submit(message)
                while let questions = reply["questions"] as? [Object] {
                    let asked:[Question] = questions.map {($0["text"] as? String ?? "",$0["form"] as? String ?? "{}")}
                    let late = Date().timeIntervalSince(began) > limit
                    reply = try facts.submit(["answers":late ? [] : checker.answer(rules,asked).map {$0 as Any? ?? NSNull()}])
                }
                return reply["result"] as? Object ?? [:]
            }
            result = try settle(["unit":unit,"board":request])
            for round in 0...2 {
                let wrong = list("wrong")
                if wrong.isEmpty && (round > 0 || list("open").isEmpty) {break}
                let next:Object
                if round < 2 {
                    guard let fix = result["fix"] as? Object, let text = fix["text"] as? String, Date().timeIntervalSince(began) < limit else {continue}
                    log.append(["about":"document","problems":(wrong + list("open")).map {"\($0["text"] ?? "") | \($0["part"] ?? "") | \($0["quote"] ?? "not found")"}])
                    guard let reply = try? ask(text,round + 1,fix["form"] as? String), let changes = Codex.extractJSONObject(reply) else {continue}
                    next = try settle(["changes":changes])
                    if next["kept"] as? Int == 0 {continue}
                } else {
                    next = try settle(["drop":true])
                }
                guard let request = next["board"] as? Object, let better = fitting(request) else {continue}
                best.merge(better) {$1}
                result = try settle(["unit":better["unit"] ?? [:],"board":better["boardRequest"] ?? [:]])
            }
        } catch {NSLog("Sketchling fact check: %@",error.localizedDescription)}
        var shown = best["unit"] as? Object ?? unit
        shown["facts"] = ["claims":result["claims"] ?? 0,"missed":result["missed"] ?? 1,"open":list("open").map {$0["part"] ?? ""},
            "wrong":list("wrong").map {["part":$0["part"] ?? "","quote":$0["quote"] ?? "","page":$0["page"] ?? 1]}]
        best.merge(["unit":shown,"sentBack":log,"checkSeconds":Date().timeIntervalSince(began).rounded()]) {$1}
        return best
    }

    private static func message(_ title:String, _ problems:[String]) -> String {
        title + "\n" + problems.map {"- \($0)"}.joined(separator:"\n") + "\nFix every listed problem and return the complete corrected JSON object."
    }

    /// Plays the lesson with the same renderer the window uses, without a window.
    static func look(at unit:Object) -> [String] {
        guard let url = Bundle.main.url(forResource:"drawing-check",withExtension:"js"),
              let script = try? String(contentsOf:url,encoding:.utf8),
              let data = try? json(unit), let context = JSContext() else {return []}
        context.evaluateScript(script)
        let notes = context.objectForKeyedSubscript("inspectDrawing")?.call(withArguments:[String(decoding:data,as:UTF8.self)])
        if let error = context.exception {NSLog("Sketchling drawing check: %@",error.toString() ?? "failed")}
        return notes?.toArray() as? [String] ?? []
    }
}
