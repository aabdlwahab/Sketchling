import AppKit
import Carbon.HIToolbox
import ServiceManagement
import WebKit

/// A key combination that works in every app. It needs no permission.
final class Shortcut {
    private static var actions:[UInt32:()->Void]=[:]
    private static var listening=false
    private var hotKey:EventHotKeyRef?
    init?(_ key:Int, _ modifiers:Int, id:UInt32, action:@escaping()->Void) {
        if !Self.listening {
            var kind=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
            let added=InstallEventHandler(GetApplicationEventTarget(),{_,event,_ in
                var pressed=EventHotKeyID()
                GetEventParameter(event,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),nil,MemoryLayout<EventHotKeyID>.size,nil,&pressed)
                Shortcut.actions[pressed.id]?()
                return noErr
            },1,&kind,nil,nil)
            guard added==noErr else {return nil}
            Self.listening=true
        }
        let name=EventHotKeyID(signature:0x494E4B59,id:id)
        guard RegisterEventHotKey(UInt32(key),UInt32(modifiers),name,GetApplicationEventTarget(),0,&hotKey)==noErr else {return nil}
        Self.actions[id]=action
    }
}

/// One copy of the app's page with its own jobs, in a window or in the panel.
final class Surface {
    /// The first click on the panel counts, even while another app is active.
    private final class Page: WKWebView {
        var clickThrough=false
        override func acceptsFirstMouse(for event:NSEvent?)->Bool {clickThrough || super.acceptsFirstMouse(for:event)}
    }
    let bridge=Bridge()
    let web:WKWebView
    init(panel:Bool=false, testing:Bool=false) {
        bridge.testing=testing
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback=[]
        // A hidden or background window must not pause a voice call or a lesson.
        config.preferences.inactiveSchedulingPolicy = .none
        config.userContentController.addScriptMessageHandler(bridge, contentWorld:.page,name:"sketchling")
        if panel {config.userContentController.addUserScript(WKUserScript(source:"window.inkyPanel=true",injectionTime:.atDocumentStart,forMainFrameOnly:true))}
        let page=Page(frame:.zero, configuration:config)
        page.clickThrough=panel
        web=page
        bridge.web=web
        web.navigationDelegate=bridge;web.uiDelegate=bridge
        guard let url=Bundle.main.url(forResource:"index",withExtension:"html") else {fatalError("Missing interface resources.")}
        web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
    }
    func close() {
        bridge.stop()
        bridge.panel=nil;bridge.onReady=nil
        web.configuration.userContentController.removeAllScriptMessageHandlers()
        web.removeFromSuperview()
    }
}

/// The small panel beside the text. The app being read stays the active one.
final class SidePanel: NSPanel {
    static let width=380.0
    private var press:NSEvent?
    override var canBecomeKey:Bool {true}
    init(_ surface:Surface, near mark:CGRect?) {
        super.init(contentRect:Self.place(near:mark),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        isReleasedWhenClosed=false
        level = .floating
        collectionBehavior=[.moveToActiveSpace,.fullScreenAuxiliary]
        hidesOnDeactivate=false
        becomesKeyOnlyIfNeeded=true
        backgroundColor = .clear
        isOpaque=false
        hasShadow=true
        let paper=NSView()
        paper.wantsLayer=true
        paper.layer?.backgroundColor=NSColor(red:1,green:0.996,blue:0.973,alpha:1).cgColor
        paper.layer?.cornerRadius=16
        paper.layer?.cornerCurve = .continuous
        paper.layer?.masksToBounds=true
        contentView=paper
        surface.web.frame=paper.bounds
        surface.web.autoresizingMask=[.width,.height]
        paper.addSubview(surface.web)
    }
    /// Beside the highlight when there is room, otherwise under or over it.
    private static func place(near mark:CGRect?) -> NSRect {
        let top=NSScreen.screens.first?.frame.height ?? 0,mouse=NSEvent.mouseLocation
        var spot=mark.map {NSRect(x:$0.minX,y:top-$0.maxY,width:$0.width,height:$0.height)} ?? .zero
        if !NSScreen.screens.contains(where:{$0.frame.intersects(spot)}) {spot=NSRect(x:mouse.x-8,y:mouse.y-8,width:16,height:16)}
        let screen=NSScreen.screens.max {$0.frame.intersection(spot).area<$1.frame.intersection(spot).area}
        let room=(screen?.visibleFrame ?? spot).insetBy(dx:12,dy:12),gap=14.0,height=min(560,room.height)
        var x=spot.maxX+gap,upper=spot.maxY+40
        if x+width>room.maxX {x=spot.minX-gap-width}
        if x<room.minX {
            x=min(max(spot.midX-width/2,room.minX),room.maxX-width)
            if spot.minY-gap-height>=room.minY {upper=spot.minY-gap}
            else if spot.maxY+gap+height<=room.maxY {upper=spot.maxY+gap+height}
            else {x=room.maxX-width}
        }
        upper=min(max(upper,room.minY+height),room.maxY)
        return NSRect(x:x,y:upper-150,width:width,height:150)
    }
    /// Grows downwards with the explanation, and moves up only at the screen edge.
    func fit(_ height:Double) {
        let room=(screen ?? NSScreen.main)?.visibleFrame.insetBy(dx:0,dy:8) ?? frame
        let tall=min(max(height.rounded(.up),90),room.height)
        guard abs(tall-frame.height)>=1 else {return}
        setFrame(NSRect(x:frame.minX,y:max(frame.maxY-tall,room.minY),width:frame.width,height:tall),display:true)
        invalidateShadow()
    }
    override func sendEvent(_ event:NSEvent) {
        if event.type == .leftMouseDown {press=event}
        super.sendEvent(event)
    }
    func drag() {if let press {performDrag(with:press)}}
}
private extension NSRect {var area:Double {isNull ? 0:width*height}}

/// Inky in the menu bar, and the panel that reads for the reader.
final class Anywhere: NSObject, NSMenuDelegate {
    private unowned let app:App
    private var item:NSStatusItem?
    private var shortcuts:[Shortcut?]=[]
    private(set) var overlay:SnipOverlay?
    var testing=false
    /// The page of a panel that is not on the screen yet.
    private var waiting:Surface?
    private var side:(panel:SidePanel,surface:Surface)?
    private let login=NSMenuItem(title:"Open at Login",action:#selector(toggleLogin),keyEquivalent:"")
    init(_ app:App) {self.app=app}

    func start() {
        shortcuts=[
            Shortcut(kVK_ANSI_E,controlKey|optionKey,id:1) {[weak self] in self?.explainFront()},
            Shortcut(kVK_ANSI_S,controlKey|optionKey,id:2) {[weak self] in self?.snipScreen()}
        ]
        let bar=NSStatusBar.system.statusItem(withLength:NSStatusItem.squareLength)
        bar.button?.image=Self.drop
        bar.button?.setAccessibilityLabel("Sketchling")
        let menu=NSMenu()
        menu.delegate=self
        let explain=NSMenuItem(title:"Explain Highlighted Text",action:#selector(explainFront),keyEquivalent:shortcuts[0]==nil ? "":"e")
        let snip=NSMenuItem(title:"Snip and Explain",action:#selector(snipScreen),keyEquivalent:shortcuts[1]==nil ? "":"s")
        for entry in [explain,snip] {entry.keyEquivalentModifierMask=[.control,.option]}
        menu.items=[explain,snip,.separator(),NSMenuItem(title:"Open Sketchling",action:#selector(openApp),keyEquivalent:""),login,.separator()]
        for entry in menu.items {entry.target=self}
        menu.addItem(withTitle:"Quit Sketchling",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"")
        bar.menu=menu
        item=bar
    }
    func menuWillOpen(_ menu:NSMenu) {login.state=SMAppService.mainApp.status == .enabled ? .on:.off}
    @objc private func openApp() {app.show()}
    @objc private func toggleLogin() {
        do {if SMAppService.mainApp.status == .enabled {try SMAppService.mainApp.unregister()} else {try SMAppService.mainApp.register()}}
        catch {NSAlert(error:error).runModal()}
    }

    @objc private func explainFront() {
        guard let front=NSWorkspace.shared.frontmostApplication else {return}
        explain(front)
    }
    func explain(_ target:NSRunningApplication) {
        if target.processIdentifier==getpid() {
            return open {throw Problem("This shortcut reads other apps. Here, use the box under the lesson.")}
        }
        guard AXIsProcessTrusted() else {return ask(for:"reading")}
        let reader=PageReader(target)
        open(target.localizedName ?? "",near:{reader.bounds}) {try await Self.aside {try reader.read()}}
    }

    @objc func snipScreen() {
        // The shortcut again puts the sheet away.
        if let overlay {overlay.finish(nil);return}
        guard CGPreflightScreenCaptureAccess() else {return ask(for:"seeing")}
        // An open panel would be in the way, and comes back after Esc.
        side?.panel.orderOut(nil)
        var snip:Snip?
        let sheet=SnipOverlay(pick:{[weak self] box in
            guard let own=self?.overlay?.numbers else {return nil}
            snip?.found.cancel()
            snip=nil
            let window=Screenshot.window(at:box,not:own)
            if box.isEmpty,window==nil {return nil}
            let part=box.isEmpty ? window!.frame:Self.readable(box)
            snip=Self.take(part,in:window,own:own)
            return part
        },done:{[weak self] question in
            guard let self else {return}
            self.overlay=nil
            guard let question,let snip else {
                snip?.found.cancel()
                self.side?.panel.orderFrontRegardless()
                return
            }
            self.explain(snip,question)
        })
        overlay=sheet
        sheet.show(alpha:testing ? 0:1)
    }
    /// A very thin box still has to be a picture a teacher can look at.
    private static func readable(_ box:CGRect) -> CGRect {box.insetBy(dx:min(0,(box.width-48)/2),dy:min(0,(box.height-24)/2))}
    /// A part of the screen. It is taken and read as soon as the box is drawn,
    /// while the reader may still write a question. Nothing leaves the Mac before Enter.
    private struct Snip {let box:CGRect,name:String,found:Task<Object,Error>}
    private static func take(_ box:CGRect,in window:Screenshot.Window?,own:Set<CGWindowID>,taken:(part:CGImage,all:CGImage)?=nil) -> Snip {
        let name=NSRunningApplication(processIdentifier:window?.pid ?? 0)?.localizedName ?? ""
        return Snip(box:box,name:name,found:Task {@MainActor in
            let whole=window.map {$0.frame==box} ?? false
            var picture=taken?.part,all=taken?.all
            do {
                if taken==nil {
                    if let window {all=try? await Screenshot.window(window.id)}
                    picture=whole ? all:try await Screenshot.part(box,not:own)
                }
                guard picture != nil else {throw Problem("Try drawing the box again.")}
            } catch {throw Problem("Inky could not take that picture. "+error.localizedDescription)}
            try Task.checkCancellation()
            let reader=SnipReader(box:box,window:window,picture:picture!,surroundings:all)
            return try await aside {try reader.read()}
        })
    }
    private func explain(_ snip:Snip,_ question:String) {
        open(snip.name,near:{snip.box},delay:0) {
            var found=try await snip.found.value
            if !question.isEmpty {found["question"]=question}
            return found
        }
    }
    /// For tests, which bring the pictures along.
    @MainActor func explain(_ box:CGRect,in window:Screenshot.Window,taken:(part:CGImage,all:CGImage),question:String) {
        explain(Self.take(box,in:window,own:[],taken:taken),question)
    }
    /// Reading another app can wait for it, so that happens away from the windows.
    private static func aside(_ read:@escaping() throws->Object) async throws -> Object {
        try await withCheckedThrowingContinuation {done in
            DispatchQueue.global(qos:.userInitiated).async {done.resume(with:Result {try read()})}
        }
    }

    /// Shows the note about a macOS permission until it is given.
    private func ask(for permission:String) {
        open {["permission":permission]}
        guard let surface=waiting else {return}
        func check() {
            DispatchQueue.main.asyncAfter(deadline:.now()+1) {[weak self] in
                guard let self,self.waiting === surface || self.side?.surface === surface else {return}
                let allowed=permission=="seeing" ? CGPreflightScreenCaptureAccess():AXIsProcessTrusted()
                if allowed {surface.bridge.emit(["panel":["allowed":permission]])} else {check()}
            }
        }
        check()
    }

    /// The panel with what `read` finds. Reading usually takes a moment too
    /// short to notice. A browser that has to wake up first takes about two
    /// seconds, so after `delay` the panel says what is going on.
    private func open(_ name:String="",near mark:@escaping()->CGRect?={nil},delay:Double=0.35,read:@escaping() async throws->Object) {
        close()
        let surface=Surface(panel:true,testing:testing)
        waiting=surface
        var found:Result<Object,Error>?,ready=false
        // The page and what was read arrive in either order.
        let deliver={[weak self] in
            guard let self,ready,self.side?.surface === surface else {return}
            guard let found else {surface.bridge.emit(["panel":["reading":name]]);return}
            switch found {
            case .success(let document):surface.bridge.emit(["panel":["document":document]])
            case .failure(let error):surface.bridge.emit(["panel":["problem":error.localizedDescription]])
            }
        }
        surface.bridge.panel={[weak self,weak surface] command,data in
            guard let self,let surface,self.side?.surface === surface,let panel=self.side?.panel else {return}
            switch command {
            case "height":panel.fit(data["height"] as? Double ?? 0)
            case "drag":panel.drag()
            case "close":self.close()
            case "expand":self.expand()
            case "allow":self.allow(data["what"] as? String ?? "")
            default:break
            }
        }
        surface.bridge.onReady={ready=true;deliver()}
        let show={[weak self] in
            guard let self,self.waiting === surface else {return}
            self.waiting=nil
            let panel=SidePanel(surface,near:mark())
            self.side=(panel,surface)
            panel.orderFrontRegardless()
            deliver()
        }
        Task {@MainActor in
            do {found = .success(try await read())} catch {found = .failure(error)}
            show()
            deliver()
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+delay,execute:show)
    }
    private func allow(_ permission:String) {
        let seeing=permission=="seeing"
        if seeing {CGRequestScreenCaptureAccess()} else {AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue():true] as CFDictionary)}
        if let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_"+(seeing ? "ScreenCapture":"Accessibility")) {NSWorkspace.shared.open(url)}
    }
    func close() {
        waiting?.close()
        waiting=nil
        guard let old=side else {return}
        side=nil
        old.panel.orderOut(nil)
        old.surface.close()
    }
    /// The panel's own page moves into a window, so a lesson that is still
    /// being drawn or spoken carries on.
    private func expand() {
        guard let old=side else {return}
        side=nil
        old.surface.bridge.panel=nil
        app.adopt(old.surface,from:old.panel.frame)
        old.panel.orderOut(nil)
    }
    var testPanel:NSPanel? {side?.panel}
    var testSurface:Surface? {side?.surface}

    /// Inky's silhouette with its two eyes, drawn by the menu bar in its own colour.
    private static let drop:NSImage? = {
        let svg="""
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="42 6 178 194"><path fill-rule="evenodd" d="M63 145C53 103 77 85 103 64Q128 45 131 22Q133 11 144 21Q172 39 171 66Q186 68 192 90C228 127 207 185 159 194C115 204 72 188 63 145ZM107 121a17 25 0 1 0 34 0a17 25 0 1 0-34 0ZM149 121a17 25 0 1 0 34 0a17 25 0 1 0-34 0Z"/></svg>
        """
        let image=NSImage(data:Data(svg.utf8))
        image?.isTemplate=true
        return image
    }()
}
