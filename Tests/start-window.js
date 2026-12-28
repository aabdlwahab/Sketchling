// The start page, as a reader uses it. Run by Tests/start.sh, which writes OLLAMA and STUDIO above.
const check=(ok,m)=>{if(!ok)throw Error(m)}
const text=()=>$('card').textContent
const until=async(fn,seconds=15)=>{
 for(const end=Date.now()+seconds*1000;Date.now()<end;){if(fn())return;await new Promise(r=>setTimeout(r,20))}
 throw Error('Timed out: '+fn+' / '+text().slice(0,300)+' / '+$('panel').textContent.slice(0,400)+' / '+$('toast').textContent)
}
const press=(what,value,place=$('card'))=>{const b=[...place.querySelectorAll('[data-do="'+what+'"]')].find(b=>value===undefined||b.dataset.value===value);if(!b||b.disabled)throw Error('No button '+what+' '+value+' in '+place.textContent);b.click()}
const sent=[],handler=window.webkit.messageHandlers.sketchling,send=handler.postMessage.bind(handler)
// ElevenLabs costs money, so its answers are made up here.
let key=''
handler.postMessage=async m=>{
 sent.push(m.action)
 if(m.action==='elevenStatus')return {ready:!!key,chosen:false,voice:''}
 if(m.action==='elevenSave'){if(m.data.key!=='right')throw Error('ElevenLabs did not accept the key.');key=m.data.key;return {audio:'',starts:[]}}
 return send(m)
}
speakBoard=()=>{};listenTo=()=>{}
await Promise.all([claudeKnown,settings]);await until(()=>cloned.voices.length)

// Nobody is signed in: the app waits behind the card and nobody was picked.
check(signin.shown()&&$('home').inert&&getComputedStyle($('home')).visibility==='hidden'&&!ready()&&!model&&text().includes('Sign in to start a lesson'),'First page: '+text())
check(!sent.includes('account'),'Asked Codex before anybody chose it')
check(getComputedStyle($('model')).visibility==='hidden','The top bar shows')
narrator=2;cloned.chosen='Tilly';menus() // A test window starts without a chosen voice.
window.nativeEvent({command:'new'});check(signin.shown(),'New document went past the sign-in')

// Claude: cancelled once, then finished.
press('continue','claude');await until(()=>text().includes('Finish signing in there'));press('cancel')
check(!text().includes('Finish signing in')&&text().includes('Continue with Claude'),'Cancel: '+text())
await new Promise(r=>setTimeout(r,1300));check(!accounts.length&&text().includes('Sign in to start'),'Signed in after a cancel')
press('continue','claude');await until(()=>text().includes('You’re signed in'))
check(text().includes('Claude, reader@example.org · Pro plan. Tilly reads aloud.')===english(lang)&&isClaude(model)&&ready(),'Signed in: '+text())

// Another account of Codex, a wrong address, and both kinds of servers.
press('show','login');check(text().includes('Use a different account')&&text().includes('Back'),'Different account: '+text())
press('continue','codex');await until(()=>text().includes('Codex, painter@example.org'))
check(model==='gpt-6-luna'&&account.signedIn,'Codex: '+model)
press('show','login')
const connect_=at=>{$('address').value=at;$('card').querySelector('form').requestSubmit()}
connect_('localhost:9');await until(()=>text().includes('Nothing answers at localhost:9'))
check($('address').value==='localhost:9'&&model==='gpt-6-luna','Lost the address')
connect_(OLLAMA);await until(()=>text().includes('You’re connected'))
check(model==='llama3.2:latest · '+OLLAMA&&text().includes('llama3.2:latest teaches from '+OLLAMA+'.')&&ready(),'Ollama: '+model+text())

// The settings: who is there, two accounts of Claude, the voices.
press('show','settings');const rows=()=>[...$('card').querySelectorAll('[aria-label=Accounts] .row')].map(r=>r.textContent)
check(rows().length===3+(window.sketchlingHost.qwen?1:0)&&rows()[2].includes('2 models')&&!rows()[2].includes('Remove'),'Accounts: '+rows())
press('add','claude');await until(()=>rows().some(r=>r.includes('second@example.org · Max plan')))
const second=accounts.find(a=>a.detail.startsWith('second'))
check(second.active&&isClaude(model)&&claude.email==='second@example.org'&&!text().includes('Finish signing'),'Second account: '+model+claude.email)
press('use','claude');await until(()=>claude.email==='reader@example.org'&&!text().includes('disabled'))
await until(()=>!$('card').querySelector('[aria-label=Accounts] .pick:disabled'))
press('remove',second.id);await until(()=>accounts.length===3);check(claude.email==='reader@example.org'&&isClaude(model),'Removed: '+claude.email)
await until(()=>!$('card').querySelector('[aria-label=Accounts] .pick:disabled'))
press('voice','codex');check(narrator===0&&$('card').querySelector('[data-value=codex][aria-checked=true]'),'Codex voice')
press('voice','eleven');check($('key')&&narrator===0,'ElevenLabs without a key');
const save=value=>{$('key').value=value;$('key').form.requestSubmit()}
save('wrong');await until(()=>text().includes('did not accept the key'));check(narrator===0&&$('key').value==='wrong','A wrong key')
save('right');await until(()=>text().includes('Your key is saved'));check(narrator===1&&!$('key'),'ElevenLabs')
press('voice','Tilly');check(narrator===2,'Tilly')
// Tilly really speaks.
const began=performance.now();press('hear');await until(()=>text().includes('Stop'),40);const heard=Math.round(performance.now()-began);press('hear');check(!text().includes('Stop'),'Stop')

// Inky chases, throws, and wins against all of them. A second account does not start a fight in the settings.
press('show','done');const chase=inkyChase($('login'),$('card'),$('chase'));chase.turn('login')
const seen=[]
for(const kind of ['giant','snake','octopus','gang']){
 chase.fight(kind);check(chase.state().fight===kind,'No '+kind)
 let t=0;while(chase.state().fight&&t++<120)chase.pass(1)
 check(!chase.state().fight&&chase.state().sound&&chase.state().letters>5,kind+' never ends: '+JSON.stringify(chase.state()));seen.push(kind+' '+t+' s')
}

// Lessons from both servers, through the whole app.
press('begin');check(!signin.shown()&&!$('home').inert&&getComputedStyle($('home')).visibility==='visible','Still on the start page')
const words='The server keeps a session record. The browser keeps a cookie with only the session id. Signing out deletes the record on the server.'
async function lesson(address){
 const {accounts:now,id}=await native('serverAdd',{address});accounts=now
 profile();press('use',id,$('panel'));await until(()=>hostOf(model)===address);await until(()=>!$('panel').querySelector('.pick:disabled:not([data-value=codex])'));closePanel()
 check($('connect').textContent.includes('sends your document to '+address),'Where it goes: '+$('connect').textContent)
 teachingMode='board';lang=2;await submit('Why does an old cookie stop working?',{id:crypto.randomUUID(),turns:[],name:'Sessions',pages:[words]})
 check(doc?.turns[0]?.unit?.title==='Why an old cookie stops working'&&doc.model===model,'Lesson from '+address+': '+$('panel').textContent);home()
}
await lesson(OLLAMA);await lesson(STUDIO)
$('model').click();check($('menu').textContent.includes('gemma-4-12b · '+STUDIO)&&$('menu').textContent.includes('Add an account…'),'Models: '+$('menu').textContent);hideMenu()
// A server that is gone never turns into a company.
model='other · nowhere:1';listModels();check(model==='','Turned into '+model)

// Without accounts the start page is back.
model=CLAUDE[0];profile()
for(const a of [...accounts].reverse()){await until(()=>!$('panel').querySelector('[aria-label=Accounts] .pick:disabled'));const place=$('panel');if(a.id!=='claude'){press('remove',a.id,place);await until(()=>!accounts.some(b=>b.id===a.id))}}
await until(()=>$('panel').querySelector('[data-do=remove]')&&!$('panel').querySelector('[aria-label=Accounts] .pick:disabled'))
press('remove','claude',$('panel'));await until(()=>signin.shown())
check(!accounts.length&&!ready()&&$('veil').hidden&&text().includes('Sign in to start a lesson'),'After the last account: '+text())
await new Promise(r=>setTimeout(r,300))
return 'start ok: accounts, servers, voices ('+heard+' ms to the first word), '+seen.join(', ')
