// Runs the voice that comes with the app, see Voice/src/wasm.rs. It has a thread
// of its own, so the windows never wait for it.
const {parentPort,workerData}=require('node:worker_threads')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const read=name=>readFileSync(join(workerData.folder,name))
const {room,size,load,narrate,memory}=new WebAssembly.Instance(new WebAssembly.Module(read('voice.wasm')),{}).exports
const give=bytes=>{const at=room(bytes.length);new Uint8Array(memory.buffer,at,bytes.length).set(bytes)}
function reply(at){
  const bytes=Buffer.from(new Uint8Array(memory.buffer,at,size()))
  if(bytes[0]!==43)throw Error(bytes.subarray(1).toString())
  return bytes.subarray(1)
}
for(const file of workerData.files)give(read(file))
reply(load())
parentPort.on('message',({id,text})=>{
  try{
    give(Buffer.from(text))
    const said=reply(narrate()),line=said.indexOf(10)
    parentPort.postMessage({id,starts:JSON.parse(said.subarray(0,line)),sound:new Uint8Array(said.subarray(line+1))})
  }catch(e){parentPort.postMessage({id,error:e.message})}
})
parentPort.postMessage({ready:true})
