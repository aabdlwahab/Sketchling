// Plays a lesson with the same renderer the window uses, away from the windows.
const {Worker,isMainThread,parentPort}=require('node:worker_threads')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
if(!isMainThread){
  require('node:vm').runInThisContext(readFileSync(join(__dirname,'../app/ui/drawing-check.js'),'utf8'))
  parentPort.on('message',unit=>{
    try{parentPort.postMessage(globalThis.inspectDrawing(JSON.stringify(unit)))}
    catch(e){console.error('Sketchling drawing check:',e.message);parentPort.postMessage([])}
  })
}else{
  let worker,last=Promise.resolve()
  const look=unit=>new Promise(done=>{
    worker??=new Worker(__filename)
    worker.unref()
    const end=notes=>{clearTimeout(timer);worker?.removeAllListeners();done(notes)}
    // A drawing that never ends is worth a lesson without this check.
    const timer=setTimeout(()=>{const slow=worker;worker=null;slow.terminate();end([])},20000)
    worker.once('message',end)
    worker.once('error',e=>{console.error('Sketchling drawing check:',e.message);worker=null;end([])})
    worker.postMessage(unit)
  })
  // One at a time, so that every answer belongs to its question.
  module.exports=unit=>last=last.then(()=>look(unit))
}
