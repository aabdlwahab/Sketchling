// Offline WKWebView test. What the check against the document found is shown under
// the answer, saved with the lesson and missing from older lessons.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const waitFor=async fn=>{
 for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,35))}
 throw Error('Timed out: '+fn+' '+$('toast').textContent)
}
await waitFor(()=>!loading)
const sample=SketchlingExamples.examples.pump
const unit=await native('compileDrawing',{request:sample.request})
const handler=window.webkit.messageHandlers.sketchling
const send=handler.postMessage.bind(handler)
let facts,last
handler.postMessage=async message=>{
 const {action,data}=message
 if(action==='localWarm')return true
 if(action==='voice')throw Error('No voice in this test')
 if(action!=='teach')return send(message)
 last=data
 return {unit:{...unit,...(facts?{facts}:{})},answer:unit.answer,boardRequest:sample.request}
}
// Nobody is signed in, so no lesson can ask Codex to read it aloud.
model=QWEN;lang=2;depth=1;teachingMode='board';narrator=0;account={signedIn:false}
const notes=()=>[...$('history').querySelectorAll('.links')].at(-1).querySelectorAll('.sample-language')
const teach=async(found,question='How does the pump work?')=>{
 facts=found
 const before=doc.turns.length
 await submit(question,doc)
 check(doc.turns.length===before+1,'The lesson was lost: '+$('toast').textContent)
 pauseLesson()
 return [...notes()].map(n=>n.textContent)
}
doc={id:crypto.randomUUID(),turns:[],pages:[sample.sourceText],name:'Pump'}
const same=(a,b)=>check(JSON.stringify(a)===JSON.stringify(b),JSON.stringify(a)+' instead of '+JSON.stringify(b))
same(await teach(null),[])
same(await teach({claims:9,missed:0,open:[],wrong:[]}),[])
same(await teach({claims:9,missed:0,open:['The pump is red.'],wrong:[]}),['Inky could not find “The pump is red” in your document.'])
same(await teach({claims:9,missed:3,open:['A.','B','C','D'],wrong:[]}),['Inky could not find “A” and “B”, and 2 more in your document.','Some of this was not checked against your document.'])
same(await teach({claims:9,missed:9,open:[],wrong:[]}),['This was not checked against your document.'])
same(await teach({claims:9,missed:0,open:[],wrong:[{part:'Air <b>leaves</b> first.',quote:'Air leaves last.',page:1}]}),['Your document says otherwise about “Air <b>leaves</b> first”. See page 1.'])
check(!('original' in last),'A short document is sent whole')
const saved=await native('load',{id:doc.id})
check(saved.turns.length===6&&!saved.turns[0].unit.facts&&saved.turns[5].unit.facts.wrong[0].page===1,'The result was not saved')
home();doc=saved;show()
await waitFor(()=>activeDrawing)
same([...notes()].map(n=>n.textContent),['Your document says otherwise about “Air <b>leaves</b> first”. See page 1.'])
showTurn(0)
await waitFor(()=>activeDrawing)
check(shown===0,'A lesson without a check should still open')
// The teacher gets some passages of a long document, and the check gets all of it.
const pages=Array.from({length:60},(_,i)=>'Chapter '+(i+1)+'\n\n'+(sample.sourceText+'\n\n').repeat(20))
doc={id:crypto.randomUUID(),turns:[{question:'Hi',answer:'Hello.'}],pages,name:'Long'}
await teach(null)
check(last.excerpts&&last.pages.join('').length<pages.join('').length,'A long document should be shortened')
same(last.original,pages)
return {passed:true}
