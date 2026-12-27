#!/bin/bash
# Checks what Inky reads around a snip: a chart that is only a picture inside a
# long web page, a paragraph that a text file repeats, and one page of a PDF.
# The test windows draw their own pictures, so other windows never
# get into a picture. SNIP_REAL=1 captures those windows instead. The shell running this needs
# the Accessibility and Screen Recording permissions, and an unlocked screen.
set -uo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$work"' EXIT
python3 - "$work" <<'P'
import sys,pathlib
out=pathlib.Path(sys.argv[1])
part=lambda i:f'<h2>Station {i}</h2><p>Notes from harbour station {i} about the weather that week.</p>'
chart='''<p data-pick>The survey asked how fishers judged the reef.</p><canvas id=c width=1000 height=440 style="width:500px;height:220px;display:block"></canvas><p>Recovery was fastest where nets were banned.</p>
<script>const x=c.getContext('2d');x.scale(2,2);x.fillStyle='white';x.fillRect(0,0,500,220);x.font='bold 17px sans-serif';x.fillStyle='black';x.fillText('Coral cover after the net ban',120,24)
;[['2019',12],['2021',19],['2023',34]].forEach(([y,v],i)=>{x.fillStyle='#48c';x.fillRect(90+i*130,190-v*4,70,v*4);x.fillStyle='black';x.fillText(v+' percent',90+i*130,184-v*4);x.fillText(y,105+i*130,210)})</script>'''
(out/'Reef.html').write_text('<!doctype html><meta charset=utf-8><title>Reef report</title><body style="font:16px sans-serif">'+''.join(map(part,range(1,151)))+chart+''.join(map(part,range(151,301)))+'<p>THE END</p>')
(out/'Tides.txt').write_text('\n\n'.join(f'Part {i}\nParagraph {i} is about the sea. The moon pulls the water every day.' for i in range(1,301))+'\nTHE END')
P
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
xcrun swiftc -o "$work/app" Tests/highlight-app.swift & xcrun swift "$work/pdf.swift" "$work/Pump.pdf" & wait
one() { # kind file words which box
  HIGHLIGHT_APP_AT=40,60 HIGHLIGHT_APP_PICTURE="$work/$1.png" "$work/app" "$1" "$work/$2" "$3" "$4" >/dev/null 2>&1 & local pid=$!
  sleep 3.5
  [ -z "${SNIP_REAL:-}" ] && export SKETCHLING_TEST_PICTURE="$work/$1.png"
  # macOS refuses captures by several apps at the same moment.
  [ -n "${SNIP_REAL:-}" ] && until mkdir "$work/busy" 2>/dev/null; do sleep 0.1; done
  ./Sketchling.app/Contents/MacOS/Sketchling --read-snip $pid "$5" "${SNIP_KEEP:-$work}/$1.jpg" >"$work/$1.json" 2>&1
  rmdir "$work/busy" 2>/dev/null
  kill $pid
}
one web Reef.html 'The survey asked how fishers judged the reef.' 0 0,388,560,225 &
one text Tides.txt 'Paragraph 250 is about the sea.' 0 0,340,700,60 &
one pdf Pump.pdf 'The valve on page 7 stops' 0 all & wait
[ -n "${SNIP_KEEP:-}" ] && cp "$work"/*.json "$work"/*.png "$SNIP_KEEP/"
python3 - "$work" <<'P'
import json,re,sys
bad=0
def check(kind,test,**want):
    global bad
    text=open(f'{sys.argv[1]}/{kind}.json').read()
    try: found=json.loads(text)
    except ValueError: print(kind,'FAILED:',text.strip()[:300]);bad+=1;return
    mark=found['highlight'];page=found['pages'][mark.get('page',0)];start=mark.get('start',-1)
    place=page[max(0,start):start+mark.get('length',0)]
    got=dict(name=found['name'],source=mark['from'],whole=any(want['last'] in p for p in found['pages']))
    ok=got['name']==want['name'] and got['source']==want['source'] and got['whole'] and test(mark,found['pages'],place)
    print(kind,'ok' if ok else 'FAILED',got,{k:v for k,v in mark.items() if k!='text'},repr(place[:90]),repr(mark['text'][:120]),found['image'],round(found['seconds'],2),'s');bad+=not ok
check('web',lambda m,p,place:'34 percent' in m['text'] and m.get('own')==1 and p[1]==m['text'] and m.get('beside') and ('survey asked' in place or 'Recovery was' in place),name='Reef report',source='page',last='THE END')
# The file says the same 300 times. Only the numbers next to it differ.
check('text',lambda m,p,place:'own' not in m and not m.get('beside') and re.findall(r'Paragraph \d+',m['text'])[0] in place,name='Tides.txt',source='file',last='THE END')
check('pdf',lambda m,p,place:len(p)==12 and m['page']==6 and 'own' not in m,name='Pump.pdf',source='file',last='Page 12')
sys.exit(bad)
P
