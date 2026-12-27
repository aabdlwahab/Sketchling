// The panel with a fixed teacher: nothing is saved while it is a panel, a
// question works in it, and it opens as the full app with the lesson intact.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const until=async fn=>{
 for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}
 throw Error('Timed out: '+fn+' '+$('tabNote').textContent+$('toast').textContent)
}
const sample=SketchlingExamples.examples.pump,handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler)
const seen=[]
let wait
handler.postMessage=async message=>{
 const {action,data}=message
 seen.push(action)
 if(action==='explain')return {answer:'The second bulge is left behind.'}
 if(action==='localSpeak')return {audio:await send({action:'clip',data:{}}),mime:'audio/wav',starts:data.text.split(/\s+/).map((_,i)=>i*.045)}
 if(action==='teach'){
  if(data.followUp)return {answer:'Yes, about as high.',unit:{answer:'Yes, about as high.',next:[]}}
  check(data.told==='The second bulge is left behind.'&&data.small&&data.highlight.around.includes('[[A second bulge'),'Teacher missed the highlight')
  await new Promise(r=>{wait=r})
  return {unit:await send({action:'compileDrawing',data:{request:sample.request}}),answer:'x',boardRequest:sample.request}
 }
 if(action==='account')return {signedIn:false}
 return send(message)
}
lang=2;model=QWEN;narrator=2;cloned={voices:['Test'],chosen:'Test'}
const original=window.Audio
window.Audio=function(...a){const x=new original(...a);x.muted=true;return x}
await until(()=>live?.told&&wait)
check($('history').textContent.includes('left behind')&&$('tabHear').hidden,'Words must come before the drawing')
check(getComputedStyle($('tabOpen')).display!=='none'&&$('home').hidden,'Panel controls')
wait();await until(()=>activeDrawing)
await until(()=>!$('tabHear').hidden)
check(!seen.includes('localSpeak'),'Spoke without being asked')
check(activeDrawing.state().ms===activeDrawing.plan().ms,'The finished drawing must show')
const small=app.offsetHeight
check(small>200&&small<=720&&innerWidth===380,'Panel size '+innerWidth+'x'+small)
await until(()=>Math.abs(innerHeight-app.offsetHeight)<=1)
$('tabHear').click();await until(()=>activeDrawing.playing())
await until(()=>$('tabHear').textContent==='Pause')
check(heldAudio.size===1&&!(await send({action:'list',data:{}})).length,'Saved while it was only a panel')
$('question').value='Is it as high?';$('composer').requestSubmit()
await until(()=>doc.turns.length===2&&!live)
check($('history').textContent.includes('Yes, about as high.')&&folded,'Question in the panel')
showTurn(0);activeDrawing.seek(300)
const id=doc.id,player=activeDrawing
// Anywhere on the panel that is not a control opens the app.
$('tab').querySelector('.from').click()
await until(()=>!app.classList.contains('opening')&&innerWidth>=820)
check(!folded&&doc.id===id&&activeDrawing===player,'The lesson must carry over')
check(player.state().ms===300,'The place in the lesson must carry over')
check($('tab').hidden&&$('tabActions').hidden&&getComputedStyle(document.querySelector('.top')).display==='flex','Still looks like a panel')
check(depth===1,'The usual depth must come back')
await until(()=>!loading&&!heldAudio.size)
let saved=[]
for(let i=0;i<60&&!saved.length;i++){saved=await send({action:'list',data:{}});await new Promise(r=>setTimeout(r,30))}
check(saved.length===1&&saved[0].name==='How tides work','Opened lesson must be in the library')
const kept=await send({action:'load',data:{id}})
check(kept.turns.length===2&&kept.highlight.start!=null,'Saved lesson lost something')
check((await send({action:'loadAudio',data:{file:kept.turns[0].boardAudio.file}})).length>100,'The recording was not kept')
await new Promise(r=>setTimeout(r,400))
return 'panel ok: words first, silent until asked, nothing saved until opened, lesson and place carried over'
