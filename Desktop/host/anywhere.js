// Inky in every app: highlighted words and parts of the screen are explained in
// a small panel, without leaving the app that is being read.
const {spawn,execFile}=require('node:child_process')
const {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {homedir}=require('node:os')
const {app,BaseWindow,BrowserWindow,Menu,Tray,clipboard,desktopCapturer,globalShortcut,nativeImage,screen,shell,systemPreferences}=require('electron')
const {Problem}=require('./problem.js')
const {Reader,helper,hasHelper}=require('./documents.js')
const mac=process.platform==='darwin',windows=process.platform==='win32'
// Ctrl+Alt types letters such as € on many Windows keyboards. preload.js names these keys.
const keys=mac?['Control+Alt+E','Control+Alt+S']:windows?['Super+Alt+E','Super+Alt+S']:['Control+Alt+E','Control+Alt+S']
const keyNames=mac?['⌃⌥E','⌃⌥S']:windows?['Win+Alt+E','Win+Alt+S']:['Ctrl+Alt+E','Ctrl+Alt+S']
const highlightFirst=`Highlight some text first, then press ${keyNames[0]}. For a picture, press ${keyNames[1]} and draw a box around it.`

// What only the system can tell comes from a small program of ours that stays open:
// mac/Helper.swift or windows/src/main.rs. An answer can come in more than one piece.
const windowsHelper=app.isPackaged?join(process.resourcesPath,'sketchling-windows.exe'):join(__dirname,'../app/sketchling-windows.exe')
class Helper{
  constructor(program,args=[]){this.program=program;this.args=args;this.waiting=new Map();this.serial=0}
  start(){
    if(this.process)return
    const child=this.process=spawn(this.program,this.args,{stdio:['pipe','pipe','ignore'],windowsHide:true})
    let rest=Buffer.alloc(0)
    child.stdout.on('data',piece=>{
      rest=Buffer.concat([rest,piece])
      for(let at;(at=rest.indexOf(10))>=0;rest=rest.subarray(at+1)){
        let reply;try{reply=JSON.parse(rest.subarray(0,at).toString('utf8'))}catch{continue}
        this.waiting.get(reply.id)?.(reply)
      }
    })
    const gone=()=>{if(this.process!==child)return;this.process=null;for(const hear of [...this.waiting.values()])hear({problem:'Inky could not read that. Try again.'})}
    child.on('error',gone);child.on('close',gone);child.stdin.on('error',()=>{})
  }
  stop(){this.process?.stdin.end()}
  // Every answer goes to `hear` until it says it has enough.
  ask(what,hear){
    this.start()
    const id=++this.serial
    this.waiting.set(id,reply=>{if(hear(reply)!==false)this.waiting.delete(id)})
    this.process.stdin.write(JSON.stringify({...what,id})+'\n')
  }
  once(what){return new Promise(done=>this.ask(what,done))}
}

const found=(name,text,extra={})=>{
  const words=text.trim()
  return {name,pages:[words],highlight:{text:words,from:'selection',app:'',page:0,start:0,length:words.length,...extra}}
}
const pictureOf=image=>{
  const {width,height}=image.getSize(),by=Math.min(1,1600/Math.max(width,height))
  return 'data:image/jpeg;base64,'+(by<1?image.resize({width:Math.round(width*by),height:Math.round(height*by),quality:'best'}):image).toJPEG(88).toString('base64')
}
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y))

class Anywhere{
  // `app` opens windows: makePage(panel), adopt(page, from) and show().
  constructor(host,{testing=false}={}){
    this.host=host;this.testing=testing;this.side=null;this.waiting=null;this.sheets=null
    this.helper=hasHelper()?new Helper(helper,['serve']):null
    this.windows=windows&&existsSync(windowsHelper)?new Helper(windowsHelper):null
  }
  start(){
    const taken=[()=>this.explainFront(),()=>this.snipScreen()].map((act,i)=>{try{return globalShortcut.register(keys[i],()=>act())}catch{return false}})
    // The first question about a snip should not wait for the helper.
    this.helper?.start();this.windows?.start()
    const icon=nativeImage.createFromPath(join(__dirname,'../mac/tray.png'))
    try{
      this.tray=new Tray(mac?icon:nativeImage.createFromPath(join(__dirname,'../app/icon.png')).resize({width:windows?16:22,height:windows?16:22,quality:'best'}))
      if(mac)icon.setTemplateImage(true)
      this.tray.setToolTip('Sketchling')
    }catch{return}
    const menu=()=>Menu.buildFromTemplate([
      {label:'Explain Highlighted Text',click:()=>this.explainFront(),...(taken[0]?{accelerator:keys[0],registerAccelerator:false}:{})},
      {label:'Snip and Explain',click:()=>this.snipScreen(),...(taken[1]?{accelerator:keys[1],registerAccelerator:false}:{})},
      {type:'separator'},{label:'Open Sketchling',click:()=>this.host.show()},
      {label:'Open at Login',type:'checkbox',checked:opensAtLogin(),click:()=>{setAtLogin(!opensAtLogin());this.tray.setContextMenu(menu())}},
      {type:'separator'},{label:'Quit Sketchling',click:()=>app.quit()}])
    this.tray.setContextMenu(menu())
    if(windows)this.tray.on('click',()=>this.host.show())
  }
  // Whether Inky can still be reached when every window is closed.
  async stays(){
    if(mac||windows)return !!this.tray
    return !!this.tray&&new Promise(done=>execFile('gdbus',['call','--session','--dest','org.freedesktop.DBus','--object-path','/org/freedesktop/DBus','--method','org.freedesktop.DBus.NameHasOwner','org.kde.StatusNotifierWatcher'],{timeout:1500},(e,out)=>done(!e&&String(out).includes('true'))))
  }
  busy(){return !!(this.side||this.waiting||this.sheets)}
  stop(){globalShortcut.unregisterAll();this.close();this.endSnip(null);this.helper?.stop();this.windows?.stop();this.tray?.destroy();this.tray=null}

  async explainFront(pid){
    const own=()=>{throw new Problem('This shortcut reads other apps. Here, use the box under the lesson.')}
    if(this.helper){
      const front=pid?{pid,name:''}:await this.helper.once({do:'front'})
      if(front.own)return this.open('',null,.35,async()=>own())
      if(!systemPreferences.isTrustedAccessibilityClient(false))return this.ask('reading')
      let near
      return this.open(front.name||'',()=>near,.35,()=>new Promise((done,fail)=>this.helper.ask({do:'highlight',pid:front.pid},({document,problem})=>{
        if(problem)return fail(new Problem(problem))
        near=document.near&&box(document.near);delete document.near
        done(document)
      })))
    }
    if(BaseWindow.getFocusedWindow())return this.open('',null,.35,async()=>own())
    const read=async()=>{
      if(!windows)return {text:await clipboard.selection.readText()}
      return this.windows?this.windows.once({do:'highlight'}):{problem:'Inky cannot read other apps on this computer.'}
    }
    // Wayland tells what is highlighted only to the window that has the keyboard.
    const wayland=process.platform==='linux'&&process.env.XDG_SESSION_TYPE==='wayland'
    this.open('',null,wayland?0:.35,async()=>{
      if(wayland)await new Promise(go=>setTimeout(go,300))
      const {name,text,problem}=await read()
      if(problem)throw new Problem(problem)
      if(!text?.trim())throw new Problem(highlightFirst)
      return found(name||'Highlighted text',text)
    },{keyboard:wayland})
  }

  // The part of the screen. The shortcut again puts the sheet away.
  async snipScreen(){
    if(this.sheets)return this.endSnip(null)
    if(this.helper&&systemPreferences.getMediaAccessStatus('screen')!=='granted')return this.ask('seeing')
    // An open panel would be in the way, and comes back after Esc.
    this.side?.window.hide()
    const sheets=this.sheets={windows:[],shots:new Map(),list:[],snip:null}
    try{
      const displays=screen.getAllDisplays()
      if(!this.helper){
        // Windows and Linux show the picture that was taken, so nothing moves under the box.
        const size={width:0,height:0}
        for(const {bounds,scaleFactor} of displays){size.width=Math.max(size.width,Math.round(bounds.width*scaleFactor));size.height=Math.max(size.height,Math.round(bounds.height*scaleFactor))}
        // Windows counts in dots of the screen.
        if(this.windows)for(const {name,...place} of (await this.windows.once({do:'windows'})).windows||[]){
          const box=screen.screenToDipRect(null,place)
          if(box.width>60&&box.height>40)sheets.list.push({name,...box})
        }
        const shots=await desktopCapturer.getSources({types:['screen'],thumbnailSize:size})
        displays.forEach((d,i)=>{const shot=shots.find(s=>s.display_id===String(d.id))||shots[i];if(shot&&!shot.thumbnail.isEmpty())sheets.shots.set(d.id,shot.thumbnail)})
        if(!sheets.shots.size)throw new Problem('Inky could not see the screen.')
      }
      if(this.sheets!==sheets)return
      const mouse=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id
      for(const display of displays)if(this.helper||sheets.shots.has(display.id))this.sheet(sheets,display,display.id===mouse)
    }catch(e){
      if(this.sheets===sheets)this.endSnip(null)
      this.open('',null,0,async()=>{throw e instanceof Problem?e:new Problem('Inky could not see the screen.')})
    }
  }
  sheet(sheets,display,first){
    const shot=sheets.shots.get(display.id)
    const window=new BrowserWindow({...display.bounds,show:false,frame:false,resizable:false,movable:false,skipTaskbar:true,hasShadow:false,enableLargerThanScreen:true,fullscreenable:mac?false:true,
      title:'Sketchling',alwaysOnTop:true,roundedCorners:false,...(mac?{type:'panel',transparent:true}:{backgroundColor:'#12142f'}),
      webPreferences:{preload:join(__dirname,'../snip/preload.js'),sandbox:true,contextIsolation:true}})
    window.setAlwaysOnTop(true,'screen-saver')
    if(mac)window.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true,skipTransformProcessType:true})
    if(this.testing)window.setOpacity(0)
    sheets.windows.push({window,display})
    window.webContents.on('ipc-message',(_,channel,message)=>{
      if(channel!=='snip'||this.sheets!==sheets)return
      if(message.ready){
        window.webContents.send('snip',{click:mac||sheets.list.length?'a whole window':'the whole screen',picture:shot&&'data:image/jpeg;base64,'+shot.toJPEG(92).toString('base64')})
        if(!shot)this.raise(window,display,first)
      }
      // The picture is on the sheet, so the change does not show.
      if(message.painted)this.raise(window,display,first)
      if(message.began){for(const other of sheets.windows)if(other.window!==window)other.window.webContents.send('snip',{clear:true})}
      if(message.drawn)this.pick(sheets,display,message.drawn,part=>{
        if(this.sheets!==sheets)return
        if(!part)return this.endSnip(null)
        if(!window.isDestroyed())window.webContents.send('snip',{ask:{x:part.x-display.bounds.x,y:part.y-display.bounds.y,width:part.width,height:part.height}})
      })
      if('finish' in message)this.endSnip(message.finish)
    })
    window.loadURL('app://sketchling/snip/snip.html')
  }
  raise(window,display,first){
    if(first&&!this.testing)window.show();else window.showInactive()
    if(!mac)window.setBounds(display.bounds)
  }
  // Takes and reads the picture as soon as the box is drawn. `tell` gets the part.
  pick(sheets,display,[x,y,width,height],tell){
    const drawn={x:x+display.bounds.x,y:y+display.bounds.y,width,height}
    const snip=sheets.snip={name:'',box:drawn};let done,fail
    snip.found=new Promise((a,b)=>{done=a;fail=b});snip.found.catch(()=>{})
    if(this.helper){
      const own=sheets.windows.map(({window})=>Number(window.getMediaSourceId().split(':')[1]))
      return this.helper.ask({do:'snip',box:[drawn.x,drawn.y,width,height],own},reply=>{
        if(reply.none)return tell(null)
        if(reply.part){snip.name=reply.name;snip.box=box(reply.part);tell(snip.box);return false}
        if(reply.document)done(reply.document);else{fail(new Problem(reply.problem));if(!snip.name)tell(snip.box)}
      })
    }
    const at={x:drawn.x+width/2,y:drawn.y+height/2},window=sheets.list.find(w=>at.x>=w.x&&at.x<w.x+w.width&&at.y>=w.y&&at.y<w.y+w.height)
    const wide=Math.max(48,width),tall=Math.max(24,height)
    const wanted=width&&height?{x:at.x-wide/2,y:at.y-tall/2,width:wide,height:tall}:window||display.bounds,d=display.bounds
    // Only what is on this screen is in its picture.
    const part={x:Math.max(wanted.x,d.x),y:Math.max(wanted.y,d.y)};part.width=Math.min(wanted.x+wanted.width,d.x+d.width)-part.x;part.height=Math.min(wanted.y+wanted.height,d.y+d.height)-part.y
    snip.box=part;snip.name=window?.name||'';tell(part)
    const shot=sheets.shots.get(display.id),size=shot.getSize(),by=[size.width/d.width,size.height/d.height]
    const picture=shot.crop({x:Math.round((part.x-d.x)*by[0]),y:Math.round((part.y-d.y)*by[1]),width:Math.max(1,Math.round(part.width*by[0])),height:Math.max(1,Math.round(part.height*by[1]))})
    const {width:w,height:h}=picture.getSize(),zoom=w<1100?Math.min(3,1800/w):1
    new Reader().look('image',(zoom>1?picture.resize({width:Math.round(w*zoom),height:Math.round(h*zoom),quality:'best'}):picture).toPNG()).then(({pages})=>{
      done({...found(snip.name||'Screen snip',pages[0]||'',{snip:true}),image:pictureOf(picture)})
    }).catch(()=>done({...found(snip.name||'Screen snip','',{snip:true}),image:pictureOf(picture)}))
  }
  // With a question, an empty one for a plain explanation, or null after Esc.
  endSnip(question){
    const sheets=this.sheets
    if(!sheets)return
    const {snip}=sheets
    this.sheets=null
    if(question!==null&&snip)this.open(snip.name,()=>snip.box,0,async()=>{const document=await snip.found;return question?{...document,question}:document})
    else this.side?.window.showInactive()
    for(const {window} of sheets.windows)if(!window.isDestroyed())window.destroy()
  }

  // Shows the note about a macOS permission until it is given.
  ask(permission){
    const surface=this.open('',null,.35,async()=>({permission}))
    const timer=setInterval(()=>{
      if(this.waiting!==surface&&this.side?.surface!==surface)return clearInterval(timer)
      const allowed=permission==='seeing'?systemPreferences.getMediaAccessStatus('screen')==='granted':systemPreferences.isTrustedAccessibilityClient(false)
      if(allowed){clearInterval(timer);surface.bridge.emit({panel:{allowed:permission}})}
    },1000)
  }
  allow(permission){
    this.helper?.once({do:'allow',what:permission})
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_'+(permission==='seeing'?'ScreenCapture':'Accessibility'))
  }

  // The panel with what `read` finds. Reading usually takes a moment too short
  // to notice. After `delay` seconds the panel says what is going on.
  open(name,near,delay,read,{keyboard=false}={}){
    this.close()
    const surface=this.waiting=this.host.makePage(true)
    let result,ready=false
    const deliver=()=>{
      if(!ready||this.side?.surface!==surface)return
      surface.bridge.emit({panel:!result?{reading:name}:result.problem?{problem:result.problem}:{document:result.document}})
    }
    surface.bridge.panel=(what,data)=>{
      if(this.side?.surface!==surface)return
      if(what==='height')this.fit(Number(data.height)||0)
      if(what==='drag')this.drag()
      if(what==='drop')this.drop()
      if(what==='close')this.close()
      if(what==='expand')this.expand()
      if(what==='allow')this.allow(data.what)
    }
    surface.bridge.onReady=()=>{ready=true;deliver()}
    const show=()=>{
      if(this.waiting!==surface)return
      this.waiting=null
      const window=this.panelWindow(surface,near?.())
      this.side={window,surface}
      if(keyboard)window.show();else window.showInactive()
      deliver()
    }
    read().then(document=>{result={document}},e=>{if(!(e instanceof Problem))console.error(e);result={problem:e instanceof Problem?e.message:'Inky could not read that. Try again.'}}).then(()=>{show();deliver()})
    setTimeout(show,delay*1000)
    return surface
  }
  panelWindow(surface,mark){
    const place=beside(mark)
    const window=new BaseWindow({...place,show:false,frame:false,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,skipTaskbar:true,alwaysOnTop:true,acceptFirstMouse:true,
      title:'Inky',backgroundColor:'#fffef8',hasShadow:true,...(mac?{type:'panel'}:{})})
    window.setAlwaysOnTop(true,'floating')
    if(mac)window.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true,skipTransformProcessType:true})
    if(this.testing)window.setOpacity(0)
    window.contentView.addChildView(surface.view)
    surface.view.setBounds({x:0,y:0,width:place.width,height:place.height});surface.view.setVisible(true)
    window.on('closed',()=>{if(this.side?.window===window)this.close()})
    return window
  }
  // Grows downwards with the explanation, and moves up only at the screen edge.
  fit(height){
    const {window,surface}=this.side,now=window.getBounds(),room=screen.getDisplayMatching(now).workArea
    const tall=Math.min(Math.max(Math.ceil(height),90),room.height-16)
    if(Math.abs(tall-now.height)<1)return
    // A window that cannot be resized by hand cannot be resized at all on some Linux desktops.
    if(!mac&&!windows)window.setResizable(true)
    window.setBounds({...now,height:tall,y:Math.max(room.y+8,Math.min(now.y,room.y+room.height-8-tall))})
    if(!mac&&!windows)window.setResizable(false)
    surface.view.setBounds({x:0,y:0,width:now.width,height:tall})
  }
  drag(){
    const {window}=this.side,mouse=screen.getCursorScreenPoint(),{x,y,width,height}=window.getBounds()
    clearInterval(this.dragging)
    this.dragging=setInterval(()=>{
      if(window.isDestroyed())return clearInterval(this.dragging)
      const now=screen.getCursorScreenPoint()
      window.setBounds({x:x+now.x-mouse.x,y:y+now.y-mouse.y,width,height})
    },12)
  }
  drop(){clearInterval(this.dragging)}
  close(){
    this.drop()
    const old=this.waiting||this.side?.surface,window=this.side?.window
    this.waiting=null;this.side=null
    window?.destroy();old?.close()
  }
  // The panel's own page moves into a window, so a lesson that is still being
  // drawn or spoken carries on.
  expand(){
    this.drop()
    const {window,surface}=this.side
    this.side=null;surface.bridge.panel=null
    this.host.adopt(surface,window.getBounds())
    window.destroy()
  }
}
const box=([x,y,width,height])=>({x,y,width,height})
// Beside the highlight when there is room, otherwise under or over it.
function beside(mark){
  const mouse=screen.getCursorScreenPoint(),whole=n=>Math.round(n)
  if(!mark||!screen.getAllDisplays().some(d=>overlap(d.bounds,mark)>0))mark={x:mouse.x-8,y:mouse.y-8,width:16,height:16}
  mark={x:whole(mark.x),y:whole(mark.y),width:Math.max(1,whole(mark.width)),height:Math.max(1,whole(mark.height))}
  const area=screen.getDisplayMatching(mark).workArea,room={left:area.x+12,top:area.y+12,right:area.x+area.width-12,bottom:area.y+area.height-12}
  const width=380,gap=14,tall=Math.min(560,room.bottom-room.top)
  let x=mark.x+mark.width+gap,y=mark.y-40
  if(x+width>room.right)x=mark.x-gap-width
  if(x<room.left){
    x=Math.min(Math.max(mark.x+mark.width/2-width/2,room.left),room.right-width)
    if(mark.y+mark.height+gap+tall<=room.bottom)y=mark.y+mark.height+gap
    else if(mark.y-gap-tall>=room.top)y=mark.y-gap-tall
    else x=room.right-width
  }
  return {x:whole(x),y:whole(Math.max(Math.min(y,room.bottom-tall),room.top)),width,height:150}
}

// Linux has no setting of its own for this, only a folder.
const entry=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'autostart','sketchling.desktop')
const opensAtLogin=()=>process.platform==='linux'?existsSync(entry):app.getLoginItemSettings(windows?{args:['--hidden']}:{}).openAtLogin
function setAtLogin(on){
  if(process.platform!=='linux')return app.setLoginItemSettings({openAtLogin:on,...(windows?{args:['--hidden']}:{})})
  if(!on)return rmSync(entry,{force:true})
  mkdirSync(join(entry,'..'),{recursive:true})
  writeFileSync(entry,`[Desktop Entry]\nType=Application\nName=Sketchling\nExec="${process.env.APPIMAGE||process.execPath}" --hidden\nTerminal=false\n`)
}
module.exports={Anywhere,beside}
