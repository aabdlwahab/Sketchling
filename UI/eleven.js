// Narration for English lessons by ElevenLabs or a cloned voice on this computer
// ("by", from lesson.js: {command, with, tag}). Each scene is one recording with
// the start time of every word, played by the lesson player's own replay, so
// the drawing follows the voice and a second listen costs nothing.
let elevenSession=null
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const audioBlob=(base,mime='audio/mpeg')=>new Blob([Uint8Array.from(atob(base),c=>c.charCodeAt(0))],{type:mime})
function stopEleven(){
 const s=elevenSession;elevenSession=null
 if(!s)return
 s.stopped=true;s.player.expecting=null;s.player.waitingFor=null;s.block.removeAttribute('data-voice')
}
function wordEvents(steps,from,starts){
 const events=[];let n=0
 steps.forEach((step,i)=>step.say.trim().split(/\s+/).forEach((_,word)=>{if(n<starts.length)events.push([Math.round(starts[n++]*1000),from+i,word])}))
 return events
}
async function listenEleven(block,player,{by,onRecording,onError}){
 const same=elevenSession?.block===block?elevenSession:null
 if(same&&!same.started||player.playing&&player.mode==='replay'){player.setPlaying(false);stopEleven();return}
 if(same){player.play();return}
 stopEleven()
 const s=elevenSession={block,player,stopped:false,started:false}
 const steps=player.scene.steps
 const alive=()=>!s.stopped&&block.isConnected
 const own=i=>player.recordingAt(i)?.voice===by.tag
 const say=(from,to)=>steps.slice(Math.max(0,from),to+1).map(x=>x.say.trim()).join(' ')
 const making=new Set();let failure=null
 // The next steps without a recording, from the ones on screen onwards: the
 // first sentence alone, so the voice starts quickly, then a scene at a time.
 const missing=()=>{
  for(let i=player.index,first=player.span(i).from;i<steps.length;i++){
   if(own(i)||making.has(i))continue
   const {from,to}=player.span(i);let end=i
   if(s.started||making.size)while(end<to&&!own(end+1)&&!making.has(end+1))end++
   return {from:i,to:end,ahead:from===first?0:player.span(first).to+1===from?1:2}
  }
  return null
 }
 const make=async(from,to)=>{
  for(let i=from;i<=to;i++)making.add(i)
  try{
   const reply=await native(by.command,{text:say(from,to),...by.with})
   const events=wordEvents(steps.slice(from,to+1),from,reply.starts)
   if(!events.length)throw new Error('The narration came without word timings.')
   const blob=audioBlob(reply.audio,reply.mime),clip={from,to,events,voice:by.tag}
   onRecording?.({...clip,blob,mime:blob.type})
   if(alive())player.addRecording({...clip,src:URL.createObjectURL(blob)})
  }catch(e){failure=e}
  for(let i=from;i<=to;i++)making.delete(i)
 }
 const go=at=>{player.waitingFor=null;player.show(at);player.replay()}
 player.setPlaying(false)
 if(!player.pending()&&player.index===steps.length-1)player.show(0,{animate:false})
 player.expecting=i=>alive()&&(i<steps.length?!player.recordingAt(i):player.pending())
 block.setAttribute('data-voice','connecting')
 try{
  while(alive()){
   if(!s.started&&own(player.index)){s.started=true;block.removeAttribute('data-voice');go(player.index)}
   else if(player.waitingFor!=null&&player.recordingAt(player.waitingFor))go(player.waitingFor)
   if(failure)throw failure
   const next=missing()
   if(!next&&!making.size&&!player.pending())break
   // Two requests at a time, one scene ahead, and none while the lesson is paused.
   if(next&&making.size<2&&next.ahead<2&&(!s.started||player.playing))make(next.from,next.to)
   else await pause(60)
  }
  if(alive()&&player.waitingFor!=null)player.setPlaying(false)
 }catch(e){if(alive()){player.setPlaying(false);stopEleven();onError?.(err(e));return}}
 if(elevenSession===s)stopEleven()
}
// Reads one written answer aloud.
async function readEleven(text,by){
 const c={token:crypto.randomUUID(),narration:text,language:by.with.british?3:2};activeCall=c
 callStatus('Preparing narration…')
 try{
  const reply=await native(by.command,{text:text.replace(/[*#`]/g,'').slice(0,5000),...by.with})
  if(activeCall!==c)return
  const audio=new Audio(URL.createObjectURL(audioBlob(reply.audio,reply.mime)))
  c.audio={close:()=>audio.pause()}
  audio.onended=()=>{if(activeCall===c)endCall()}
  callStatus('Reading aloud…');await audio.play()
 }catch(e){if(activeCall===c)endCall(err(e))}
}
