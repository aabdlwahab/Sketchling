// Offline app regression. Public-source and model replies are fixtures.
// Storage, link validation, the renderer and playback use the native bridge.
const check=(condition,message)=>{if(!condition)throw Error(message)}
const until=async fn=>{
 for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,35))}
 throw Error('Timed out waiting for '+fn)
}
await until(()=>!loading)
check(lookupMode==='off','New sessions must start offline')
const handler=window.webkit.messageHandlers.sketchling
const original=handler.postMessage.bind(handler)
for(const query of ['None','no search needed','http://example.com','me@example.com','token 8675309','private/key','this query is more than seven words long by far']){
 check((await native('lookup',{query})).status==='blocked','Unsafe phrase accepted')
}
for(const id of ['https://example.org/','123/path','42?user=x','']){
 let blocked=false
 try{await native('openReference',{provider:'Wikipedia',id})}catch{blocked=true}
 check(blocked,'Unsafe source allowed')
}
check(await native('openReference',{provider:'OpenAlex',id:'12345'}),'Valid source blocked')
const sample=SketchlingExamples.examples.pump
const unit=await native('compileDrawing',{request:sample.request})
const searchCalls=[],decisions=[],teaching=[]
let query='fluid pressure',fail=false,openingQuery=''
handler.postMessage=async req=>{
 const input=req.data
 if(req.action==='lookup'){
  searchCalls.push(input)
  if(fail)throw Error('Offline')
  return {...input,status:'found',items:[{provider:'Wikipedia',title:'<i>Fluid pressure</i>',id:'1234',excerpt:'<b>Pressure in a fluid</b>'}]}
 }
 if(req.action!=='teach')return original(req)
 if(input.lookupDecision){decisions.push(input);return {lookup:query}}
 if(input.plan)return {title:'Pump',topics:[{question:'How does it work?',goal:'Follow one stroke.',intro:true,lookup:openingQuery},{question:'Why does it get harder?',goal:'Show compression.',lookup:'gas compression'}]}
 teaching.push(input)
 return {unit,answer:unit.answer,boardRequest:sample.request}
}
account={signedIn:false}
model=QWEN;lang=2;depth=1;teachingMode='board';narrator=0
const session={id:crypto.randomUUID(),turns:[],name:'Pump',pages:[sample.sourceText]}
await submit('',session)
check(!searchCalls.length&&!decisions.length,'Unrequested lookup')
$('lookupLesson').click();$('lookupModes').children[1].click()
$('focus').click()
check(app.classList.contains('full'),'Failed to focus on the canvas')
const declined=submit('Explain pressure.')
await until(()=>!!pendingLookup)
check(!app.classList.contains('full')&&document.querySelector('.askLookup').offsetWidth>0,'Approval hidden while focused')
check(!searchCalls.length,'Sent before approval')
document.querySelectorAll('.askLookup button')[1].click();await declined
check(!searchCalls.length&&!teaching.at(-1).background,'Skip sent data')
const approved=submit('How does pressure change?')
await until(()=>!!pendingLookup)
document.querySelector('.askLookup button').click();await approved
check(JSON.stringify(searchCalls)==='[{"query":"fluid pressure"}]','Lookup must send only a term')
check(teaching.at(-1).background.items[0].id==='1234','Missing context')
check(teaching.at(-1).pages.length===1,'Web text mixed with original pages')
const saved=await native('load',{id:doc.id})
home();doc=saved;show()
const link=[...hist.querySelectorAll('.links button')].find(b=>b.textContent.includes('Online references'))
link.click()
check($('referenceList').innerText.includes('<i>')&&!$('referenceList').querySelector('i,b'),'Markup injection')
closePanel()
await submit('Tell me more about the same concept.')
check(searchCalls.length===1,'Repeated query was not cached')
query='air density'
const aborted=submit('Why density?')
await until(()=>pendingLookup)
$('cancel').click();await aborted
check(!pendingLookup&&!loading&&searchCalls.length===1,'Cancelled lookup ran')
chooseLookup('auto')
fail=true
await submit('Why density?')
check(teaching.at(-1).background.status==='offline','No offline fallback')
fail=false;query=''
await submit('Is the pump a machine?')
check(!teaching.at(-1).background&&searchCalls.length===2,'Search on a clear answer')
const paper={id:crypto.randomUUID(),turns:[],name:'Long paper',pages:[sample.sourceText.repeat(40)]}
await submit('',paper)
const intro=teaching.at(-2),second=teaching.at(-1)
check(intro.section.intro&&!intro.background&&second.background.query==='gas compression','Topic-specific context missing')
check(!second.section.intro&&$('topicPicker').options[0].textContent.includes('The big idea'),'Intro missing')
chooseLookup('ask')
openingQuery='gas compression'
const unclear=submit('',{...paper,id:crypto.randomUUID(),turns:[]})
await until(()=>!!pendingLookup)
check(searchCalls.length===3&&pendingLookup.query===openingQuery,'Opening skipped approval')
document.querySelector('.askLookup button').click();await unclear
check(teaching.at(-2).section.intro&&teaching.at(-2).background?.query===openingQuery,'Opening missing essential context')
check(searchCalls.length===4,'The second topic should reuse the opening source')
return {passed:true,decisions:decisions.length,searches:searchCalls.length}
