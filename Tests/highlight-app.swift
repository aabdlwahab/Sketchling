// A small app with highlighted text in it, for Tests/highlight.sh and snip.sh:
//   highlight-app web|text|pdf <file> <words to highlight> [which occurrence]
// It stays out of the way: no Dock icon, never active, its window off screen.
import Cocoa
import PDFKit
import WebKit

final class TestApp: NSApplication {
    static var focus:NSView?
    // The system only reports a focused element for the active app.
    override var accessibilityFocusedUIElement:Any? {Self.focus ?? super.accessibilityFocusedUIElement}
}
let arguments=CommandLine.arguments,kind=arguments[1],file=URL(fileURLWithPath:arguments[2]),words=arguments[3]
let which=arguments.count>4 ? Int(arguments[4])!:0
let app=TestApp.shared
app.setActivationPolicy(.accessory)
let spot=ProcessInfo.processInfo.environment["HIGHLIGHT_APP_AT"]?.split(separator:",").compactMap {Double($0)} ?? [-3000,100]
let window=NSWindow(contentRect:NSRect(x:spot[0],y:spot[1],width:spot.count>3 ? spot[2]:900,height:spot.count>3 ? spot[3]:700),styleMask:[.titled],backing:.buffered,defer:false)
window.title=file.deletingPathExtension().lastPathComponent
// Still there when the person at this Mac changes Spaces during a test.
window.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
func place(_ text:String)->NSRange {
    var found=NSRange(location:0,length:0)
    for _ in 0...which {
        let from=found.upperBound
        found=(text as NSString).range(of:words,range:NSRange(location:from,length:(text as NSString).length-from))
    }
    return found
}
final class Loaded:NSObject,WKNavigationDelegate {
    func webView(_ web:WKWebView,didFinish:WKNavigation!) {
        let script="""
        const all=[...document.querySelectorAll('[data-pick]')].filter(e=>e.textContent===words),range=document.createRange()
        range.selectNodeContents(all[which]);all[which].scrollIntoView({block:"center"});getSelection().removeAllRanges();getSelection().addRange(range);return document.title
        """
        web.callAsyncJavaScript(script,arguments:["words":words,"which":which],in:nil,in:.page){if case .success(let title)=$0 {window.title=title as? String ?? ""}}
    }
}
let loaded=Loaded()
switch kind {
case "web":
    let web=WKWebView(frame:.zero)
    web.navigationDelegate=loaded
    window.contentView=web
    web.loadFileURL(file,allowingReadAccessTo:file)
case "text":
    let view=NSTextView()
    view.string=try! String(contentsOf:file,encoding:.utf8)
    view.setSelectedRange(place(view.string))
    window.contentView=view
    window.representedURL=file
    DispatchQueue.main.async {view.scrollRangeToVisible(view.selectedRange())}
    TestApp.focus=view
default:
    let view=PDFView(),document=PDFDocument(url:file)!
    view.document=document
    window.contentView=view
    window.representedURL=file
    view.setCurrentSelection(document.findString(words,withOptions:.literal)[which],animate:false)
    DispatchQueue.main.async {if let words=view.currentSelection {view.go(to:words)}}
    TestApp.focus=view.documentView
}
if ProcessInfo.processInfo.environment["HIGHLIGHT_APP_FRONT"] != nil {window.level = .floating;window.orderFrontRegardless()} else {window.orderBack(nil)}
/// The window as it looks, drawn by itself, for when the screen is locked.
func draw(to file:String) {
    guard let frame=window.contentView?.superview else {return}
    func save(_ page:NSImage?) {
        guard let sheet=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:Int(frame.bounds.width*2),pixelsHigh:Int(frame.bounds.height*2),bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0) else {return}
        sheet.size=frame.bounds.size
        frame.cacheDisplay(in:frame.bounds,to:sheet)
        if let page,let view=window.contentView {
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:sheet)
            page.draw(in:view.frame)
            NSGraphicsContext.restoreGraphicsState()
        }
        try? sheet.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:file),options:.atomic)
    }
    if let web=window.contentView as? WKWebView {web.takeSnapshot(with:nil) {image,_ in save(image)}}
    else if let view=window.contentView as? PDFView,let page=view.currentSelection?.pages.first {
        // PDFView paints its pages later and elsewhere, so paint the page here.
        let box=page.bounds(for:.mediaBox),area=view.bounds,scale=area.height/box.height
        save(NSImage(size:area.size,flipped:false) {_ in
            NSColor.white.setFill();area.fill()
            let context=NSGraphicsContext.current!.cgContext
            context.scaleBy(x:scale,y:scale)
            page.draw(with:.mediaBox,to:context)
            return true
        })
    } else {save(nil)}
}
if let file=ProcessInfo.processInfo.environment["HIGHLIGHT_APP_PICTURE"] {DispatchQueue.main.asyncAfter(deadline:.now()+1.5) {draw(to:file)}}
DispatchQueue.main.asyncAfter(deadline:.now()+(Double(ProcessInfo.processInfo.environment["HIGHLIGHT_APP_SECONDS"] ?? "") ?? 60)){exit(0)}
app.run()
