import AppKit
import ScreenCaptureKit

/// A sheet over every screen on which the reader draws a box.
/// Drag for a part of the screen, click for a whole window, Esc to stop.
final class SnipOverlay {
    /// Positions count from the top left of the main display, like windows do.
    typealias Done=(CGRect?)->Void
    private var sheets:[Sheet]=[]
    private var done:Done?
    /// So a sheet that is still fading is never in the picture.
    private(set) var numbers:Set<CGWindowID>=[]
    init(_ done:@escaping Done) {self.done=done}

    func show(alpha:Double=1) {
        sheets=NSScreen.screens.map {screen in
            let sheet=Sheet(screen)
            sheet.board.finish={[weak self] box in self?.finish(box)}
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
    func finish(_ box:NSRect?) {
        guard let done else {return}
        self.done=nil
        for sheet in sheets {sheet.orderOut(nil)}
        NSCursor.arrow.set()
        let top=NSScreen.screens.first?.frame.height ?? 0
        done(box.map {CGRect(x:$0.minX,y:top-$0.maxY,width:$0.width,height:$0.height)})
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
        var finish:((NSRect?)->Void)?
        private var start:NSPoint?,box=NSRect.zero
        override var acceptsFirstResponder:Bool {true}
        override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
        override func resetCursorRects() {addCursorRect(bounds,cursor:.crosshair)}
        override func mouseEntered(with event:NSEvent) {window?.makeKey()}
        override func mouseDown(with event:NSEvent) {start=convert(event.locationInWindow,from:nil);box = .zero}
        override func mouseDragged(with event:NSEvent) {
            guard let start else {return}
            let end=convert(event.locationInWindow,from:nil)
            box=NSRect(x:min(start.x,end.x),y:min(start.y,end.y),width:abs(start.x-end.x),height:abs(start.y-end.y)).intersection(bounds)
            needsDisplay=true
        }
        override func mouseUp(with event:NSEvent) {
            guard let start,let window else {return}
            self.start=nil
            // A click has no size. The window under it is found afterwards.
            let small=box.isNull || box.width<8 || box.height<8
            let picked=small ? NSRect(origin:start,size:.zero):box
            finish?(picked.offsetBy(dx:window.frame.minX,dy:window.frame.minY))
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
