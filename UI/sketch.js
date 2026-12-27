// Pictures that Qwen writes as SVG. The lesson's own simple drawing is the
// backup; a sketch replaces it when ready, one look per spoken step.
const Sketch=(()=>{
 const tags=new Set('svg g defs style path ellipse circle rect line polyline polygon text tspan use lineargradient radialgradient stop clippath mask pattern symbol marker filter fegaussianblur fedropshadow feoffset femerge femergenode feflood fecomposite'.split(' '))
 const shapes='path,ellipse,circle,rect,line,polyline,polygon,text,use'
 const outside=/url\(\s*(?!["']?#)/i
 const badCss=/\\|:host|::slotted|@(?!keyframes)|image-set|url\(\s*(?!["']?#)/i
 // The picture is written by a model that read a document, so only drawing
 // elements are kept: no scripts, events, links or anything from outside.
 function clean(text){
  const from=text.indexOf('<svg');if(from<0)return null
  const svg=new DOMParser().parseFromString(text.slice(from),'text/html').querySelector('svg')
  if(!svg)return null
  let safe=true
  for(const node of [svg,...svg.querySelectorAll('*')]){
   if(!tags.has(node.localName.toLowerCase())||node!==svg&&node.localName==='svg'){node.remove();continue}
   for(const {name,value} of [...node.attributes])
    if(/^on/i.test(name)||/href$/i.test(name)&&!value.trim().startsWith('#')||outside.test(value)||/\\/.test(value))node.removeAttribute(name)
   if(node.localName==='style'&&badCss.test(node.textContent)){node.textContent='';safe=false}
  }
  svg.setAttribute('viewBox','0 0 640 360')
  for(const name of ['width','height','style','class','id'])svg.removeAttribute(name)
  return {svg,safe}
 }
 const css=svg=>[...svg.querySelectorAll('style')].map(s=>s.textContent).join('\n')
 // A finished picture has enough in it and a different look for every step.
 function usable(text,steps){
  const c=text&&text.includes('</svg>')&&clean(text)
  if(!c||!c.safe||c.svg.querySelectorAll(shapes).length<6)return false
  const rules=css(c.svg)
  for(let k=2;k<=steps;k++)if(!new RegExp('data-step=["\']?'+k).test(rules))return false
  return true
 }
 // Shows a picture inside its own style bubble, so its CSS can't touch the app.
 function mount(host,text){
  const c=clean(text);if(!c)return null
  const root=host.shadowRoot||host.attachShadow({mode:'open'})
  const base=document.createElement('style')
  base.textContent=':host{display:block}svg{display:block!important;position:static!important;width:100%!important;height:auto!important;transform:none!important}:host(.still) *{transition:none!important;animation:none!important}'
  root.replaceChildren(document.adoptNode(c.svg),base)
  return c.svg
 }
 // Every step side by side, for Qwen to look at.
 async function strip(text,steps){
  const w=600,h=338,gap=12,canvas=document.createElement('canvas')
  canvas.width=steps*w+(steps-1)*gap;canvas.height=h
  const paint=canvas.getContext('2d');paint.fillStyle='#fff';paint.fillRect(0,0,canvas.width,h)
  for(let k=1;k<=steps;k++){
   const {svg}=clean(text);svg.setAttribute('data-step',k);svg.setAttribute('width',w);svg.setAttribute('height',h)
   const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg))
   await image.decode();paint.drawImage(image,(k-1)*(w+gap),0,w,h)
  }
  return canvas.toDataURL('image/jpeg',.9)
 }
 return {clean,usable,mount,strip}
})()

// The pictures of one lesson, drawn in the background while it is taught:
// two at a time, the one the reader will reach next first.
let sketcher=null
function stopSketches(){
 const s=sketcher;sketcher=null
 if(s){s.stopped=true;if(s.making.size)native('stop',{job:'sketch'}).catch(()=>{})}
}
function sketchPlayer(s){
 const block=chart.querySelector('.scene')
 return block&&turnOf.get(block)===s.turn?SketchlingLesson.playerFor(block):null
}
function sketchState(s,i,state){
 if(state)s.state.set(i,state);else s.state.delete(i)
 sketchPlayer(s)?.setDrawing(i,state||s.turn.drawings?.[i]||null)
}
function sketchLesson(turn,lesson){
 if(!turn?.sketch||!lesson)return stopSketches()
 if(sketcher?.turn!==turn){stopSketches();sketcher={turn,doc,making:new Map(),failed:new Map(),state:new Map(),stopped:false}}
 const s=sketcher;s.lesson=lesson
 for(const [i,state] of s.state)sketchPlayer(s)?.setDrawing(i,state)
 pumpSketches(s)
}
function pumpSketches(s){
 while(!s.stopped&&s.making.size<2){
  const todo=s.lesson.scenes.map((x,i)=>i).filter(i=>s.lesson.scenes[i].kind==='illustration'&&!s.turn.drawings?.[i]&&!s.making.has(i)&&(s.failed.get(i)||0)<2)
  if(!todo.length)return
  const here=sketchPlayer(s)?.sceneIndex()??0
  makeSketch(s,todo.find(i=>i>=here)??todo[0])
 }
}
async function keepSketch(s,i,svg){
 s.turn.drawings={...s.turn.drawings,[i]:svg}
 sketchState(s,i)
 if(s.doc.turns.includes(s.turn))await native('save',s.doc).catch(e=>console.debug('Sketchling sketch',e))
}
async function makeSketch(s,i){
 const id=crypto.randomUUID(),scene=s.lesson.scenes[i],steps=scene.steps.map(x=>x.say)
 const chapter=s.lesson.chapters?.findLast(c=>c.start!=null&&c.start<=i)?.title||s.lesson.summary
 const input={id,chapter,title:scene.summary,idea:scene.illustration?.alt||'',steps}
 s.making.set(i,id);sketchState(s,i,{waiting:true})
 try{
  const {svg}=await native('sketch',input)
  if(s.stopped)return
  if(!Sketch.usable(svg,steps.length))throw new Error('The picture was not usable.')
  await keepSketch(s,i,svg)
  // Qwen looks at its own picture once. A failed look keeps the first version.
  try{
   const image=await Sketch.strip(svg,steps.length)
   if(s.stopped)return
   const checked=await native('sketchCheck',{...input,svg,image})
   if(!s.stopped&&checked.svg!==svg&&Sketch.usable(checked.svg,steps.length))await keepSketch(s,i,checked.svg)
  }catch(e){console.debug('Sketchling sketch check',e)}
 }catch(e){
  if(s.stopped)return
  console.debug('Sketchling sketch',e)
  s.failed.set(i,(s.failed.get(i)||0)+1);sketchState(s,i)
  if(s.failed.get(i)===2&&!s.told){s.told=true;notice('Qwen could not finish a picture, so you see its simple version.',6000)}
 }finally{
  s.making.delete(i)
  if(!s.stopped)pumpSketches(s)
 }
}
function receiveSketch(e){
 const s=sketcher;if(!s)return
 for(const [i,id] of s.making)if(id===e.id&&!s.turn.drawings?.[i])sketchState(s,i,{partial:e.sketch})
}
