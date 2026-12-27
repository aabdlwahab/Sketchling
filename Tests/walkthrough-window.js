// Offline WKWebView test. Real compiler, renderer and private test library.
// The teacher and voice are fixtures, with topic 2 deliberately delayed.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const waitFor=async fn=>{
 for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,35))}
 throw Error('Timed out: '+fn+' '+$('toast').textContent)
}
await waitFor(()=>!loading)
const sample=SketchlingExamples.examples.pump
const unit=await native('compileDrawing',{request:sample.request})
const audio=await native('clip')
const original=window.Audio
window.Audio=function(...args){const a=new original(...args);a.muted=true;return a}
const questions=['What moves the piston?','What happens inside the barrel?','Why does air leave the pump?']
let requests=[],voices=0,release,rejectNext=false
const handler=window.webkit.messageHandlers.sketchling
const send=handler.postMessage.bind(handler)
handler.postMessage=async message=>{
 const {action,data}=message
 if(action==='localWarm')return true
 if(action==='localSpeak'){
  voices++
  return {audio,mime:'audio/wav',starts:data.text.split(/\s+/).map((_,i)=>i*.045)}
 }
 if(action!=='teach')return send(message)
 requests.push(data)
 if(data.plan)return {title:'How a pump works',topics:questions.map(question=>({question,goal:'Explain '+question}))}
 if(data.section?.index===1&&!release)await new Promise(r=>{release=r})
 if(data.section?.index===2&&rejectNext){rejectNext=false;throw Error('Test interruption')}
 if(data.followUp)return {answer:'Pressure rises.',unit:{answer:'Pressure rises.',next:[]}}
 return {unit,answer:unit.answer,boardRequest:sample.request}
}
model=QWEN;lang=2;depth=1;teachingMode='board';narrator=2;cloned={voices:['Test'],chosen:'Test'}
$('paste').value='z'.repeat(93100);prepare()
check(!$('count').classList.contains('warn')&&!$('paste').hasAttribute('maxlength')&&$('paste').value.length===93100,'Pastes must never be clipped')
check(wholeDocument('Please explain the entire paper.')&&wholeDocument('اشرحلي البحث بالكامل')&&wholeDocument('walk me through the whole document'),'Whole document request missed')
check(!wholeDocument('How does the gate work?')&&!wholeDocument('Briefly summarize the entire paper')&&!wholeDocument('Does that apply to the whole paper?'),'A focused question was expanded')
check(!needsPlan([sample.sourceText]),'Short text needs the single-turn path')
const session={id:crypto.randomUUID(),turns:[],pages:[sample.sourceText.repeat(38)],name:'Pump paper'}
const building=submit('',session)
await waitFor(()=>!!release&&!!drawingTurn?.boardAudio)
check(shown===0&&loading&&$('topicNext').disabled,'First topic must be playable while the second is pending')
check(courseParts(live.course).length===1&&$('topicPicker').options.length===3,'Outline missing')
await waitFor(()=>waitingAfter===drawingTurn)
rejectNext=true
release()
await building
await waitFor(()=>shown===1&&!!drawingTurn?.boardAudio)
check(doc.turns.length===2&&$('history').querySelector('.outline .source'),'A failed topic should offer resume')
const saved=await native('load',{id:doc.id})
home();doc=saved;show()
await waitFor(()=>activeDrawing?.hasAudio())
check(shown===1&&!activeDrawing.playing()&&courseFor(drawingTurn).cursor===1,'Reopen should restore the topic without autoplay')
$('history').querySelector('.outline .source').click()
await waitFor(()=>!loading&&shown===2&&!!drawingTurn?.boardAudio)
check(doc.turns.length===3&&requests.filter(r=>r.plan).length===1&&requests.filter(r=>r.section?.index===0).length===1,'Resume should only generate missing topics')
check(requests[2].section.previous===unit.answer&&!requests[2].followUp,'Missing context or short-question limit')
$('topicPrevious').click()
await waitFor(()=>shown===1&&activeDrawing?.playing())
await waitFor(()=>shown===2&&activeDrawing?.playing())
check(voices===3,'Recordings should be reused')
await submit('How does the piston move?')
check(requests.at(-1).followUp&&requests.at(-1).lessonDigest.includes(unit.title),'Focused question should keep the active board')
release=null
const fresh=submit('explain the entire paper')
await waitFor(()=>!!release)
check(requests.at(-3).plan&&!requests.at(-2).followUp,'Whole paper was routed as a short question')
$('cancel').click();release();await fresh
check(!loading&&doc.turns.length===5&&courseParts(courseFor(drawingTurn)).length===1,'Late replies changed a stopped lesson')
selectTopic(doc.turns[0].course,0,false)
await waitFor(()=>activeDrawing.hasAudio())
check($('topicPrevious').disabled&&!$('topicNext').disabled,'Topic navigation state')
return {passed:true,requests:requests.length,voices,topics:doc.turns[0].course.topics.length}
