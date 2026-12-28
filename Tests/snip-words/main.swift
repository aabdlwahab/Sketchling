// The parts of a snip that need no permission: finding words that were read a
// little wrong, and drawing the box. Run by Tests/snip-words.sh.
import AppKit
setvbuf(stdout,nil,_IONBF,0)
var bad=0
func check(_ ok:Bool,_ what:String) {print(ok ? "ok  ":"FAIL",what);if !ok {bad+=1}}
func words(_ pages:[String],_ place:WordIndex.Place?) -> String {place.map {(pages[$0.page] as NSString).substring(with:NSRange(location:$0.start,length:$0.length))} ?? "nothing"}

let story=(1...200).map {"Section \($0). The harbour keeps record \($0) of every boat that left before sunrise."}
let pages=[story[..<100].joined(separator:"\n"),story[100...].joined(separator:"\n")+"\n👩‍🔬 Café owners — naïve or not — paid the résumé fee twice in Zürich.\nالقمر يسحب ماء البحر كل يوم نحو الشاطئ البعيد\n海は月に引かれて毎日動きます"]
var began=Date()
let index=WordIndex(pages)
var place=index.find("The harb0ur keeps record 150 of every\nboat that left bef0re sunrise.",near:index.find("Section 150. The harbour")?.word)
check(place?.page==1&&words(pages,place).contains("record 150 of"),"wrong letters, repeated text: "+words(pages,place))
place=index.find("Cafe owners naive or not paid the resume fee twice")
check(words(pages,place)=="Café owners — naïve or not — paid the résumé fee twice","accents after an emoji: "+words(pages,place))
check(place?.alone==true,"found once")
place=index.find("القمر يسحب ماء البحر كل يوم")
check(words(pages,place)=="القمر يسحب ماء البحر كل يوم","Arabic: "+words(pages,place))
place=index.find("月に引かれて毎日")
check(words(pages,place)=="月に引かれて毎日","Japanese: "+words(pages,place))
check(index.find("quarterly revenue grew in every region we serve")==nil,"other text is not found")
check(index.find("of every")==nil&&index.find("")==nil,"too short to be sure")
check(index.find("that left before sunrise")?.alone==false,"repeated words are not certain")
check(WordIndex([]).find("a b c d")==nil&&WordIndex([""]).find("a b c d")==nil,"empty document")
check(WordIndex.adds("12 percent\nRecovery was fastest",to:"Recovery was fastest where nets were banned"),"a number only in the picture counts")
check(!WordIndex.adds("Rec0very was fastest where nets were banned",to:"Recovery was fastest where nets were banned"),"one word read wrong does not")
began=Date()
let long=(0..<300).map {p in (0..<500).map {"word\((p*500+$0)*7919%150001)"}.joined(separator:" ")},big=WordIndex(long)
let ask=long[211].split(separator:" ")[100..<140].joined(separator:" ")
place=big.find(ask)
check(place?.page==211&&words(long,place)==ask,"300 pages in \(Int(Date().timeIntervalSince(began)*1000)) ms")

// What the teacher says the picture is.
func note(_ line:String) -> (String,Bool?) {let r=Highlight.reply("It is old.\n\n"+line);return (r["answer"] as! String,r["unsure"] as? Bool)}
for (line,unsure) in [("[kind: object; name: unknown]",true),("[kind: photo; name: unknown].",true),("**[kind: diagram; answered: A].**",false),("[kind: Photo; name: Unknown]",true),("[kind: object; name: Antikythera mechanism]",false),("[kind: chart; name: unknown]",false),("[kind: artwork; name: ]",true),("[kind: place; name: \"unknown\"",true),("[kind: photo; name: Unknown Pleasures]",false),("[kind: photo; answered: no]",true),("[kind: Photo; answered: Yes]",false),("[kind: chart; answered: no]",false),("[kind: place; name: unknown; answered: yes]",false)] {
    check(note(line)==("It is old.",unsure),line)
}
check(Highlight.reply("Plain words [see page 3].")["answer"] as? String=="Plain words [see page 3].","other brackets stay")
let iso=ISO8601DateFormatter()
check(PictureSearch.month(iso.date(from:"2027-01-01T05:00:00Z")!)=="2026-12","months end when Google's do")

// The sheet, invisible and without touching the mouse.
let app=NSApplication.shared
app.setActivationPolicy(.accessory)
let top=NSScreen.screens[0].frame.height
func event(_ kind:NSEvent.EventType,_ x:Double,_ y:Double,_ board:SnipOverlay.Board) -> NSEvent {
    NSEvent.mouseEvent(with:kind,location:NSPoint(x:x,y:y),modifierFlags:[],timestamp:0,windowNumber:board.window!.windowNumber,context:nil,eventNumber:0,clickCount:1,pressure:1)!
}
/// Every box that was drawn, and how it ended: a question, "" for only Enter, nil for Esc.
func draw(part:@escaping(CGRect)->CGRect?={$0},_ steps:(SnipOverlay.Board)->Void) -> (boxes:[CGRect],end:String??) {
    var boxes:[CGRect]=[],end:String??=nil
    let sheet=SnipOverlay(pick:{boxes.append($0);return part($0)},done:{end = .some($0)})
    sheet.show(alpha:0)
    check(sheet.numbers.count==NSScreen.screens.count,"one sheet on every screen")
    steps(sheet.boards[0])
    sheet.finish(nil)
    return (boxes,end)
}
func drag(_ b:SnipOverlay.Board,_ x:Double,_ y:Double,_ toX:Double,_ toY:Double) {
    b.mouseDown(with:event(.leftMouseDown,x,y,b));b.mouseDragged(with:event(.leftMouseDragged,toX,toY,b));b.mouseUp(with:event(.leftMouseUp,toX,toY,b))
}
/// Types into the field the way keys do, through its editor.
func type(_ text:String,_ b:SnipOverlay.Board) {(b.question.field.currentEditor() as? NSTextView)?.insertText(text,replacementRange:NSRange(location:NSNotFound,length:0))}
func press(_ command:Selector,_ b:SnipOverlay.Board) {(b.question.field.currentEditor() as? NSTextView)?.doCommand(by:command)}
let enter=#selector(NSResponder.insertNewline(_:)),escape=#selector(NSResponder.cancelOperation(_:))

var drawn=draw {b in
    check(b.question.superview==nil,"no field before the box")
    drag(b,400,500,300,650)
    check(b.question.superview===b&&b.question.field.currentEditor() != nil,"the field is ready to type in")
    press(enter,b)
}
check(drawn.boxes==[CGRect(x:300,y:top-650,width:100,height:150)],"dragged up and left: \(drawn.boxes)")
check(drawn.end == .some(""),"only Enter: no question")
drawn=draw {b in drag(b,300,500,400,650);type("  How fast? ",b);press(enter,b)}
check(drawn.end == .some("How fast?"),"a question: \(String(describing:drawn.end))")
drawn=draw {b in drag(b,300,500,400,650);type("How",b);drag(b,500,500,600,650);type("ever",b);press(enter,b)}
check(drawn.boxes.count==2&&drawn.boxes[1].minX==500&&drawn.end == .some("However"),"a new box keeps the question: \(drawn)")
drawn=draw {b in drag(b,300,500,400,650);type("How",b);press(escape,b)}
check(drawn.end == .some(nil),"Esc in the field stops")
drawn=draw(part:{_ in CGRect(x:100,y:top-700,width:500,height:400)}) {b in
    drag(b,200,300,202,301)
    check(b.question.frame.midX==350&&b.question.frame.maxY==288,"a clicked window has the field under it: \(b.question.frame)")
    press(enter,b)
}
check(drawn.boxes==[CGRect(x:200,y:top-300,width:0,height:0)]&&drawn.end == .some(""),"a click has no size: \(drawn.boxes)")
drawn=draw(part:{_ in nil}) {b in drag(b,200,300,200,300)}
check(drawn.end == .some(nil),"a click on nothing stops")
drawn=draw {b in b.keyDown(with:NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],timestamp:0,windowNumber:0,context:nil,characters:"\u{1b}",charactersIgnoringModifiers:"\u{1b}",isARepeat:false,keyCode:53)!)}
check(drawn.end == .some(nil)&&drawn.boxes.isEmpty,"Esc before a box stops")
drawn=draw {b in drag(b,100,100,99999,-50)}
check(drawn.boxes[0].maxX==NSScreen.screens[0].frame.width&&drawn.boxes[0].maxY==top,"stays on the screen: \(drawn.boxes)")
let room=NSRect(x:12,y:12,width:976,height:748),size=NSSize(width:440,height:50)
for (box,want,what) in [(NSRect(x:300,y:300,width:200,height:200),NSPoint(x:180,y:238),"under the box"),(NSRect(x:900,y:20,width:80,height:200),NSPoint(x:548,y:232),"over a box at the bottom right"),(NSRect(x:0,y:0,width:1000,height:800),NSPoint(x:280,y:24),"inside a box as big as the screen")] {
    check(SnipOverlay.Board.place(size,by:box,in:room).origin==want,"the field is \(what)")
}
// A picture of the sheet, for looking at it: SNIP_SHEET=<file.png>
if let file=ProcessInfo.processInfo.environment["SNIP_SHEET"] {
    _=draw {b in
        b.setFrameSize(NSSize(width:900,height:560))
        drag(b,250,250,650,480);type(ProcessInfo.processInfo.environment["SNIP_TEXT"] ?? "",b)
        guard let map=b.bitmapImageRepForCachingDisplay(in:b.bounds) else {return}
        b.cacheDisplay(in:b.bounds,to:map)
        try? map.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:file))
    }
}
exit(bad==0 ? 0:1)
