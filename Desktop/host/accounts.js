// Who teaches: accounts of Claude and Codex, and servers with models of one's own.
// The first account of each is the one Claude Code or Codex already uses here.
// Every further one has a folder of its own, where that program keeps its sign-in.
const {spawn}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {chmodSync,mkdirSync,mkdtempSync,rmSync,writeFileSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {Problem,str}=require('./problem.js')
const Claude=require('./claude.js'),Codex=require('./codex.js'),{Own,address,label,look}=require('./own.js')
const windows=process.platform==='win32',kinds=['claude','codex']
const pause=ms=>new Promise(go=>setTimeout(go,ms))
const upper=text=>text&&text[0].toUpperCase()+text.slice(1)

// Opens Claude Code in a terminal, where the reader signs in to it. Sketchling
// only looks whether that is done. Nothing of the sign-in passes through here.
function openClaude(found,home,testing){
  const folder=mkdtempSync(join(tmpdir(),'sketchling-')),file=join(folder,windows?'Claude Code.cmd':'Claude Code.command')
  const env={...found.env,...(home?{CLAUDE_CONFIG_DIR:home}:{})},line=[found.command,...found.args,'auth','login']
  if(windows)writeFileSync(file,['@echo off',...Object.entries(env).map(([k,v])=>`set "${k}=${v}"`),line.map(w=>`"${w}"`).join(' '),''].join('\r\n'))
  else{
    const quoted=w=>`'${w.replaceAll("'","'\\''")}'`
    writeFileSync(file,['#!/bin/sh',...Object.entries(env).map(([k,v])=>`export ${k}=${quoted(v)}`),'clear','exec '+line.map(quoted).join(' '),''].join('\n'))
    chmodSync(file,0o700)
  }
  const start=(command,args,more)=>new Promise(done=>{const child=spawn(command,args,{detached:true,stdio:'ignore',cwd:folder,...more});child.on('error',()=>done(false));child.on('spawn',()=>{child.unref();done(true)})})
  // Its terminal closes with the sign-in, and the file is of no use after that.
  const clean=()=>{try{rmSync(folder,{recursive:true,force:true})}catch{}}
  const opened=testing?start(windows?'cmd':'/bin/sh',windows?['/c',file]:[file])
    :process.platform==='darwin'?start('/usr/bin/open',[file])
    :windows?start('cmd',['/c','start','Claude Code','cmd','/c',file],{windowsHide:true})
    :(async()=>{for(const [name,...args] of [['x-terminal-emulator','-e'],['gnome-terminal','--'],['konsole','-e'],['kgx','--'],['xfce4-terminal','-x'],['xterm','-e']])if(await start(name,[...args,file]))return true;return false})()
  return opened.then(ok=>{if(!ok){clean();throw new Problem('Open a terminal, type claude and sign in there. Then come back and try again.')}return clean})
}

class Accounts{
  constructor(store,{read,open,testing}){this.store=store;this.read=read;this.open=open;this.testing=testing}
  get list(){return this.store.get('accounts',[])}
  keep(list){this.store.set('accounts',list)}
  find(id){return this.list.find(a=>a.id===id)}
  // Before anybody signed in on the start page, Claude Code and Codex are as they are here.
  has(kind){const {list}=this;return !list.length||list.some(a=>a.kind===kind)}
  // The account a new lesson uses, and the folder of its sign-in.
  active(kind){const own=this.list.filter(a=>a.kind===kind);return own.find(a=>a.active)||own[0]}
  home(kind){const id=this.active(kind)?.id;return id&&id!==kind?this.folder(id):undefined}
  folder(id){return join(this.store.folder,'Accounts',id)}
  // For the page. Folders stay here.
  view(){return this.list.map(({id,kind,name,detail='',models,active})=>({id,kind,name,detail,active:!!active,...(models?{models}:{})}))}
  use(id){
    const chosen=this.find(id)
    if(!chosen)throw new Problem('This account is not in Sketchling any more.')
    this.keep(this.list.map(a=>a.kind===chosen.kind?{...a,active:a.id===id}:a))
    return this.view()
  }
  put(account){
    const list=this.list,at=list.findIndex(a=>a.id===account.id)
    if(at<0)list.push(account);else list[at]={...list[at],...account}
    this.keep(list);return this.use(account.id)
  }
  // What the programs say about who is signed in now.
  note(kind,{email,plan}){
    const mine=this.active(kind),detail=[str(email),plan?upper(str(plan))+' plan':''].filter(Boolean).join(' · ')
    if(mine&&detail&&mine.detail!==detail)this.keep(this.list.map(a=>a.id===mine.id?{...a,detail}:a))
  }
  // The model servers may have other models today. One that is off keeps its old list.
  async refresh(){
    await Promise.all(this.list.filter(a=>a.kind==='server').map(async a=>{
      const now=await look(a.address,1.5).catch(()=>null)
      if(now)this.keep(this.list.map(b=>b.id===a.id?{...b,models:now.models,api:now.kind}:b))
    }))
    return this.view()
  }
  // A model of a server is called "model · address" on the page.
  own(name){
    const at=str(name).lastIndexOf(' · ')
    if(at<0)return null
    const server=this.list.find(a=>a.kind==='server'&&a.detail===name.slice(at+3))
    if(!server)throw new Problem('The server of this model is not in Sketchling any more. Pick another model.')
    return new Own({read:this.read,server:{address:server.address,kind:server.api},model:name.slice(0,at)})
  }
  async server(typed){
    const at=address(typed),{kind,models}=await look(at),old=this.list.find(a=>a.address===at)
    const id=old?.id||'server-'+randomUUID().slice(0,8)
    return {accounts:this.put({id,kind:'server',name:kind==='ollama'?'Ollama':'Your server',detail:label(at),address:at,api:kind,models}),id}
  }
  async remove(id){
    const gone=this.find(id)
    if(!gone)return this.view()
    // The reader's own Claude Code and Codex stay signed in.
    if(kinds.includes(gone.kind)&&id!==gone.kind)await this.forget(gone.kind,id)
    this.keep(this.list.filter(a=>a.id!==id))
    return this.view()
  }
  async forget(kind,id){
    const home=this.folder(id)
    if(kind==='claude'){
      const found=Claude.program()
      if(found)await new Promise(done=>{const child=spawn(found.command,[...found.args,'auth','logout'],{env:{...process.env,...found.env,CLAUDE_CONFIG_DIR:home},stdio:'ignore',windowsHide:true,timeout:15000});child.on('error',done);child.on('exit',done)})
    }
    rmSync(home,{recursive:true,force:true,maxRetries:3})
  }
}

// Signs in to one more account, or to the first one. The programs do it themselves.
class SignIn{
  constructor(accounts,kind,another){
    if(!kinds.includes(kind))throw new Problem('Unknown account.')
    this.on=accounts;this.kind=kind
    this.id=another&&accounts.find(kind)?`${kind}-${randomUUID().slice(0,8)}`:kind
    this.home=this.id===kind?undefined:accounts.folder(this.id)
  }
  cancel(reason){this.stopped??=reason||'Cancelled.';this.talk?.cancel(reason)}
  finish(){this.talk?.finish();this.clean?.()}
  async run(){
    if(this.home)mkdirSync(this.home,{recursive:true,mode:0o700})
    try{
      const who=await (this.kind==='claude'?this.claude():this.codex()),detail=[who.email,who.plan&&upper(who.plan)+' plan'].filter(Boolean).join(' · ')
      const same=detail&&this.home&&this.on.list.find(a=>a.kind===this.kind&&a.detail===detail)
      if(same)throw new Problem(`${who.email||'This account'} is already here. Sign in with another account.`)
      this.done=true
      return {accounts:this.on.put({id:this.id,kind:this.kind,name:upper(this.kind),detail}),id:this.id}
    }finally{if(this.home&&!this.done){this.talk?.finish();await this.on.forget(this.kind,this.id).catch(()=>{})}}
  }
  async claude(){
    const found=Claude.program()
    if(!found)throw new Problem('Claude Code is not on this computer yet.')
    let who=await Claude.status(this.home)
    if(who.ready)return who
    this.clean=await openClaude(found,this.home,this.on.testing)
    for(const until=Date.now()+15*60_000;Date.now()<until;){
      await pause(this.on.testing?150:2500)
      if(this.stopped)throw new Problem(this.stopped)
      who=await Claude.status(this.home)
      if(who.ready)return who
    }
    throw new Problem('The sign-in to Claude Code took too long. Try again.')
  }
  // Codex opens the page in the browser and says when it is done.
  async codex(){
    this.talk=new Codex({read:this.on.read,open:this.on.open,home:this.home})
    await this.talk.start(900)
    const who=await this.talk.account()
    return who.signedIn?who:this.talk.account(true)
  }
}
module.exports={Accounts,SignIn}
