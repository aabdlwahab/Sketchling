// The page in the desktop app for macOS, Windows and Linux. The page talks to
// its app through window.webkit, the way it does in the Mac app's own web view.
if(!window.webkit&&window.sketchlingHost)(()=>{
 const host=window.sketchlingHost,root=document.documentElement
 root.classList.add('desktop',host.system==='darwin'?'mac':'framed')
 if(host.panel)window.inkyPanel=true
 host.listen(event=>window.nativeEvent?.(event))
 // The system's own voices speak from the page.
 const voices=async()=>{
  for(let i=0;i<20&&!speechSynthesis.getVoices().length;i++)await new Promise(r=>setTimeout(r,50))
  return speechSynthesis.getVoices()
 }
 const speak=async({text,locale})=>{
  speechSynthesis.cancel()
  const wanted=locale.toLowerCase(),all=await voices(),code=v=>v.lang.replace('_','-').toLowerCase()
  const voice=all.find(v=>code(v)===wanted&&v.default)||all.find(v=>code(v)===wanted)||all.find(v=>code(v).split('-')[0]===wanted.split('-')[0])
  if(!voice)throw Error('No matching system voice installed.')
  const words=new SpeechSynthesisUtterance(text)
  words.voice=voice;words.lang=voice.lang
  speechSynthesis.speak(words)
  return true
 }
 const postMessage=async message=>{
  if(message.action==='speak')return speak(message.data)
  if(message.action==='stop'&&message.data?.job!=='sketch')speechSynthesis.cancel()
  const reply=await host.send(message)
  if(reply.error!==undefined)throw Error(reply.error)
  return reply.value
 }
 window.webkit={messageHandlers:{sketchling:{postMessage}}}
 // Windows and Linux windows have no frame, so the page has the buttons.
 if(host.system!=='darwin')document.addEventListener('DOMContentLoaded',()=>{
  const box=document.createElement('div');box.id='frameButtons'
  for(const [what,title,path] of [['minimize','Minimize','M5 12h14'],['zoom','Maximize','M6 6h12v12H6Z'],['close','Close','M6 6l12 12M18 6L6 18']]){
   const button=document.createElement('button');button.className='bare';button.title=title;button.setAttribute('aria-label',title);button.dataset.what=what
   button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'
   button.onclick=()=>host.window(what);box.append(button)
  }
  document.querySelector('.top').append(box)
 })
})()
