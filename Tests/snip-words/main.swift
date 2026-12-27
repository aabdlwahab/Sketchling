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
for (line,unsure) in [("[kind: object; name: unknown]",true),("[kind: Photo; name: Unknown]",true),("[kind: object; name: Antikythera mechanism]",false),("[kind: chart; name: unknown]",false),("[kind: artwork; name: ]",true),("[kind: place; name: \"unknown\"",true),("[kind: photo; name: Unknown Pleasures]",false)] {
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
func draw(_ steps:(SnipOverlay.Board)->Void) -> CGRect?? {
    var answer:CGRect??=nil
    let sheet=SnipOverlay {answer = .some($0)}
    sheet.show(alpha:0)
    check(sheet.numbers.count==NSScreen.screens.count,"one sheet on every screen")
    steps(sheet.boards[0])
    return answer
}
var picked=draw {b in b.mouseDown(with:event(.leftMouseDown,400,500,b));b.mouseDragged(with:event(.leftMouseDragged,300,650,b));b.mouseUp(with:event(.leftMouseUp,300,650,b))}
check(picked==CGRect(x:300,y:top-650,width:100,height:150),"dragged up and left: \(String(describing:picked))")
picked=draw {b in b.mouseDown(with:event(.leftMouseDown,200,300,b));b.mouseDragged(with:event(.leftMouseDragged,202,301,b));b.mouseUp(with:event(.leftMouseUp,202,301,b))}
check(picked==CGRect(x:200,y:top-300,width:0,height:0),"a click has no size: \(String(describing:picked))")
picked=draw {b in b.keyDown(with:NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],timestamp:0,windowNumber:0,context:nil,characters:"\u{1b}",charactersIgnoringModifiers:"\u{1b}",isARepeat:false,keyCode:53)!)}
check(picked == .some(.none),"Esc stops")
picked=draw {b in b.mouseDown(with:event(.leftMouseDown,100,100,b));b.mouseDragged(with:event(.leftMouseDragged,99999,-50,b));b.mouseUp(with:event(.leftMouseUp,99999,-50,b))}
check(picked??.maxX==NSScreen.screens[0].frame.width&&picked??.maxY==top,"stays on the screen: \(String(describing:picked))")
exit(bad==0 ? 0:1)
