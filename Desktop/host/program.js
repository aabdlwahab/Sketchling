// Codex and Claude Code, the programs the reader installed and signed in to.
// Both talk in lines of JSON.
const {spawn}=require('node:child_process')
const {accessSync,constants,existsSync,readdirSync,readFileSync,realpathSync,statSync}=require('node:fs')
const {delimiter,dirname,join}=require('node:path')
const {homedir}=require('node:os')
const {Problem}=require('./problem.js')
const windows=process.platform==='win32'

const runs=path=>{try{accessSync(path,windows?constants.F_OK:constants.X_OK);return statSync(path).isFile()}catch{return false}}
// An app that was not opened from a terminal does not get the terminal's PATH.
function folders(){
  const home=homedir(),list=(process.env.PATH||'').split(delimiter)
  if(windows)list.push(join(home,'.local','bin'),join(process.env.APPDATA||join(home,'AppData','Roaming'),'npm'),join(process.env.LOCALAPPDATA||join(home,'AppData','Local'),'Programs','OpenAI','Codex','bin'))
  else{
    list.push('/opt/homebrew/bin','/usr/local/bin','/usr/bin','/snap/bin',...['.local/bin','.claude/local','.npm-global/bin','.volta/bin','.bun/bin','n/bin'].map(p=>join(home,p)))
    const nvm=join(process.env.NVM_DIR||join(home,'.nvm'),'versions/node')
    try{list.push(...readdirSync(nvm).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})).map(v=>join(nvm,v,'bin')))}catch{}
  }
  return [...new Set(list.filter(Boolean))]
}
// Programs from npm are JavaScript, which this app can run without Node, or a
// program behind a small .cmd file.
function script(path,npm){
  let real;try{real=realpathSync(path)}catch{return null}
  if(/\.[cm]?js$/.test(real))return real
  if(windows&&/\.(cmd|ps1)$/i.test(real)){
    const folder=join(dirname(real),'node_modules',npm)
    try{const {bin}=JSON.parse(readFileSync(join(folder,'package.json'),'utf8'));return join(folder,typeof bin==='string'?bin:Object.values(bin)[0])}catch{return null}
  }
  try{if(/^#!.*\bnode\b/.test(readFileSync(real,{encoding:'utf8',flag:'r'}).slice(0,200)))return real}catch{}
  return null
}
function find(name,{chosen,known=[],npm}){
  const names=windows?[name+'.exe',name+'.cmd']:[name]
  for(const path of [chosen,...known,...folders().flatMap(f=>names.map(n=>join(f,n)))]){
    if(!path||!runs(path))continue
    if(statSync(path).size<2_000_000){
      const file=script(path,npm)
      if(file&&/\.exe$/i.test(file)&&existsSync(file))return {command:file,args:[],env:{}}
      if(file&&existsSync(file))return {command:process.execPath,args:[file],env:process.versions.electron?{ELECTRON_RUN_AS_NODE:'1'}:{}}
      if(windows&&/\.cmd$/i.test(path))continue
    }
    return {command:path,args:[],env:{}}
  }
  return null
}

class Conversation{
  constructor(program,args,{cwd,env=process.env,silent,late,seconds}){
    this.stopped=null;this.lines=[];this.waiting=null;this.ended=false;this.silent=silent
    this.process=spawn(program.command,[...program.args,...args],{cwd,env:{...env,...program.env},stdio:['pipe','pipe','ignore'],windowsHide:true})
    this.process.on('error',()=>this.end())
    // When the program is gone already, reading says why.
    this.process.stdin.on('error',()=>{})
    let rest=[],size=0
    this.process.stdout.on('data',chunk=>{
      let from=0,at
      while((at=chunk.indexOf(10,from))>=0){
        const line=Buffer.concat([...rest,chunk.subarray(from,at)]).toString('utf8')
        rest=[];size=0;from=at+1
        if(line.trim())this.arrive(line)
      }
      if(from<chunk.length){rest.push(chunk.subarray(from));size+=chunk.length-from}
      if(size>20_000_000)this.cancel('Unexpectedly large response.')
    })
    this.process.stdout.on('close',()=>this.end())
    this.timer=setTimeout(()=>this.cancel(late),seconds*1000)
  }
  arrive(line){this.lines.push(line);this.wake()}
  end(){this.ended=true;this.wake()}
  wake(){const go=this.waiting;this.waiting=null;go?.()}
  cancel(reason='Cancelled.'){
    this.stopped??=reason
    if(this.process.exitCode===null&&!this.process.killed)this.process.kill()
    this.wake()
  }
  finish(){clearTimeout(this.timer);this.cancel();this.process.stdin.destroy();this.process.stdout.destroy()}
  write(line){if(!this.stopped)this.process.stdin.write(line+'\n')}
  async line(){
    for(;;){
      if(this.stopped)throw new Problem(this.stopped)
      if(this.lines.length)return this.lines.shift()
      if(this.ended)throw new Problem(this.silent)
      await new Promise(go=>this.waiting=go)
    }
  }
}
module.exports={find,Conversation}
