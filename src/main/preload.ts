import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('glazeStore', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (data: unknown) => ipcRenderer.invoke('store:save', data),
  dataPath: () => ipcRenderer.invoke('store:path'),
});
