import AppKit

// What only macOS can do, for the desktop app.
//   read <name>    the pages of a file that arrives on the input, as one JSON object
//   serve          stays open for highlights and snips: one JSON object a line in
//                  and out, until the app closes the input
@main struct Helper {
    static func main() {
        let arguments=Array(CommandLine.arguments.dropFirst())
        func answer(_ value:Object) -> Never {
            FileHandle.standardOutput.write((try? json(value)) ?? Data("{}".utf8))
            exit(0)
        }
        do {
            switch arguments.first {
            case "read" where arguments.count==2:
                answer(try Reader().read(FileHandle.standardInput.readDataToEndOfFile(),name:arguments[1]))
            case "serve":serve()
            default:throw Problem("Unknown request.")
            }
        } catch {answer(["problem":error.localizedDescription])}
    }

    private static let lock=NSLock()
    private static func say(_ id:Any,_ value:Object) {
        var value=value
        value["id"]=id
        guard var line=try? json(value) else {return}
        line.append(10)
        lock.withLock {FileHandle.standardOutput.write(line)}
    }
    private static func serve() -> Never {
        // macOS prepares its text recognition the first time a program uses it,
        // which can take a minute. The first snip should not wait for that.
        DispatchQueue.global(qos:.utility).asyncAfter(deadline:.now()+3) {Reader.prepare()}
        Thread {
            while let line=readLine() {
                guard let input=(try? JSONSerialization.jsonObject(with:Data(line.utf8))) as? Object,let id=input["id"] else {continue}
                DispatchQueue.main.async {take(input) {say(id,$0)}}
            }
            exit(0)
        }.start()
        // Which app is in front is only kept up to date while this loop runs.
        while true {RunLoop.main.run(mode:.default,before:.distantFuture)}
    }

    private static func take(_ input:Object,_ reply:@escaping (Object)->Void) {
        func finish(_ work:@escaping () throws -> Object) {
            DispatchQueue.global(qos:.userInitiated).async {
                do {reply(["document":try work()])} catch {reply(["problem":error.localizedDescription])}
            }
        }
        switch input["do"] as? String {
        case "front":
            let front=NSWorkspace.shared.frontmostApplication
            reply(["pid":Int(front?.processIdentifier ?? 0),"name":front?.localizedName ?? "","own":front?.processIdentifier==getppid()])
        case "highlight":
            guard let pid=input["pid"] as? Int,let app=NSRunningApplication(processIdentifier:pid_t(pid)) else {return reply(["problem":"That app is gone."])}
            let reader=PageReader(app)
            finish {
                var found=try reader.read()
                if let place=reader.bounds {found["near"]=[place.minX,place.minY,place.width,place.height]}
                return found
            }
        case "snip":
            let numbers=(input["box"] as? [Double]) ?? [],own=Set((input["own"] as? [Int] ?? []).map {CGWindowID($0)})
            guard numbers.count==4 else {return reply(["problem":"Try drawing the box again."])}
            let drawn=CGRect(x:numbers[0],y:numbers[1],width:numbers[2],height:numbers[3]),window=Screenshot.window(at:drawn,not:own)
            if drawn.isEmpty,window==nil {return reply(["none":true])}
            // A very thin box still has to be a picture a teacher can look at.
            let box=drawn.isEmpty ? window!.frame:drawn.insetBy(dx:min(0,(drawn.width-48)/2),dy:min(0,(drawn.height-24)/2))
            let name=NSRunningApplication(processIdentifier:window?.pid ?? 0)?.localizedName ?? ""
            // It is taken and read as soon as the box is drawn, while the reader
            // may still write a question. Nothing leaves the Mac before Enter.
            reply(["part":[box.minX,box.minY,box.width,box.height],"name":name])
            Task {
                do {
                    var picture:CGImage?,all:CGImage?
                    if let window {all=try? await Screenshot.window(window.id)}
                    picture=window?.frame==box ? all:try await Screenshot.part(box,not:own)
                    guard let picture else {throw Problem("Try drawing the box again.")}
                    let reader=SnipReader(box:box,window:window,picture:picture,surroundings:all)
                    finish {try reader.read()}
                } catch {reply(["problem":"Inky could not take that picture. "+error.localizedDescription])}
            }
        case "allow":
            if input["what"] as? String=="seeing" {CGRequestScreenCaptureAccess()} else {AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue():true] as CFDictionary)}
            reply([:])
        default:reply(["problem":"Unknown request."])
        }
    }
}
