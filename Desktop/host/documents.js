// One import at a time. The page sends bounded pieces, so the entire file
// never has to exist as a single base64 string in the page or the bridge.
const {spawn}=require('node:child_process')
const {existsSync}=require('node:fs')
const {join,extname}=require('node:path')
const {app,BrowserWindow,ipcMain}=require('electron')
const {Problem}=require('./problem.js')
// On a Mac, Apple's own frameworks read files and recognise text.
const helper=app.isPackaged?join(process.resourcesPath,'sketchling-mac'):join(__dirname,'../app/sketchling-mac')
const hasHelper=()=>process.platform==='darwin'&&process.env.SKETCHLING_READER!=='window'&&existsSync(helper)

const readable=pages=>pages.some(p=>/\S/u.test(p))
class Reader{
  constructor(){this.pieces=[];this.size=0;this.cancelled=false}
  cancel(){this.cancelled=true;this.stop?.()}
  async accept(input){
    if(this.cancelled)throw new Problem('Cancelled.')
    if((input.offset||0)!==this.size||typeof input.data!=='string'||typeof input.name!=='string')throw new Problem('Could not read the selected file.')
    const piece=Buffer.from(input.data,'base64')
    this.pieces.push(piece);this.size+=piece.length
    if(input.more===true)return {}
    const bytes=Buffer.concat(this.pieces);this.pieces=[]
    const result=await this.read(bytes,input.name)
    if(this.cancelled)throw new Problem('Cancelled.')
    if(!result.image&&!readable(result.pages))throw new Problem('No readable text found. Try a clearer image or paste the text.')
    return {name:input.name,...result}
  }
  async read(bytes,name){
    const kind=extname(name).toLowerCase(),pdf=kind==='.pdf'||bytes.subarray(0,5).equals(Buffer.from('%PDF-'))
    if(hasHelper()&&(pdf||['.doc','.docx','.rtf'].includes(kind)||!text(bytes)))return this.ask(['read',name],bytes)
    if(pdf)return this.look('pdf',bytes)
    if(kind==='.rtf')return {pages:[require('./rtf.js')(bytes)]}
    if(kind==='.doc'||kind==='.docx'){
      try{return {pages:[(await new (require('word-extractor'))().extract(bytes)).getBody()]}}
      catch{throw new Problem('This Word file could not be opened. Save it again as .docx or PDF.')}
    }
    const words=text(bytes)
    if(words!==null)return {pages:[words]}
    return this.look('image',bytes)
  }
  // The Mac helper: the file on its input, one JSON object on its output.
  ask(args,input){
    return new Promise((done,fail)=>{
      const child=spawn(helper,args,{stdio:['pipe','pipe','ignore']}),out=[]
      this.stop=()=>{child.kill();fail(new Problem('Cancelled.'))}
      child.stdout.on('data',d=>out.push(d))
      child.stdin.on('error',()=>{})
      child.on('error',()=>fail(new Problem('Could not read the selected file.')))
      child.on('close',()=>{
        let reply;try{reply=JSON.parse(Buffer.concat(out).toString('utf8'))}catch{reply={problem:'Could not read the selected file.'}}
        if(reply.problem)fail(new Problem(reply.problem));else done(reply)
      })
      child.stdin.end(input)
    })
  }
  // PDF pages and pictures are read in a hidden window of their own, without
  // any rights. It closes when the file is read.
  look(kind,bytes){
    return new Promise((done,fail)=>{
      const window=new BrowserWindow({show:false,width:800,height:600,webPreferences:{preload:join(__dirname,'../reader/preload.js'),sandbox:true,contextIsolation:true,backgroundThrottling:false}})
      const id=window.webContents.id
      const end=work=>{ipcMain.off('reader',hear);if(!window.isDestroyed())window.destroy();work()}
      const hear=(event,message)=>{
        if(event.sender.id!==id)return
        if(message==='ready')return window.webContents.send('read',{kind,bytes})
        if(message.problem)end(()=>fail(new Problem(message.problem)));else end(()=>done(message))
      }
      this.stop=()=>end(()=>fail(new Problem('Cancelled.')))
      ipcMain.on('reader',hear)
      window.webContents.on('render-process-gone',()=>end(()=>fail(new Problem('This file could not be read. It may be damaged or too large.'))))
      window.loadURL('app://sketchling/reader/reader.html').catch(()=>end(()=>fail(new Problem('Could not read the selected file.'))))
    })
  }
}
function text(bytes){
  if(bytes.includes(0))return null
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{return null}
}
module.exports={Reader,helper,hasHelper}
