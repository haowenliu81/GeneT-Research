import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('hermesCanvasHost', {
  sendAction: (action: unknown) => ipcRenderer.sendToHost('hermes:canvas-action', action)
})
