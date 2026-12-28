const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('sheet',{tell:message=>ipcRenderer.send('snip',message),listen:work=>ipcRenderer.on('snip',(_,message)=>work(message))})
