const native=(action,data={})=>folded&&hold(action,data)||window.webkit.messageHandlers.sketchling.postMessage({action,data})
const effectsMix={}
const soundOptions={mix:effectsMix,onMix:mix=>native('effectsMix',mix).catch(()=>{})}
native('effectsMix').then(saved=>{if(!effectsMix.volume)Object.assign(effectsMix,saved)}).catch(()=>{})
const work=document.querySelector('.work')
const languages=[
 ['مصري · شعبنهالي','Egyptian colloquial Arabic (مصري)','ar-EG'],
 ['العربية الفصحى','Modern Standard Arabic','ar-SA'],
 ['English','US English','en-US'],['English · UK','British English','en-GB'],
 ['شامي','Levantine Arabic','ar-LB'],['خليجي','Gulf Arabic','ar-SA'],['مغربي','Moroccan Darija','ar-MA'],
 ['Français','French','fr-FR'],['Español','Spanish','es-ES'],['Deutsch','German','de-DE'],['Italiano','Italian','it-IT'],
 ['Português · BR','Brazilian Portuguese','pt-BR'],['हिन्दी','Hindi','hi-IN'],['中文','Mandarin Chinese','zh-CN'],['日本語','Japanese','ja-JP']]
const levels=['Quick','Detailed','Deep dive'],tr=(eg,ar,en)=>lang===0?eg:direction()==='rtl'?ar:en
const direction=()=>languages[lang][2].startsWith('ar')?'rtl':'ltr'
let doc=null,draft=null,lang=0,depth=1,models=[],model='',account={},request=0,reading=0,hintTimer,loading=false,teachingMode='board'
const chart=$('drawing'),hist=$('history'),app=$('app')
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number(v)||0))
let pointing=false,selected=''
const err=e=>e?.message||String(e)
// Qwen 4, ElevenLabs and cloned voices are English only for now.
const QWEN='Qwen 4',english=i=>languages[i][2].startsWith('en')
// Claude teaches through the Claude Code on this computer, see Sources/Claude.swift.
const CLAUDE=['Claude Opus 5.6','Claude Sonnet 5.6','Claude Haiku 5.5'],isClaude=name=>CLAUDE.includes(name)
const claudeUnavailable='Claude Code is unavailable. Check your sign-in or choose another model in Sketchling.'
let claude={installed:false,ready:false}
// A model on a server of the reader's own is called "model · address", see Desktop/host/own.js.
const isOwn=name=>name.includes(' · '),hostOf=name=>isOwn(name)?name.slice(name.lastIndexOf(' · ')+3):''
const ownModels=server=>server.models.map(m=>m+' · '+server.detail),isThere=name=>accounts.some(a=>a.kind==='server'&&a.detail===hostOf(name))
const ready=()=>!!model&&(model===QWEN||(isOwn(model)?isThere(model):isClaude(model)?claude.ready:!!account.signedIn))
// Who reads aloud: 0 Codex, 1 ElevenLabs, 2 a voice cloned on this computer.
let narrator=0,eleven={ready:false,voice:''},cloned={voices:[],chosen:''}
function reader(language){
 if(!english(language))return null
 if(narrator===1&&eleven.ready)return {command:'elevenSpeak',with:{british:languages[language][2]==='en-GB'},tag:'eleven',name:'ElevenLabs'}
 if(narrator===2&&cloned.voices.includes(cloned.chosen))return {command:'localSpeak',with:{voice:cloned.chosen},tag:'clone '+cloned.chosen,name:cloned.chosen}
 return null
}
// The app never sends a document to another company by itself, so Claude has to be picked.
const codexModel=()=>{const own=account.models||[];return own.includes('gpt-6-luna')?'gpt-6-luna':own.find(m=>m===account.defaultModel)||own[0]||''}
let listed=false
function listModels(){
 listed=true
 models=[...(account.models||[]),...(claude.ready?CLAUDE:[]),...accounts.filter(a=>a.kind==='server').flatMap(ownModels),...(window.sketchlingHost?.qwen===false?[]:[QWEN])]
 // A snip uses the saved model immediately. Keep Claude selected if its sign-in lapses.
 // A model of one's own never turns into one of a company by itself.
 if(isOwn(model)?!isThere(model):!isClaude(model)&&!models.includes(model))model=isOwn(model)?'':codexModel()
}
const checkClaude=()=>native('claudeStatus').then(status=>{claude=status;if(listed)listModels();menus()}).catch(()=>{})
function useClaude(){
 if(window.sketchlingHost)return signin.from('claude')
 if(!claude.ready)return profile()
 model=CLAUDE[0];remember();menus()
}
function pauseLesson(){
 activeDrawing?.pause()
 stopDrawingSpeech()
 const block=chart.querySelector('.scene');stopEleven()
 if(block)SketchlingLesson.playerFor(block)?.setPlaying(false)
}
function toEnglish(what){
 if(english(lang))return
 lang=2;notice(what+' is English only for now, so the lesson language is now English.',5200)
}
const example='A savings account earns 20% interest compounded annually. The initial deposit is EGP 1,000. The interest is added to the balance at the end of each year. The account earns interest on its full balance, including earlier interest. After three years the balance is EGP 1,728. Compare leaving the money untouched for six years with withdrawing half at the end of year three. No other deposits, withdrawals or fees occur.'
function menus(){
 $('model').innerHTML=ic('chip')+'<span class="short">'+safe(model||'Connect')+'</span>'+ic('down')
 $('dialect').innerHTML=ic('globe')+'<bdi>'+languages[lang][0]+'</bdi>'+ic('down')
 $('depth').innerHTML=ic('layers')+levels[depth]+ic('down')
 $('mode').innerHTML=ic('canvas')+(teachingMode==='board'?'Board':'Chapters')+ic('down')
 $('narrator').innerHTML=ic('speaker')+'<span class="voicename">'+safe(reader(lang)?.name||'Codex voice')+'</span>'+ic('down')
 homeNote()
 $('question').dir=direction()
 $('question').placeholder=tr('اسأل إنكي…','اسأل إنكي…','Ask Inky…')
 $('account').textContent=isOwn(model)?model.slice(0,2).toUpperCase():account.signedIn?(account.email||'Me').slice(0,2).toUpperCase():claude.ready?'C':'…'
 $('start').disabled=loading
 signin.draw()
}
function homeNote(){
 if(loading||!$('connect'))return
 if(!ready()){
  if(isClaude(model))$('connect').textContent=claudeUnavailable
  return
 }
 $('connect').textContent='Explain sends your document to '+(model===QWEN?'your Qwen 4 server':hostOf(model)||(isClaude(model)?'Claude':'Codex'))+(narrator===1&&reader(lang)?' and the narration to ElevenLabs':'')+(narrator===2&&reader(lang)?'. The voice is made, and lessons are saved, on this computer.':'. Lessons are saved on this computer.')
}
async function connect(login=false){
 loading=true;menus();$('connect').textContent=login?'Finish signing in through your browser…':'Checking your accounts…'
 await settings
 try{
  ;[account]=await Promise.all([native(login?'login':'account'),claudeKnown])
  $('connect').textContent='Connect ChatGPT or Claude to start.'
 }catch(e){account={};$('connect').textContent=err(e)}
 finally{listModels();loading=false;menus()}
 if(!ready()&&!isClaude(model))for(const [label,go] of [['Sign in with ChatGPT',()=>window.sketchlingHost?signin.from('codex'):connect(true)],['Use Claude',useClaude]]){
  const b=document.createElement('button');b.textContent=label;b.onclick=go;$('connect').append(b)
 }
}
function profile(){
 if(window.sketchlingHost)return signin.settings()
 panel('Your accounts','<strong>ChatGPT</strong><p>'+safe(account.signedIn?(account.email||'Connected')+' · '+account.plan:'Sign in with your ChatGPT account to use Codex.')+'</p><p class="sub">Sketchling uses the local Codex sign-in. Your document is sent to the teacher you pick. Your sources and lesson history are saved on this computer.</p><button class="primary" id="login">'+(account.signedIn?'Reconnect':'Sign in with ChatGPT')+'</button>')
 $('login').onclick=()=>{closePanel();connect(!account.signedIn)}
 $('panel').append(claudeSettings())
}
$('account').onclick=profile
$('model').onclick=()=>models.length?popup('model','Available models',[...models.map(m=>m===QWEN?QWEN+' · English':m),...(window.sketchlingHost?['Add an account…']:claude.ready?[]:['Add Claude…'])],models.indexOf(model),i=>{if(!models[i])return profile();model=models[i];if(model===QWEN)toEnglish('Qwen 4');remember()}):profile()
$('dialect').onclick=()=>popup('dialect','Language & dialect',languages.map(l=>l[0]),lang,i=>{
 const was=model
 if(!english(i)&&model===QWEN){if(!codexModel())return notice('Qwen 4 is English only for now. Pick a ChatGPT or Claude model to use '+languages[i][1]+'.',5200);model=codexModel()}
 lang=i;endCall();remember()
 if(was!==model)notice('Qwen 4 is English only for now, so the model is now '+model+'.',5200)
 else if(doc)notice('New answers will use '+languages[i][1]+'.')})
$('narrator').onclick=()=>popup('narrator','Narration voice',['Codex voice','ElevenLabs · English',...cloned.voices.map(v=>v+(window.sketchlingHost?'':' · cloned')+', on this computer · English'),...(eleven.ready?['ElevenLabs settings…']:[])],reader(lang)?narrator===1?1:2+cloned.voices.indexOf(cloned.chosen):0,i=>{
 const voice=cloned.voices[i-2]
 if(i===1&&!eleven.ready||i>1&&!voice)return elevenPanel()
 chooseNarrator(Math.min(i,2),voice)
})
function chooseNarrator(who,voice){
 narrator=who;if(voice){cloned.chosen=voice;native('localWarm').catch(()=>{})}
 keepNarrator();if(who)toEnglish(voice||'ElevenLabs')
}
$('depth').onclick=()=>popup('depth','Explanation depth',levels,depth,i=>{depth=i;remember();if(doc)notice('Depth changed for your next question.')})
$('mode').onclick=()=>popup('mode','Teaching mode',['Board · live unified canvas','Chapters · multi-scene player'],teachingMode==='board'?0:1,i=>{
 teachingMode=i===0?'board':'chapters'
 native('mode',{value:teachingMode}).catch(()=>{})
 if(doc)notice('Next explanation will use '+(teachingMode==='board'?'Board':'Chapters')+' mode.')
})
function keepNarrator(){native('narrator',{value:narrator,voice:narrator===2?cloned.chosen:''}).catch(()=>{})}
// Keeps the key only if it works, and plays the sentence it was tried with.
async function saveEleven(key,voice){
 const reply=await native('elevenSave',{key,voice,british:lang===3})
 eleven=await native('elevenStatus');narrator=1;keepNarrator()
 new Audio(URL.createObjectURL(audioBlob(reply.audio))).play().catch(()=>{})
 toEnglish('ElevenLabs');menus()
}
function elevenPanel(){
 panel('ElevenLabs voice','<p>Paste an API key from elevenlabs.io. It is kept encrypted on this computer.</p><input class="field" id="elevenKey" type="password" autocomplete="off" spellcheck="false" aria-label="ElevenLabs API key" placeholder="'+(eleven.ready?'Key saved · paste a new one to replace it':'API key')+'"><input class="field" id="elevenVoice" type="text" autocomplete="off" spellcheck="false" aria-label="Voice ID" placeholder="Voice ID (optional)"><p class="sub">Sketchling sends the narration text to ElevenLabs and uses your credits, about 1,000 to 1,500 characters for a Quick lesson. Replays use the saved recording. Saving plays a short sample.</p><p class="warn" id="elevenError" hidden></p><button class="primary" id="elevenSave">Save and test</button>'+(eleven.ready?' <button id="elevenRemove">Remove key</button>':''))
 $('elevenVoice').value=eleven.voice;$('elevenKey').focus()
 $('elevenSave').onclick=async()=>{
  const button=$('elevenSave');button.disabled=true;button.textContent='Testing…';$('elevenError').hidden=true
  try{
   await saveEleven($('elevenKey').value,$('elevenVoice').value)
   closePanel();notice('ElevenLabs is ready.')
  }catch(e){if(button.isConnected){button.disabled=false;button.textContent='Save and test';$('elevenError').textContent=err(e);$('elevenError').hidden=false}}
 }
 if($('elevenRemove'))$('elevenRemove').onclick=async()=>{await native('elevenRemove');eleven.ready=false;narrator=0;keepNarrator();closePanel();menus();notice('The ElevenLabs key was removed from this computer.')}
}
function prepare(){
 const n=$('paste').value.trim().length
 showInky($('hello'),draft||n?'listen':'draw')
 $('count').textContent=n?n.toLocaleString()+' characters':''
 $('fileinfo').hidden=!draft;$('paste').hidden=!!draft
 if(draft){
  $('fileinfo').innerHTML=(draft.image?'<img alt="Selected image"><br>':'')+'<strong>'+safe(draft.name)+'</strong><p class="sub">'+draft.pages.length+' page(s) · '+draft.pages.reduce((n,p)=>n+p.length,0).toLocaleString()+' characters</p><button id="removeFile">Remove</button>'
  if(draft.image)$('fileinfo').querySelector('img').src=draft.image
  $('removeFile').onclick=()=>{draft=null;prepare()}
 }
}
function home(){
 if(live)return
 closePanel();hideMenu();endCall();SketchlingLesson.stopLessonVoice();stopSketches();request++;live=null;doc=null;replaceCanvas();work.hidden=true;$('home').hidden=false
 if(app.classList.contains('full'))$('focus').click()
 $('question').value='';prepare();menus()
}
function errorPanel(message){
 panel('Sketchling','<p class="warn">'+safe(message)+'</p><button class="primary" id="back">Go back</button>')
 $('back').onclick=closePanel
}
async function importFile(file){
 if(!file||loading||!signin.leave())return
 home();const job=++reading
 panel('Opening document','<div class="busy">'+art('listen')+safe(file.name)+'</div>')
 onPanelClose=()=>{reading++;native('stop',{job:'read'}).catch(()=>{})}
 try{
  const step=3*1024*1024
  for(let offset=0;offset<file.size||offset===0;offset+=step){
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(r.error);r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(file.slice(offset,offset+step))})
   if(job!==reading)return
   const more=offset+step<file.size
   const result=await native('read',{data,name:file.name,offset,more})
   if(job!==reading)return
   if(!more){onPanelClose=null;draft=result;prepare();closePanel();return}
  }
 }catch(e){if(job===reading){closePanel();errorPanel(err(e))}}
}
$('choose').innerHTML=ic('upload')+'Choose file'
$('choose').onclick=()=>{$('file').value='';$('file').click()}
$('file').onchange=e=>importFile(e.target.files[0])
$('start').innerHTML='Explain '+ic('right')
$('paste').oninput=prepare
$('paste').onkeydown=e=>{if(e.key==='Enter'&&e.metaKey)$('start').click()}
$('sample').onclick=()=>{draft=null;$('paste').value=example;prepare();$('paste').focus()}
$('start').onclick=()=>{
 const text=$('paste').value.trim()
 if(!draft&&!text){$('paste').focus();return notice('Paste a document or choose a file.')}
 const source=draft||{name:text===example?'Savings guide':text.slice(0,58).split('\n')[0],pages:[text]}
 submit('',{...source,id:crypto.randomUUID(),turns:[]})
}
$('attach').onclick=home
document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();if(!loading)app.classList.add('dragging')}})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)app.classList.remove('dragging')})
document.addEventListener('drop',e=>{e.preventDefault();app.classList.remove('dragging');if(e.dataTransfer.files.length)importFile(e.dataTransfer.files[0])})
async function library(){
 if(loading)return
 try{
  const docs=await native('list')
  panel('Your library','<button class="primary" id="newDoc">'+ic('plus')+'New document</button><p class="sub">Saved on this computer</p><div id="saved"></div>')
  $('newDoc').onclick=home
  if(!docs.length)$('saved').textContent='Your completed lessons will appear here.'
  docs.forEach(item=>{
   const row=document.createElement('div');row.className='docrow'
   row.innerHTML='<button class="line">'+ic('book')+'<span class="short" dir="auto">'+safe(item.name)+'</span><span class="flex"></span><small>'+new Date(item.date).toLocaleDateString()+'</small></button><button class="bare" aria-label="Delete lesson" title="Delete lesson">'+ic('close')+'</button>'
   row.firstChild.onclick=async()=>{try{
    const session=await native('load',{id:item.id})
    endCall();closePanel();signin.close();doc=session;lang=doc.lang;
    if(doc.turns[0]?.exampleId)exampleDocs.set(doc.turns[0].exampleId,doc)
    depth=doc.depth;if(models.includes(doc.model)||isClaude(doc.model))model=doc.model
    if(model===QWEN&&!english(lang))model=codexModel()
    $('question').value='';show()
   }catch(e){errorPanel(err(e))}}
   row.lastChild.onclick=()=>{
    panel('Delete this lesson?','<p dir="auto">'+safe(item.name)+'</p><p class="sub">This removes the saved source and conversation from this computer. The original file stays in place.</p><button id="delete" class="primary">Delete local copy</button>')
    $('delete').onclick=async()=>{try{await native('delete',{id:item.id});for(const [k,d] of exampleDocs)if(d.id===item.id)exampleDocs.delete(k);if(doc?.id===item.id)home();library()}catch(e){errorPanel(err(e))}}
   }
   $('saved').append(row)
  })
 }catch(e){errorPanel(err(e))}
}
$('recent').onclick=$('library').onclick=library
function showSource(index,quote=''){
 const p=clamp(Math.trunc(index),0,doc.pages.length-1),text=doc.pages[p]
 const at=quote?text.indexOf(quote):-1
 const pageLabel=doc.turns[0]?.unit?.source&&doc.pages.length===1?'Page '+safe(doc.turns[0].unit.source.page):pageName(p+1)+(doc.highlight?.own===p?'':' of '+(doc.pages.length-(doc.highlight?.own==null?0:1)))
 const html=at<0?safe(text):safe(text.slice(0,at))+'<mark>'+safe(quote)+'</mark>'+safe(text.slice(at+quote.length))
 panel('Source document','<strong dir="auto">'+safe(doc.name)+'</strong><div class="source-controls"><button id="before" class="bare">'+ic('left')+'</button>'+pageLabel+'<button id="after" class="bare">'+ic('right')+'</button></div><div class="excerpt" dir="auto">'+(doc.image?'<img id="photo" alt="Source image">':'')+html+'</div>')
 if(doc.image)$('photo').src=doc.image
 $('before').disabled=p===0;$('after').disabled=p===doc.pages.length-1
 $('before').onclick=()=>showSource(p-1);$('after').onclick=()=>showSource(p+1)
 document.querySelector('.excerpt mark')?.scrollIntoView({block:'center'})
}
$('source').onclick=()=>{const l=lessonOf(shown),f=doc?.turns[shown]?.unit?.source||l?.scenes?.find(x=>x.source)?.source;showSource(f?f.page-1:0,f?.quote||'')}
// The lesson canvas: Yonder's scene player, one lesson per turn.
// Words that are only in the picture have a page of their own, after the document's.
const pageName=n=>doc.highlight?.own===n-1?'Your snip':'Page '+n
const lessonOf=i=>doc?.turns[i]?.lesson
const wordsFor=i=>i===0?'eg':languages[i][2].startsWith('ar')?'ar':'en'
const dirFor=i=>languages[i][2].startsWith('ar')?'rtl':'ltr'
let shown=-1,live=null
function lastLesson(){for(let i=(doc?.turns.length||0)-1;i>=0;i--)if(doc.turns[i].unit||doc.turns[i].lesson||doc.turns[i].boards)return coursePosition(doc.turns[i]);return -1}
function cancelPoint(){pointing=false;$('point').classList.remove('selected');$('selected').hidden=!selected}
function clearSelected(){selected='';$('selected').hidden=true;cancelPoint()}
// Voice calls are recorded per turn, so ▶ replays them with the drawing.
const turnOf=new WeakMap()
function voiceOptions(block,language){
 return {language:languages[language][1],native,notice:text=>notice(text,6000),onRecording:clip=>keepRecording(turnOf.get(block),clip)}
}
async function keepRecording(turn,clip){
 if(!turn)return
 try{
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(r.error);r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(clip.blob)})
  const file=crypto.randomUUID()
  await native('saveAudio',{file,data})
  turn.audio=(turn.audio||[]).filter(a=>a.to<clip.from||a.from>clip.to)
  turn.audio.push({file,mime:clip.mime,from:clip.from,to:clip.to,events:clip.events,...(clip.voice?{voice:clip.voice}:{})})
  if(doc?.turns.includes(turn))await native('save',doc)
 }catch(e){console.debug('Sketchling recording',e)}
}
async function loadRecordings(block,turn){
 for(const a of turn.audio||[]){
  try{
   const data=await native('loadAudio',{file:a.file})
   const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
   if(!block.isConnected)return
   SketchlingLesson.playerFor(block)?.addRecording({from:a.from,to:a.to,events:a.events,voice:a.voice,src:URL.createObjectURL(new Blob([bytes],{type:a.mime||'audio/mp4'}))})
  }catch(e){console.debug('Sketchling recording',e)}
 }
}
function sceneOptions(language,turn){
 return {words:wordsFor(language),dir:dirFor(language),onEnded:()=>topicEnded(turn),soundOptions,
  onAsk:text=>submit(text,doc,{visual:true}),
  onSource:from=>showSource(from.page-1,from.quote),
  onListen:player=>readLesson(chart.querySelector('.scene'),player,language),
  pointing:()=>pointing,
  onPoint:(label,summary)=>{selected=label+(summary?' ('+summary+')':'');pointing=false;$('point').classList.remove('selected');$('selected').textContent='⌖ '+label;$('selected').hidden=false;$('question').focus()}}
}
function drawLesson(lesson,language,owner,turn){
 SketchlingLesson.stopLessonVoice()
 SketchlingLesson.setLessonOwner(owner)
 const drawn=turn?.drawings?{...lesson,scenes:lesson.scenes.map((s,i)=>turn.drawings[i]?{...s,drawing:turn.drawings[i]}:s)}:lesson
 const block=SketchlingLesson.createScene(drawn,sceneOptions(language,turn))
 if(turn)turnOf.set(block,turn)
 replaceCanvas(block)
 sketchLesson(turn,lesson)
 // The player draws its first step on the next frame; make sure it does.
 setTimeout(()=>{const p=SketchlingLesson.playerFor(block);if(block.isConnected&&p&&!block.querySelector('.scene-caption .word'))p.show(p.index)},400)
 return block
}
// New lessons are heard by default: Inky reads them aloud as they are drawn.
function listenTo(block,language){
 const p=block&&SketchlingLesson.playerFor(block)
 if(!p||!block.isConnected)return
 readLesson(block,p,language)
}
function readLesson(block,player,language){
 endCall()
 const codex=()=>SketchlingLesson.startLessonVoice(player,voiceOptions(block,language))
 const by=reader(language)
 if(!by)return codex()
 SketchlingLesson.stopLessonVoice()
 listenEleven(block,player,{by,onRecording:clip=>keepRecording(turnOf.get(block),clip),
  // A voice made on this computer never turns into an online one by itself.
  onError:message=>{if(narrator===2)return notice(message,8000);notice(message+(account.signedIn?' Using the Codex voice instead.':''),8000);if(account.signedIn)codex()}})
}
// Stop the old lesson's timers and animations before the canvas changes.
function replaceCanvas(...nodes){
 waitingAfter=null;$('topics').hidden=true
 closeDrawing();clearSelected()
 const old=chart.querySelector('.scene')
 if(old)SketchlingLesson.playerFor(old)?.stop()
 chart.replaceChildren(...nodes)
}
function showTurn(i,autoplay=false){
 const turn=doc?.turns[i]
 shown=i;cancelPoint()
 if(!turn){replaceCanvas();return}
 if(turn.unit)showDrawing(turn,autoplay)
 else if(turn.lesson){
  const block=drawLesson(turn.lesson,turn.lang??lang,doc.id+':'+i,turn)
  loadRecordings(block,turn).then(()=>{
   if(!autoplay||!block.isConnected)return
   const player=SketchlingLesson.playerFor(block)
   player.show(0,{animate:false})
   if(player.scene.steps.every((_,n)=>player.recordingAt(n)))player.play()
   else listenTo(block,turn.lang??lang)
  })
 }
 else{
  SketchlingLesson.stopLessonVoice();stopSketches()
  replaceCanvas();chart.innerHTML='<div class="oldlesson">'+art('draw')+'<p>This canvas was drawn by an earlier Sketchling. Ask Inky to draw it again with chapters and voice.</p><button class="primary" id="redraw">Redraw this lesson</button></div>'
  $('redraw').onclick=()=>submit('',doc)
 }
 $('source').innerHTML=ic('pdf')+'<span class="short" dir="auto">'+safe(doc.name)+'</span>'
 talk()
}
// What the reader is looking at, for follow-up questions and the live voice.
function lessonDigest(){
 if(activeDrawing)return drawingContext()
 const l=lessonOf(shown);if(!l)return ''
 const chapters=(l.chapters||[]).map((c,i)=>(i+1)+'. '+c.title).join(' · ')
 const steps=(l.scenes||[]).map(s=>s.summary+': '+s.steps.map(t=>t.say).join(' ')).join('\n')
 return (l.summary+'\nChapters: '+chapters+'\n'+steps).slice(0,6000)
}
// What the reader asked. The first question about a snip shows the picture.
function questionBubble(question,first){
 const q=document.createElement('div');q.className='bubble';q.dir='auto';q.textContent=question
 if(!first||!doc.highlight?.snip)return q
 if(question!==plainSnip)q.classList.add('asked')
 if(doc.image){const seen=document.createElement('img');seen.className='snip';seen.alt='The part you snipped';seen.src=doc.image;q.prepend(seen)}
 return q
}
// What the check against the document left open. Lessons made before it say nothing.
function factNotes(facts){
 if(!facts)return []
 const some=parts=>parts.slice(0,2).map(p=>'“'+p.trim().replace(/[.。]$/,'')+'”').join(' and ')+(parts.length>2?', and '+(parts.length-2)+' more':'')
 const notes=[]
 if(facts.wrong?.length)notes.push('Your document says otherwise about '+some(facts.wrong.map(w=>w.part))+'. See page '+facts.wrong[0].page+'.')
 if(facts.open?.length)notes.push('Inky could not find '+some(facts.open)+' in your document.')
 if(facts.missed)notes.push(facts.missed<facts.claims?'Some of this was not checked against your document.':'This was not checked against your document.')
 return notes
}
function talk(){
 const current=doc.turns[shown]
 if(folded)showInky($('tab').querySelector('.face'),live?(live.told?'draw':'listen'):'aha')
 topicControls(current)
 hist.replaceChildren()
 doc.turns.forEach((turn,i)=>{
  if(turn.question)hist.append(questionBubble(turn.question,i===0))
  if(turn.courseId){
   if(turn.course)hist.append(outlineFor(turn.course))
   if(turn!==current)return
  }
  const el=document.createElement('div')
  el.innerHTML='<div class="sender"><span class="face">'+art('badge')+'</span>Inky<button class="read" title="Read aloud" aria-label="Read aloud">'+ic('speaker')+'</button></div><div dir="auto"><p class="msg"></p></div><div class="links"></div>'
  el.querySelector('.msg').innerHTML=safe(turn.answer||'').replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>')
  const read=el.querySelector('.read')
  const isBoardUnit=turn.unit?.drawing?.composition==='board@1'
  if(turn.unit&&(turn.exampleId||isBoardUnit))read.onclick=()=>{
   if(shown!==i)showTurn(i)
   activeDrawing?.seek(0);activeDrawing?.play()
  }
  else if(turn.unit)read.onclick=()=>{endCall();pauseLesson();readingDrawing=true;native('speak',{text:turn.answer,locale:'en-US'}).catch(e=>notice(err(e)))}
  else read.onclick=()=>narrate(turn.answer,turn.lang)
  if(turn.unit||turn.lesson||turn.boards){
   const button=document.createElement('button');button.className='source'+(i===shown?' on':'')
   const n=turn.lesson?.chapters?.length||1
   button.innerHTML=ic(isBoardUnit?'canvas':'layers')+' '+(turn.unit?(isBoardUnit?'Board':turn.unit.drawing?'Drawing':'Answer'):turn.lesson?n+(n===1?' chapter':' chapters'):'Old canvas')
   button.onclick=()=>showTurn(i);el.querySelector('.links').append(button)
   if(turn.exampleId){
    const note=document.createElement('small');note.className='sample-language'
    note.textContent='Recorded in English';el.querySelector('.links').append(note)
   }
  }
  if(turn.unit?.unchecked?.length){
   const note=document.createElement('small');note.className='sample-language'
   note.textContent='Inky could not confirm '+(turn.unit.unchecked.length>1?'these numbers: ':'this number: ')+turn.unit.unchecked.join(', ')+'. Check with your document.'
   el.querySelector('.links').append(note)
  }
  for(const text of factNotes(turn.unit?.facts)){
   const note=document.createElement('small');note.className='sample-language';note.dir='auto'
   note.textContent=text;el.querySelector('.links').append(note)
  }
  addReferences(el,turn.background)
  addFound(el,turn.picture)
  if(i===0&&canFindPicture()&&!pictureAsk){
   const find=document.createElement('button');find.className='source';find.innerHTML=ic('globe')+' Look for this picture on the web'
   find.onclick=()=>offerPicture();el.querySelector('.links').append(find)
  }
  const from=turn.unit?.source||turn.lesson?.scenes?.find(s=>s.source)?.source
  if(from){
   const link=document.createElement('button');link.className='source';link.innerHTML=ic('book')+' '+safe(pageName(from.page))
   link.onclick=()=>showSource(from.page-1,from.quote);el.querySelector('.links').append(link)
  }
  hist.append(el)
 })
 if(live){
  if(live.course?.topics&&!courseParts(live.course).length)hist.append(outlineFor(live.course))
  if(live.question&&!live.course)hist.append(questionBubble(live.question,!doc.turns.length))
  const el=document.createElement('div');el.className='drawing-now'
  el.innerHTML='<div class="sender"><span class="face">'+art(live.told?'draw':'listen')+'</span>Inky</div>'+(live.told?'<p class="msg told" dir="auto">'+safe(live.told)+'</p>':'')+'<p class="msg status">'+safe(live.status)+'</p><button id="cancel">Stop</button>'
  hist.append(el);$('cancel').onclick=live.abort
  askLookup(el)
  if(live.course&&courseParts(live.course).length)$('cancel').textContent='Stop preparing topics'
 }
 askPicture()
 $('suggestions').replaceChildren()
 if(!live&&!doc.turns.some(t=>t.courseId)&&!pictureOnly(doc)&&needsPlan(doc.pages)){
  const all=document.createElement('button')
  all.type='button';all.className='suggest';all.textContent='Explain the entire document'
  all.onclick=()=>submit(all.textContent,doc)
  $('suggestions').append(all)
 }
 const activeUnit=current?.unit||(!current?.lesson&&doc?.turns.at(-1)?.unit)
 if(!live&&activeUnit?.next?.length){
  for(const text of activeUnit.next.slice(0,3)){
   if(courseFor(current)?.topics.some(t=>t.question===text))continue
   const b=document.createElement('button');b.type='button';b.className='suggest';b.dir='auto';b.textContent=text
   b.onclick=()=>submit(text,doc)
   $('suggestions').append(b)
  }
 }
 if(!pendingLookup&&current?.courseId&&!doc.turns.slice(shown+1).some(t=>t.courseId!==current.courseId)){
  const outline=hist.querySelector('.topicList [aria-current]')?.closest('.outline')
  if(outline)hist.scrollTop+=outline.getBoundingClientRect().top-hist.getBoundingClientRect().top-10
 }else hist.scrollTop=folded&&doc.turns.length<2&&!(live&&doc.turns.length)?0:hist.scrollHeight
}
function show(){
 $('home').hidden=true;work.hidden=false;menus();showTurn(lastLesson())
}
// A snip can have a whole document around it. A picture file has not.
const pictureOnly=session=>!!session.image&&!session.highlight
// The highlighted words as the teacher needs them, with a little text on
// either side to tell apart words that appear more than once.
function highlightOf(session){
 const mark=session.highlight
 if(!mark||mark.start==null)return mark
 const page=session.pages[mark.page],end=mark.start+mark.length
 // A picture without words of the document has only a place next to them.
 if(mark.beside)return {...mark,around:page.slice(Math.max(0,mark.start-500),end+500)}
 const around=page.slice(Math.max(0,mark.start-240),mark.start)+'[['+page.slice(mark.start,end).slice(0,600)+']]'+page.slice(end,end+240)
 return {...mark,around}
}
async function submit(question,session=doc,{visual=false,picture=null}={}){
 if(live?.course&&courseParts(live.course).length)live.abort()
 if(loading)return
 if(!ready())return profile()
 if(!session)return
 const full=!(session.highlight&&!session.turns.length)&&wholeDocument(question)
 if(full&&!pictureOnly(session)&&needsPlan(session.pages))return buildCourse(session,question)
 const job=++request,followUp=!full&&session.turns.length>0,language=lang,boardMode=teachingMode==='board' 
 const input={token:crypto.randomUUID(),name:session.name,pages:session.pages,language:languages[lang][1],depth:levels[depth],model,mode:teachingMode,question:question||'Teach this document.',followUp,visual}
 if(followUp){
  input.history=session.turns.filter((t,i)=>!t.courseId||i===shown).slice(-8).map(t=>({question:t.question,answer:t.answer}))
  input.lessonDigest=lessonDigest()
  if(activeDrawing)drawingTurn.position=activeDrawing.state().ms
  if(selected)input.selectedPart=selected
 }
 if(session.image)input.image=session.image
 if(session.highlight)input.highlight=highlightOf(session)
 if(session.turns.some(t=>t.picture))input.picture=foundPicture(session)
 const first=session.turns[0]?.question??question
 if(session.highlight?.snip&&first!==plainSnip)input.asked=first
 if(picture)input.question=(input.asked||'What is this picture?')+' Use what the web search found.'
 if(folded)input.small=true
 const source=documentReading.index(session.pages)
 if(source){
  const turn=followUp?session.turns[shown]:null
  const topic=courseFor(turn)?.topics[turn.part]
  const page=turn?.unit?.source?.page||turn?.lesson?.scenes?.find(s=>s.source)?.source.page
  Object.assign(input,documentReading.select(source,question,topic,page,followUp?null:session.highlight))
 }
 loading=true;menus();endCall();SketchlingLesson.stopLessonVoice();pauseLesson()
 const abort=()=>{if(request!==job)return;request++;loading=false;live=null;menus();cancelLookup();native('stop',{job:'lookup'});native('stop',{job:'picture'});native('stop',{job:'teach'});stopSketches();if(doc?.turns.length)showTurn(lastLesson());else home()}
 // A new document opens the canvas at once; chapters arrive as Inky draws them.
 doc=session;$('home').hidden=true;work.hidden=false;menus()
 if(!followUp){replaceCanvas();chart.innerHTML='<div class="oldlesson">'+art('listen')+'<p>'+(boardMode?'Inky is reading your document and building the board…':'Inky is reading your document and planning the chapters…')+'</p></div>';$('source').innerHTML=ic('pdf')+'<span class="short" dir="auto">'+safe(session.name)+'</span>'}
 live={job,token:input.token,block:null,turn:{question,lang:language,audio:[],...(model===QWEN&&!boardMode?{sketch:true}:{})},language,question,status:followUp?'Thinking about your question…':(boardMode?'Reading and building the board…':'Reading and planning the chapters…'),abort}
 if(question){$('question').value='';clearSelected()}
 if(picture)live.status='Looking for this picture on the web…'
 pictureAsk=null
 talk()
 if(narrator===2&&reader(language))native('localWarm').catch(()=>{})
 try{
  if(picture){
   input.picture=live.turn.picture=await native('pictureSearch',{image:session.image,paid:picture.paid}).finally(pictureStatus)
   if(job!==request)return
   live.status='Reading what the web says…';talk()
  }
  const background=picture?null:await backgroundFor(input,()=>request===job)
  if(job!==request)return
  if(background){input.background=background;live.turn.background=background}
  let unsure=false
  if(session.highlight&&(!followUp||picture)){
   // Words first: they answer the question in seconds, the drawing takes longer.
   const first=await native('explain',input)
   if(job!==request)return
   input.told=live.told=first.answer;live.status='Drawing it…';talk()
   // A drawing of something Inky does not know helps nobody. Ask about a search first.
   unsure=!!first.unsure&&!picture&&pictures.ready
  }
  const reply=unsure?{answer:live.told}:await native('teach',input).catch(e=>{
   if(!live?.told||job!==request)throw e
   return {failed:err(e)}
  })
  if(job!==request)return
  const turn=Object.assign(live.turn,{answer:live.told||reply.answer||''})
  if(unsure){replaceCanvas();pictureAsk={doc:session,unsure}}
  if(reply.failed){replaceCanvas();notice('The drawing did not work this time. '+reply.failed,8000)}
  if(reply.unit){
   turn.unit=reply.unit
   if(reply.boardRequest)turn.boardRequest=reply.boardRequest
  }
  if(reply.lesson)turn.lesson=reply.lesson
  if(live.block&&reply.lesson){SketchlingLesson.playerFor(live.block)?.extend(reply.lesson);sketchLesson(turn,reply.lesson)}
  const block=live.block
  loading=false;live=null
  doc.turns.push(turn);Object.assign(doc,{date:Date.now(),lang,depth,model})
  draft=null;$('paste').value=''
  if(reply.unit){
   if(reply.unit.drawing||doc.turns.length===1){
    shown=doc.turns.length-1
    showTurn(shown)
    if(folded)showFinished()
    else if(reply.unit.drawing)setTimeout(()=>speakBoard(turn,language),250)
    else if(turn.answer)narrate(turn.answer,language)
   }else{talk();if(turn.answer&&!folded)narrate(turn.answer,language)}
  }else if(reply.lesson){
   shown=doc.turns.length-1
   if(!block){showTurn(shown);setTimeout(()=>listenTo(chart.querySelector('.scene'),language),500)}else talk()
  }else{talk();if(turn.answer&&!folded&&!reply.failed&&!unsure)narrate(turn.answer,language)}
  menus()
  if(activeCall)provideContext(activeCall)
  try{await native('save',doc)}catch(e){notice('Could not save this lesson. '+err(e),8000)}
 }catch(e){
  if(job!==request)return
  loading=false;live=null;menus()
  if(folded&&!doc.turns.length)return foldedProblem(err(e))
  if(doc.turns.length)showTurn(lastLesson());else home()
  if(folded)notice(err(e),8000);else errorPanel(err(e))
 }
}
function receiveLesson(e){
 if(!live||live.course||e.token!==live.token)return
 const n=e.lesson.scenes?.length||0,c=e.lesson.chapters?.length||1
 const done=(e.lesson.chapters||[]).filter(ch=>ch.start!=null).length
 live.status=e.lesson.pending?'Drawing chapter '+(done+1)+' of '+c+'…':'Finishing up…'
 if(!live.block){
  const block=live.block=drawLesson(e.lesson,live.language,doc.id+':'+doc.turns.length,live.turn);shown=-1
  setTimeout(()=>listenTo(block,live?.language??lang),500)
 }
 else{SketchlingLesson.playerFor(live.block)?.extend(e.lesson);sketchLesson(live.turn,e.lesson)}
 talk()
}
$('question').insertAdjacentHTML('beforebegin','<button type="button" id="selected" hidden title="Remove the selected part"></button>')
$('selected').onclick=()=>{activeDrawing?.clearSelection();clearSelected()}
$('point').onclick=()=>{if(activeDrawing)return notice(drawingTurn.unit.drawing?'Select any part of the drawing, then ask your question.':'This answer has a source passage.');if(pointing)return cancelPoint();if(!lessonOf(shown))return notice('Open a lesson first.');pointing=true;$('point').classList.add('selected');notice('Click a part of the drawing to ask about it.')}
$('composer').onsubmit=e=>{e.preventDefault();const q=$('question').value.trim();if(q)submit(q);else $('question').focus()}
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}}
window.nativeEvent=e=>{
 if(e.panel){receivePanel(e.panel);return}
 if(e.voice){if(!SketchlingLesson.receiveLessonVoice(e))receiveVoice(e);return}
 if(e.lesson){receiveLesson(e);return}
 if(e.sketch){receiveSketch(e);return}
 if(loading)return
 if(e.command==='library')library()
 else if(!signin.leave())return
 else if(e.command==='open'){home();$('choose').click()}
 else if(e.command==='new')home()
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&loading&&$('cancel'))$('cancel').click()},true)
$('veil').addEventListener('pointerdown',e=>{if(e.target===$('veil')&&$('cancel'))$('cancel').click()})
// The language, model and depth stay as they were last chosen.
function remember(){native('settings',{lang,model,depth}).catch(()=>{})}
const claudeKnown=checkClaude()
const people=window.sketchlingHost?native('accounts').then(list=>{accounts=list}).catch(()=>{}):null
const settings=native('settings').then(async saved=>{
 await people
 if(languages[saved.lang])lang=saved.lang
 else if(window.sketchlingHost?.start)lang=systemLanguage()
 if(levels[saved.depth])depth=saved.depth
 if(saved.model&&!model&&(saved.model!==QWEN||english(lang)))model=saved.model
 menus()
 // Nobody else has to wait until Claude Code has answered.
 if(isClaude(model))await claudeKnown
}).catch(()=>{})
// Somebody new starts in the language of their computer, or in English.
function systemLanguage(){
 const wanted=navigator.language.toLowerCase(),find=match=>languages.findIndex(l=>match(l[2].toLowerCase())),at=[find(l=>l===wanted),find(l=>l.split('-')[0]===wanted.split('-')[0])].find(i=>i>=0)
 return at??2
}
menus();prepare()
if(folded)foldUp();else if(window.sketchlingHost?.start)signin.open();else connect()
// A model server can have other models today.
if(window.sketchlingHost)people.then(()=>{if(accounts.some(a=>a.kind==='server'))return native('accounts',{fresh:true}).then(list=>{accounts=list;if(listed)listModels();menus()})}).catch(()=>{})
native('mode').then(m=>{if(m==='board'||m==='chapters'){teachingMode=m;menus()}}).catch(()=>{})
native('elevenStatus').then(s=>{eleven=s;if(s.ready&&s.chosen)narrator=1;menus()}).catch(()=>{})
pictureStatus()
native('localStatus').then(s=>{cloned=s;if(s.voices.includes(s.chosen))narrator=2;menus()}).catch(()=>{})
native('ready')
