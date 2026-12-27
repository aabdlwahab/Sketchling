// 3D lessons in the real app window: drag, zoom, keys, selection, questions,
// playback and reopening. No teacher or network is used.
const check=(test,what)=>{if(!test)throw Error(what)}
const near=(a,b,what,by=.01)=>check(Math.abs(a-b)<=by,what+': '+a+' is not '+b)
const waitFor=async fn=>{
 for(let i=0;i<120;++i){if(fn())return;await new Promise(r=>setTimeout(r,50))}
 throw Error('Timed out waiting for '+fn.toString()+' '+$('toast').textContent)
}
const root=()=>document.querySelector('.library-player')?.shadowRoot
const item=id=>root().getElementById(id)
const stage=()=>item('stage')
const space=()=>activeDrawing.space()
// A generated pointer has no real contact for WebKit to capture.
const point=(name,x,y,target=stage())=>target.dispatchEvent(new PointerEvent(name,{pointerId:1,button:0,clientX:x,clientY:y,bubbles:true,composed:true}))
Element.prototype.setPointerCapture=()=>{}
function drag(target,dx,dy){
 point('pointerdown',200,200,target)
 point('pointermove',200+dx/2,200+dy/2)
 point('pointermove',200+dx,200+dy)
 point('pointerup',200+dx,200+dy)
}
const realAudio=window.Audio
window.Audio=function(...args){const audio=new realAudio(...args);audio.muted=true;return audio}
await settings
$('examples3D').click()
await waitFor(()=>activeDrawing&&space()?.model==='fault')
const choose=async id=>{
 root().querySelector('[data-example="'+id+'"]').click()
 await waitFor(()=>space()?.model===id)
}
const turning=()=>[space().yaw,space().pitch,space().zoom]

// Dragging turns the model, keeps the lesson clock and does not select.
activeDrawing.seek(1200)
const guided=turning()
const clock=activeDrawing.state().ms
const face=()=>root().querySelector('[data-spatial] [data-part]')
check(item('guide').disabled,'Inky’s view should start selected')
drag(face(),-100,20)
near(space().yaw,guided[0]+45,'Drag yaw')
near(space().pitch,guided[1]+7,'Drag pitch')
check(activeDrawing.state().ms===clock,'Drag moved the lesson clock')
check(!selected,'Drag selected a part')
drag(face(),0,4000)
near(space().pitch,89,'Pitch must stop above the model')
drag(face(),0,-4000)
near(space().pitch,0,'Pitch must stop at the ground')

// Zoom stops at its limits, and Inky’s view undoes everything.
for(let i=0;i<9;i++)item('zoomIn').click()
near(space().zoom,2,'Zoom in');check(item('zoomIn').disabled,'Zoom in should stop')
for(let i=0;i<9;i++)item('zoomOut').click()
near(space().zoom,.7,'Zoom out');check(item('zoomOut').disabled,'Zoom out should stop')
item('guide').click()
turning().forEach((v,i)=>near(v,guided[i],'Inky’s view'))
check(item('guide').disabled,'Inky’s view should be selected again')
stage().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
near(space().yaw,guided[0]+12,'Arrow key')
item('guide').click()

// A tap selects, and the question carries the part, the angle and the value.
item('inside').click()
near(space().open,1,'Separate');near(turning()[0],41,'Inside angle')
check(item('inside').getAttribute('aria-pressed')==='true','Separate should look pressed')
const plane=()=>root().querySelector('[data-part="scene.scene.fault"]')
point('pointerdown',200,200,plane());point('pointerup',200,200)
check(JSON.parse(selected).subpart==='fault','Tap did not select the fault')
near(JSON.parse(selected).space?.open??JSON.parse(selected).open,1,'Selection lost the camera')
check(plane().getAttribute('aria-pressed')==='true','Selection is not shown')
const asked=JSON.parse(lessonDigest()).current
near(asked.space.open,1,'The question lost the open view')
near(asked.space.yaw,41,'The question lost the angle')
item('turnLeft').click()
near(JSON.parse(lessonDigest()).current.space.yaw,21,'The question kept an old angle')
$('selected').click()
check(!selected,'Selection was not cleared')

// Playing returns to Inky’s view, and stepping back repeats the same picture.
await activeDrawing.play()
check(item('guide').disabled,'Play should return to Inky’s view')
await waitFor(()=>activeDrawing.state().ms>clock+300)
activeDrawing.pause()
const pose=activeDrawing.plan().events.find(e=>e.op==='pose'),{start,stop}=activeDrawing.plan().times[pose.id]
activeDrawing.seek((start+stop)/2)
near(space().open,.5,'Half open')
const picture=activeDrawing.snapshot()
activeDrawing.seek(activeDrawing.plan().ms);activeDrawing.seek(100);activeDrawing.seek((start+stop)/2)
check(activeDrawing.snapshot()===picture,'Seeking changed the picture')

// The slider changes the subject, not the camera.
const sizes={}
for(const [id,value,test] of [['cube','50',()=>space().sides===4],['cube','65',()=>space().sides===6&&!space().regular],
 ['cube','100',()=>space().regular],['crank','180',()=>space().piston[1]<.3]]){
 if(space().model!==id)await choose(id)
 const slider=root().querySelector('.board-slider input')
 check(slider,'No slider for '+id)
 slider.value=value;slider.dispatchEvent(new Event('input'))
 near(space().value,Number(value),id+' slider')
 check(test(),'Wrong '+id+' at '+value)
 item('back').click()
 sizes[id]=stage().getBoundingClientRect().height
}

// Nothing is cut off or pushed out in a small window.
const host=document.querySelector('.library-player'),overflow={}
for(const id of ['fault','cube','crank']){
 await choose(id)
 for(const width of ['','420px']){
  host.style.width=width
  await new Promise(r=>setTimeout(r,120))
  overflow[id+(width||'full')]=root().firstElementChild.scrollWidth-host.clientWidth
  check(!/NaN|undefined/.test(activeDrawing.snapshot()),'Broken drawing '+id+width)
 }
 host.style.width=''
}
window.Audio=realAudio
for(const [k,v] of Object.entries(overflow))check(v<=1,'Too wide: '+k+' by '+v)

// A saved lesson opens again as the same 3D drawing.
const saved=await native('load',{id:doc.id})
home();doc=saved;show()
await waitFor(()=>activeDrawing&&space())
check(space().model==='crank','The saved lesson did not reopen')
await new Promise(r=>setTimeout(r,200))
return {passed:true,sizes}
