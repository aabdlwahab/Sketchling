// The one way from the page to the app, see bridge.js.
const {contextBridge,ipcRenderer}=require('electron')
const start=process.argv.includes('--sign-in')
// Before the first picture of the page, so the app does not flash up behind it.
if(start)new MutationObserver((_,watch)=>{const page=document.documentElement;if(page){page.classList.add('starting');watch.disconnect()}}).observe(document,{childList:true})
contextBridge.exposeInMainWorld('sketchlingHost',{
  system:process.platform,
  // The shortcuts of host/anywhere.js, as this system writes them.
  keys:{darwin:['⌃⌥E','⌃⌥S'],win32:['Win+Alt+E','Win+Alt+S']}[process.platform]||['Ctrl+Alt+E','Ctrl+Alt+S'],
  // Qwen 4 is a server of one's own. Packages for other people know none.
  qwen:!process.argv.includes('--without-qwen'),
  // Nobody signed in yet, so the start page comes first.
  start,
  panel:process.argv.includes('--inky-panel'),
  send:message=>ipcRenderer.invoke('sketchling',message),
  window:what=>ipcRenderer.send('window',what),
  listen:work=>ipcRenderer.on('event',(_,event)=>work(event))
})
