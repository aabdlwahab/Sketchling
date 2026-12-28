// Run in the existing --test-window harness. Its library is a temporary directory.
const check=(test,what)=>{if(!test)throw Error(what)}
const waitFor=async fn=>{
 for(let i=0;i<120;++i){if(fn())return;await new Promise(r=>setTimeout(r,50))}
 throw Error('Timed out waiting for '+fn.toString()+' '+document.getElementById('toast').textContent)
}
const panelRoot=()=>document.querySelector('.library-player')?.shadowRoot
const item=id=>panelRoot().getElementById(id)
// Exercise real WebKit audio timing without playing sound through the speakers.
const realAudio=window.Audio
window.Audio=function(...args){const audio=new realAudio(...args);audio.muted=true;return audio}
$('examples').click()
await waitFor(()=>activeDrawing)
window.Audio=realAudio
item('effects').click()
activeDrawing.seek(5600)
await activeDrawing.play()
await waitFor(()=>activeDrawing.state().ms>6100)
activeDrawing.pause()
const position=activeDrawing.state().ms
await new Promise(r=>setTimeout(r,100))
check(activeDrawing.state().ms===position,'Playhead moved during pause')
check(panelRoot().querySelector('#caption [aria-current]'),'No current word')
await activeDrawing.play()
await waitFor(()=>activeDrawing.state().visible['board.tiles']===2)
activeDrawing.pause()
activeDrawing.seek(8000)
check(activeDrawing.state().visible['board.tiles']===2,'Missing tiles')
item('side').value='3'
item('side').dispatchEvent(new Event('input'))
check(activeDrawing.state().values.A===9,'Area did not follow the side')
check(JSON.parse(lessonDigest()).current.values.A===9,'Stale question context')
item('back').click()
check(activeDrawing.state().values.A===16,'Return lost position')
const tile=panelRoot().querySelector('[data-part="board.base.tile-2"]')
tile.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
check(JSON.parse(selected).subpart==='tile-2'&&JSON.parse(selected).mediaMs===8000,'Wrong selection')
$('selected').click()
check(!selected&&!panelRoot().querySelector('[data-part][aria-pressed=true]'),'Selection not cleared')
const choose=id=>panelRoot().querySelector('[data-example="'+id+'"]').click()
choose('session')
activeDrawing.seek(4713)
check(activeDrawing.state().values.lookup,'Missing initial session')
activeDrawing.seek(4714)
check(!activeDrawing.state().values.lookup&&activeDrawing.state().values.cookie.present,'Invalid sign-out')
item('next').click()
check(activeDrawing.snapshot().includes('401'),'Request was not rejected')
choose('hiding')
activeDrawing.seek(7000)
check(activeDrawing.snapshot().includes('75%'),'Missing odds')
activeDrawing.seek(11100)
check(activeDrawing.state().visible.outcome==='table','Incorrect observation')
choose('answer')
check(!activeDrawing.snapshot()&&panelRoot().querySelector('mark'),'Answer must have only a source')
const saved=await native('load',{id:doc.id})
check(saved.turns[0].unit.source.quote===panelRoot().querySelector('mark').textContent,'Wrong saved quote')
home()
check(!activeDrawing,'Previous player still active')
doc=saved;show()
check(panelRoot().querySelector('mark').textContent===saved.turns[0].unit.source.quote,'Cannot reopen')
$('source').click()
check(document.querySelector('.excerpt mark').textContent===saved.turns[0].unit.source.quote,'Source not linked')
closePanel()
choose('area')
$('editDrawing').click()
const req=JSON.parse($('drawingRequest').value)
req.side.unit='hour'
$('drawingRequest').value=JSON.stringify(req)
$('compileDrawing').click()
await waitFor(()=>!$('drawError').hidden)
check($('drawError').textContent.includes('length unit'),'Missing unit error')
req.side.unit='ft';req.scale=3
$('drawingRequest').value=JSON.stringify(req)
$('compileDrawing').click()
await waitFor(()=>drawingTurn?.drawingRequest)
activeDrawing.seek(4500)
check(activeDrawing.state().values.A===36&&activeDrawing.snapshot().includes('ft²'),'Local compiler failed')
choose('area')
activeDrawing.seek(8000)
await new Promise(r=>setTimeout(r,200))
// A voice that breaks off halfway must not be kept as the recording of the lesson.
const spoken=[{say:'one two three four five'},{say:'six seven eight nine ten'}],heard=n=>[...Array(n)].map((_,i)=>[i*200,Math.floor(i/5),i%5])
check(boardTrackFromEvents(spoken,heard(10))?.words.length===10&&boardTrackFromEvents(spoken,heard(9)),'A whole narration was not kept')
check(!boardTrackFromEvents(spoken,heard(5)),'Half a narration was kept')
// Every browser engine has its own idea of the width of a player that has none.
check(item('stage').clientHeight>200&&item('stage').clientWidth>400&&item('play').getBoundingClientRect().bottom<innerHeight,'The lesson does not fit its window')
return {passed:true,saved:(await native('list')).length,stageHeight:item('stage').clientHeight,
        overflow:chart.scrollHeight-chart.clientHeight,controlsVisible:item('play').getBoundingClientRect().bottom<innerHeight}
