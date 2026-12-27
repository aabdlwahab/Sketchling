// Run the real WebKit decoders and player with all output silenced.
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const waitFor=async fn=>{
 for(let i=0;i<120;i++){if(fn())return;await delay(40)}
 throw Error('Timed out waiting for '+fn)
}
await settings
await waitFor(()=>!loading)
const audio=[],sources=[],decoded=[],buses=[]
const RealAudio=window.Audio
window.Audio=function(...args){
 const track=new RealAudio(...args)
 track.muted=true
 audio.push(track)
 return track
}
window.AudioContext=class extends AudioContext{
 constructor(options){
  super(options)
  this.quiet=super.createGain()
  this.quiet.gain.value=0
  this.quiet.connect(super.destination)
 }
 get destination(){return this.quiet}
 createGain(){
  const node=super.createGain()
  if(!this.bus){this.bus=node;buses.push(node)}
  return node
 }
 async decodeAudioData(bytes){
  const buffer=await super.decodeAudioData(bytes)
  decoded.push(buffer)
  return buffer
 }
 createBufferSource(){
  const node=super.createBufferSource()
  sources.push(node)
  return node
 }
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const checkPose=(el,pose)=>{
 check(el.dataset.pose===pose,'Expected '+pose+' but saw '+el.dataset.pose)
 const head=el.querySelector('svg .inky-head')
 check(head,'Missing head')
 if(pose!=='aha')check((getComputedStyle(head).animationName==='none')===reduced,'Motion setting for '+pose)
}
const checkMix=parent=>{
 const box=sel=>parent.querySelector(sel).getBoundingClientRect()
 check(box('#effects svg').width===18,'Wrong effects icon width')
 check(box('#effects span').right<=box('#volume').left,'Volume overlaps label')
 check(box('#mix').right>=box('#volume').right,'Volume outside control')
}
checkPose($('hello'),'draw')
$('paste').value='A sample document.'
$('paste').dispatchEvent(new Event('input'))
checkPose($('hello'),'listen')
$('paste').value=''
$('paste').dispatchEvent(new Event('input'))
checkPose($('hello'),'draw')
const root=()=>document.querySelector('.library-player').shadowRoot
const item=id=>root().getElementById(id)
const volume=()=>Number(item('volume').value)
openDrawingExample('gears')
checkPose(item('inky'),'listen')
check(volume()===22,'Default volume')
checkMix(root())
item('volume').value='9'
item('volume').dispatchEvent(new Event('input'))
await waitFor(()=>decoded.length===8)
check(decoded.every(b=>b.duration>0),'Empty clip')
check(Math.abs(buses[0].gain.value-.09)<.001,'Wrong effects gain')
item('effects').click()
check(volume()===0,'Mute')
item('effects').click()
check(volume()===9,'Unmute')
check(audio[0].volume===1,'Narration volume changed')
activeDrawing.seek(4000)
check(!sources.length&&!activeDrawing.snapshot().includes('NaN'),'Seek played sound or broke pen')
activeDrawing.enterLiveVoice()
checkPose(item('inky'),'listen')
const first=activeDrawing.plan().events[0].at
activeDrawing.spokenWord(...first)
checkPose(item('inky'),'draw')
activeDrawing.spokenWord(...first)
check(sources.length===1,'Expected one board cue, got '+sources.length)
activeDrawing.holdLiveVoice()
checkPose(item('inky'),'listen')
activeDrawing.finishLiveVoice()
activeDrawing.leaveLiveVoice()
checkPose(item('inky'),'aha')
openDrawingExample('area')
check(volume()===9,'Level lost between drawings')
const block=SketchlingLesson.createScene({summary:'Test',scenes:[{kind:'flow',summary:'Flow',
 parts:[{id:'a',label:'A'},{id:'b',label:'B'}],links:[{from:'a',to:'b'}],
 steps:[{say:'A.'},{say:'B.',move:['a','b']}]}]}, {soundOptions,words:'en',dir:'ltr'})
replaceCanvas(block)
const p=SketchlingLesson.playerFor(block),inky=block.querySelector('.lesson-inky')
check(block.querySelector('#volume').value==='9','Chapters did not inherit volume')
p.jump(1)
p.enterVoice()
checkPose(inky,'listen')
check(sources.length===1,'Chapter seek played a cue')
p.spoken(0,0,false)
checkPose(inky,'draw')
await waitFor(()=>sources.length===2)
p.spoken(1,0,true)
await waitFor(()=>inky.dataset.pose==='aha')
p.leaveVoice()
checkPose(inky,'aha')
check(sources.length===2,'Repeated chapter cue')
checkMix(block)
const controls=block.querySelector('.scene-player')
check(controls.scrollWidth<=controls.clientWidth,'Chapter controls overflow')
p.stop()
return {passed:true,reduced,decoded:decoded.length,cues:sources.length}
