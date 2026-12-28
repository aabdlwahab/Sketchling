// A sheet over the screen on which the reader draws a box and can write a
// question about it. Drag for a part, click for a window, Enter to go on, Esc to stop.
const $=id=>document.getElementById(id)
let start=null
const tell=window.sheet.tell,words=()=>$('words').value.trim()
function show(part){
  $('box').hidden=!part
  if(part)Object.assign($('box').style,{left:part.x+'px',top:part.y+'px',width:part.width+'px',height:part.height+'px'})
}
// Takes the box away. A question that was started stays for the next one.
function clear(){start=null;show(null);$('ask').hidden=true}
// Under the box, or over it, or inside when the box fills the screen.
function ask(part){
  show(part);$('ask').hidden=false
  const room={left:12,top:40,right:innerWidth-12,bottom:innerHeight-12},[wide,tall]=[440,50]
  const left=Math.max(0,part.x),right=Math.min(innerWidth,part.x+part.width),top=Math.max(0,part.y),bottom=Math.min(innerHeight,part.y+part.height)
  let y=bottom+12
  if(y+tall>room.bottom)y=top-12-tall
  if(y<room.top)y=Math.min(bottom,room.bottom)-12-tall
  $('ask').style.left=Math.min(Math.max((left+right)/2-wide/2,room.left),room.right-wide)+'px';$('ask').style.top=y+'px'
  $('words').focus()
}
const name=()=>{$('go').textContent=(words()?'Ask':'Explain')+'  ⏎'}
$('words').addEventListener('input',name)
$('ask').addEventListener('submit',e=>{e.preventDefault();tell({finish:words()})})
addEventListener('pointerdown',e=>{
  if(e.button===2)return tell({finish:null})
  if(e.button||e.target.closest('#ask'))return
  e.preventDefault();clear();tell({began:true})
  start=[e.clientX,e.clientY]
  try{document.documentElement.setPointerCapture(e.pointerId)}catch{}
})
const drawn=e=>{const x=Math.min(Math.max(e.clientX,0),innerWidth),y=Math.min(Math.max(e.clientY,0),innerHeight);return {x:Math.min(start[0],x),y:Math.min(start[1],y),width:Math.abs(start[0]-x),height:Math.abs(start[1]-y)}}
addEventListener('pointermove',e=>{if(start)show(drawn(e))})
addEventListener('pointerup',e=>{
  if(!start)return
  const box=drawn(e),[x,y]=start
  start=null
  // A click has no size. The window under it is found afterwards.
  tell({drawn:box.width<8||box.height<8?[x,y,0,0]:[box.x,box.y,box.width,box.height]})
})
addEventListener('contextmenu',e=>e.preventDefault())
addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();tell({finish:null})}})
window.sheet.listen(async message=>{
  if(message.click)$('hint').textContent='Drag around what you want explained   ·   Click for '+message.click+'   ·   Esc to cancel'
  if(message.picture){
    $('shot').src=message.picture;$('shot').hidden=false
    await $('shot').decode().catch(()=>{});tell({painted:true})
  }
  if(message.clear)clear()
  if(message.ask)ask(message.ask)
})
tell({ready:true})
