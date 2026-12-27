// Web lookup is off on launch. The app creates all result links from provider
// IDs. Only the proposed phrase goes to the reference services.
let lookupMode=null,pendingLookup=null
function chooseLookup(mode){
 const previous=lookupMode
 lookupMode=mode
 for(const id of ['lookupHome','lookupLesson']){
  const el=$(id)
  el.innerHTML=ic('globe')+({off:'Web off',ask:'Web · ask',auto:'Web auto'})[mode]
  el.classList.toggle('enabled',mode!=='off')
 }
 if(previous&&mode==='off'){
  cancelLookup()
  native('stop',{job:'lookup'}).catch(()=>{})
 }
}
function lookupSettings(){
 panel('Online references','<p>When something is unclear, Inky can look up a short search phrase on Wikipedia and OpenAlex. The phrase may reveal your topic. Your file stays out of the search.</p><div id="lookupModes"></div><p class="sub">Applies to new requests until you quit Sketchling. Lookups can add model calls and waiting time. Sources are saved with your lesson.</p>')
 for(const [id,label,info] of [
  ['off','Document only','Keep online lookup off.'],
  ['ask','Ask me first','Show me each proposed search before sending it.'],
  ['auto','Search automatically','Let Inky send a short phrase when background is missing.']
 ]){
  const b=document.createElement('button')
  b.setAttribute('aria-pressed',lookupMode===id)
  b.innerHTML='<strong>'+label+'</strong><small>'+info+'</small>'
  b.onclick=()=>{chooseLookup(id);closePanel()}
  $('lookupModes').append(b)
 }
 $('panel').append(pictureSettings())
}
for(const id of ['lookupHome','lookupLesson'])$(id).onclick=lookupSettings
chooseLookup('off')
function cancelLookup(){
 pendingLookup?.resolve(false)
 pendingLookup=null
}
function askLookup(container){
 const asking=pendingLookup
 if(!asking)return
 const box=document.createElement('div')
 box.className='askLookup'
 box.innerHTML='<strong>Look up “'+safe(asking.query)+'”?</strong><small>Send this phrase to Wikipedia and OpenAlex.</small><button class="primary">Search</button><button>Skip</button>'
 box.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  if(asking!==pendingLookup)return
  pendingLookup=null
  asking.resolve(i===0)
 })
 container.append(box)
}
async function backgroundFor(input,active,topic){
 if(lookupMode==='off')return null
 const job=live, status=job.status
 const update=text=>{
  if(active()&&live===job){job.status=text;talk()}
 }
 try{
  let query=topic?.lookup
  if(!topic){
   update('Checking whether background is missing…')
   const decision=await native('teach',{...input,mode:'board',online:true,lookupDecision:true})
   query=decision.lookup
  }
  if(!active()||lookupMode==='off'||!query)return null
  const previous=doc.turns.find(t=>t.background?.query===query&&t.background?.items?.length)
  if(previous)return previous.background
  if(lookupMode==='ask'){
   const approved=await new Promise(resolve=>{
    if(app.classList.contains('full'))$('focus').click()
    pendingLookup={query,resolve}
    update('Inky could use an online reference.')
   })
   if(!approved||!active()||lookupMode==='off')return null
  }
  update('Looking up “'+query+'”…')
  const result=await native('lookup',{query})
  return lookupMode==='off'?null:result
 }catch(e){
  return lookupMode==='off'?null:{status:'offline',items:[]}
 }finally{
  update(status)
 }
}
function addReferences(el,background){
 if(!background)return
 const box=el.querySelector('.links')
 if(!background.items?.length){
  const note=document.createElement('small')
  note.className='sample-language'
  note.textContent=({offline:'Online lookup unavailable.',blocked:'Search skipped for privacy.',empty:'No relevant online reference found.'})[background.status]||'No online reference used.'
  box.append(note)
  return
 }
 const b=document.createElement('button')
 b.className='source';b.innerHTML=ic('globe')+' Online references · '+background.items.length
 b.onclick=()=>{
  panel('Online references','<p class="sub">Inky looked up “'+safe(background.query)+'” for background. These excerpts are separate from your document.</p><div id="referenceList"></div>')
  for(const item of background.items){
   const article=document.createElement('article')
   article.innerHTML='<small>'+safe(item.provider)+'</small><strong dir="auto">'+safe(item.title)+'</strong><details><summary>Read excerpt</summary><p dir="auto">'+safe(item.excerpt)+'</p></details><button>Open source ↗</button>'
   article.querySelector('button').onclick=async()=>{
    try{
     if(!await native('openReference',{provider:item.provider,id:item.id}))throw Error('Could not open the source.')
    }catch(e){notice(err(e))}
   }
   $('referenceList').append(article)
  }
 }
 box.append(b)
}
