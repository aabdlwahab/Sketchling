// What Sketchling keeps on this computer: settings, keys, lessons and recordings.
const {execFileSync}=require('node:child_process')
const {chmodSync,existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {nativeImage,safeStorage}=require('electron')
const {Problem,isObject}=require('./problem.js')

// Written next to the old file first, so a crash never leaves half a lesson.
function write(file,data){
  const fresh=file+'.new'
  writeFileSync(fresh,data,{mode:0o600})
  renameSync(fresh,file)
}
const load=file=>{try{const v=JSON.parse(readFileSync(file,'utf8'));return isObject(v)?v:{}}catch{return {}}}

class Store{
  constructor(folder,{testing=false,former=null}={}){
    this.folder=folder;this.testing=testing
    mkdirSync(folder,{recursive:true,mode:0o700})
    this.file=join(folder,'settings.json')
    if(!testing&&former&&!existsSync(this.file))this.bring(former)
    this.values=load(this.file);this.secrets=load(join(folder,'keys.json'));this.open={}
  }
  // The Mac app before this one kept its settings with macOS. Its keys stay in the Keychain.
  bring(former){
    try{
      // macOS adds entries of its own there. JSON has no form for their data and dates.
      const plist=execFileSync('/usr/bin/defaults',['export',former,'-'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).replace(/<(data|date)>[^<]*<\/\1>/g,'<string></string>')
      const all=JSON.parse(execFileSync('/usr/bin/plutil',['-convert','json','-o','-','-'],{input:plist,stdio:['pipe','pipe','ignore']}))
      const kept=['lessonSettings','effectsMix','elevenChosen','elevenVoice','localVoice','teachingMode','qwenServer','pictureSearches'].filter(k=>k in all).map(k=>[k,typeof all[k]==='number'&&k==='elevenChosen'?!!all[k]:all[k]])
      write(this.file,JSON.stringify(Object.fromEntries(kept),null,1))
    }catch(e){console.error('Sketchling: the settings of the first Mac app were not taken over.',e.message)}
  }
  get(key,otherwise){return this.values[key]??otherwise}
  set(key,value){this.values[key]=value;if(!this.testing)write(this.file,JSON.stringify(this.values,null,1))}

  // Keys are encrypted with the reader's own sign-in on this computer.
  hasSecret(name){return name in this.secrets}
  secret(name){
    if(this.open[name])return this.open[name]
    if(!(name in this.secrets))return null
    try{return this.open[name]=safeStorage.decryptString(Buffer.from(this.secrets[name],'base64'))}
    catch{throw new Problem('The saved key could not be opened on this computer. Paste it again in the settings.')}
  }
  setSecret(name,value){
    const plain=process.platform==='linux'&&safeStorage.getSelectedStorageBackend()==='basic_text'
    if(plain||!safeStorage.isEncryptionAvailable())throw new Problem('This computer has no keyring to keep the key safe. Install GNOME Keyring or KWallet, sign in again, and then add the key.')
    this.secrets[name]=safeStorage.encryptString(value).toString('base64');this.open[name]=value
    write(join(this.folder,'keys.json'),JSON.stringify(this.secrets))
  }
  removeSecret(name){delete this.secrets[name];delete this.open[name];write(join(this.folder,'keys.json'),JSON.stringify(this.secrets))}

  // Google knows a small copy of a lesser known picture better than a large
  // one from a sharp screen. A copy also leaves out what a file says about itself.
  shrink(base64,most=480,least=240){
    const image=nativeImage.createFromBuffer(Buffer.from(base64,'base64'))
    if(image.isEmpty())throw new Problem('There is no picture to search with.')
    const {width,height}=image.getSize(),by=Math.min(1,Math.max(most/Math.max(width,height),least/Math.min(width,height)))
    return image.resize({width:Math.max(1,Math.round(width*by)),height:Math.max(1,Math.round(height*by)),quality:'best'}).toJPEG(88).toString('base64')
  }
}

const name=(id,problem)=>{
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw new Problem(problem)
  return id.toUpperCase()
}
class Library{
  constructor(folder){this.folder=folder;mkdirSync(join(folder,'Audio'),{recursive:true,mode:0o700});try{chmodSync(folder,0o700)}catch{}}
  lesson(id){return join(this.folder,name(id,'Invalid lesson id.')+'.json')}
  // Recorded narration, one file per voice call, kept next to the lessons.
  audio(id){return join(this.folder,'Audio',name(id,'Invalid recording id.')+'.audio')}
  load(id){
    try{return JSON.parse(readFileSync(this.lesson(id),'utf8'))}
    catch(e){if(e instanceof Problem)throw e;throw new Problem('This lesson could not be opened.')}
  }
  save(lesson){
    if(!lesson.id)throw new Problem('Missing lesson id.')
    write(this.lesson(lesson.id),JSON.stringify(lesson))
  }
  // Removes a lesson and the recordings it lists.
  delete(id){
    let turns=[];try{turns=this.load(id).turns||[]}catch{}
    for(const turn of turns)for(const clip of [...turn.audio||[],turn.boardAudio])if(clip?.file)try{rmSync(this.audio(clip.file),{force:true})}catch{}
    rmSync(this.lesson(id))
  }
  saveAudio(file,data){
    const bytes=Buffer.from(data,'base64')
    if(bytes.length>=60_000_000)throw new Problem('The recording is too long to keep.')
    write(this.audio(file),bytes)
  }
  loadAudio(file){try{return readFileSync(this.audio(file)).toString('base64')}catch(e){throw e instanceof Problem?e:new Problem('The recording is missing.')}}
  list(){
    return readdirSync(this.folder).filter(f=>f.endsWith('.json')).flatMap(f=>{
      const {name,id,date}=load(join(this.folder,f))
      return typeof name==='string'&&typeof id==='string'?[{name,id,date:Number(date)||0}]:[]
    }).sort((a,b)=>b.date-a.date)
  }
}
module.exports={Store,Library}
