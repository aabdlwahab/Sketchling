// Live end-to-end Board mode test inside Sketchling.app --test-window.
// Drives Qwen 4 + LocalVoice (when running) on an unseen document, verifies SVG
// rendering, audio word-timing attachment, sliders, suggestions, Library save/reopen,
// and switching to Chapters mode.
const check=(test,what)=>{if(!test)throw Error(what)}
const waitFor=async(fn,ticks=300)=>{
 for(let i=0;i<ticks;++i){if(fn())return;await new Promise(r=>setTimeout(r,200))}
 throw Error('Timed out waiting for '+fn.toString()+' | toast: '+$('toast').textContent)
}
const panelRoot=()=>document.querySelector('.library-player')?.shadowRoot
const item=id=>panelRoot()?.getElementById(id)

// Mute Audio so WebKit plays silently during automated verification.
const realAudio=window.Audio
window.Audio=function(...args){const a=new realAudio(...args);a.muted=true;return a}

// Wait for initial account/status setup
await waitFor(()=>!loading && models.includes('Qwen 4'), 120)

// Pick Board mode, Qwen 4, English, Quick, and cloned LocalVoice if available
teachingMode='board'
model='Qwen 4'
lang=2 // US English
depth=0 // Quick
if(cloned.voices.length){narrator=2;cloned.chosen=cloned.voices[0]}
menus()
check($('mode').textContent.includes('Board'),'Mode button does not show Board')

// Paste an unseen document and click Explain
$('paste').value='A bakery mixes 500 grams of flour with 350 grams of water to make sourdough dough. Hydration is water divided by flour times 100, which is 70%. Baking evaporates 12% of the total dough weight, leaving a crusty loaf.'
prepare()
$('start').click()

// Wait for Qwen 4 to compile and render the board@1 unit
await waitFor(()=>!loading && activeDrawing && drawingTurn?.unit?.drawing?.composition==='board@1', 300)
const unit=drawingTurn.unit
check(unit.drawing.views.length>=1,'No views rendered')
check(activeDrawing.snapshot()?.startsWith('<svg '),'Missing SVG snapshot')
check(!activeDrawing.snapshot().includes('NaN'),'SVG contains NaN')
check(!$('editDrawing').hidden,'Edit request button hidden on board turn')
check($('suggestions').querySelectorAll('.suggest').length>=1,'Missing next suggestions')

// If LocalVoice is active, wait for synthesized audio + word track to attach
let audioAttached=false
if(narrator===2 && cloned.voices.length){
 await waitFor(()=>activeDrawing.hasAudio() && !!drawingTurn.boardAudio && !!drawingTurn.boardTrack, 240)
 audioAttached=true
 activeDrawing.pause()
}

// Seek to end and verify step caption + part selection + board context
activeDrawing.seek(activeDrawing.plan().ms)
const parts=panelRoot().querySelectorAll('[data-part]')
check(parts.length>=2,'Too few selectable parts: '+parts.length)
parts[0].dispatchEvent(new MouseEvent('click',{bubbles:true}))
check(!!selected && !$('selected').hidden,'Part selection did not update selected badge')
const digest=JSON.parse(lessonDigest())
check(digest.title===unit.title && Array.isArray(digest.subject),'Bad board drawingContext')
$('selected').click()
check(!selected,'Selection did not clear')

// Exercise a board exploration slider if present
const sliders=panelRoot().querySelectorAll('.board-slider input[type=range]')
let sliderTested=false
if(sliders.length){
 const s=sliders[0]
 const mid=(Number(s.min)+Number(s.max))/2
 s.value=String(mid)
 s.dispatchEvent(new Event('input'))
 check(!item('back').hidden,'Return to lesson button did not appear after slider drag')
 item('back').click()
 sliderTested=true
}

// Verify Library save + reopen preserves the board and its audio metadata
await waitFor(async()=>true,1)
const saved=await native('load',{id:doc.id})
check(saved.turns[0].unit.drawing.composition==='board@1','Saved turn lost board@1 unit')
if(audioAttached)check(!!saved.turns[0].boardAudio?.file,'Saved turn lost boardAudio')
home()
check(!activeDrawing,'Active drawing not cleaned up on home()')
doc=saved;show()
await waitFor(()=>activeDrawing && activeDrawing.snapshot()?.startsWith('<svg '), 60)
activeDrawing.seek(activeDrawing.plan().ms)

// Verify switching mode to Chapters updates top bar cleanly
$('mode').click()
const modeButtons=Array.from($('menu').querySelectorAll('button'))
check(modeButtons.length===2,'Expected 2 teaching modes in menu')
modeButtons[1].click()
check(teachingMode==='chapters' && $('mode').textContent.includes('Chapters'),'Failed to switch to Chapters mode')
// Switch back to Board for screenshot
teachingMode='board';menus()

window.Audio=realAudio
await new Promise(r=>setTimeout(r,250))
return {
 passed:true,
 title:unit.title,
 views:unit.drawing.views.map(v=>v.kind),
 steps:unit.script.length,
 parts:parts.length,
 suggestions:$('suggestions').querySelectorAll('.suggest').length,
 audioAttached,
 sliderTested,
 stageHeight:item('stage').clientHeight,
 controlsVisible:item('play').getBoundingClientRect().bottom<innerHeight
}
