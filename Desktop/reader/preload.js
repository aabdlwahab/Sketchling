const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('app',{
  tell:message=>ipcRenderer.send('reader',message),
  onRead:work=>ipcRenderer.on('read',(_,file)=>work(file))
})
