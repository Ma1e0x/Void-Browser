import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('voidBrowser', {
  call: (name: string, value?: unknown) => ipcRenderer.invoke('void:request', name, value),
  onState: (callback: (state: unknown) => void) => {
    const listener = (_event: unknown, state: unknown) => callback(state);
    ipcRenderer.on('void:state', listener);
    return () => ipcRenderer.removeListener('void:state', listener);
  },
  onUI: (callback: (name: string, value: unknown) => void) => {
    const listener = (_event: unknown, name: string, value: unknown) => callback(name,value);
    ipcRenderer.on('void:ui', listener);
    return () => ipcRenderer.removeListener('void:ui',listener);
  }
});
