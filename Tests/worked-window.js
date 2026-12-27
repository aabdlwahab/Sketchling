// Computing lessons in the real app window: a map of 3D parts and a simulation.
// No teacher or network is used.
const check=(test,what)=>{if(!test)throw Error(what)}
const near=(a,b,what,by=.01)=>check(Math.abs(a-b)<=by,what+': '+a+' is not '+b)
const waitFor=async fn=>{
 for(let i=0;i<120;++i){if(fn())return;await new Promise(r=>setTimeout(r,50))}
 throw Error('Timed out waiting for '+fn.toString()+' '+$('toast').textContent)
}
const root=()=>document.querySelector('.library-player')?.shadowRoot
const item=id=>root().getElementById(id)
const space=()=>activeDrawing.space()
const point=(name,x,y,target)=>target.dispatchEvent(new PointerEvent(name,{pointerId:1,button:0,clientX:x,clientY:y,bubbles:true,composed:true}))
Element.prototype.setPointerCapture=()=>{}
const realAudio=window.Audio
window.Audio=function(...args){const audio=new realAudio(...args);audio.muted=true;return audio}
await settings
$('examples3D').click()
await waitFor(()=>activeDrawing&&space()?.model==='fault')
const choose=async(id,model)=>{
 root().querySelector('[data-example="'+id+'"]').click()
 await waitFor(()=>space()?.model===model)
}

// The map stands in 3D, turns, and can be laid flat.
await choose('network','map')
check(!item('front').hidden&&item('front').textContent==='Flat','A map needs the Flat button')
check(item('inside').hidden,'A map has nothing to separate')
const rest=[space().yaw,space().pitch],standing=activeDrawing.snapshot()
item('turnLeft').click()
check(space().yaw!==rest[0]&&activeDrawing.snapshot()!==standing,'The map did not turn')
const face=()=>root().querySelector('[data-spatial] [data-part]')
point('pointerdown',200,200,face());point('pointermove',200,4200,item('stage'));point('pointerup',200,4200,item('stage'))
near(space().pitch,78,'The map must not be seen straight from above')
item('front').click()
check(space().flat&&item('front').getAttribute('aria-pressed')==='true','The map is not flat')
check(item('turnLeft').disabled&&item('zoomIn').disabled,'A flat map cannot turn')
item('front').click()
check(!space().flat,'The map did not stand up again')
item('guide').click()
near(space().yaw,rest[0],'Inky’s view')

// The simulation follows its slider, and the question carries the current sum.
await choose('convolution','convolution')
const slider=()=>root().querySelector('.board-slider input')
check(slider(),'No slider for the steps')
slider().value='2';slider().dispatchEvent(new Event('input'))
near(space().value,2,'Step')
check(space().now==='2·1 + 0·0 + 1·0 + 3·1 = 5','Wrong sum: '+space().now)
check(/2 \/ 9/.test(root().querySelector('.board-slider').textContent),'The step counter says '+root().querySelector('.board-slider').textContent)
const asked=lessonDigest(),current=JSON.parse(asked).current
check(asked.length<6000,'The question is too long')
check(!asked.includes('"els"'),'The question carries the frames')
check(current.space.now===space().now,'The question lost the sum')
item('front').click()
check(space().pitch>80,'Above should look down')
item('back').click()

// A lesson with inputs of its own keeps the slider for the steps in front.
const numbers=['a','b','c'].map((id,i)=>({id,label:'Input '+id,is:'example',value:i+1}))
const mixed=await native('compileDrawing',{request:{composition:'board@1',title:'Mixed',answer:'Fine.',
 numbers:[...numbers,{id:'sum',label:'Sum',is:'calculated',formula:'a + b + c'}],
 views:[{kind:'formula',id:'rule',number:'sum'},{kind:'simulation',id:'scan',method:'relu',values:[[1,-2]],with:[],labels:[]}],
 steps:[{say:'Here it is.',do:[{op:'show',what:'scan',on:'Here'},{op:'show',what:'rule',on:'is'}]},{say:'It runs.',do:[]}]}})
openDrawing({unit:mixed,title:'Mixed',request:{}})
await waitFor(()=>space()?.model==='relu')
const names=[...root().querySelectorAll('.board-slider')].map(s=>s.textContent)
check(names.length===3&&/^\s*Step/.test(names[0]),'The steps have no slider: '+names)
$('home').hidden===false||home()
$('examples3D').click()
await waitFor(()=>space()?.model==='fault')
await choose('convolution','convolution')

// Playing moves the filter by itself.
await activeDrawing.play()
const from=activeDrawing.state().ms
await waitFor(()=>activeDrawing.state().ms>from+300)
activeDrawing.pause()
activeDrawing.seek(activeDrawing.plan().ms)
near(space().value,9,'The lesson must end with a full result')

// Nothing is cut off or pushed out in a small window.
const host=document.querySelector('.library-player'),overflow={}
for(const [id,model] of [['network','map'],['convolution','convolution'],['attention','attention'],['route','shortest_path']]){
 await choose(id,model)
 for(const width of ['','420px']){
  host.style.width=width
  await new Promise(r=>setTimeout(r,120))
  overflow[id+(width||'full')]=root().firstElementChild.scrollWidth-host.clientWidth
  check(!/NaN|undefined/.test(activeDrawing.snapshot()),'Broken drawing '+id+width)
 }
 host.style.width=''
}
for(const [k,v] of Object.entries(overflow))check(v<=1,'Too wide: '+k+' by '+v)

// A saved lesson opens again as the same simulation.
const saved=await native('load',{id:doc.id})
home();doc=saved;show()
await waitFor(()=>activeDrawing&&space())
check(space().model==='shortest_path','The saved lesson did not reopen')
await choose('convolution','convolution')
activeDrawing.seek(6000)
window.Audio=realAudio
await new Promise(r=>setTimeout(r,250))
return {passed:true}
