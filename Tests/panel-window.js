// The panel beside a highlight, with the real Qwen 4. Run by Tests/panel.sh.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const began=Date.now(),since=()=>((Date.now()-began)/1000).toFixed(1)+'s'
const until=async(fn,seconds=100)=>{
 for(const end=Date.now()+seconds*1000;Date.now()<end;){if(fn())return since();await new Promise(r=>setTimeout(r,40))}
 throw Error('Timed out: '+fn+' '+$('tabNote').textContent+$('toast').textContent)
}
lang=2;model=QWEN;narrator=0
check(folded&&app.classList.contains('folded'),'Not folded')
const handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler);let tries
handler.postMessage=async m=>{const r=await send(m);if(m.action==='teach')tries=(r.sentBack||[]).map(t=>[t.about,...t.problems]);return r}
const told=await until(()=>live?.told||doc?.turns.length)
const state=$('tabState').textContent,name=$('tabName').textContent
const drawn=await until(()=>doc?.turns.length)
const turn=doc.turns[0]
await new Promise(r=>setTimeout(r,500))
check(activeDrawing,'No drawing: '+$('toast').textContent)
check(!activeDrawing.playing(),'Spoke without being asked')
check(depth===0&&doc.highlight.start!=null,'Highlight not located: '+depth+JSON.stringify(doc.highlight))
return JSON.stringify({name,state,told,drawn,tries,words:turn.answer,title:turn.unit.title,views:turn.unit.drawing.views.map(v=>v.kind),say:turn.unit.script.map(s=>s.say),height:app.offsetHeight,sent:$('tabSent').textContent},null,1)
