const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('workbenchFiles', {
  open: () => ipcRenderer.invoke('load-project'),
  save: (name, data) => ipcRenderer.invoke('save-project', name, data),
})
