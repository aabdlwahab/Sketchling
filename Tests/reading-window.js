// Offline regression using real file import, source view, Board rendering and
// library. Only the model is a fixture. No document text leaves the machine.
const check=(ok,message)=>{if(!ok)throw Error(message)}
const until=async fn=>{
 for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,25))}
 throw Error('Timed out '+fn+' '+$('panel').innerText)
}
await until(()=>!loading)
const padded=documentReading.index([' '.repeat(210000),'Final paragraph.'])
check(padded.groups.every(g=>g.some(part=>part.text.trim())),'Blank page padding reached the model')
check(documentReading.select(padded,'paragraph').pages[1]==='Final paragraph.','Blank pages broke source numbers')
const cancelled=importFile(new File(['intro'.repeat(100000)],'cancel.txt'))
closePanel();await cancelled
check(!draft,'A cancelled import replaced the draft')
const sample=SketchlingExamples.examples.pump
const unit=await native('compileDrawing',{request:sample.request})
const handler=window.webkit.messageHandlers.sketchling
const send=handler.postMessage.bind(handler)
let hold=false,release,merges=0,read=[],topics=[],plans=0,parts=0
handler.postMessage=async msg=>{
 if(msg.action==='read')parts++
 if(msg.action!=='teach')return send(msg)
 const input=msg.data,text=input.pages.join('')
 check(new TextEncoder().encode(text).length<=96*1024,'Request contained too much original text')
 if(input.reading){
  if(hold)await new Promise(resolve=>{release=resolve})
  if(input.indexed)merges++
  else read.push(text)
  return {notes:(text.includes('Copper Lantern')?'Copper Lantern':'A pump')+' example '.repeat(1150)}
 }
 if(input.plan){
  plans++
  check(input.indexed&&text.includes('Copper Lantern'),'Plan missed the ending')
  return {title:'Test course',topics:[
   {question:'What happens?',goal:'Show the pump',intro:true,reading:1},
   {question:'How does the Copper Lantern work?',goal:'Explain Copper Lantern',reading:input.pages.length}]}
 }
 topics.push(input)
 if(input.followUp)return {answer:'The answer is in the passage.'}
 return {answer:unit.answer,unit,boardRequest:sample.request}
}
model=QWEN;lang=2;depth=0;teachingMode='board';narrator=0;account={signedIn:false};menus()
const text='a'.repeat(8191)+'🌊'+'بداية الدرس\n'+'The pump lifts water. 演示 🌊\n'.repeat(36000)+'Copper Lantern'
$('paste').value=text;prepare();$('start').click()
await until(()=>!loading)
check(read.join('')===text,'Reading skipped, duplicated or broke text')
check(merges>0&&plans===1,'Long index was not combined')
check(doc?.turns.length===2&&topics[1].pages[0].includes('Copper Lantern'),'Final topic lost evidence')
check(!topics[1].pages[0].includes(' example '),'Notes were presented as a source')
const original=await native('load',{id:doc.id})
home();doc=original;show()
check(doc.pages[0]===text&&doc.turns[0].course.topics[1].span,'Reopen lost source or section information')
await submit('Where is the Copper Lantern?')
check(topics.at(-1).followUp&&topics.at(-1).pages[0].includes('Copper Lantern'),'Follow-up missed late evidence')
home()
const plain=text.slice(0,120000)+'\nCopper Lantern'
await importFile(new File([plain],'lesson.txt'))
check(draft.pages[0]===plain,'Long file was clipped')
hold=true
$('start').click()
await until(()=>!!release)
$('cancel').click();release()
await new Promise(r=>setTimeout(r,100))
check(!loading&&plans===1&&draft?.pages[0]===plain,'Cancelled reading continued or the draft vanished')
hold=false
// A real 125-page PDF with an unreferenced stream to exercise multipart
// transfer above 30 MiB without storing a large fixture in the project.
function book(n){
 const file=[],offsets=[0]
 let size=0
 function add(data){file.push(data);size+=data.length}
 function obj(data){offsets.push(size);add((offsets.length-1)+' 0 obj\n'+data+'\nendobj\n')}
 add('%PDF-1.4\n')
 obj('<< /Type /Catalog /Pages 2 0 R >>')
 obj('<< /Type /Pages /Count '+n+' /Kids ['+Array.from({length:n},(_,i)=>(4+i*2)+' 0 R').join(' ')+'] >>')
 obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
 for(let i=1;i<=n;i++){
  obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(offsets.length+1)+' 0 R >>')
  const stream='BT /F1 10 Tf 40 740 Td 15 TL (Lesson '+i+(i===n?' Copper Lantern':'')+') Tj T* '+'(Two valves keep water moving forward in the pump.) Tj T* '.repeat(20)+'ET\n'
  obj('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream')
 }
 const padding=new Uint8Array(31*1024*1024)
 offsets.push(size);add((offsets.length-1)+' 0 obj\n<< /Length '+padding.length+' >>\nstream\n');add(padding);add('\nendstream\nendobj\n')
 const start=size
 add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(const pos of offsets.slice(1))add(String(pos).padStart(10,'0')+' 00000 n \n')
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
 return new File(file,'book.pdf',{type:'application/pdf'})
}
read=[];topics=[];parts=0
const pdf=book(125)
await importFile(pdf)
check(parts>10&&draft?.pages.length===125&&draft.pages[124].includes('Copper Lantern'),'PDF import failed '+$('panel').innerText)
const pages=draft.pages.slice()
$('start').click()
await until(()=>!loading)
check(read.join('')===pages.join(''),'PDF omitted a page')
check(topics[1].pages[124].includes('Copper Lantern'),'Late citation was renumbered')
selectTopic(doc.turns[0].course,0,false)
await submit('What happens on page 125?')
check(topics.at(-1).pages[124].includes('Copper Lantern'),'Direct page question missed')
showSource(124,'Copper Lantern')
check(document.querySelector('.excerpt mark')?.textContent==='Copper Lantern','Original passage unavailable')
const saved=await native('load',{id:doc.id})
check(saved.pages.length===125&&saved.pages.every((p,i)=>p===pages[i]),'PDF save lost original content')
closePanel()
return {passed:true,characters:text.length,merges,pages:pages.length,fileBytes:pdf.size,parts}
