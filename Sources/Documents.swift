import AppKit
import PDFKit
import Vision
import ImageIO

/// One import at a time. WebKit sends bounded pieces, so the entire file
/// never has to exist as a single base64 string in the page or the bridge.
final class Reader: Job, @unchecked Sendable {
    private let lock=NSLock()
    private var cancelled=false
    private var bytes=Data()
    /// After this moment scanned pages are left out and counted. Pages with text are quick.
    var deadline=Date.distantFuture
    private(set) var unread=0
    func cancel(_ reason:String) {lock.withLock {cancelled=true}}
    func finish() {}
    private func check() throws {
        if lock.withLock({cancelled}) {throw Problem("Cancelled.")}
    }

    // Called only on the import queue.
    func accept(_ input:Object) throws -> Object {
        try check()
        guard (input["offset"] as? Int ?? 0)==bytes.count,
              let base=input["data"] as? String, let part=Data(base64Encoded:base),
              let name=input["name"] as? String else {throw Problem("Could not read the selected file.")}
        bytes.append(part)
        if input["more"] as? Bool == true {return [:]}
        return try read(bytes,name:name)
    }
    static func recognize(_ image:CGImage) throws -> String {
        try words(in:image).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n")
    }
    static func prepare() {
        // Latin and Arabic letters each have a model of their own.
        for words in ["Inky reads this","القمر يسحب ماء البحر"] {
            guard let page=CGContext(data:nil,width:480,height:120,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:0) else {return}
            page.setFillColor(gray:1,alpha:1)
            page.fill(CGRect(x:0,y:0,width:480,height:120))
            let line=CTLineCreateWithAttributedString(NSAttributedString(string:words,attributes:[.font:NSFont.systemFont(ofSize:40)]))
            page.textPosition=CGPoint(x:40,y:45)
            CTLineDraw(line,page)
            if let image=page.makeImage() {_=try? recognize(image)}
        }
    }
    static func words(in image:CGImage) throws -> [VNRecognizedTextObservation] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.automaticallyDetectsLanguage = true
        let supported = try request.supportedRecognitionLanguages()
        let languages = ["ar-SA","en-US","fr-FR","es-ES"].filter {supported.contains($0)}
        if !languages.isEmpty {request.recognitionLanguages=languages}
        try VNImageRequestHandler(cgImage:image).perform([request])
        return request.results ?? []
    }
    func read(_ data:Data, name:String) throws -> Object {
        let ext = (name as NSString).pathExtension.lowercased()
        var pages=[String](), image:String?
        if ext=="pdf" || data.starts(with:Data("%PDF-".utf8)){
            guard let pdf = PDFDocument(data:data), !pdf.isLocked else {throw Problem("Open an unlocked, readable PDF.")}
            for i in 0..<pdf.pageCount {
                try check()
                let text=try autoreleasepool { () throws -> String in
                    guard let page=pdf.page(at:i) else {throw Problem("Could not read page \(i+1).")}
                    let text=page.string?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
                    if !text.isEmpty {return text}
                    if Date()>deadline {unread+=1;return ""}
                    let thumb=page.thumbnail(of:NSSize(width:1500,height:1800),for:.mediaBox)
                    if let cg=thumb.cgImage(forProposedRect:nil,context:nil,hints:nil){return try Self.recognize(cg)}
                    return ""
                }
                pages.append(text)
            }
        }else if ["doc","docx","rtf"].contains(ext){
            let kind:NSAttributedString.DocumentType = ext=="docx" ? .officeOpenXML : ext=="doc" ? .docFormat : .rtf
            let string = try NSAttributedString(data:data,options:[.documentType:kind],documentAttributes:nil).string
            pages=[string]
        }else if let source=CGImageSourceCreateWithData(data as CFData,nil),
                 let cg=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:2000] as CFDictionary){
            let bitmap=NSBitmapImageRep(cgImage:cg)
            guard let jpg=bitmap.representation(using:.jpeg,properties:[.compressionFactor:0.86]) else {throw Problem("Could not convert that image.")}
            image="data:image/jpeg;base64,"+jpg.base64EncodedString()
            pages=[(try? Self.recognize(cg)) ?? ""]
        }else if let str=String(data:data,encoding:.utf8), !str.contains("\0") {
            pages=[str]
        }else{throw Problem("Use PDF, Word, PNG, JPEG, RTF, Markdown or UTF-8 text.")}
        guard image != nil || pages.contains(where:{$0.contains(where:{!$0.isWhitespace})}) else {throw Problem("No readable text found. Try a clearer image or paste the text.")}
        var result:Object=["name":name,"pages":pages]
        if let image {result["image"]=image}
        return result
    }
}
struct Library {
    let folder:URL
    /// A preview copy of the app has its own name, and so its own lessons.
    static let app = Bundle.main.object(forInfoDictionaryKey:"CFBundleName") as? String ?? "Sketchling"
    init(folder:URL? = nil) throws {
        let base = try folder ?? FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent(Self.app+"/Lessons")
        self.folder=base
        try FileManager.default.createDirectory(at:base,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    }
    func url(_ id:String) throws -> URL {
        guard let uuid=UUID(uuidString:id) else {throw Problem("Invalid lesson id.")}
        return folder.appendingPathComponent(uuid.uuidString+".json")
    }
    func load(_ id:String) throws -> Object {try object(Data(contentsOf:url(id)))}
    /// Recorded narration, one file per voice call, kept next to the lessons.
    func audio(_ file:String) throws -> URL {
        guard let uuid=UUID(uuidString:file) else {throw Problem("Invalid recording id.")}
        let dir=folder.appendingPathComponent("Audio")
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        return dir.appendingPathComponent(uuid.uuidString+".audio")
    }
    func saveAudio(_ file:String, _ data:Data) throws {
        guard data.count < 60_000_000 else {throw Problem("The recording is too long to keep.")}
        let target=try audio(file)
        try data.write(to:target,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:target.path)
    }
    /// Removes a lesson and the recordings it lists.
    func delete(_ id:String) throws {
        if let doc=try? load(id), let turns=doc["turns"] as? [Object] {
            for turn in turns {
                var clips = turn["audio"] as? [Object] ?? []
                if let board = turn["boardAudio"] as? Object {clips.append(board)}
                for clip in clips {
                    if let file=clip["file"] as? String, let target=try? audio(file) {try? FileManager.default.removeItem(at:target)}
                }
            }
        }
        try FileManager.default.removeItem(at:url(id))
    }
    func save(_ lesson:Object) throws {
        guard let id=lesson["id"] as? String else {throw Problem("Missing lesson id.")}
        let file=try url(id)
        try json(lesson).write(to:file,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
    }
    func list() throws -> [Object] {
        let files=try FileManager.default.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil)
        return files.filter{$0.pathExtension=="json"}.compactMap {file -> Object? in
            guard let doc=try? load(file.deletingPathExtension().lastPathComponent),let name=doc["name"] as? String,let id=doc["id"] as? String else{return nil}
            return ["name":name,"id":id,"date":doc["date"] as? Double ?? 0]
        }.sorted{($0["date"] as? Double ?? 0)>($1["date"] as? Double ?? 0)}
    }
}
