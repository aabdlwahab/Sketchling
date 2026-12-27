import AppKit
import ScreenCaptureKit

/// A sheet over every screen on which the reader draws a box and can write a
/// question about it. Drag for a part of the screen, click for a whole window,
/// Enter to go on, Esc to stop.
final class SnipOverlay {
    /// The box that was drawn, counted from the top left of the main display like
    /// windows are. Answers with the part it stands for, or nothing to stop.
    private let pick:(CGRect)->CGRect?
    /// The question, empty when there is none, or nothing after Esc.
    private var done:((String?)->Void)?
    private var sheets:[Sheet]=[]
    /// The sheets are never in the picture.
    private(set) var numbers:Set<CGWindowID>=[]
    init(pick:@escaping (CGRect)->CGRect?,done:@escaping (String?)->Void) {self.pick=pick;self.done=done}

    func show(alpha:Double=1) {
        sheets=NSScreen.screens.map {screen in
            let sheet=Sheet(screen)
            sheet.board.began={[weak self,weak sheet] in
                for other in self?.sheets ?? [] where other !== sheet {other.board.clear()}
            }
            sheet.board.drawn={[weak self,weak sheet] box in
                guard let self,let sheet else {return}
                guard let part=self.pick(Self.flipped(box.offsetBy(dx:sheet.frame.minX,dy:sheet.frame.minY))) else {return self.finish(nil)}
                sheet.board.ask(about:Self.flipped(part).offsetBy(dx:-sheet.frame.minX,dy:-sheet.frame.minY))
            }
            sheet.board.finish={[weak self] question in self?.finish(question)}
            sheet.alphaValue=alpha
            sheet.orderFrontRegardless()
            return sheet
        }
        numbers=Set(sheets.compactMap {CGWindowID(exactly:$0.windowNumber)})
        let mouse=NSEvent.mouseLocation
        // An invisible sheet is a test, which leaves the keyboard alone.
        if alpha>0 {(sheets.first {$0.frame.contains(mouse)} ?? sheets.first)?.makeKey()}
        NSCursor.crosshair.set()
    }
    /// Between counting from the top, like windows, and from the bottom, like views.
    private static func flipped(_ box:CGRect) -> CGRect {
        CGRect(x:box.minX,y:(NSScreen.screens.first?.frame.height ?? 0)-box.maxY,width:box.width,height:box.height)
    }
    func finish(_ question:String?) {
        guard let done else {return}
        self.done=nil
        for sheet in sheets {sheet.orderOut(nil)}
        NSCursor.arrow.set()
        done(question)
    }
    var boards:[Board] {sheets.map(\.board)}

    private final class Sheet:NSPanel {
        let board=Board()
        override var canBecomeKey:Bool {true}
        init(_ screen:NSScreen) {
            // Not activating: the app being read stays in front, menus stay open.
            super.init(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            isReleasedWhenClosed=false
            level = .screenSaver
            collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
            backgroundColor = .clear
            isOpaque=false
            hidesOnDeactivate=false
            acceptsMouseMovedEvents=true
            contentView=board
            makeFirstResponder(board)
        }
    }

    final class Board:NSView {
        var began:(()->Void)?,drawn:((NSRect)->Void)?,finish:((String?)->Void)?
        let question=Question()
        private var start:NSPoint?,box=NSRect.zero
        override var acceptsFirstResponder:Bool {true}
        override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
        override func resetCursorRects() {addCursorRect(bounds,cursor:.crosshair)}
        override func mouseEntered(with event:NSEvent) {window?.makeKey()}
        override func mouseDown(with event:NSEvent) {
            began?()
            clear()
            start=convert(event.locationInWindow,from:nil)
        }
        /// Takes the box away. A question that was started stays for the next one.
        func clear() {
            start=nil;box = .zero
            question.removeFromSuperview()
            needsDisplay=true
        }
        func ask(about part:NSRect) {
            box=part
            question.frame=Self.place(Question.size,by:part.intersection(bounds),in:NSRect(x:12,y:12,width:bounds.width-24,height:bounds.height-52))
            question.send={[weak self] in self?.finish?($0)}
            addSubview(question)
            needsDisplay=true
            window?.makeFirstResponder(question.field)
            // Taking up a question again selects all of it. Go on at its end instead.
            question.field.currentEditor()?.selectedRange=NSRange(location:question.field.stringValue.utf16.count,length:0)
        }
        /// Under the box, or over it, or inside when the box fills the screen.
        static func place(_ size:NSSize,by box:NSRect,in room:NSRect) -> NSRect {
            var y=box.minY-12-size.height
            if y<room.minY {y=box.maxY+12}
            if y+size.height>room.maxY {y=max(box.minY,room.minY)+12}
            return NSRect(x:min(max(box.midX-size.width/2,room.minX),room.maxX-size.width),y:y,width:size.width,height:size.height)
        }
        override func mouseDragged(with event:NSEvent) {
            guard let start else {return}
            let end=convert(event.locationInWindow,from:nil)
            box=NSRect(x:min(start.x,end.x),y:min(start.y,end.y),width:abs(start.x-end.x),height:abs(start.y-end.y)).intersection(bounds)
            needsDisplay=true
        }
        override func mouseUp(with event:NSEvent) {
            guard let start else {return}
            self.start=nil
            // A click has no size. The window under it is found afterwards.
            let small=box.isNull || box.width<8 || box.height<8
            drawn?(small ? NSRect(origin:start,size:.zero):box)
        }
        override func rightMouseDown(with event:NSEvent) {finish?(nil)}
        override func keyDown(with event:NSEvent) {if event.keyCode==53 {finish?(nil)}}
        override func cancelOperation(_ sender:Any?) {finish?(nil)}
        override func draw(_ dirty:NSRect) {
            NSColor(red:0.07,green:0.08,blue:0.2,alpha:0.28).setFill()
            bounds.fill()
            if box.width>0,box.height>0 {
                // Clear, but still ours, so the click never reaches the app below.
                NSColor(white:1,alpha:0.004).setFill()
                box.fill(using:.copy)
                NSColor(red:0.286,green:0.365,blue:0.953,alpha:1).setStroke()
                let edge=NSBezierPath(rect:box.insetBy(dx:-1,dy:-1))
                edge.lineWidth=2
                edge.stroke()
                return
            }
            let hint=NSAttributedString(string:"Drag around what you want explained   ·   Click for a whole window   ·   Esc to cancel",attributes:[.font:NSFont.systemFont(ofSize:14,weight:.semibold),.foregroundColor:NSColor.white])
            let size=hint.size(),pill=NSRect(x:bounds.midX-size.width/2-18,y:bounds.maxY-110,width:size.width+36,height:38)
            NSColor(red:0.098,green:0.106,blue:0.251,alpha:0.94).setFill()
            NSBezierPath(roundedRect:pill,xRadius:19,yRadius:19).fill()
            hint.draw(at:NSPoint(x:pill.minX+18,y:pill.midY-size.height/2))
        }
    }
}

/// Where the reader can write a question about the box. Enter without one asks
/// for an explanation.
final class Question:NSView,NSTextFieldDelegate {
    static let size=NSSize(width:440,height:50)
    /// The question, or nothing after Esc.
    var send:((String?)->Void)?
    let field=NSTextField()
    private let button=NSButton()
    init() {
        super.init(frame:NSRect(origin:.zero,size:Self.size))
        wantsLayer=true
        layer?.backgroundColor=NSColor(red:1,green:0.996,blue:0.973,alpha:1).cgColor
        layer?.cornerRadius=14
        layer?.cornerCurve = .continuous
        shadow=NSShadow()
        layer?.shadowOpacity=0.3;layer?.shadowRadius=14;layer?.shadowOffset=CGSize(width:0,height:-4)
        // The sheet is light in the dark mode too, like the panel.
        appearance=NSAppearance(named:.aqua)
        field.placeholderString="Ask a question, or press Enter to explain"
        field.setAccessibilityLabel("Question about this part of the screen")
        field.font=NSFont.systemFont(ofSize:15)
        field.textColor=NSColor(red:0.098,green:0.106,blue:0.251,alpha:1)
        field.isBordered=false
        field.drawsBackground=false
        field.focusRingType = .none
        field.usesSingleLineMode=true
        field.cell?.isScrollable=true
        field.delegate=self
        field.frame=NSRect(x:16,y:14,width:Self.size.width-126,height:22)
        button.isBordered=false
        button.wantsLayer=true
        button.layer?.backgroundColor=NSColor(red:0.286,green:0.365,blue:0.953,alpha:1).cgColor
        button.layer?.cornerRadius=9
        button.frame=NSRect(x:Self.size.width-100,y:9,width:91,height:32)
        button.target=self;button.action=#selector(submit)
        addSubview(field);addSubview(button)
        name()
    }
    required init?(coder:NSCoder) {nil}
    private var text:String {String(field.stringValue.trimmingCharacters(in:.whitespacesAndNewlines).prefix(4000))}
    private func name() {
        button.attributedTitle=NSAttributedString(string:(text.isEmpty ? "Explain":"Ask")+"  ⏎",attributes:[.font:NSFont.systemFont(ofSize:13,weight:.semibold),.foregroundColor:NSColor.white])
    }
    @objc func submit() {send?(text)}
    func controlTextDidChange(_ note:Notification) {name()}
    func control(_ control:NSControl,textView:NSTextView,doCommandBy command:Selector) -> Bool {
        switch command {
        case #selector(NSResponder.insertNewline(_:)):submit()
        case #selector(NSResponder.cancelOperation(_:)):send?(nil)
        default:return false
        }
        return true
    }
    // The edge around the field belongs to it, and does not start a new box.
    override func mouseDown(with event:NSEvent) {window?.makeFirstResponder(field)}
    override func resetCursorRects() {addCursorRect(bounds,cursor:.arrow)}
}

/// What is on the screen: the picked part, and the window it belongs to.
enum Screenshot {
    struct Window {
        let id:CGWindowID,pid:pid_t,frame:CGRect,title:String
    }
    /// The front window at the middle of the box, leaving out menus and Inky's own sheets.
    static func window(at box:CGRect,not own:Set<CGWindowID>) -> Window? {
        let middle=CGPoint(x:box.midX,y:box.midY)
        return windows(not:own).first {$0.frame.contains(middle)}
    }
    static func windows(not own:Set<CGWindowID>=[]) -> [Window] {
        let list=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] ?? []
        return list.compactMap {entry in
            guard let id=entry[kCGWindowNumber as String] as? CGWindowID,!own.contains(id),
                  let pid=entry[kCGWindowOwnerPID as String] as? pid_t,
                  (entry[kCGWindowLayer as String] as? Int ?? 0)<20,(entry[kCGWindowAlpha as String] as? Double ?? 1)>0.05,
                  let place=entry[kCGWindowBounds as String],let frame=CGRect(dictionaryRepresentation:place as! CFDictionary),
                  frame.width>60,frame.height>40 else {return nil}
            return Window(id:id,pid:pid,frame:frame,title:entry[kCGWindowName as String] as? String ?? "")
        }
    }
    /// The box as it looks now, over all windows.
    static func part(_ box:CGRect,not own:Set<CGWindowID>) async throws -> CGImage {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
        guard let display=content.displays.max(by:{$0.frame.intersection(box).size.area<$1.frame.intersection(box).size.area}) else {throw Problem("Inky could not see the screen.")}
        let visible=box.intersection(display.frame)
        guard visible.width>=1,visible.height>=1 else {throw Problem("Inky could not see that part of the screen.")}
        let filter=SCContentFilter(display:display,excludingWindows:content.windows.filter {own.contains($0.windowID)})
        return try await take(filter,visible.offsetBy(dx:-display.frame.minX,dy:-display.frame.minY))
    }
    /// A whole window, or a part of it, even where another window covers it.
    static func window(_ id:CGWindowID,part box:CGRect?=nil) async throws -> CGImage {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:false)
        guard let window=content.windows.first(where:{$0.windowID==id}) else {throw Problem("That window is gone.")}
        let all=CGRect(origin:.zero,size:window.frame.size)
        return try await take(SCContentFilter(desktopIndependentWindow:window),box.map {$0.offsetBy(dx:-window.frame.minX,dy:-window.frame.minY)} ?? all)
    }
    private static func take(_ filter:SCContentFilter,_ part:CGRect) async throws -> CGImage {
        let config=SCStreamConfiguration(),scale=Double(filter.pointPixelScale)
        config.sourceRect=part
        config.width=max(1,Int(part.width*scale))
        config.height=max(1,Int(part.height*scale))
        config.showsCursor=false
        config.ignoreShadowsSingleWindow=true
        return try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:config)
    }
    /// As teachers and the library take pictures: JPEG, at most 1600 pixels a side.
    /// With `least`, the short side keeps that many pixels, however long the other is.
    static func jpeg(_ image:CGImage, most:Double=1600, least:Double=0) throws -> String {
        let long=Double(max(image.width,image.height)),short=Double(min(image.width,image.height))
        let shrink=min(1,max(most/long,least/short))
        let width=max(1,Int(Double(image.width)*shrink)),height=max(1,Int(Double(image.height)*shrink))
        guard let canvas=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else {throw Problem("Could not keep that picture.")}
        canvas.setFillColor(.white)
        canvas.fill(CGRect(x:0,y:0,width:width,height:height))
        canvas.interpolationQuality = .high
        canvas.draw(image,in:CGRect(x:0,y:0,width:width,height:height))
        guard let small=canvas.makeImage(),let data=NSBitmapImageRep(cgImage:small).representation(using:.jpeg,properties:[.compressionFactor:0.88]) else {throw Problem("Could not keep that picture.")}
        return "data:image/jpeg;base64,"+data.base64EncodedString()
    }
}
private extension CGSize {var area:Double {width*height}}
