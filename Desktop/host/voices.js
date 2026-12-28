// Narration by ElevenLabs or by a cloned voice of the reader, for English lessons.
const {spawn}=require('node:child_process')
const {accessSync,constants,readFileSync,readdirSync}=require('node:fs')
const {join}=require('node:path')
const {homedir}=require('node:os')
const {Problem,str}=require('./problem.js')

// The ElevenLabs key never goes back to the page.
function eleven(store,testing,environment=process.env){
  const server=testing&&environment.SKETCHLING_TEST_ELEVEN||'https://api.elevenlabs.io'
  // Voices from ElevenLabs' list of replacements for its old default voices.
  const american='OZ0L6eISlOejga3XjDFt',british='6WwXjDDEMyNmFG95zycZ'
  const key=()=>{
    if(!testing)return store.secret('elevenlabs')
    try{return readFileSync(environment.SKETCHLING_TEST_ELEVEN_KEY,'utf8').trim()}catch{return null}
  }
  // The recording, and the second at which every word starts.
  async function read(text,isBritish,voice,secret){
    let reply,value={}
    try{
      // This model rejects previous_text and next_text, so every request stands alone.
      reply=await fetch(`${server}/v1/text-to-speech/${voice||(isBritish?british:american)}/with-timestamps?output_format=mp3_44100_128`,{method:'POST',
        headers:{'Content-Type':'application/json','xi-api-key':secret},body:JSON.stringify({text:text.slice(0,5000),model_id:'eleven_v3_conversational'}),signal:AbortSignal.timeout(90000)})
      const words=await reply.text();try{value=JSON.parse(words)}catch{}
    }catch{throw new Problem("ElevenLabs can't be reached. Check your internet connection.")}
    if(reply.status!==200||!value.audio_base64){
      const detail=value.detail?.message||str(value.detail)
      if(reply.status===401&&!detail)throw new Problem('ElevenLabs did not accept the key.')
      throw new Problem('ElevenLabs: '+(detail||`error ${reply.status}`))
    }
    const letters=value.alignment?.characters||[],times=value.alignment?.character_start_times_seconds||[],starts=[]
    let inWord=false
    for(let i=0;i<Math.min(letters.length,times.length);i++){
      const space=/^\s*$/u.test(letters[i])
      if(!space&&!inWord)starts.push(times[i])
      inWord=!space
    }
    return {audio:value.audio_base64,starts}
  }
  return {
    status:()=>({ready:testing?!!key():store.hasSecret('elevenlabs'),chosen:!testing&&store.get('elevenChosen',false),voice:testing?'':store.get('elevenVoice','')}),
    remove:()=>{if(!testing)store.removeSecret('elevenlabs')},
    // Tries the key on one short sentence and keeps it only if that works.
    async save(input){
      const typed=str(input.key).trim(),voice=str(input.voice).trim()
      if(!/^[A-Za-z0-9]{0,40}$/.test(voice))throw new Problem('A voice ID has only letters and numbers.')
      const secret=typed||key()
      if(!secret)throw new Problem('Paste your ElevenLabs API key.')
      const sample=await read("Hi, I'm Inky. Let's learn something.",input.british===true,voice,secret)
      if(!testing){if(typed)store.setSecret('elevenlabs',typed);store.set('elevenVoice',voice)}
      return sample
    },
    speak(input){
      if(!str(input.text))throw new Problem('Nothing to read.')
      const secret=key()
      if(!secret)throw new Problem('Add your ElevenLabs API key first.')
      return read(input.text,input.british===true,testing?'':store.get('elevenVoice',''),secret)
    }
  }
}

// The cloned voices and the program that speaks them are on this computer.
function local(store,testing){
  const home=join(homedir(),'.local/share/phonon'),server='http://127.0.0.1:8880',program=join(home,'start')
  let starting=null
  async function call(path,body,seconds){
    let reply
    try{reply=await fetch(server+path,{signal:AbortSignal.timeout(seconds*1000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
      return [reply.status,await reply.json().catch(()=>({}))]
    }catch{throw new Problem('The voice program on this computer stopped answering. Press ▶ to try again.')}
  }
  // Starts the voice program if it isn't running.
  const start=()=>starting??=(async()=>{
    if((await call('/health',null,3).catch(()=>[0]))[0]===200)return
    const code=await new Promise(done=>spawn(program,['--quiet'],{stdio:'ignore'}).on('error',()=>done(null)).on('exit',done))
    if(code===null)throw new Problem('The voice program on this computer is missing.')
    if(code!==0)throw new Problem("The voice program on this computer didn't start.")
  })().finally(()=>{starting=null})
  return {
    // The voices that can narrate, and the one picked last. Works while the program is off.
    status(){
      let voices=[]
      try{accessSync(program,constants.X_OK);voices=readdirSync(join(home,'voices')).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)).sort()}catch{}
      return {voices:process.platform==='win32'?[]:voices,chosen:testing?'':store.get('localVoice','')}
    },
    // Gets the program ready, so the first sentence comes sooner.
    async warm(){await start();await call('/warm',{},10).catch(()=>{})},
    // The recording, and the second at which every word starts.
    async speak(input){
      if(!str(input.text)||!input.voice)throw new Problem('Nothing to read.')
      await start()
      const [status,reply]=await call('/narrate',{input:input.text.slice(0,4000),voice:input.voice},180)
      if(status!==200||!reply.audio||!reply.mime||!reply.starts)throw new Problem(`${input.voice}’s voice: ${reply.error?.message||`error ${status}`}`)
      return {audio:reply.audio,mime:reply.mime,starts:reply.starts}
    }
  }
}
module.exports={eleven,local}
