#!/bin/bash
# Checks that Inky finds the highlight and everything around it in a web page,
# a text file and a PDF. The shell running this needs the Accessibility permission.
set -uo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$work"' EXIT
python3 - "$work" <<'P'
import sys,pathlib
out=pathlib.Path(sys.argv[1])
part=lambda i:(f'Part {i}',f'Paragraph {i} is about the sea.','The moon pulls the water','every day.')
html=''.join(f'<h2>{a}</h2><p>{b} <span data-pick>{c}</span> {d}</p>' for a,b,c,d in map(part,range(1,301)))
(out/'Tides.html').write_text(f'<!doctype html><meta charset=utf-8><title>How tides work</title><nav>Home</nav><article>{html}</article><p>THE END</p>')
(out/'Tides.txt').write_text('\n\n'.join(f'{a}\n{b} {c} {d}' for a,b,c,d in map(part,range(1,301)))+'\nTHE END')
P
xcrun swiftc -o "$work/app" Tests/highlight-app.swift || exit 1
cat > "$work/pdf.swift" <<'P'
import AppKit
var box=CGRect(x:0,y:0,width:500,height:700)
let to=CGContext(URL(fileURLWithPath:CommandLine.arguments[1]) as CFURL,mediaBox:&box,nil)!
for page in 1...12 {
    to.beginPDFPage(nil)
    NSGraphicsContext.current=NSGraphicsContext(cgContext:to,flipped:false)
    ("Page \(page) of the pump manual.\nThe valve on page \(page) stops the air from\ncoming back when the handle goes up." as NSString).draw(in:CGRect(x:40,y:400,width:420,height:200),withAttributes:[.font:NSFont.systemFont(ofSize:17)])
    to.endPDFPage()
}
to.closePDF()
P
xcrun swift "$work/pdf.swift" "$work/Pump.pdf" || exit 1
one() { # kind file words which
  "$work/app" "$1" "$work/$2" "$3" "$4" >/dev/null 2>&1 & local pid=$!
  sleep 2.5
  ./Sketchling.app/Contents/MacOS/Sketchling --read-highlight $pid >"$work/$1.json" 2>&1
  kill $pid
}
one web Tides.html 'The moon pulls the water' 199 & one text Tides.txt 'The moon pulls the water' 249 & one pdf Pump.pdf 'The valve on page 7 stops' 0 & wait
python3 - "$work" <<'P'
import json,sys
bad=0
def check(kind,**want):
    global bad
    text=open(f'{sys.argv[1]}/{kind}.json').read()
    try: found=json.loads(text)
    except ValueError: print(kind,'FAILED:',text.strip()[:300]);bad+=1;return
    mark=found['highlight'];page=found['pages'][mark.get('page',0)]
    start=mark.get('start',-1);words=page[start:start+mark.get('length',0)]
    before=page[max(0,start-60):start]
    got=dict(name=found['name'],source=mark['from'],pages=len(found['pages']),page=mark.get('page',-1)+1,whole=want['last'] in found['pages'][-1],near=want['near'] in before or want['near'] in words)
    ok=got['name']==want['name'] and got['source']==want['source'] and got['pages']==want['pages'] and got['page']==want['page'] and got['whole'] and got['near'] and ' '.join(words.split())==' '.join(mark['text'].split())
    print(kind,'ok' if ok else 'FAILED',got,repr(words));bad+=not ok
check('web',name='How tides work',source='page',pages=1,page=1,last='THE END',near='Paragraph 200 ')
check('text',name='Tides.txt',source='file',pages=1,page=1,last='THE END',near='Paragraph 250 ')
check('pdf',name='Pump.pdf',source='file',pages=12,page=7,last='Page 12',near='page 7')
sys.exit(bad)
P
