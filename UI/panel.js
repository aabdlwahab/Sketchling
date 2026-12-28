// The small panel beside highlighted text or a snip. It is the whole app page folded
// small, so opening it keeps the lesson, the drawing and the voice as they are.
let folded=!!window.inkyPanel,chosenDepth=null
const heldAudio=new Map()
// A panel that is only read and closed leaves nothing in the library.
function hold(action,data){
 if(action==='save'||action==='settings'&&'lang' in data)return Promise.resolve(true)
 if(action==='saveAudio'){heldAudio.set(data.file,data);return Promise.resolve(true)}
 if(action==='loadAudio'&&heldAudio.has(data.file))return Promise.resolve(heldAudio.get(data.file).data)
 return null
}
const tellPanel=(name,data={})=>native('panel',{...data,do:name}).catch(()=>{})
// What is asked about a snip when the reader only pressed Enter.
const [highlightKeys,snipKeys]=window.sketchlingHost?.keys||['⌃⌥E','⌃⌥S']
const plainSnip='Explain this part'
const untouched=()=>!doc&&!draft&&!live&&!$('paste').value.trim()

function foldUp(){
 app.classList.add('folded')
 // On Windows a page without a window yet is told that the screen has no height.
 const room=()=>{if(screen.availHeight>0)app.style.setProperty('--room',screen.availHeight-16+'px')}
 room();addEventListener('resize',room)
 for(const id of ['tab','tabFoot','tabActions'])$(id).hidden=false
 $('home').hidden=true
 showInky($('tab').querySelector('.face'),'listen')
 $('tabName').textContent='Inky'
 showActions()
 new ResizeObserver(()=>{if(folded)tellPanel('height',{height:app.offsetHeight})}).observe(app)
}
function foldedNote(text,button,action){
 $('tabNote').hidden=false
 $('tabNote').innerHTML='<p></p>'
 $('tabNote').firstChild.textContent=text
 if(button){
  const b=document.createElement('button')
  b.className='primary';b.textContent=button;b.onclick=action
  $('tabNote').append(b)
 }
}
function foldedProblem(text){
 work.hidden=true;$('tabState').textContent=''
 const again=doc?.highlight&&!doc.turns.length?doc:null
 foldedNote(text,again?'Try again':'',()=>{$('tabNote').hidden=true;submit(again.label,again)})
 showActions()
}
async function receivePanel(e){
 if(!folded)return
 $('tabNote').hidden=true
 if(e.reading!=null){$('tabState').className='busy-state';$('tabState').textContent='Reading '+(e.reading||'the page')+'…'}
 else if(e.problem)foldedProblem(e.problem)
 else if(e.allowed)foldedNote('Thank you, that worked. Now '+(e.allowed==='seeing'?'press '+snipKeys+' and draw a box around anything.':'highlight some text and press '+highlightKeys+'.'))
 else if(e.document?.permission){
  const what=e.document.permission
  foldedNote(what==='seeing'?'To see the part you snip, Inky needs a permission macOS calls Screen & System Audio Recording. Turn on Sketchling in the list, and let macOS reopen it when it asks. Inky looks only when you press ⌃⌥S, and never records sound.':'To read the text you highlight, Inky needs a permission macOS calls Accessibility. Turn on Sketchling in the list. Inky reads only when you press ⌃⌥E or ⌃⌥S.','Open Settings',()=>tellPanel('allow',{what}))
 }
 else if(e.document)await explainHighlight(e.document)
}
// Says how much of the source Inky really had.
function readState({pages,highlight}){
 const count=pages.length-(highlight.own==null?0:1)
 if(highlight.from==='selection')return highlight.snip?'Sees only your snip':'Read only the highlighted words'
 if(highlight.unread)return '✓ Read '+(count-highlight.unread)+' of '+count+' pages'
 if(highlight.from==='window')return '✓ Read the text in this window'
 if(highlight.from==='page')return '✓ Read the whole page'
 return count>1?'✓ Read all '+count+' pages':'✓ Read the whole document'
}
async function explainHighlight(found){
 $('tabName').textContent=found.name
 $('tabState').textContent=readState(found)
 $('tabState').className=found.highlight.from==='selection'?'':'read-state'
 await settings
 if(chosenDepth===null)chosenDepth=depth
 depth=0
 // Only Codex needs the account check. It must not hold up the other teachers.
 if(isClaude(model)&&!ready())return foldedProblem(claudeUnavailable)
 if(!ready())await connect()
 if(!folded)return
 if(!ready())return foldedProblem('Choose a teacher in Sketchling first.')
 $('tabSent').textContent='Sent to '+(model===QWEN?'Qwen 4 on your server':hostOf(model)||(isClaude(model)?'Claude':'Codex'))
 if(found.image){$('tabSnip').hidden=false;$('tabSnip').src=found.image}
 if(found.highlight.snip){
  const {question=plainSnip,...snip}=found
  return submit(question,{id:crypto.randomUUID(),turns:[],...snip,label:question})
 }
 const words=found.highlight.text.replace(/\s+/g,' ')
 const label='Explain: “'+(words.length>140?words.slice(0,139).trimEnd()+'…':words)+'”'
 submit(label,{id:crypto.randomUUID(),turns:[],...found,label})
}
// The finished picture, as nothing is spoken until the reader asks for it.
function showFinished(){
 if(activeDrawing)activeDrawing.seek(activeDrawing.plan().ms)
 showActions()
}
let hearing=false
function showActions(){
 if(!folded)return
 const turn=doc?.turns[doc.turns.length-1]
 $('tabHear').hidden=!turn
 $('tabHear').disabled=hearing
 const playing=!!activeDrawing?.playing()
 $('tabFind').hidden=!canFindPicture()
 $('tabHear').innerHTML=ic(playing?'pause':'play')+(hearing?'Getting the voice…':playing?'Pause':'Hear it')
}
$('composer').insertAdjacentHTML('beforebegin','<div id="tabActions" hidden><button id="tabHear" class="primary" hidden></button></div>')
$('tabActions').append($('tabOpen'))
$('tabActions').insertAdjacentHTML('beforeend','<button id="tabFind" title="Look for this picture on the web" aria-label="Look for this picture on the web" hidden>'+ic('globe')+'</button>')
$('tabFind').onclick=()=>offerPicture()
$('tabHear').onclick=async()=>{
 const turn=doc.turns.at(-1)
 if(!activeDrawing)return narrate(turn.answer,turn.lang)
 if(activeDrawing.playing()){activeDrawing.pause();return showActions()}
 hearing=true;showActions()
 try{await activeDrawing.play()}finally{hearing=false;showActions()}
}
setInterval(()=>{if(folded&&!hearing&&activeDrawing)showActions()},300)

async function unfold(){
 if(!folded)return
 folded=false
 depth=chosenDepth??depth
 for(const id of ['tab','tabNote','tabSnip','tabFoot','tabActions'])$(id).hidden=true
 app.classList.add('opening');app.classList.remove('folded')
 chart.querySelector('.library-player')?.classList.remove('folded')
 if(doc)work.hidden=false;else{home();if(window.sketchlingHost&&!accounts.length)signin.open()}
 menus()
 await tellPanel('expand')
 app.classList.remove('opening')
 for(const [file,data] of heldAudio)native('saveAudio',data).catch(e=>console.debug('Sketchling recording',e))
 heldAudio.clear()
 if(doc?.turns.length)native('save',doc).catch(e=>notice('Could not save this lesson. '+err(e),8000))
 // The account check waits until the lesson being drawn is finished.
 const check=()=>live||loading?setTimeout(check,400):connect()
 if(!models.length)check()
}
$('tabOpen').onclick=unfold
$('tabClose').onclick=()=>tellPanel('close')
// Anywhere that is not a control opens the app. Text can still be selected.
app.addEventListener('click',e=>{
 if(!folded||e.target.closest('button,textarea,a,input'))return
 e.stopPropagation()
 if(dragged)return dragged=false
 if(!String(getSelection()))unfold()
},true)
let grip=null,dragged=false
$('tab').addEventListener('pointerdown',e=>{grip=e.target.closest('button')?null:[e.screenX,e.screenY]})
document.addEventListener('pointerdown',()=>{dragged=false},true)
document.addEventListener('pointermove',e=>{
 if(!folded||!grip||Math.hypot(e.screenX-grip[0],e.screenY-grip[1])<4)return
 grip=null;dragged=true;tellPanel('drag')
})
document.addEventListener('pointerup',()=>{grip=null;if(dragged)tellPanel('drop')})
document.addEventListener('keydown',e=>{
 if(!folded||e.key!=='Escape')return
 e.stopImmediatePropagation();tellPanel('close')
},true)
