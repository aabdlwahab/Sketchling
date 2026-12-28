// Native host adapter. Only compact requests cross the compiler bridge.
// Built-in recordings stay in the bundle; generated board recordings save to Library.
let activeDrawing=null, drawingTurn=null, readingDrawing=false, boardSpeechJob=0;
const exampleDocs=new Map();
let illustrationJob=null
// Use the current document as the cache boundary. Stored SVG is untrusted.
function savedArtwork(session,unit){
 const picture=unit.drawing?.views.find(v=>v.kind==='picture@1')
 const item=picture&&SketchlingAssets.missing(picture)
 if(!item)return
 const brief=SketchlingAssets.description(item,picture)
 const record=session?.illustrations?.find(a=>a.version===1&&a.brief===brief)
 if(record){
  try{return SketchlingAssets.sanitize(record.svg)}catch{ /* offer a new drawing */ }
 }
}
async function illustrateBoard(turn,brief){
 const session=doc,id=crypto.randomUUID()
 if(drawingTurn!==turn||illustrationJob)throw Error('Another illustration is still in progress.')
 illustrationJob=id
 try{
  const result=await native('illustrate',{id,brief})
  if(id!==illustrationJob||doc!==session||drawingTurn!==turn)throw Error('Cancelled.')
  return SketchlingAssets.sanitize(result.svg)
 }finally{if(illustrationJob===id)illustrationJob=null}
}
async function keepIllustration(turn,brief,artwork){
 if(drawingTurn!==turn||!doc?.turns.includes(turn))return
 doc.illustrations=(doc.illustrations||[]).filter(item=>item.brief!==brief)
 doc.illustrations.push({version:1,source:'Qwen 4',brief,svg:artwork.svg})
 try{await native('save',doc)}catch(e){notice('The drawing could not be saved. '+err(e))}
}

function stopDrawingSpeech(){
 boardSpeechJob++
 if(readingDrawing)native('stop',{job:'drawingSpeech'}).catch(()=>{})
 readingDrawing=false
}
function closeDrawing(){
 if(illustrationJob){
  native('stop',{job:'illustrate:'+illustrationJob}).catch(()=>{})
  illustrationJob=null
 }
 if(!activeDrawing)return
 stopDrawingSpeech()
 SketchlingLesson.stopLessonVoice()
 drawingTurn.position=activeDrawing.state().ms
 activeDrawing.destroy()
 activeDrawing=null;drawingTurn=null
 $('editDrawing').hidden=true
}
function drawingContext(){
 const state=activeDrawing.state()
 const unit=drawingTurn.unit
 if(unit?.drawing?.composition==='board@1'){
  return JSON.stringify({
   title:unit.title,answer:drawingTurn.answer,
   // A worked example is known by its input. Every frame of it would crowd out the rest.
   subject:unit.drawing.subject,views:unit.drawing.views.map(({scene,...view})=>view),
   current:{mediaMs:Math.round(state.ms),step:state.step,cue:state.cue,values:state.values,
     space:activeDrawing.space(),focus:state.board?.focus,marks:state.board?.marks,removed:state.board?.removed,notes:state.board?.notes}
  }).slice(0,6000)
 }
 return JSON.stringify({answer:drawingTurn.answer,drawing:unit.drawing,
    current:{mediaMs:Math.round(state.ms),cue:state.cue,values:state.values,visible:state.visible}}).slice(0,6000)
}
function boardTrackFromStarts(script,starts){
 const flat=(script||[]).flatMap(s=>String(s?.say||'').trim().split(/\s+/).filter(Boolean))
 if(!flat.length||!starts?.length)return null
 let last=-1
 const words=flat.map((w,i)=>{
  const raw=i<starts.length?Math.round(starts[i]*1000):(last<0?100:last+280)
  const ms=Math.max(last+1,raw)
  last=ms
  return [ms,w]
 })
 return {ms:Math.max(last+700,1000),words}
}
function boardTrackFromEvents(script,events){
 const flat=[]
 ;(script||[]).forEach((s,si)=>String(s?.say||'').trim().split(/\s+/).filter(Boolean).forEach((w,wi)=>flat.push([si,wi,w])))
 if(!flat.length||!events?.length)return null
 // A voice that broke off is not a recording of the lesson.
 const [,step,word]=events.at(-1)
 if(flat.findIndex(([si,wi])=>si===step&&wi===word)<flat.length*.9-1)return null
 const map=new Map()
 for(const [ms,si,wi] of events)map.set(si+':'+wi,ms)
 let last=-1
 const words=flat.map(([si,wi,w])=>{
  const raw=map.has(si+':'+wi)?map.get(si+':'+wi):(last<0?100:last+280)
  const ms=Math.max(last+1,Math.round(raw))
  last=ms
  return [ms,w]
 })
 return {ms:Math.max(last+700,1000),words}
}
async function saveBoardAudio(turn,base64,mime,track,voice){
 if(!turn||!base64||!track)return
 try{
  const file=crypto.randomUUID()
  await native('saveAudio',{file,data:base64})
  turn.boardAudio={file,mime:mime||'audio/mpeg',voice}
  turn.boardTrack=track
  if(doc?.turns.includes(turn))await native('save',doc)
 }catch(e){console.debug('Sketchling board recording',e)}
}
async function loadBoardAudio(turn,player,autoplay){
 if(!turn?.boardAudio?.file||!turn.boardTrack)return
 try{
  const data=await native('loadAudio',{file:turn.boardAudio.file})
  if(activeDrawing!==player||drawingTurn!==turn)return
  const prevMs=player.state().ms||turn.position||0
  player.setAudio(data,turn.boardTrack,turn.boardAudio.mime||'audio/mpeg',false)
  if(autoplay)player.play()
  else if(prevMs)player.seek(Math.min(prevMs,player.plan().ms))
 }catch(e){
  if(activeDrawing!==player)return
  player.setStatus('The saved recording could not be loaded. Play to narrate again.')
  turn.boardAudio=null
  if(autoplay)speakBoard(turn)
 }
}
function startBoardCodexVoice(turn,player,language){
 const script=turn.unit?.script||[]
 if(!script.length||!account.signedIn)return false
 const adapter={
  index:0,
  scene:{steps:script.map(s=>({say:s.say}))},
  enterVoice(){if(activeDrawing===player){player.enterLiveVoice();player.setStatus('Connecting to Codex voice…')}},
  voiceLive(){if(activeDrawing===player)player.setStatus('Speaking…')},
  spoken(step,word){
   adapter.index=step
   if(activeDrawing===player)player.spokenWord(step,word)
  },
  pending(){return false},
  onEnded(){if(activeDrawing===player){player.finishLiveVoice();topicEnded(turn)}},
  hold(){if(activeDrawing===player){player.holdLiveVoice();player.setStatus('Listening…')}},
  leaveVoice(){if(activeDrawing===player)player.leaveLiveVoice()},
  show(idx){
   adapter.index=idx
   if(activeDrawing===player){
    const t=player.plan()?.stepTimes?.[idx]?.start||0
    player.seek(t)
   }
  },
  addRecording(clip){
   const track=boardTrackFromEvents(script,clip.events)
   if(track&&activeDrawing===player&&drawingTurn===turn){
    player.setAudio(clip.src,track,clip.mime||'audio/mp4',false)
   }
  }
 }
 SketchlingLesson.startLessonVoice(adapter,{
  language:languages[language][1],native,
  notice:text=>notice(text,6000),
  onRecording:clip=>{
   const track=boardTrackFromEvents(script,clip.events)
   if(!track||!clip.blob)return
   const r=new FileReader()
   r.onload=()=>saveBoardAudio(turn,r.result.split(',')[1],clip.mime||'audio/mp4',track,'codex')
   r.readAsDataURL(clip.blob)
  }
 })
 return true
}
// While a topic plays, prepare the next local recording. Only synthesize
// chargeable voices when the learner actually reaches that topic.
const boardAudioJobs=new WeakMap()
function boardRecording(turn,by){
 const running=boardAudioJobs.get(turn)
 if(running?.tag===by.tag)return running.promise
 const script=turn.unit.script
 const text=script.map(s=>s.say.trim()).join(' ')
 const promise=native(by.command,{text,...by.with}).then(async reply=>{
  const track=boardTrackFromStarts(script,reply.starts)
  if(!track)throw new Error('The narration came without word timings.')
  const mime=reply.mime||'audio/mpeg'
  if(boardAudioJobs.get(turn)?.promise===promise&&doc?.turns.includes(turn))
   await saveBoardAudio(turn,reply.audio,mime,track,by.tag)
  return {audio:reply.audio,track,mime}
 }).finally(()=>{
  if(boardAudioJobs.get(turn)?.promise===promise)boardAudioJobs.delete(turn)
 })
 boardAudioJobs.set(turn,{tag:by.tag,promise})
 return promise
}
function prepareNextRecording(){
 if(!drawingTurn?.courseId||!activeDrawing?.playing())return
 const course=courseFor(drawingTurn)
 if(!course)return
 const next=courseParts(course)[drawingTurn.part+1]
 const by=reader(drawingTurn.lang)
 if(next?.unit?.script?.length&&!next.boardAudio&&by?.command==='localSpeak')
  boardRecording(next,by).catch(()=>{}) // Retry in the foreground if needed.
}
async function speakBoard(turn,language=turn?.lang??lang){
 if(!activeDrawing||drawingTurn!==turn)return false
 const script=turn?.unit?.script||[]
 if(!script.length)return false
 endCall();stopEleven();SketchlingLesson.stopLessonVoice();stopDrawingSpeech()
 const player=activeDrawing
 const by=reader(language)
 if(!by)return startBoardCodexVoice(turn,player,language)
 const job=++boardSpeechJob
 player.setStatus('Preparing '+by.name+' narration…')
 try{
  const {audio,track,mime}=await boardRecording(turn,by)
  if(job!==boardSpeechJob||activeDrawing!==player||drawingTurn!==turn)return true
  player.setAudio(audio,track,mime,true)
  return true
 }catch(e){
  if(job!==boardSpeechJob||activeDrawing!==player)return false
  player.setStatus('')
  if(narrator===2){notice(err(e),8000);return false}
  notice(err(e)+(account.signedIn?' Using Codex voice instead.':''),8000)
  return account.signedIn?startBoardCodexVoice(turn,player,language):false
 }
}
function showDrawing(turn,autoplay=false){
 SketchlingLesson.stopLessonVoice();stopEleven();stopSketches()
 const root=document.createElement('div');root.className='library-player'+(folded?' folded':'')
 replaceCanvas(root);chart.scrollTop=0
 const id=turn.exampleId, sample=SketchlingExamples.examples[id]
 const isBoard=turn.unit?.drawing?.composition==='board@1'
 const turnLang=turn.lang??lang
 const course=courseFor(turn)
 const data={
  title:turn.unit?.title||turn.question||'Explanation',
  unit:turn.unit,
  track:sample?.track||turn.boardTrack,
  audio:sample?.audio
 }
 try{
  activeDrawing=SketchlingPlayer.mount(root,data,SketchlingExamples,{
   id,download:true,playback:course?(course.playback??={}):null,
   ...soundOptions,
   dir:isBoard?dirFor(turnLang):undefined,
   onExample:isBoard&&!sample?null:openDrawingExample,
   artwork:savedArtwork(doc,turn.unit),
   onIllustrate:brief=>illustrateBoard(turn,brief),
   onKeep:(brief,artwork)=>keepIllustration(turn,brief,artwork),
   onSave:svg=>native('saveSVG',{svg}).catch(e=>notice(err(e))),
   onEnded:()=>topicEnded(turn),
   onPlaying:prepareNextRecording,
   onPlay:()=>{if(waitingAfter)activeDrawing.setStatus('');waitingAfter=null;endCall();stopEleven();SketchlingLesson.stopLessonVoice();stopDrawingSpeech()},
   onStopVoice:()=>{SketchlingLesson.stopLessonVoice();stopDrawingSpeech()},
   onNeedAudio:isBoard&&!sample?()=>speakBoard(turn,turnLang):null,
   onSelect:part=>{
    selected=part?JSON.stringify(part):''
    cancelPoint()
    if(part)$('selected').textContent='⌖ '+part.label
   }
  })
  drawingTurn=turn
  if(turn.boardAudio)loadBoardAudio(turn,activeDrawing,autoplay)
  else if(autoplay)speakBoard(turn,turnLang)
  else if(turn.position)activeDrawing.seek(turn.position)
  const req=sample?.request||turn.drawingRequest||turn.boardRequest
  $('editDrawing').hidden=!req
  $('editDrawing').onclick=()=>editDrawing(req)
 }catch(e){
  closeDrawing()
  root.replaceWith(document.createTextNode(turn.answer))
  notice('Cannot open the saved drawing. '+err(e),6000)
 }
}
function openDrawing(data,id=null){
 if(live)return
 const {title,unit,sourceText,request}=data
 const isBoard=unit?.drawing?.composition==='board@1'
 const turn={question:title,answer:unit.answer,unit,lang:id?2:lang,audio:[],
    ...(id?{exampleId:id}:isBoard?{boardRequest:request}:{drawingRequest:request})}
 const session=id&&exampleDocs.get(id)||{
   id:crypto.randomUUID(),model,lang,depth,date:Date.now(),
   name:id?data.label:title,pages:[sourceText||unit.source?.text||unit.answer],
   turns:[turn]
 }
 if(id)exampleDocs.set(id,session)
 endCall();closePanel();doc=session;$('question').value=''
 $('home').hidden=true;work.hidden=false;menus();showTurn(0)
 native('save',session).catch(e=>notice('Could not save the drawing. '+err(e),6000))
}
function openDrawingExample(id){
 openDrawing(SketchlingExamples.examples[id],id)
}
function editDrawing(request){
 if(live)return
 pauseLesson()
 panel('Edit drawing request','<p class="sub">Change the JSON to create a new lesson on this computer. Edited drawings use a silent timeline with optional sound effects.</p><textarea class="field" id="drawingRequest" aria-label="Drawing request" spellcheck="false" maxlength="65536"></textarea><p id="drawError" role="alert" class="warn" hidden></p><button id="compileDrawing" class="primary">Create lesson</button>')
 const input=$('drawingRequest'),button=$('compileDrawing'),error=$('drawError')
 input.value=JSON.stringify(request,null,2);input.focus()
 button.onclick=async()=>{
  button.disabled=true;error.hidden=true
  try{
   const request=JSON.parse(input.value)
   const unit=await native('compileDrawing',{request})
   if(!button.isConnected||$('veil').hidden)return
   const title=unit.title||({area:'Square area',session:'Session lookup',hiding:'One cat, two places'})[unit.drawing?.id]||'Source answer'
   const notes=SketchlingCheck.inspect(unit)
   openDrawing({request,unit,title})
   if(notes.length)notice('Drawing check: '+notes[0]+(notes.length>1?` (and ${notes.length-1} more)`:''),9000)
  }catch(e){
   error.hidden=false;error.textContent=err(e);button.disabled=false
  }
 }
}
$('examples').onclick=()=>openDrawingExample('area')
$('examples3D').onclick=()=>openDrawingExample('fault')
