// Reads PDF pages and pictures. Pages without text are photographed and read
// with Tesseract, in English and Arabic.
import * as pdfjs from './pdf.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc='pdf.worker.mjs'
const here=name=>new URL(name,location.href).href
let eyes
const recognize=async canvas=>{
  eyes??=Tesseract.createWorker(['eng','ara'],1,{workerPath:here('tesseract.worker.min.js'),corePath:here('core'),langPath:here('languages'),workerBlobURL:false,cacheMethod:'none',gzip:true})
    // Look for columns and headings, not for one block of text.
    .then(async worker=>{await worker.setParameters({tessedit_pageseg_mode:'3'});return worker})
  const {data}=await (await eyes).recognize(canvas)
  return data.text.replace(/[\u200e\u200f]/g,'').trim()
}
const draw=(width,height)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(width));c.height=Math.max(1,Math.round(height));return c}

const count=(text,letters)=>text.match(letters)?.length??0
const arabic=/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/g,latin=/[A-Za-z\u00c0-\u024f]/g
// The words of a line, in reading order. PDF programs often write a
// right-to-left line from left to right, one word at a time.
function line(items,rightToLeft){
  if(!rightToLeft)return items.map(t=>t.str).join('')
  const parts=items.filter(t=>t.str.trim()).sort((a,b)=>b.transform[4]-a.transform[4])
  // Latin words and numbers inside that line still run from left to right.
  // Signs around them follow the line, where a bracket is drawn mirrored.
  const leftToRight=t=>!count(t.str,arabic)&&/[\p{L}\p{N}]/u.test(t.str),sign=t=>!/[\p{L}\p{N}]/u.test(t.str)
  for(let i=0;i<parts.length;i++){
    if(sign(parts[i])){parts[i]={...parts[i],str:parts[i].str.replace(/[()[\]{}<>«»]/g,c=>'()[]{}<>«»'['()[]{}<>«»'.indexOf(c)^1])};continue}
    if(!leftToRight(parts[i]))continue
    let end=i,next=i;while(next<parts.length&&(leftToRight(parts[next])||sign(parts[next]))){if(leftToRight(parts[next]))end=next;next++}
    const run=parts.slice(i,end+1).reverse(),stop=/^[.,:;!?]+(?![\p{L}\p{N}])/u.exec(run[0].str.trim())?.[0]
    if(stop){run[0]={...run[0],str:run[0].str.trim().slice(stop.length)};run.push({...run.at(-1),str:run.pop().str.trimEnd()+stop})}
    parts.splice(i,end-i+1,...run);i=end
  }
  let text=''
  parts.forEach((t,i)=>{
    const before=parts[i-1]
    if(before){
      const [left,right]=before.transform[4]<t.transform[4]?[before,t]:[t,before]
      if(right.transform[4]-left.transform[4]-left.width>.1*(t.height||before.height)||/\s$/.test(before.str)||/^\s/.test(t.str))text+=' '
    }
    text+=t.str.trim()
  })
  return text
}
function words(items){
  const lines=[[]]
  for(const t of items){if(typeof t.str!=='string')continue;lines.at(-1).push(t);if(t.hasEOL)lines.push([])}
  // A line with much of both scripts goes the way of the line before it.
  let arabicLine
  const texts=lines.map(items=>{
    const plain=items.map(t=>t.str).join(''),a=count(plain,arabic),l=count(plain,latin)
    if(a>3*l||l>3*a||arabicLine===undefined&&a+l)arabicLine=a>l
    return line(items,a>0&&arabicLine)
  })
  // Letters stored in their joined shapes become ordinary letters again.
  return texts.join('\n').replace(/[\ufb50-\ufdff\ufe70-\ufefc]+/g,shapes=>shapes.normalize('NFKC')).trim()
}

async function pdf(bytes){
  let file
  try{file=await pdfjs.getDocument({data:bytes,cMapUrl:here('cmaps/'),cMapPacked:true,standardFontDataUrl:here('standard_fonts/'),wasmUrl:here('wasm/'),isEvalSupported:false}).promise}
  catch{throw Error('Open an unlocked, readable PDF.')}
  const pages=[]
  for(let i=1;i<=file.numPages;i++){
    const page=await file.getPage(i),{items}=await page.getTextContent()
    let text=words(items)
    if(!text){
      // Two dots a point: Tesseract reads letters of that size best.
      const size=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(2,2400/Math.max(size.width,size.height))}),canvas=draw(viewport.width,viewport.height)
      await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise
      text=await recognize(canvas)
    }
    pages.push(text);page.cleanup()
  }
  return {pages}
}
async function image(bytes){
  let picture
  try{picture=await createImageBitmap(new Blob([bytes]),{imageOrientation:'from-image'})}
  catch{throw Error('Use PDF, Word, PNG, JPEG, RTF, Markdown or UTF-8 text.')}
  const by=Math.min(1,2000/Math.max(picture.width,picture.height)),canvas=draw(picture.width*by,picture.height*by),pen=canvas.getContext('2d')
  pen.fillStyle='white';pen.fillRect(0,0,canvas.width,canvas.height);pen.imageSmoothingQuality='high'
  pen.drawImage(picture,0,0,canvas.width,canvas.height)
  return {image:canvas.toDataURL('image/jpeg',.86),pages:[await recognize(canvas).catch(()=>'')]}
}
app.onRead(async({kind,bytes})=>{
  try{app.tell(await (kind==='pdf'?pdf:image)(bytes))}
  catch(e){app.tell({problem:e?.message||String(e)})}
})
app.tell('ready')
