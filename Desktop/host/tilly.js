// Tilly, the voice that comes with the app. She speaks English on this computer,
// without a network and without an account. Voice/ has her program.
const {execFile}=require('node:child_process')
const {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {promisify}=require('node:util')
const {Worker}=require('node:worker_threads')
const {Problem,str}=require('./problem.js')
const folder=join(__dirname,'../app/voice'),{name,files}=require('../voice.json')
const REST=5*60_000

function wav(sound){
  const head=Buffer.alloc(44)
  head.write('RIFF');head.writeUInt32LE(36+sound.length,4);head.write('WAVEfmt ',8);head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(1,22)
  head.writeUInt32LE(24000,24);head.writeUInt32LE(48000,28);head.writeUInt16LE(2,32);head.writeUInt16LE(16,34);head.write('data',36);head.writeUInt32LE(sound.length,40)
  return Buffer.concat([head,sound])
}
// Recordings are kept with the lessons. macOS makes them a sixth of the size.
async function smaller(sound){
  const plain={audio:wav(sound),mime:'audio/wav'}
  if(process.platform!=='darwin')return plain
  const paper=mkdtempSync(join(tmpdir(),'sketchling-')),from=join(paper,'a.wav'),to=join(paper,'a.m4a')
  try{
    writeFileSync(from,plain.audio)
    await promisify(execFile)('/usr/bin/afconvert',['-f','m4af','-d','aac','-b','64000',from,to])
    return {audio:readFileSync(to),mime:'audio/mp4'}
  }catch{return plain}
  finally{rmSync(paper,{recursive:true,force:true})}
}

let worker=null,count=0,resting
const waiting=new Map()
function end(why){
  const failed=[...waiting.values()];waiting.clear();worker=null
  for(const {no} of failed)no(new Problem(`${name} could not speak. ${why}`))
}
function wake(){
  clearTimeout(resting)
  if(worker)return worker
  const mine=worker=new Worker(join(__dirname,'voice-worker.js'),{workerData:{folder,files:files.map(f=>f.name)}})
  const own=work=>value=>{if(worker===mine)work(value)}
  mine.on('message',own(({id,ready,error,...said})=>{
    if(!ready){const job=waiting.get(id);waiting.delete(id);if(error)job?.no(new Problem(`${name} could not read this. ${error}`));else job?.yes(said)}
    rest()
  }))
  mine.on('error',own(e=>{console.error('Sketchling voice:',e);end('Try again.')}))
  mine.on('exit',own(()=>end('Try again.')))
  mine.unref()
  return mine
}
// Her models take about 200 MB of memory, so she leaves when nobody listens.
function rest(){
  clearTimeout(resting)
  if(waiting.size)return
  resting=setTimeout(()=>{const old=worker;worker=null;old?.terminate()},REST);resting.unref()
}
module.exports={
  name,
  here:()=>files.every(f=>existsSync(join(folder,f.name)))&&existsSync(join(folder,'voice.wasm')),
  warm(){wake()},
  // The recording, and the second at which every word starts.
  async speak(text){
    if(!str(text).trim())throw new Problem('Nothing to read.')
    const mine=wake(),id=++count
    const {sound,starts}=await new Promise((yes,no)=>{waiting.set(id,{yes,no});mine.postMessage({id,text:text.slice(0,8000)})})
    const {audio,mime}=await smaller(Buffer.from(sound))
    return {audio:audio.toString('base64'),mime,starts}
  }
}
