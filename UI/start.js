// The start page and the settings: who teaches, and who reads aloud. Behind the
// card Inky runs after letters, see chase.js. Only the desktop app keeps accounts,
// see Desktop/host/accounts.js. The first Mac app has its own page for them.
let accounts=[]
const signin=(()=>{
 const page=document.documentElement,names={claude:'Claude',codex:'Codex'}
 const guides={claude:['Get Claude Code ↗','https://code.claude.com/docs/en/setup'],codex:['Get Codex ↗','https://developers.openai.com/codex/cli']}
 const waits={claude:['Waiting for Claude Code…','Claude Code is open. Finish signing in there.'],codex:['Waiting for your browser…','Finish signing in on the page that opened.']}
 const hello="Hi, I'm Tilly. I read the lessons out loud while Inky draws. I live on your computer, so nothing you hear is sent anywhere."
 // What the box shows. The box is the card over the app, or the app's own panel.
 let view='login',box=null,busy=null,problem=null,adding='',sound=null,chase=null,fromHome=false
 const shown=()=>page.classList.contains('starting')
 const link=(what,text,value='',label='')=>'<button class="a" data-do="'+what+'" data-value="'+safe(value)+'"'+(label?' aria-label="'+safe(label)+'"':'')+'>'+text+'</button>'

 // Who teaches now, as the account in the list. The reader's own Qwen 4 is not in it.
 const kindOf=()=>model===QWEN?'qwen':isOwn(model)?'server':isClaude(model)?'claude':model?'codex':''
 const teacher=()=>{const kind=kindOf();return accounts.find(a=>a.kind===kind&&(kind==='server'?a.detail===hostOf(model):a.active))}
 const detail=a=>a.kind==='claude'&&a.active&&claude.ready&&!claude.plan?[claude.email,'no plan, so Anthropic may bill each lesson'].filter(Boolean).join(' · '):a.detail
 function whoReads(){
  const name=narrator===2?cloned.chosen:narrator===1&&eleven.ready?'ElevenLabs':''
  if(name)return ' '+name+' reads '+(english(lang)?'':'English lessons ')+'aloud.'
  return account.signedIn?' The Codex voice reads aloud.':''
 }
 const trouble=(...at)=>{
  if(!at.includes(problem?.at))return ''
  const guide=/not on this computer|^Install /.test(problem.text)&&guides[problem.at]
  return '<p class="note warn" role="alert">'+safe(problem.text)+(guide?' '+link('open',guide[0],guide[1]):'')+'</p>'
 }
 const waiting=()=>waits[busy?.at]?'<p class="note" role="status">'+waits[busy.at][1]+' '+link('cancel','Cancel')+'</p>':''
 const address=()=>'<form class="line" data-form="server"><input id="address" placeholder="localhost:11434" aria-label="Address of your model server" spellcheck="false" autocomplete="off" autocapitalize="off"><button'+(busy?' disabled':'')+'>'+(busy?.at==='server'?'Connecting…':'Connect')+'</button></form>'
 const listen=text=>cloned.voices.length?link('hear',!sound?text:sound.audio?'Stop':'Getting the voice…'):'<span></span>'
 const foot=()=>'<div class="foot">'+listen('Hear Tilly, the voice')+link('show','Settings','settings')+'</div>'
 const title=(text,more='')=>'<h1 tabindex="-1">'+text+(more?' '+more:'')+'</h1>'
 const row=(what,value,on,name,small,{off=false,more=''}={})=>'<div class="row"><button class="pick" role="radio" aria-checked="'+on+'" data-do="'+what+'" data-value="'+safe(value)+'"'+(off?' disabled':'')+'><span>'+safe(name)+(small?'<small>'+safe(small)+'</small>':'')+'</span></button>'+more+'</div>'

 const views={
  login:()=>'<div class="logo">'+document.querySelector('.brand').innerHTML+'</div>'+(ready()?title('Use a different account',link('show','Back','done')):title('Sign in to start a lesson'))
   +Object.keys(names).map(kind=>'<button class="big" data-do="continue" data-value="'+kind+'"'+(busy?' disabled':'')+'>'+(busy?.at===kind?waits[kind][0]:'Continue with '+names[kind])+'</button>').join('')
   +waiting()+trouble('claude','codex','use')
   +'<label for="address">Or use your own model</label>'+address()+(trouble('server')||'<p class="note">Ollama, LM Studio or any server address.</p>')+foot(),
  done(){
   const who=teacher(),mine=who?.kind==='server'?model.slice(0,model.lastIndexOf(' · '))+' teaches from '+who.detail+'.':who?.detail?names[who.kind]+', '+detail(who)+'.':(who?names[who.kind]:model)+' is ready.'
   return '<div class="logo">'+document.querySelector('.brand').innerHTML+'</div>'+title(who?.kind==='server'?'You’re connected':'You’re signed in')+'<p class="who">'+safe(mine+whoReads())+'</p><button class="big" data-do="begin">Open a document</button><button class="big plain" data-do="show" data-value="login">Use a different account</button>'+foot()
  },
  settings(){
   const now=teacher(),own=window.sketchlingHost.qwen
   const people=accounts.map(a=>row('use',a.id,a===now,a.name,a.kind==='server'?a.detail+' · '+(a.models.length===1?a.models[0]:a.models.length+' models'):detail(a),{off:!!busy,more:a!==now||accounts.length===1?link('remove','Remove',a.id,'Remove '+a.name+' '+a.detail):''}))
   if(own)people.push(row('use','qwen',model===QWEN,QWEN,'Your Qwen 4 server. English only',{off:!!busy}))
   const adds=['claude','codex'].map(kind=>link('add','Add '+names[kind],kind)).join('')+link('address','Add a server')
   return (shown()?title('Settings',link('show','Done',ready()?'done':'login')):'')
    +'<h2>Accounts</h2>'+(people.length?'<div role="radiogroup" aria-label="Accounts">'+people.join('')+'</div>':'<p class="note">No account yet.</p>')
    +(waits[busy?.at]?waiting():'<div class="add">'+adds+'</div>')+(adding==='server'||busy?.at==='server'?address():'')+trouble('claude','codex','use','server')
    +'<h2>Voice</h2><div role="radiogroup" aria-label="Voice">'
    +cloned.voices.map(v=>row('voice',v,narrator===2&&cloned.chosen===v,v,'Comes with the app. English, works offline',{more:listen('Hear it')})).join('')
    +row('voice','codex',narrator===0&&!!account.signedIn,'Codex',account.signedIn?'Many languages, with your ChatGPT plan':'Many languages. Needs a Codex account',{off:!account.signedIn})
    +row('voice','eleven',narrator===1&&eleven.ready,'ElevenLabs',eleven.ready?'Your key is saved on this computer. English':'Needs your own key. English',{more:eleven.ready?link('eleven','Change'):adding==='eleven'?'':link('voice','Add key','eleven')})+'</div>'
    +(adding==='eleven'?'<form class="line" data-form="eleven"><input id="key" type="password" placeholder="ElevenLabs key" aria-label="ElevenLabs key" autocomplete="off"><button'+(busy?' disabled':'')+'>'+(busy?.at==='eleven'?'Testing…':'Save')+'</button></form>'+(trouble('eleven')||'<p class="note">Each lesson uses your credits. Saving plays a short sample.</p>'):'')
  }
 }
 // Draws only what changed, and keeps the words and the place of someone typing.
 function draw(){
  if(!box?.isConnected)return
  const html=views[view]()
  if(html===box.drawn)return
  const key=e=>e.id||(e.dataset.do?e.dataset.do+' '+e.dataset.value:''),held=box.contains(document.activeElement)?key(document.activeElement):null
  const typed=[...box.querySelectorAll('input')].map(i=>[i.id,i.value])
  box.innerHTML=html;box.drawn=html
  for(const [id,value] of typed){const field=box.querySelector('#'+id);if(field)field.value=value}
  if(held!==null)([...box.querySelectorAll('button:not(:disabled),input')].find(e=>key(e)===held)||box.querySelector('h1,.pick,button'))?.focus({preventScroll:true})
 }
 function show(to){
  if(busy)cancel()
  hush();view=to;problem=null;adding=''
  if(shown()){box=$('card');box.classList.toggle('wide',to==='settings');$('login').scrollTop=0}
  draw();chase?.turn(to)
 }
 function open(to='login'){
  closePanel();hideMenu()
  page.classList.add('starting')
  for(const part of [$('home'),work])part.inert=true
  chase??=inkyChase($('login'),$('card'),$('chase'))
  show(to);chase.play()
  native('localWarm').catch(()=>{}) // She answers sooner when somebody wants to hear her.
 }
 function close(){
  if(!shown())return
  if(busy)cancel()
  hush();chase.pause();page.classList.remove('starting');box=null;fromHome=false
  for(const part of [$('home'),work])part.inert=false
 }
 // A command or a dropped file needs the app. Without a teacher the start page stays.
 function leave(){if(shown()&&!ready())return false;close();return true}
 function settings(){
  if(shown())return show('settings')
  panel('Settings','<div class="choices" id="choices"></div>')
  box=$('choices');attend(box);show('settings')
  onPanelClose=()=>{if(busy)cancel();hush();box=null}
 }

 // One thing at a time. Whatever comes back after a cancel is no longer wanted.
 async function run(at,job){
  if(busy)return
  const mine=busy={at};problem=null;draw()
  const wanted=()=>busy===mine
  try{await job(wanted)}
  catch(e){if(wanted())problem={at,text:err(e)}}
  if(wanted()){busy=null;draw()}
 }
 function cancel(){
  if(waits[busy?.at])native('stop',{job:'signIn'}).catch(()=>{})
  busy=null;draw()
 }
 async function teachWith(id){
  const who=accounts.find(a=>a.id===id)
  if(id==='qwen'){model=QWEN;toEnglish('Qwen 4')}
  else if(who.kind==='server'){if(hostOf(model)!==who.detail||!who.models.includes(model.slice(0,model.lastIndexOf(' · '))))model=ownModels(who)[0]}
  else if(who.kind==='claude'){
   await checkClaude()
   if(!claude.ready)throw Error('Claude Code is not signed in any more. Add the account again.')
   if(!isClaude(model))model=CLAUDE[0]
  }else{
   await connect()
   if(!account.signedIn)throw Error('Codex is not signed in any more. Add the account again.')
   if(kindOf()!=='codex'||!models.includes(model))model=codexModel()
  }
  listModels();remember();menus()
 }
 function arrived(){
  if(fromHome)return close()
  if(!shown()||view==='settings')return
  show('done');chase.cheer()
 }
 const enter=(at,ask)=>run(at,async wanted=>{
  const {accounts:now,id}=await ask()
  if(!wanted())return
  accounts=now;await teachWith(id)
  if(!wanted())return
  busy=null;adding='';draw();arrived()
 })
 const signIn=(kind,another=false)=>enter(kind,()=>native('signIn',{kind,another}))
 const use=id=>enter('use',async()=>({accounts:id==='qwen'?accounts:await native('accountUse',{id}),id}))
 // The button of the login: the account that is there already, or one more.
 function proceed(kind){
  const have=accounts.find(a=>a.kind===kind&&a.active)
  if(have&&kindOf()===kind&&ready())return signIn(kind,true)
  return have&&have.id!==kind?use(have.id):signIn(kind)
 }
 const remove=id=>run('use',async()=>{
  const gone=accounts.find(a=>a.id===id)
  accounts=await native('accountRemove',{id})
  if(!accounts.length){account={};claude={...claude,ready:false};model='';listModels();remember();menus();busy=null;return open('login')}
  if(gone.kind==='claude')await checkClaude()
  if(gone.kind==='codex')await connect()
  listModels();menus()
 })
 function voice(value){
  if(value==='eleven'&&!eleven.ready){adding='eleven';draw();return box.querySelector('#key')?.focus()}
  adding='';chooseNarrator(value==='codex'?0:value==='eleven'?1:2,cloned.voices.includes(value)?value:'');menus()
 }
 function hush(){const old=sound;sound=null;old?.audio?.pause();if(old)draw()}
 async function hear(){
  if(sound)return hush()
  const mine=sound={};draw()
  try{
   const reply=await native('localSpeak',{text:hello,voice:cloned.voices[0]})
   if(sound!==mine)return
   mine.audio=new Audio(URL.createObjectURL(audioBlob(reply.audio,reply.mime)))
   mine.audio.onended=()=>{if(sound===mine)hush()}
   draw();await mine.audio.play()
  }catch(e){if(sound===mine){hush();notice(err(e),6000)}}
 }
 const actions={
  show,cancel,hear,use,remove,voice,continue:proceed,add:kind=>signIn(kind,accounts.some(a=>a.kind===kind)),
  open:url=>openSite({url}),eleven:()=>elevenPanel(),
  address(){adding='server';draw();box.querySelector('#address')?.focus()},
  begin(){close();if(doc)home();$('paste').focus()}
 }
 function attend(place){
  place.onclick=e=>{const b=e.target.closest('[data-do]');if(b)actions[b.dataset.do](b.dataset.value)}
  place.onsubmit=e=>{
   e.preventDefault()
   const field=e.target.querySelector('input')
   if(e.target.dataset.form==='server')return enter('server',()=>native('serverAdd',{address:field.value.trim()||field.placeholder}))
   run('eleven',async()=>{await saveEleven(field.value,'');adding=''})
  }
 }
 attend($('card'))
 return {
  open,close,leave,settings,draw,shown,
  // From the home page, which shows again once somebody teaches.
  from(kind){open('login');fromHome=true;proceed(kind)}
 }
})()
