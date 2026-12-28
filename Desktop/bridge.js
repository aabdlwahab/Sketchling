// Everything the page can ask the app for. One bridge belongs to one page.
const {readFileSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {dialog,shell}=require('electron')
const {Problem,str}=require('./host/problem.js')
const Engine=require('./host/engine.js'),Codex=require('./host/codex.js'),Claude=require('./host/claude.js'),Qwen=require('./host/qwen.js')
const lookup=require('./host/lookup.js'),pictures=require('./host/pictures.js'),voices=require('./host/voices.js')
const {Accounts,SignIn}=require('./host/accounts.js')
const {Library}=require('./host/store.js'),{Reader}=require('./host/documents.js')
const ui=join(__dirname,'app/ui'),read=name=>readFileSync(join(ui,name),'utf8')

class Services{
  constructor(store,{testing=false,server}={}){
    this.store=store;this.testing=testing
    server=process.env.SKETCHLING_QWEN_URL||store.get('qwenServer')||server;this.hasQwen=!!server
    this.server=()=>server||'http://127.0.0.1:28202/llm/chat/completions'
    this.library=new Library(join(store.folder,'Lessons'))
    this.eleven=voices.eleven(store,testing);this.local=voices.local(store,testing);this.pictures=pictures.service(store,testing)
    this.accounts=new Accounts(store,{read,testing,open:address=>this.open(address)})
  }
  open(address){return this.testing?Promise.resolve():shell.openExternal(address)}
}

class Bridge{
  constructor(services,page){this.on=services;this.page=page;this.jobs=new Map();this.panel=null;this.onReady=null}
  emit(event){if(!this.page.isDestroyed())this.page.send('event',event)}
  stop(){for(const job of this.jobs.values())job.cancel('Cancelled.');this.jobs.clear()}
  // A newer job with the same name replaces the older one.
  async run(name,job,work){
    this.jobs.get(name)?.cancel('Cancelled.')
    this.jobs.set(name,job)
    const current=()=>this.jobs.get(name)===job
    try{
      const result=await work(job,event=>{if(current())this.emit(event)})
      if(!current())throw new Problem('Cancelled.')
      return result
    }catch(e){throw current()||e.message==='Cancelled.'?e:new Problem('Cancelled.')}
    finally{if(current())this.jobs.delete(name);job.finish?.()}
  }
  codex(){return new Codex({read,open:address=>this.on.open(address),home:this.on.accounts.home('codex')})}
  teacher(input){
    if(Qwen.handles(input))return new Qwen({read,server:this.on.server()})
    if(Claude.handles(input))return new Claude({read,home:this.on.accounts.home('claude')})
    return this.on.accounts.own(input.model)||this.codex()
  }

  async ask(action,data){
    const {store,testing}=this.on
    switch(action){
      case 'lookup':return this.run('lookup',new lookup.Lookup(),job=>job.search(data.query))
      case 'openReference':{
        const address=data.provider==='Web'?pictures.link(str(data.url))?.href:lookup.link(data)
        if(!address)throw new Problem('Invalid source.')
        await this.on.open(address);return true
      }
      case 'pictureStatus':return this.on.pictures.status()
      case 'pictureRemove':return this.on.pictures.remove()
      case 'pictureSave':return this.run('picture',new this.on.pictures.Search(),job=>job.save(data.key))
      case 'pictureSearch':return this.run('picture',new this.on.pictures.Search(),job=>job.search(data.image,data.paid===true))
      case 'panel':this.panel?.(str(data.do),data);return true
      case 'settings':{
        // What a lesson last used, so the panel teaches the same way.
        if(Number.isInteger(data.lang)&&typeof data.model==='string'&&Number.isInteger(data.depth)){
          store.set('lessonSettings',{lang:data.lang,model:data.model,depth:data.depth});return true
        }
        if(testing)return {}
        const saved=store.get('lessonSettings');if(saved)return saved
        const newest=this.on.library.list()[0]
        if(!newest)return {}
        const {lang,model,depth}=this.on.library.load(newest.id)
        return JSON.parse(JSON.stringify({lang,model,depth}))
      }
      // Once somebody signed in on the start page, only those accounts are used.
      case 'account':case 'login':if(!this.on.accounts.has('codex'))return {signedIn:false};return this.run('account',this.codex(),async job=>{
        await job.start(action==='account'?35:900)
        const who=await job.account(action==='login')
        if(who.signedIn)this.on.accounts.note('codex',who)
        return who
      })
      // Who teaches, for the start page and the settings.
      case 'accounts':return data.fresh===true?this.on.accounts.refresh():this.on.accounts.view()
      case 'signIn':return this.run('signIn',new SignIn(this.on.accounts,str(data.kind),data.another===true),job=>job.run())
      case 'serverAdd':return this.on.accounts.server(data.address)
      case 'accountUse':return this.on.accounts.use(str(data.id))
      case 'accountRemove':return this.on.accounts.remove(str(data.id))
      case 'voice':return this.run('voice',this.codex(),async(job,emit)=>{await job.start(900);return job.voice(data,voice=>emit({voice,token:str(data.token)}))})
      case 'teach':case 'explain':return this.run('teach',this.teacher(data),async(job,emit)=>{
        if(job instanceof Codex)await job.start(900)
        if(action==='explain')return job.explain(data)
        if(data.mode==='board'||data.plan===true)return job.teachBoard(data)
        return job.teach(data,lesson=>emit({lesson,token:str(data.token)}))
      })
      case 'sketch':case 'sketchCheck':case 'illustrate':{
        if(!str(data.id))throw new Problem('Missing picture.')
        const name=(action==='illustrate'?'illustrate:':'sketch:')+data.id
        return this.run(name,new Qwen({read,server:this.on.server()}),(job,emit)=>job[action](data,sketch=>emit({sketch,id:data.id})))
      }
      case 'stop':{
        const names=data.job==='sketch'?[...this.jobs.keys()].filter(k=>k.startsWith('sketch:')):[str(data.job)]
        for(const name of names){const job=this.jobs.get(name);this.jobs.delete(name);job?.cancel('Cancelled.')}
        return true
      }
      case 'elevenStatus':return this.on.eleven.status()
      case 'elevenRemove':this.on.eleven.remove();return true
      case 'elevenSave':return this.on.eleven.save(data)
      case 'elevenSpeak':return this.on.eleven.speak(data)
      case 'localStatus':return this.on.local.status()
      case 'localWarm':this.on.local.warm();return true
      case 'localSpeak':return this.on.local.speak(data)
      case 'effectsMix':
        if(!(data.volume>0&&data.volume<=1&&typeof data.muted==='boolean'))return testing?{}:store.get('effectsMix',{})
        store.set('effectsMix',{volume:data.volume,muted:data.muted});return true
      case 'narrator':store.set('elevenChosen',data.value===1);store.set('localVoice',str(data.voice));return true
      case 'mode':
        if(typeof data.value!=='string')return testing?'board':store.get('teachingMode','board')
        if(!testing)store.set('teachingMode',data.value)
        return data.value
      case 'claudeStatus':{if(!this.on.accounts.has('claude'))return {installed:!!Claude.program(),ready:false};const who=await Claude.status(this.on.accounts.home('claude'));if(who.ready)this.on.accounts.note('claude',who);return who}
      case 'clip':return readFileSync(join(ui,'start.wav')).toString('base64')
      case 'compileDrawing':
        if(!data.request)throw new Problem('Enter a drawing request.')
        return Engine.drawing(data.request)
      case 'saveSVG':{
        if(!str(data.svg).startsWith('<svg ')||Buffer.byteLength(data.svg)>=2_000_000)throw new Problem('Invalid SVG frame.')
        const {filePath}=await dialog.showSaveDialog(this.window(),{defaultPath:'Sketchling.svg',filters:[{name:'SVG',extensions:['svg']}]})
        if(!filePath)return false
        writeFileSync(filePath,data.svg);return true
      }
      case 'read':{
        if(!data.offset){this.jobs.get('read')?.cancel();this.jobs.set('read',new Reader())}
        const reader=this.jobs.get('read'),current=()=>this.jobs.get('read')===reader
        if(!(reader instanceof Reader))throw new Problem('Cancelled.')
        try{
          const value=await reader.accept(data)
          if(!current())throw new Problem('Cancelled.')
          if(data.more!==true)this.jobs.delete('read')
          return value
        }catch(e){if(!current())throw new Problem('Cancelled.');this.jobs.delete('read');throw e}
      }
      case 'save':this.on.library.save(data);return true
      case 'load':return this.on.library.load(str(data.id))
      case 'delete':this.on.library.delete(str(data.id));return true
      case 'list':return this.on.library.list()
      case 'saveAudio':
        if(!data.file||!data.data)throw new Problem('Could not keep the recording.')
        this.on.library.saveAudio(data.file,data.data);return true
      case 'loadAudio':return this.on.library.loadAudio(str(data.file))
      case 'ready':{const ready=this.onReady;this.onReady=null;ready?.();return true}
      default:throw new Problem('Unknown action.')
    }
  }
  window(){return require('electron').BrowserWindow.fromWebContents(this.page)}
  // Answers the page: a value, or words about what went wrong.
  async answer(message){
    const data=message?.data&&typeof message.data==='object'?message.data:{}
    try{return {value:await this.ask(message?.action,data)??null}}
    catch(e){
      if(!(e instanceof Problem))console.error('Sketchling:',message?.action,e)
      return {error:e?.message||String(e)}
    }
  }
}
module.exports={Bridge,Services}
