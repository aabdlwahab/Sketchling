import AppKit
import ApplicationServices

/// Reads the highlighted words in another app, and the page or file around them.
/// It uses the Accessibility permission and runs only when the reader asks for it.
final class PageReader {
    private let pid:pid_t, target:NSRunningApplication, app:AXUIElement
    /// Where the highlight is on screen, from the top left of the main display.
    private(set) var bounds:CGRect?

    init(_ target:NSRunningApplication) {
        self.target=target
        pid=target.processIdentifier
        app=AXUIElementCreateApplication(pid)
        // One stuck app must not hold Inky up.
        AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(),3)
    }

    /// name, pages, and highlight: text, page, start and where it came from.
    /// Offsets count UTF-16 units, like strings in the page's JavaScript.
    func read() throws -> Object {
        guard AXIsProcessTrusted() else {throw Problem("Sketchling is not allowed to read highlighted text yet.")}
        if let found=try look() {return found}
        // Chrome and Electron apps describe their pages only after being asked,
        // and Safari's first answer after a while can come back empty.
        let slow=Self.isChromium(target)
        if slow {Self.wake(pid)}
        let end=Date().addingTimeInterval(slow ? 5:0.7)
        var ready:Date?
        while Date()<end {
            usleep(80_000)
            if let found=try look() {return found}
            if ready==nil,!areas().isEmpty {ready=Date()}
            if let ready,Date().timeIntervalSince(ready)>0.8 {break}
        }
        if let text=copied() {return selection(text,name:windowTitle)}
        throw Problem("Highlight some text first, then press ⌃⌥E. For a picture, press ⌃⌥S and draw a box around it.")
    }

    // MARK: Finding the highlight

    private func look() throws -> Object? {
        let focus=element(app,"AXFocusedUIElement")
        if let focus,string(focus,"AXSubrole")=="AXSecureTextField" {throw Problem("That is a password field, so Inky did not read it.")}
        for area in areas() {
            if let found=page(area) {return found}
        }
        guard let focus,let text=string(focus,"AXSelectedText"),!Self.blank(text) else {return nil}
        return native(focus,text)
    }

    /// Web pages around the focused element, the innermost frame first.
    private func areas() -> [AXUIElement] {
        var found:[AXUIElement]=[],next=element(app,"AXFocusedUIElement")
        for _ in 0..<60 {
            guard let item=next else {break}
            if string(item,"AXRole")=="AXWebArea" {found.append(item)}
            next=element(item,"AXParent")
        }
        if found.isEmpty,let window=window {
            // The address bar can have the focus while the page has the highlight.
            found=webAreas(in:window)
        }
        return found
    }

    private func body(_ area:AXUIElement) -> String? {
        guard let everything=ask(area,"AXTextMarkerRangeForUIElement",area),
              let body=ask(area,"AXStringForTextMarkerRange",everything) as? String,!Self.blank(body) else {return nil}
        return body
    }
    private func title(_ area:AXUIElement) -> String {
        [string(area,"AXTitle"),windowTitle].compactMap {$0}.first {!Self.blank($0)} ?? target.localizedName ?? "Web page"
    }
    private func page(_ area:AXUIElement) -> Object? {
        guard let range=value(area,"AXSelectedTextMarkerRange"),
              let text=ask(area,"AXStringForTextMarkerRange",range) as? String,!Self.blank(text) else {return nil}
        bounds=rect(ask(area,"AXBoundsForTextMarkerRange",range))
        let address=value(area,"AXURL") as? URL
        let title=title(area)
        // A PDF opened from this Mac keeps its page numbers when read as a file.
        if let address,address.isFileURL,address.pathExtension.lowercased()=="pdf",let file=document(address,text) {return file}
        guard let body=body(area) else {return selection(text,name:title)}
        var near:Int?
        if CFGetTypeID(range)==AXTextMarkerRangeGetTypeID(),let first=value(area,"AXStartTextMarker") {
            let start=AXTextMarkerRangeCopyStartMarker(range as! AXTextMarkerRange)
            if let before=ask(area,"AXTextMarkerRangeForUnorderedTextMarkers",[first,start] as CFArray) {
                near=(ask(area,"AXStringForTextMarkerRange",before) as? String).map {($0 as NSString).length}
            }
        }
        return result(title,[body],text,from:"page",near:near.map {(0,$0)})
    }

    private func native(_ focus:AXUIElement,_ text:String) -> Object {
        var near:Int?
        if let range=value(focus,"AXSelectedTextRange") {
            bounds=rect(ask(focus,"AXBoundsForRange",range))
            var place=CFRange()
            if CFGetTypeID(range)==AXValueGetTypeID(),AXValueGetValue(range as! AXValue,.cfRange,&place) {near=place.location}
        }
        let file=window.flatMap {string($0,"AXDocument")}.flatMap {URL(string:$0)}.flatMap {$0.isFileURL ? $0:nil}
        // Page numbers and the parts not on screen are only in the file itself.
        if let file,["pdf","doc","docx"].contains(file.pathExtension.lowercased()),let found=document(file,text) {return found}
        if let body=string(focus,"AXValue"),(body as NSString).length>(text as NSString).length,Self.locate(text,[body],near:nil) != nil {
            return result(file?.lastPathComponent ?? windowTitle ?? target.localizedName ?? "Text",[body],text,from:file==nil ? "app":"file",near:near.map {(0,$0)})
        }
        if let file,let found=document(file,text) {return found}
        if let window,let title=windowTitle {
            let around=visibleText(window)
            if Self.locate(text,[around],near:nil) != nil {return result(title,[around],text,from:"window",near:nil)}
        }
        return selection(text,name:windowTitle)
    }

    private func document(_ url:URL,_ text:String) -> Object? {
        file(url).map {result($0.name,$0.pages,text,from:"file",near:nil)}
    }
    private func file(_ url:URL,seconds:Double = .infinity) -> Source? {
        var folder:ObjCBool=false
        guard FileManager.default.fileExists(atPath:url.path,isDirectory:&folder),!folder.boolValue,
              let size=try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize,size<300_000_000,
              let data=try? Data(contentsOf:url,options:.mappedIfSafe) else {return nil}
        let reader=Reader()
        if seconds.isFinite {reader.deadline=Date().addingTimeInterval(seconds)}
        guard let pages=(try? reader.read(data,name:url.lastPathComponent))?["pages"] as? [String],pages.contains(where:{!Self.blank($0)}) else {return nil}
        return Source(name:url.lastPathComponent,pages:pages,from:"file",unread:reader.unread)
    }

    // MARK: What a snipped window shows

    struct Source {let name:String,pages:[String],from:String,unread:Int}
    /// The page, file or text at a place on the screen, best guess first.
    func sources(at box:CGRect,in frame:CGRect) -> [Source] {
        let windows=value(app,"AXWindows") as? [AXUIElement] ?? []
        picked=windows.first {item in
            guard let place=self.frame(item) else {return false}
            return abs(place.minX-frame.minX)<4&&abs(place.minY-frame.minY)<4&&abs(place.width-frame.width)<4&&abs(place.height-frame.height)<4
        }
        let middle=CGPoint(x:box.midX,y:box.midY)
        var found=look(at:middle)
        // See read(): some apps describe their pages only after being asked, and
        // the first answer about a web page is often empty.
        if found.isEmpty {
            let slow=Self.isChromium(target)
            if slow {Self.wake(pid)}
            let end=Date().addingTimeInterval(slow ? 5:0.7)
            while found.isEmpty,Date()<end {usleep(80_000);found=look(at:middle)}
        }
        return found
    }
    private func look(at point:CGPoint) -> [Source] {
        var path:[AXUIElement]=[],hit:AXUIElement?
        if AXUIElementCopyElementAtPosition(app,Float(point.x),Float(point.y),&hit) == .success {
            while let item=hit,path.count<60 {path.append(item);hit=element(item,"AXParent")}
        }
        var pages=path.filter {string($0,"AXRole")=="AXWebArea"}
        if pages.isEmpty,let window {
            pages=webAreas(in:window).filter {frame($0).map {$0.contains(point)} ?? false}
        }
        var out:[Source]=[]
        for area in pages {
            if let address=value(area,"AXURL") as? URL,address.isFileURL,address.pathExtension.lowercased()=="pdf",let file=file(address,seconds:8) {return [file]}
            if let body=body(area) {out.append(Source(name:title(area),pages:[body],from:"page",unread:0))}
        }
        if !out.isEmpty {return out}
        let open=window.flatMap {string($0,"AXDocument")}.flatMap {URL(string:$0)}.flatMap {$0.isFileURL ? $0:nil}
        if let open,["pdf","doc","docx"].contains(open.pathExtension.lowercased()),let file=file(open,seconds:8) {return [file]}
        for item in path where string(item,"AXRole")=="AXTextArea"&&string(item,"AXSubrole") != "AXSecureTextField" {
            if let text=string(item,"AXValue"),!Self.blank(text) {out.append(Source(name:open?.lastPathComponent ?? windowTitle ?? target.localizedName ?? "Text",pages:[text],from:open==nil ? "app":"file",unread:0))}
        }
        // A browser names a saved page's file before it describes the page. Wait
        // for the page, because the file is full of code.
        if out.isEmpty,let open,!["html","htm","xhtml","webarchive"].contains(open.pathExtension.lowercased()),let file=file(open,seconds:8) {out.append(file)}
        return out
    }
    private func webAreas(in window:AXUIElement) -> [AXUIElement] {
        var queue=[window],seen=0,found:[AXUIElement]=[]
        while seen<queue.count,seen<3000 {
            let item=queue[seen];seen+=1
            if string(item,"AXRole")=="AXWebArea" {found.append(item);continue}
            queue+=value(item,"AXChildren") as? [AXUIElement] ?? []
        }
        return found
    }
    private func frame(_ item:AXUIElement) -> CGRect? {
        var place=CGPoint.zero,size=CGSize.zero
        guard let a=value(item,"AXPosition"),let b=value(item,"AXSize"),CFGetTypeID(a)==AXValueGetTypeID(),CFGetTypeID(b)==AXValueGetTypeID(),
              AXValueGetValue(a as! AXValue,.cgPoint,&place),AXValueGetValue(b as! AXValue,.cgSize,&size) else {return nil}
        return CGRect(origin:place,size:size)
    }

    private func selection(_ text:String,name:String?) -> Object {
        result(name ?? target.localizedName ?? "Highlighted text",[text],text,from:"selection",near:nil)
    }

    private func result(_ name:String,_ pages:[String],_ text:String,from:String,near:(page:Int,start:Int)?) -> Object {
        let clean=text.trimmingCharacters(in:.whitespacesAndNewlines)
        var highlight:Object=["text":clean,"from":from,"app":target.localizedName ?? ""]
        if let place=Self.locate(clean,pages,near:near) {
            highlight["page"]=place.page
            highlight["start"]=place.start
            highlight["length"]=place.length
        }
        return ["name":name,"pages":pages,"highlight":highlight]
    }

    /// The same words can appear many times. `near` picks the ones highlighted.
    static func locate(_ text:String,_ pages:[String],near:(page:Int,start:Int)?) -> (page:Int,start:Int,length:Int)? {
        let words=text.split(whereSeparator:\.isWhitespace)
        guard !words.isEmpty else {return nil}
        // Line breaks differ between a selection and the text of its page.
        let pattern=words.prefix(40).map {NSRegularExpression.escapedPattern(for:String($0))}.joined(separator:"\\s+")
        guard let search=try? NSRegularExpression(pattern:pattern) else {return nil}
        var best:(page:Int,start:Int,length:Int)?,distance=Int.max
        for (i,page) in pages.enumerated() {
            for match in search.matches(in:page,range:NSRange(location:0,length:(page as NSString).length)) {
                let away=near.map {$0.page==i ? abs(match.range.location-$0.start):Int.max-1} ?? 0
                if away<distance {
                    distance=away
                    let length=words.count>40 ? min((text as NSString).length,(page as NSString).length-match.range.location):match.range.length
                    best=(i,match.range.location,length)
                }
                if near==nil {return best}
            }
        }
        return best
    }

    /// Every piece of text the window shows, in reading order.
    private func visibleText(_ window:AXUIElement) -> String {
        var parts:[String]=[],seen=0
        let end=Date().addingTimeInterval(2)
        func walk(_ item:AXUIElement,_ depth:Int) {
            seen+=1
            guard seen<6000,depth<60,Date()<end else {return}
            let role=string(item,"AXRole") ?? ""
            if string(item,"AXSubrole")=="AXSecureTextField" {return}
            if ["AXStaticText","AXTextArea","AXTextField"].contains(role),let text=string(item,"AXValue"),!Self.blank(text) {parts.append(text);return}
            for child in value(item,"AXChildren") as? [AXUIElement] ?? [] {walk(child,depth+1)}
        }
        walk(window,0)
        return parts.joined(separator:"\n")
    }

    // MARK: Apps that do not describe their text

    /// Presses ⌘C, takes the words and puts the clipboard back as it was.
    private func copied() -> String? {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier==pid else {return nil}
        let board=NSPasteboard.general,count=board.changeCount,kept=Self.contents(board)
        // The shortcut's own keys must be up, or the app sees a different one.
        let end=Date().addingTimeInterval(1)
        while Date()<end,!CGEventSource.flagsState(.combinedSessionState).intersection([.maskControl,.maskAlternate,.maskShift,.maskCommand]).isEmpty {usleep(20_000)}
        for down in [true,false] {
            let key=CGEvent(keyboardEventSource:nil,virtualKey:8,keyDown:down)
            key?.flags = .maskCommand
            key?.post(tap:.cghidEventTap)
        }
        let wait=Date().addingTimeInterval(0.7)
        while Date()<wait,board.changeCount==count {usleep(20_000)}
        guard board.changeCount != count else {return nil}
        usleep(40_000)
        let text=board.string(forType:.string)
        Self.restore(kept,to:board)
        return text.flatMap {Self.blank($0) ? nil:$0}
    }

    static func contents(_ board:NSPasteboard) -> [NSPasteboardItem] {
        (board.pasteboardItems ?? []).map {item in
            let copy=NSPasteboardItem()
            for type in item.types {if let data=item.data(forType:type) {copy.setData(data,forType:type)}}
            return copy
        }
    }
    static func restore(_ items:[NSPasteboardItem],to board:NSPasteboard) {
        board.clearContents()
        if !items.isEmpty {board.writeObjects(items)}
    }

    private static func isChromium(_ app:NSRunningApplication) -> Bool {
        guard let folder=app.bundleURL?.appendingPathComponent("Contents/Frameworks"),
              let names=try? FileManager.default.contentsOfDirectory(atPath:folder.path) else {return false}
        return names.contains {name in
            guard name.hasSuffix(" Framework.framework") else {return false}
            let versions=folder.appendingPathComponent(name)
            return name=="Electron Framework.framework" || ["Helpers","Libraries"].contains {FileManager.default.fileExists(atPath:versions.appendingPathComponent($0).path)}
        }
    }
    private static let lock=NSLock()
    private static var sleepers:[pid_t:DispatchWorkItem]=[:]
    /// Describing pages costs the browser some work, so it is switched off
    /// again when no highlight has been read there for ten minutes.
    private static func wake(_ pid:pid_t) {
        let app=AXUIElementCreateApplication(pid)
        var before:CFTypeRef?
        AXUIElementCopyAttributeValue(app,"AXEnhancedUserInterface" as CFString,&before)
        let mine=lock.withLock {sleepers[pid] != nil}
        // Something else, such as VoiceOver, already turned it on.
        if !mine,before as? Bool == true {return}
        AXUIElementSetAttributeValue(app,"AXManualAccessibility" as CFString,kCFBooleanTrue)
        AXUIElementSetAttributeValue(app,"AXEnhancedUserInterface" as CFString,kCFBooleanTrue)
        let off=DispatchWorkItem {
            AXUIElementSetAttributeValue(app,"AXEnhancedUserInterface" as CFString,kCFBooleanFalse)
            AXUIElementSetAttributeValue(app,"AXManualAccessibility" as CFString,kCFBooleanFalse)
            lock.withLock {sleepers[pid]=nil}
        }
        lock.withLock {sleepers[pid]?.cancel();sleepers[pid]=off}
        DispatchQueue.global().asyncAfter(deadline:.now()+600,execute:off)
    }

    // MARK: Accessibility values

    private var picked:AXUIElement?
    private var window:AXUIElement? {picked ?? element(app,"AXFocusedWindow") ?? element(app,"AXMainWindow") ?? (value(app,"AXWindows") as? [AXUIElement])?.first}
    private var windowTitle:String? {window.flatMap {string($0,"AXTitle")}.flatMap {Self.blank($0) ? nil:$0}}
    private func value(_ item:AXUIElement,_ name:String) -> CFTypeRef? {
        var out:CFTypeRef?
        return AXUIElementCopyAttributeValue(item,name as CFString,&out) == .success ? out:nil
    }
    private func string(_ item:AXUIElement,_ name:String) -> String? {value(item,name) as? String}
    private func element(_ item:AXUIElement,_ name:String) -> AXUIElement? {
        guard let found=value(item,name),CFGetTypeID(found)==AXUIElementGetTypeID() else {return nil}
        return (found as! AXUIElement)
    }
    private func ask(_ item:AXUIElement,_ name:String,_ input:CFTypeRef) -> CFTypeRef? {
        var out:CFTypeRef?
        return AXUIElementCopyParameterizedAttributeValue(item,name as CFString,input,&out) == .success ? out:nil
    }
    private func rect(_ found:CFTypeRef?) -> CGRect? {
        var place=CGRect.zero
        guard let found,CFGetTypeID(found)==AXValueGetTypeID(),AXValueGetValue(found as! AXValue,.cgRect,&place),place.width>0 else {return nil}
        return place
    }
    private static func blank(_ text:String) -> Bool {!text.contains {!$0.isWhitespace && $0 != "\u{fffc}"}}
}
