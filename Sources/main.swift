import AppKit
import WebKit
import AVFoundation
import UniformTypeIdentifiers

signal(SIGPIPE, SIG_IGN)
func verify() throws {
    let rpc=Codex()
    defer {rpc.finish()}
    try rpc.start()
    let account=try rpc.account()
    let models=account["models"] as? [String] ?? []
    print("Available models:",models.count)
    guard let model=models.first(where:{$0=="gpt-6-luna"}) ?? models.first else {throw Problem("No models")}
    let input:Object=["language":"Egyptian Arabic","model":model,"depth":"Quick","pages":["Start with 1000 EGP and earn 20% annual compound interest for three years."],"question":"How much is left after three years? Draw the yearly balances as bars."]
    let result=try rpc.teach(input){lesson in print("chapter accepted:",(lesson["scenes"] as? [Any])?.count ?? 0,"scenes")}
    print(String(decoding:try json(result),as:UTF8.self))
}
func verifyQwen() throws {
    let pages=["When a user signs in, the server creates a session record holding the user id and an expiry of 30 minutes, and sends the browser a cookie containing only the session id. On every request the browser sends the cookie back and the server looks the id up. If the record is missing or expired the server answers 401 and the user must sign in again. Each successful request resets the 30 minutes. Signing out deletes the record on the server. The cookie may stay in the browser, but it no longer opens anything."]
    let depth=ProcessInfo.processInfo.environment["SKETCHLING_DEPTH"] ?? "Quick",qwen=Qwen(),began=Date()
    defer {qwen.finish()}
    let result=try qwen.teach(["language":"US English","depth":depth,"pages":pages,"question":"Why does an old cookie stop working after I sign out?"]){lesson in print("chapter accepted:",(lesson["scenes"] as? [Any])?.count ?? 0,"scenes",Int(Date().timeIntervalSince(began)),"s")}
    print(String(decoding:try json(result),as:UTF8.self))
}
/// A file with a whole request, such as one topic of a walkthrough.
func savedRequest() throws -> Object? {
    try ProcessInfo.processInfo.environment["SKETCHLING_REQUEST"].map {try object(Data(contentsOf:URL(fileURLWithPath:$0)))}
}
func verifyBoardQwen() throws {
    let pages = [ProcessInfo.processInfo.environment["SKETCHLING_DOC"] ?? "A coffee roaster buys green beans at 180 EGP per kilogram. Roasting removes 15% of the weight as moisture, and packaging costs 25 EGP per roasted kilogram. How does the cost per roasted kilogram compare to the green bean price?"]
    let question = ProcessInfo.processInfo.environment["SKETCHLING_QUESTION"] ?? "How much does one roasted kilogram actually cost, and why?"
    let depth = ProcessInfo.processInfo.environment["SKETCHLING_DEPTH"] ?? "Quick"
    let qwen = Qwen(), began = Date()
    defer {qwen.finish()}
    let result = try qwen.teachBoard(savedRequest() ?? ["language":"US English","depth":depth,"pages":pages,"question":question])
    print("board-qwen ok in \(Int(Date().timeIntervalSince(began)))s")
    print(String(decoding:try json(result),as:UTF8.self))
}
func verifyBoardCodex() throws {
    let rpc = Codex(), began = Date()
    defer {rpc.finish()}
    try rpc.start()
    let account = try rpc.account()
    let models = account["models"] as? [String] ?? []
    guard let model = models.first(where:{$0=="gpt-6-luna"}) ?? models.first else {throw Problem("No models")}
    let language = ProcessInfo.processInfo.environment["SKETCHLING_LANG"] ?? "Egyptian colloquial Arabic (مصري)"
    let pages = [ProcessInfo.processInfo.environment["SKETCHLING_DOC"] ?? "A web cache stores API responses in RAM with a TTL of 60 seconds. When a client sends a request, the gateway checks the cache first. On a cache hit, the gateway returns the cached response in 5 ms without calling the database. On a cache miss or after 60 seconds, the gateway queries the database (120 ms), stores the fresh result in RAM, and replies to the client."]
    let question = ProcessInfo.processInfo.environment["SKETCHLING_QUESTION"] ?? "Why is a cache hit so much faster than a cache miss, and what happens after 60 seconds?"
    let depth = ProcessInfo.processInfo.environment["SKETCHLING_DEPTH"] ?? "Quick"
    var request = try savedRequest() ?? ["language":language,"depth":depth,"pages":pages,"question":question]
    request["model"] = model
    let result = try rpc.teachBoard(request)
    print("board-codex ok (\(model), \(language)) in \(Int(Date().timeIntervalSince(began)))s")
    print(String(decoding:try json(result),as:UTF8.self))
}
// Compiled board on stdin, what the drawing check says about it on stdout.
if CommandLine.arguments.contains("--check-drawing") {
    let unit=(try? object(FileHandle.standardInput.readDataToEndOfFile())) ?? [:]
    print(String(decoding:(try? json(Board.look(at:unit))) ?? Data("[]".utf8),as:UTF8.self));exit(0)
}
if CommandLine.arguments.contains("--verify-board-qwen") {
    do {try verifyBoardQwen();exit(0)} catch {print(error.localizedDescription);exit(1)}
}
if CommandLine.arguments.contains("--verify-board-codex") {
    do {try verifyBoardCodex();exit(0)} catch {print(error.localizedDescription);exit(1)}
}
if CommandLine.arguments.contains("--verify-qwen") {
    do {try verifyQwen();exit(0)} catch {print(error.localizedDescription);exit(1)}
}
if CommandLine.arguments.contains("--verify") {
    do {try verify();exit(0)} catch {print(error.localizedDescription);exit(1)}
}

final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    weak var web:WKWebView?
    private var jobs:[String:Job]=[:]
    private let storage=DispatchQueue(label:"app.sketchling.files",qos:.userInitiated)
    private let imports=DispatchQueue(label:"app.sketchling.import",qos:.userInitiated)
    private let speech=AVSpeechSynthesizer()
    var testing=false
    func stop() {for job in jobs.values {job.cancel("Cancelled.")};speech.stopSpeaking(at:.immediate)}
    func webView(_ webView:WKWebView, decidePolicyFor navigationAction:WKNavigationAction, decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        decisionHandler(navigationAction.request.url?.standardizedFileURL == Bundle.main.url(forResource:"index",withExtension:"html")?.standardizedFileURL ? .allow:.cancel)
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard type == .microphone,frame.isMainFrame,webView.url?.isFileURL==true else {decisionHandler(.deny);return}
        AVCaptureDevice.requestAccess(for:.audio){ok in DispatchQueue.main.async{decisionHandler(ok ? .grant:.deny)}}
    }
    func webView(_ webView:WKWebView, runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void){
        let dialog=NSOpenPanel()
        dialog.allowsMultipleSelection=false
        dialog.canChooseDirectories=false
        dialog.begin{response in completionHandler(response == .OK ? dialog.urls:nil)}
    }
    func emit(_ event:Object){
        web?.callAsyncJavaScript("window.nativeEvent(event)",arguments:["event":event],in:nil,in:.page){result in
            if case .failure(let error)=result {NSLog("Sketchling window error: %@",error.localizedDescription)}
        }
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping(Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,web?.url?.isFileURL==true,let input=message.body as? Object,let command=input["action"] as? String else {replyHandler(nil,"Untrusted request.");return}
        let body=input["data"] as? Object ?? [:]
        switch command {
        case "lookup":
            let job=OnlineLookup()
            jobs["lookup"]?.cancel("Cancelled.")
            jobs["lookup"]=job
            job.search(body["query"] as? String ?? "") { result in
                defer {job.finish()}
                guard self.jobs["lookup"] === job else {replyHandler(nil,"Cancelled.");return}
                self.jobs["lookup"]=nil
                replyHandler(result,nil)
            }
        case "openReference":
            guard let url=OnlineLookup.link(body) else {replyHandler(nil,"Invalid source.");return}
            replyHandler(testing || NSWorkspace.shared.open(url),nil)
        case "account","login","teach","voice":
            let key=command=="login" ? "account":command
            jobs[key]?.cancel("Cancelled.")
            if command=="teach",body["model"] as? String==Qwen.name {
                let qwen=Qwen(),token=body["token"] as? String ?? "",boardMode=body["mode"] as? String=="board" || body["plan"] as? Bool == true
                jobs[key]=qwen
                DispatchQueue.global(qos:.userInitiated).async {
                    defer {qwen.finish()}
                    let result=Result {boardMode ? try qwen.teachBoard(body) : try qwen.teach(body){lesson in
                        DispatchQueue.main.async {if self.jobs[key] === qwen {self.emit(["lesson":lesson,"token":token])}}
                    }}
                    DispatchQueue.main.async {
                        guard self.jobs[key] === qwen else {replyHandler(nil,"Cancelled.");return}
                        self.jobs[key]=nil
                        switch result {
                        case .success(let output):replyHandler(output,nil)
                        case .failure(let error):replyHandler(nil,error.localizedDescription)
                        }
                    }
                }
                return
            }
            let rpc=Codex()
            jobs[key]=rpc
            DispatchQueue.global(qos:.userInitiated).async {
                defer {rpc.finish()}
                do {
                    try rpc.start(seconds:command=="account" ? 35:900)
                    let output:Object
                    switch command {
                    case "teach":
                        let token=body["token"] as? String ?? "",boardMode=body["mode"] as? String=="board" || body["plan"] as? Bool == true
                        output=boardMode ? try rpc.teachBoard(body) : try rpc.teach(body){lesson in
                            DispatchQueue.main.async {
                                if self.jobs[key] === rpc { self.emit(["lesson":lesson,"token":token]) }
                            }
                        }
                    case "voice":
                        let token=body["token"] as? String ?? ""
                        try rpc.voice(body){data in
                            DispatchQueue.main.async {
                                if self.jobs[key] === rpc { self.emit(["voice":data,"token":token]) }
                            }
                        }
                        output=[:]
                    default: output=try rpc.account(login:command=="login")
                    }
                    DispatchQueue.main.async {
                        guard self.jobs[key] === rpc else {replyHandler(nil,"Cancelled.");return}
                        self.jobs[key]=nil
                        replyHandler(output,nil)
                    }
                }catch{
                    DispatchQueue.main.async {
                        if self.jobs[key] === rpc {self.jobs[key]=nil}
                        replyHandler(nil,error.localizedDescription)
                    }
                }
            }
        case "sketch","sketchCheck","illustrate":
            guard let id=body["id"] as? String else {replyHandler(nil,"Missing picture.");return}
            let key=(command=="illustrate" ? "illustrate:" : "sketch:")+id,qwen=Qwen()
            jobs[key]=qwen
            DispatchQueue.global(qos:.userInitiated).async {
                defer {qwen.finish()}
                let result=Result { () throws -> Object in
                    if command=="illustrate" {return try qwen.illustrate(body)}
                    if command=="sketchCheck" {return try qwen.sketchCheck(body)}
                    return try qwen.sketch(body){svg in
                    DispatchQueue.main.async {if self.jobs[key] === qwen {self.emit(["sketch":svg,"id":id])}}
                }}
                DispatchQueue.main.async {
                    guard self.jobs[key] === qwen else {replyHandler(nil,"Cancelled.");return}
                    self.jobs[key]=nil
                    switch result {
                    case .success(let output):replyHandler(output,nil)
                    case .failure(let error):replyHandler(nil,error.localizedDescription)
                    }
                }
            }
        case "stop":
            if body["job"] as? String=="sketch" {
                for key in jobs.keys where key.hasPrefix("sketch:") {jobs.removeValue(forKey:key)?.cancel("Cancelled.")}
                replyHandler(true,nil);return
            }
            if let key=body["job"] as? String {jobs.removeValue(forKey:key)?.cancel("Cancelled.")}
            speech.stopSpeaking(at:.immediate)
            replyHandler(true,nil)
        case "elevenStatus":replyHandler(ElevenLabs.status(),nil)
        case "narrator":
            if !testing {
                UserDefaults.standard.set(body["value"] as? Int==1,forKey:"elevenChosen")
                UserDefaults.standard.set(body["voice"] as? String ?? "",forKey:"localVoice")
            }
            replyHandler(true,nil)
        case "mode":
            if let value=body["value"] as? String {
                if !testing { UserDefaults.standard.set(value,forKey:"teachingMode") }
                replyHandler(value,nil)
            } else {
                replyHandler(UserDefaults.standard.string(forKey:"teachingMode") ?? "board",nil)
            }
        case "elevenRemove":ElevenLabs.remove();replyHandler(true,nil)
        case "localStatus":replyHandler(LocalVoice.status(testing:testing),nil)
        case "localWarm":
            DispatchQueue.global(qos:.utility).async {try? LocalVoice.warm()}
            replyHandler(true,nil)
        case "elevenSave","elevenSpeak","localSpeak":
            DispatchQueue.global(qos:.userInitiated).async {
                let result=Result {command=="elevenSave" ? try ElevenLabs.save(body):command=="localSpeak" ? try LocalVoice.speak(body):try ElevenLabs.speak(body)}
                DispatchQueue.main.async {
                    switch result {
                    case .success(let output):replyHandler(output,nil)
                    case .failure(let error):replyHandler(nil,error.localizedDescription)
                    }
                }
            }
        case "clip":
            do {replyHandler(try Data(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("start.wav")).base64EncodedString(),nil)}
            catch {replyHandler(nil,error.localizedDescription)}
        case "speak":
            speech.stopSpeaking(at:.immediate)
            guard let text=body["text"] as? String,let language=body["locale"] as? String,let voice=AVSpeechSynthesisVoice(language:language) else {replyHandler(nil,"No matching system voice installed.");return}
            let utterance=AVSpeechUtterance(string:text)
            utterance.voice=voice
            speech.speak(utterance)
            replyHandler(true,nil)
        case "compileDrawing":
            guard let request=body["request"] as? Object else {replyHandler(nil,"Enter a drawing request.");return}
            DispatchQueue.global(qos:.userInitiated).async {
                do {
                    let unit=try Engine.compileDrawing(request)
                    DispatchQueue.main.async {replyHandler(unit,nil)}
                } catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            }
        case "saveSVG":
            guard let window=web?.window, let svg=body["svg"] as? String,
                  svg.hasPrefix("<svg "), svg.utf8.count<2_000_000 else {replyHandler(nil,"Invalid SVG frame.");return}
            let panel=NSSavePanel()
            panel.allowedContentTypes=[.svg]
            panel.nameFieldStringValue="Sketchling.svg"
            panel.beginSheetModal(for:window){result in
                guard result == .OK, let file=panel.url else {replyHandler(false,nil);return}
                do {try svg.write(to:file,atomically:true,encoding:.utf8);replyHandler(true,nil)}
                catch {replyHandler(nil,error.localizedDescription)}
            }
        case "read":
            if (body["offset"] as? Int ?? 0)==0 {
                jobs["read"]?.cancel("Cancelled.")
                jobs["read"]=Reader()
            }
            guard let reader=jobs["read"] as? Reader else {replyHandler(nil,"Cancelled.");return}
            imports.async {
                let result=Result {try reader.accept(body)}
                DispatchQueue.main.async {
                    guard self.jobs["read"] === reader else {replyHandler(nil,"Cancelled.");return}
                    switch result {
                    case .success(let value):
                        if body["more"] as? Bool != true {self.jobs["read"]=nil}
                        replyHandler(value,nil)
                    case .failure(let error):self.jobs["read"]=nil;replyHandler(nil,error.localizedDescription)
                    }
                }
            }
        case "save","load","list","delete","saveAudio","loadAudio":
            self.storage.async {
                do {
                    let library=try Library(folder:self.testing ? FileManager.default.temporaryDirectory.appendingPathComponent("Sketchling-\(ProcessInfo.processInfo.processIdentifier)") : nil)
                    let id=body["id"] as? String ?? ""
                    let response:Any
                    switch command {
                    case "save":try library.save(body);response=true
                    case "load":response=try library.load(id)
                    case "delete":try library.delete(id);response=true
                    case "saveAudio":
                        guard let file=body["file"] as? String,let base=body["data"] as? String,let bytes=Data(base64Encoded:base) else {throw Problem("Could not keep the recording.")}
                        try library.saveAudio(file,bytes);response=true
                    case "loadAudio":
                        guard let file=body["file"] as? String else {throw Problem("Missing recording.")}
                        response=try Data(contentsOf:library.audio(file)).base64EncodedString()
                    default:response=try library.list()
                    }
                    DispatchQueue.main.async {replyHandler(response,nil)}
                }catch{DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
            }
        case "ready":
            if testing {runSmokeTest()}
            replyHandler(true,nil)
        default:replyHandler(nil,"Unknown action.")
        }
    }
    func runSmokeTest(){
        guard let url=ProcessInfo.processInfo.environment["SKETCHLING_TEST_JS"] else {exit(1)}
        do {
            let js=try String(contentsOfFile:url,encoding:.utf8)
            web?.callAsyncJavaScript(js,arguments:[:],in:nil,in:.page){result in
                switch result {
                case .success(let value):
                    print(value)
                    self.web?.takeSnapshot(with:nil){image,error in
                        if let data=image?.tiffRepresentation,let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]) {
                            try? png.write(to:URL(fileURLWithPath:url+".png"))
                        }else if let error {print(error)}
                        self.stop()
                        exit(0)
                    }
                case .failure(let e):print(e as NSError);self.stop();exit(1)
                }
            }
        }catch{print(error);exit(1)}
    }
}

final class App: NSObject,NSApplicationDelegate,NSWindowDelegate {
    var window:NSWindow!
    let bridge=Bridge()
    func applicationDidFinishLaunching(_ notification:Notification){
        bridge.testing=CommandLine.arguments.contains("--test-window")
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback=[]
        // A hidden or background window must not pause a voice call or a lesson.
        config.preferences.inactiveSchedulingPolicy = .none
        config.userContentController.addScriptMessageHandler(bridge, contentWorld:.page,name:"sketchling")
        let web=WKWebView(frame:.zero, configuration:config)
        bridge.web=web
        web.navigationDelegate=bridge;web.uiDelegate=bridge
        let screen=NSScreen.main?.visibleFrame.size ?? NSSize(width:1280,height:900)
        let size=NSSize(width:min(1240,screen.width-50),height:min(825,screen.height-48))
        window=NSWindow(contentRect:NSRect(origin:.zero,size:size),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.title=Library.app
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent=true
        window.minSize=NSSize(width:820,height:565)
        window.contentView=web
        window.delegate=self
        window.center()
        if !bridge.testing {window.setFrameAutosaveName("SketchlingWindow")}
        let menubar=NSMenu(),item=NSMenuItem(),edit=NSMenuItem(),file=NSMenuItem()
        menubar.addItem(item);menubar.addItem(file);menubar.addItem(edit)
        let appMenu=NSMenu(),editMenu=NSMenu(title:"Edit"),fileMenu=NSMenu(title:"File")
        item.submenu=appMenu;edit.submenu=editMenu;file.submenu=fileMenu
        appMenu.addItem(withTitle:"About Sketchling",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        appMenu.addItem(withTitle:"Hide Sketchling",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        appMenu.addItem(withTitle:"Quit Sketchling",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        fileMenu.addItem(withTitle:"New Document…",action:#selector(newDocument),keyEquivalent:"n").target=self
        fileMenu.addItem(withTitle:"Open…",action:#selector(openDocument),keyEquivalent:"o").target=self
        fileMenu.addItem(withTitle:"Library",action:#selector(showLibrary),keyEquivalent:"l").target=self
        fileMenu.addItem(withTitle:"Close",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        for (name,key,selector) in [("Undo","z","undo:"),("Redo","Z","redo:"),("Cut","x","cut:"),("Copy","c","copy:"),("Paste","v","paste:"),("Select All","a","selectAll:")] {
            editMenu.addItem(withTitle:name,action:Selector(selector),keyEquivalent:key)
        }
        NSApp.mainMenu=menubar
        guard let url=Bundle.main.url(forResource:"index",withExtension:"html") else {fatalError("Missing interface resources.")}
        web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
        if bridge.testing {
            if ProcessInfo.processInfo.environment["SKETCHLING_TEST_VISIBLE"] != nil {window.orderFrontRegardless()} else {window.orderBack(nil)}
            DispatchQueue.main.asyncAfter(deadline:.now()+(Double(ProcessInfo.processInfo.environment["SKETCHLING_TEST_SECONDS"] ?? "") ?? 210)){print("Window test timed out.");self.bridge.stop();exit(2)}
        } else {window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)}
        alignButtons()
    }
    func alignButtons(){
        for (i,kind) in [NSWindow.ButtonType.closeButton,.miniaturizeButton,.zoomButton].enumerated(){
            guard let button=window.standardWindowButton(kind),let host=button.superview else {continue}
            let y=host.isFlipped ? 23.0 : host.bounds.height-37
            button.setFrameOrigin(NSPoint(x:18+i*20,y:Int(y)))
        }
    }
    func windowDidResize(_ notification:Notification){alignButtons()}
    @objc func newDocument(){bridge.emit(["command":"new"])}
    @objc func openDocument(){bridge.emit(["command":"open"])}
    @objc func showLibrary(){bridge.emit(["command":"library"])}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){bridge.stop()}
}
let application=NSApplication.shared
let delegate=App()
application.delegate=delegate
application.setActivationPolicy(CommandLine.arguments.contains("--test-window") ? .accessory:.regular)
application.run()
