// Sketchling for macOS, Windows and Linux: its windows, menus and files.
const {app,BaseWindow,BrowserWindow,Menu,WebContentsView,dialog,ipcMain,nativeTheme,protocol,screen,session,systemPreferences}=require('electron')
const {mkdtempSync,readFileSync,rmSync,writeFileSync}=require('node:fs')
const {extname,join,normalize,sep}=require('node:path')
const {tmpdir}=require('node:os')
const {Store}=require('./host/store.js'),{Bridge,Services}=require('./bridge.js')
const {Anywhere}=require('./host/anywhere.js')
const mac=process.platform==='darwin'
const testing=process.argv.includes('--test-window')
const files=join(__dirname,'app')

app.setName(app.isPackaged?'Sketchling':'Sketchling Preview')
// Lessons stay where the Mac app kept them. What the browser part writes goes to a folder of its own.
const home=testing?mkdtempSync(join(tmpdir(),'sketchling-test-')):process.env.SKETCHLING_HOME||join(app.getPath('appData'),app.getName())
app.setPath('userData',home)
app.setPath('sessionData',join(home,'Browser'))
if(process.platform==='linux')app.commandLine.appendSwitch('enable-speech-dispatcher')
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required')
if(!testing&&!app.requestSingleInstanceLock())app.exit(0)
process.on('uncaughtException',e=>{console.error('Sketchling:',e);if(testing)app.exit(1)})

protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}])
const kinds={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.wasm':'application/wasm','.wav':'audio/wav'}
// The app's own files and nothing else on this computer.
async function serve(request){
  const {hostname,pathname}=new URL(request.url)
  const path=decodeURIComponent(pathname),root=join(files,/^\/(reader|snip)\//.test(path)?'':'ui'),file=normalize(join(root,path))
  if(hostname!=='sketchling'||!file.startsWith(root+sep))return new Response(null,{status:404})
  try{return new Response(readFileSync(file),{headers:{'Content-Type':kinds[extname(file)]||'application/octet-stream'}})}
  catch{return new Response(null,{status:404})}
}
const start='app://sketchling/index.html'

let services,anywhere
// Every copy of the page with its bridge, in a window or in the small panel.
const pages=new Set()
const surfaceOf=contents=>[...pages].find(s=>s.page===contents)
const windows=()=>[...pages].filter(s=>s.window&&!s.window.isDestroyed())

// The first page is the sign-in. Tests start in the app unless they ask for it.
const starts=()=>!services.accounts.list.length&&(!testing||!!process.env.SKETCHLING_TEST_START)
const rights=panel=>({preload:join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false,
  backgroundThrottling:false, // A background window must not pause a voice call or a lesson.
  additionalArguments:[...(panel?['--inky-panel']:starts()?['--sign-in']:[]),...(services.hasQwen||!app.isPackaged||testing?[]:['--without-qwen'])]})
function frame(bounds){
  const area=screen.getPrimaryDisplay().workArea
  return {
    width:Math.min(1240,area.width-50),height:Math.min(825,area.height-48),...bounds,minWidth:820,minHeight:565,show:false,
    title:'Sketchling',backgroundColor:'#fffef8',icon:mac?undefined:join(files,'icon.png'),
    ...(mac?{titleBarStyle:'hidden',trafficLightPosition:{x:18,y:23}}:{frame:false})
  }
}
function surface(page,rest){
  const it={page,bridge:new Bridge(services,page),...rest}
  it.close=()=>{pages.delete(it);it.bridge.panel=null;it.bridge.onReady=null;it.bridge.stop();if(it.view&&!page.isDestroyed())page.close()}
  pages.add(it)
  page.setWindowOpenHandler(()=>({action:'deny'}))
  page.on('will-navigate',e=>e.preventDefault())
  if(testing||!app.isPackaged)page.on('console-message',({level,message})=>{if(level==='error')console.error('page:',message)})
  if(testing)page.setAudioMuted(true)
  page.loadURL(start)
  return it
}
// Inky stays in the menu bar or tray, ready for a highlight. Some Linux desktops
// have no tray. There the app ends with its last window.
let leaving=false
const leave=()=>{if(leaving&&!windows().length&&!anywhere.busy())app.quit()}
function closed(it){
  it.close()
  if(windows().length||testing)return
  if(mac)app.dock.hide()
  anywhere.stays().then(stays=>{leaving=!stays;leave()})
}
function makeWindow({bounds}={}){
  const window=new BrowserWindow({...frame(bounds),...(starts()?{backgroundColor:nativeTheme.shouldUseDarkColors?'#1b1b1d':'#ffffff'}:{}),webPreferences:rights(false)}),it=surface(window.webContents,{window})
  window.on('closed',()=>closed(it))
  return it
}
// A page that can move from the panel into a window.
function makePage(){
  const view=new WebContentsView({webPreferences:rights(true)})
  view.setBackgroundColor('#fffef8')
  return surface(view.webContents,{view})
}
// Turns the small panel into a window. Windows with a lesson stay open; one that
// only shows the start page makes room.
function adopt(it,from){
  const others=windows(),goal=lastBounds()||frame()
  const window=it.window=new BaseWindow({...frame(goal)})
  if(goal.x===undefined)window.center()
  const end=window.getBounds(),calm=!mac||systemPreferences.getAnimationSettings().prefersReducedMotion
  const fill=()=>{if(!window.isDestroyed()){const [width,height]=window.getContentSize();it.view.setBounds({x:0,y:0,width,height})}}
  if(!calm){window.setMinimumSize(1,1);window.setBounds(from)}
  window.contentView.addChildView(it.view);fill()
  window.on('resize',fill)
  window.on('closed',()=>closed(it))
  if(testing)window.setOpacity(0)
  front(window)
  if(!calm){window.setBounds(end,true);window.setMinimumSize(820,565)}
  fill();it.page.focus()
  if(!others.length)remember(window)
  for(const other of others)other.page.executeJavaScript('untouched()').then(empty=>{if(empty&&!other.window.isDestroyed())other.window.close()}).catch(()=>{})
}
function front(window){
  leaving=false
  if(testing)return window.showInactive()
  if(mac)app.dock.show()
  window.show();app.focus({steal:true});window.focus()
}
// Where the window was, unless that screen is gone.
function lastBounds(){
  const saved=services.store.get('window')
  if(!saved)return
  const {workArea:a}=screen.getDisplayMatching(saved)
  const seen=Math.min(saved.x+saved.width,a.x+a.width)-Math.max(saved.x,a.x)>200&&saved.y>=a.y-5&&saved.y<a.y+a.height-100
  return seen?saved:undefined
}
function remember(window){
  const keep=()=>{if(!window.isFullScreen()&&!window.isMinimized()&&!window.isMaximized())services.store.set('window',window.getBounds())}
  let later;for(const change of ['resize','move'])window.on(change,()=>{clearTimeout(later);later=setTimeout(()=>{if(!window.isDestroyed())keep()},400)})
  window.on('close',()=>clearTimeout(later))
}
// Brings the app forward, with a new window when none is open.
function show(){
  const all=windows(),last=all.find(s=>s.window.isFocused())||all.at(-1)
  if(last){if(last.window.isMinimized())last.window.restore();front(last.window);return last}
  const it=makeWindow({bounds:lastBounds()})
  it.window.once('ready-to-show',()=>front(it.window))
  remember(it.window)
  return it
}
function command(name){
  const isNew=!windows().length,{bridge}=show()
  if(isNew)bridge.onReady=()=>bridge.emit({command:name});else bridge.emit({command:name})
}
function menus(){
  const file=[{label:'New Document…',accelerator:'CmdOrCtrl+N',click:()=>command('new')},{label:'Open…',accelerator:'CmdOrCtrl+O',click:()=>command('open')},
    {label:'Library',accelerator:'CmdOrCtrl+L',click:()=>command('library')},{type:'separator'},{role:'close'},...(mac?[]:[{role:'quit'}])]
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac?[{label:'Sketchling',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{type:'separator'},{role:'quit'}]}]:[]),
    {label:'File',submenu:file},{role:'editMenu'},
    {label:'View',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'},...(app.isPackaged?[]:[{role:'reload'},{role:'toggleDevTools'}])]},
    ...(mac?[{role:'windowMenu'}]:[])
  ]))
}

ipcMain.handle('sketchling',(event,message)=>{
  const bridge=surfaceOf(event.sender)?.bridge
  if(!bridge||event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==start)return {error:'Untrusted request.'}
  return bridge.answer(message)
})
ipcMain.on('window',(event,what)=>{
  const window=surfaceOf(event.sender)?.window
  if(!window)return
  if(what==='close')window.close()
  if(what==='minimize')window.minimize()
  if(what==='zoom')window.isMaximized()?window.unmaximize():window.maximize()
})

// Runs Tests/<name>.js in a hidden window and prints what it returns, see test.mjs.
async function runTest(){
  const file=process.env.SKETCHLING_TEST_JS,seconds=Number(process.env.SKETCHLING_TEST_SECONDS)||210
  const run=({page,bridge},end)=>async()=>{
    try{
      const result=await page.executeJavaScript(`(async()=>{${readFileSync(file,'utf8')}\n})()`,true)
      console.log(typeof result==='string'?result:JSON.stringify(result))
      try{writeFileSync(file+'.png',(await page.capturePage(undefined,{stayHidden:true})).toPNG())}catch(e){console.error('No picture:',e.message)}
      end(0)
    }catch(e){console.log(e?.stack||String(e));end(1)}
  }
  setTimeout(()=>{console.log('Window test timed out.');end(1)},seconds*1000)
  const end=code=>{anywhere?.stop();for(const {bridge} of pages)bridge.stop();app.exit(code)}
  const {SKETCHLING_TEST_READ:pid,SKETCHLING_TEST_DRAG:part,SKETCHLING_TEST_FOUND:found}=process.env
  if(pid||part||found){
    // The panel, with what it reads: a highlight in another app, a snip, or a file with the answer.
    anywhere=new Anywhere({makePage,adopt,show},{testing:true})
    const opened=anywhere.open.bind(anywhere)
    anywhere.open=(...input)=>{const it=opened(...input),ready=it.bridge.onReady;it.bridge.onReady=()=>{ready();run(it,end)()};return it}
    if(found)return anywhere.open('',null,.35,async()=>JSON.parse(readFileSync(found,'utf8')))
    if(!part)return anywhere.explainFront(Number(pid))
    await anywhere.snipScreen()
    const [x,y,width,height]=part.split(',').map(Number),sheet=anywhere.sheets.windows[0].window
    await new Promise(go=>setTimeout(go,1200))
    const mouse=(type,x,y)=>sheet.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1,...(type==='mouseMove'?{modifiers:['leftButtonDown']}:{})})
    mouse('mouseDown',x,y);mouse('mouseMove',x+width/2,y+height/2);mouse('mouseMove',x+width,y+height);mouse('mouseUp',x+width,y+height)
    await new Promise(go=>setTimeout(go,700))
    const question=process.env.SKETCHLING_TEST_QUESTION||''
    if(process.env.SKETCHLING_TEST_SHEET)writeFileSync(process.env.SKETCHLING_TEST_SHEET,(await sheet.webContents.capturePage()).toPNG())
    return sheet.webContents.executeJavaScript(`document.getElementById('words').value=${JSON.stringify(question)};document.getElementById('ask').requestSubmit()`).catch(()=>{})
  }
  const it=makeWindow({bounds:{width:1240,height:825}})
  if(process.env.SKETCHLING_TEST_VISIBLE)it.window.showInactive()
  it.bridge.onReady=run(it,end)
}

app.whenReady().then(()=>{
  protocol.handle('app',serve)
  // Only the microphone, for a voice call that the reader starts.
  const allowed=(page,permission,details)=>permission==='media'&&!!surfaceOf(page)&&!(details.mediaTypes||[details.mediaType]).includes('video')
  session.defaultSession.setPermissionCheckHandler((page,permission,origin,details)=>allowed(page,permission,details))
  session.defaultSession.setPermissionRequestHandler(async(page,permission,answer,details)=>{
    if(!allowed(page,permission,details))return answer(false)
    answer(mac?await systemPreferences.askForMediaAccess('microphone'):true)
  })
  let server;try{server=JSON.parse(readFileSync(join(files,'server.json'),'utf8')).qwen}catch{}
  try{services=new Services(new Store(home,{testing,former:mac&&!process.env.SKETCHLING_HOME?'app.sketchling.mac':null}),{testing,server})}
  catch(e){dialog.showErrorBox('Sketchling could not open its folder',`${home}\n${e.message}`);app.exit(1);return}
  menus()
  if(testing){nativeTheme.themeSource=process.env.SKETCHLING_TEST_THEME||'system';return runTest()}
  anywhere=new Anywhere({makePage,adopt,show})
  anywhere.start()
  if(process.argv.includes('--hidden')||mac&&app.getLoginItemSettings().wasOpenedAtLogin){if(mac)app.dock.hide()}else show()
  app.on('activate',show)
  app.on('second-instance',(_,args)=>{if(!args.includes('--hidden'))show()})
})
app.on('window-all-closed',()=>{if(!testing)leave()})
app.on('before-quit',()=>{for(const {bridge} of pages)bridge.stop()})
app.on('will-quit',()=>anywhere?.stop())
// A hidden test panel would not draw otherwise.
if(testing)app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
if(testing)process.on('exit',()=>{try{rmSync(home,{recursive:true,force:true})}catch{}})
