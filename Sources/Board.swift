import Foundation
import JavaScriptCore

/// The shared part of a Board lesson. Codex and Qwen only differ in how a
/// message is sent; the facts and the picture are checked the same way.
enum Board {
    /// `ask` gets nil for the first message, or a list of things to fix.
    static func author(_ input:Object, level:String, giveUp:String, ask:(String?,Int) throws -> String) throws -> Object {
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
            do {reply = try ask(fix,attempt)}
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
            return best.board
        }
        if keep, let lines = try? json(sentBack) {FileHandle.standardError.write(lines)}
        let detail = problems.first.map {" (\($0))"} ?? ""
        throw Problem("Inky couldn't build a verified board for this document\(detail). Try again, or \(giveUp).")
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
