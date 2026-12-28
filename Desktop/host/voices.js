// Narration by Tilly, who comes with the app, or by ElevenLabs. Both read English lessons.
const {readFileSync}=require('node:fs')
const {Problem,str}=require('./problem.js')
const tilly=require('./tilly.js')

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

function local(store,testing){
  return {
    // Tilly reads until the reader picks another voice.
    status(){
      const here=tilly.here(),last=store.get('localVoice')
      return {voices:here?[tilly.name]:[],chosen:!testing&&here&&(last??!store.get('elevenChosen'))?tilly.name:''}
    },
    // Gets her ready, so the first sentence comes sooner.
    warm(){tilly.warm()},
    speak(input){
      if(input.voice!==tilly.name)throw new Problem('This voice is not on this computer.')
      return tilly.speak(input.text)
    }
  }
}
module.exports={eleven,local}
