import AppKit
import Vision

/// Words of a document with their places, to find a passage again from what
/// was read off the screen, which can have a few letters wrong.
struct WordIndex {
    struct Place {let page:Int,start:Int,length:Int,word:Int,alone:Bool}
    private struct Word {let page:Int,start:Int,end:Int}
    private var words:[Word]=[],keys:[Int]=[],groups:[Int:[Int32]]=[:]
    private static let size=3

    init(_ pages:[String]) {
        for (i,page) in pages.enumerated() {
            Self.split(page) {key,start,end in keys.append(key);words.append(Word(page:i,start:start,end:end))}
        }
        guard keys.count>=Self.size else {return}
        for i in 0...(keys.count-Self.size) {groups[Self.key(keys,i),default:[]].append(Int32(i))}
    }
    private static func key(_ keys:[Int],_ i:Int) -> Int {
        var hash=Hasher()
        for k in i..<(i+size) {hash.combine(keys[k])}
        return hash.finalize()
    }
    /// Letters and digits only, without case or accents. Offsets are UTF-16.
    private static func split(_ text:String,_ found:(Int,Int,Int)->Void) {
        var at=0,start=0,word=""
        func end() {
            guard !word.isEmpty else {return}
            found(word.folding(options:[.caseInsensitive,.diacriticInsensitive],locale:nil).hashValue,start,at)
            word=""
        }
        for scalar in text.unicodeScalars {
            // Chinese and Japanese have no spaces, so each sign is a word.
            let sign=(0x3040...0x30ff).contains(scalar.value) || (0x3400...0x9fff).contains(scalar.value)
            if sign {end()}
            if sign || scalar.properties.isAlphabetic || scalar.properties.numericType != nil || scalar.properties.isDiacritic&&(!word.isEmpty) {
                if word.isEmpty {start=at}
                word.unicodeScalars.append(scalar)
            } else {end()}
            at+=scalar.value>0xffff ? 2:1
            if sign {end()}
        }
        end()
    }
    static func count(_ text:String) -> Int {var n=0;split(text) {_,_,_ in n+=1};return n}

    /// Whether a text has numbers, or a good part of its words, that the other
    /// text does not have. A few letters read wrong are not enough.
    static func adds(_ text:String,to other:String) -> Bool {
        var known=Set<Int>(),missing=0,total=0,number=false
        split(other) {key,_,_ in known.insert(key)}
        let units=text as NSString
        split(text) {key,start,end in
            total+=1
            guard !known.contains(key) else {return}
            missing+=1
            if units.substring(with:NSRange(location:start,length:end-start)).allSatisfy(\.isNumber) {number=true}
        }
        return number || Double(missing)>Double(total)*0.3
    }

    /// Where most of the text appears. `near` decides between equal places.
    func find(_ text:String,near:Int?=nil) -> Place? {
        var query:[Int]=[]
        Self.split(text) {key,_,_ in query.append(key)}
        let total=query.count-Self.size+1
        guard total>0,!groups.isEmpty else {return nil}
        // Words of one passage keep the same distance to their places.
        var lanes:[Int:[(ask:Int,at:Int)]]=[:]
        for i in 0..<total {
            guard let places=groups[Self.key(query,i)],places.count<4000 || total<4 else {continue}
            for at in places {lanes[(Int(at)-i)>>3,default:[]].append((i,Int(at)))}
        }
        var found:[(hits:[(ask:Int,at:Int)],votes:Int)]=[]
        for (lane,hits) in lanes {
            // A passage can sit on the border of two lanes. Count it once.
            let next=lanes[lane+1] ?? [],before=lanes[lane-1]?.count ?? 0
            if before>hits.count || before==hits.count&&before>0&&next.isEmpty {continue}
            let all=hits+next
            found.append((all,Set(all.map(\.ask)).count))
        }
        guard let most=found.map(\.votes).max(),Double(most)>=max(1,Double(total)*0.35) else {return nil}
        let equal=found.filter {Double($0.votes)>=Double(most)*0.9}
        guard let best=equal.min(by:{a,b in
            if let near {return abs(a.hits[0].at-near)<abs(b.hits[0].at-near)}
            return a.votes != b.votes ? a.votes>b.votes:a.hits[0].at<b.hits[0].at
        }) else {return nil}
        let first=best.hits.min {$0.ask<$1.ask}!,last=best.hits.max {$0.ask<$1.ask}!
        let page=words[first.at].page
        var from=first.at,to=max(last.at+Self.size-1,first.at)
        // Words at the edges that were read wrong still belong to it.
        from=max(0,from-first.ask);to=min(words.count-1,to+(total-1-last.ask))
        while words[from].page<page {from+=1}
        while words[to].page>page {to-=1}
        return Place(page:page,start:words[from].start,length:words[to].end-words[from].start,word:from,alone:equal.count==1)
    }
}

/// Works out what a snip belongs to, so the teacher gets the page around it:
/// the web page or file in that window, or else the words the window shows.
struct SnipReader {
    struct Line {let text:String,box:CGRect}
    let box:CGRect,window:Screenshot.Window?,picture:CGImage,surroundings:CGImage?

    func read() throws -> Object {
        var shown:[Line]=[],inside:[Line]=[],sources:[PageReader.Source]=[],image:Result<String,Error>?
        let app=window.flatMap {NSRunningApplication(processIdentifier:$0.pid)}
        let own=window?.pid==getpid()
        DispatchQueue.concurrentPerform(iterations:3) {job in
            switch job {
            case 0:
                inside=Self.lines(picture,at:box)
                image=Result {try Screenshot.jpeg(picture)}
            case 1:if let surroundings,let window {shown=Self.lines(surroundings,at:window.frame)}
            default:
                // Asking its own windows from here could wait for itself.
                if let app,let window,!own,AXIsProcessTrusted() {sources=PageReader(app).sources(at:box,in:window.frame)}
            }
        }
        let text=inside.map(\.text).joined(separator:"\n")
        let title=[window?.title,app?.localizedName].compactMap {$0}.first {!$0.isEmpty} ?? "Screen snip"
        // The words nearest to the box tell which part of a long page this is.
        let around=shown.filter {WordIndex.count($0.text)>=4}.sorted {Self.gap($0.box,box)<Self.gap($1.box,box)}.prefix(40)
        for source in sources {
            let index=WordIndex(source.pages)
            var near:WordIndex.Place?,matched=0
            for line in around {
                guard let place=index.find(line.text) else {continue}
                matched+=1
                if near==nil,place.alone {near=place}
                if near != nil {break}
            }
            let found=index.find(text,near:near?.word)
            // A page whose words are nowhere in its window is not what is shown,
            // for example the menus around a document drawn as a picture.
            if matched==0,found==nil,around.count>=3 {continue}
            return result(source.name,source.pages,text,source.from,found:found,near:near,unread:source.unread,app:app,image:try image!.get())
        }
        let words=shown.map(\.text).joined(separator:"\n")
        if !words.isEmpty {
            let index=WordIndex([words])
            let near=around.lazy.compactMap {index.find($0.text)}.first
            return result(title,[words],text,"window",found:index.find(text,near:near?.word),near:near,unread:0,app:app,image:try image!.get())
        }
        return result(title,[text],text,"selection",found:nil,near:nil,unread:0,app:app,image:try image!.get())
    }

    private func result(_ name:String,_ pages:[String],_ text:String,_ from:String,found:WordIndex.Place?,near:WordIndex.Place?,unread:Int,app:NSRunningApplication?,image:String) -> Object {
        var pages=pages,mark:Object=["snip":true,"text":text,"from":from,"app":app?.localizedName ?? ""]
        if unread>0 {mark["unread"]=unread}
        if let place=found ?? near {
            mark["page"]=place.page;mark["start"]=place.start;mark["length"]=place.length
            // Only the place is known. The words there are beside the picture.
            if found==nil {mark["beside"]=true}
        }
        if from != "selection",!text.isEmpty,found==nil || WordIndex.adds(text,to:Self.part(pages,found!)) {
            // Words that exist only in the picture become a page of their own,
            // so that quotes and numbers from it can be checked like any other.
            pages.append(text)
            mark["own"]=pages.count-1
        }
        return ["name":name,"pages":pages,"image":image,"highlight":mark]
    }

    private static func part(_ pages:[String],_ place:WordIndex.Place) -> String {
        let page=pages[place.page] as NSString,from=max(0,place.start-300)
        return page.substring(with:page.rangeOfComposedCharacterSequences(for:NSRange(location:from,length:min(page.length-from,place.start+place.length+300-from))))
    }
    /// Text in a picture, with where each line is on the screen.
    static func lines(_ image:CGImage,at frame:CGRect) -> [Line] {
        ((try? Reader.words(in:image)) ?? []).compactMap {found in
            guard let text=found.topCandidates(1).first?.string,!text.isEmpty else {return nil}
            let box=found.boundingBox
            return Line(text:text,box:CGRect(x:frame.minX+box.minX*frame.width,y:frame.minY+(1-box.maxY)*frame.height,width:box.width*frame.width,height:box.height*frame.height))
        }
    }
    private static func gap(_ a:CGRect,_ b:CGRect) -> Double {
        hypot(max(0,max(a.minX-b.maxX,b.minX-a.maxX)),max(0,max(a.minY-b.maxY,b.minY-a.maxY)))
    }
}
