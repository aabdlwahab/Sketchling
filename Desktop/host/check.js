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
    const mine=worker??=new Worker(__filename)
    mine.unref()
    // Only its own listeners. Without the ones of Node the worker falls silent.
    const end=notes=>{clearTimeout(timer);mine.off('message',end).off('error',broken);done(notes)}
    const broken=e=>{console.error('Sketchling drawing check:',e.message);worker=null;end([])}
    // A drawing that never ends is worth a lesson without this check.
    const timer=setTimeout(()=>{worker=null;mine.terminate();end([])},20000)
    mine.on('message',end).on('error',broken)
    mine.postMessage(unit)
  })
  // One at a time, so that every answer belongs to its question.
  module.exports=unit=>last=last.then(()=>look(unit))
}
