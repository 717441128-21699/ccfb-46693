/**
 * preload:在 contextIsolation 下安全暴露 window.api。
 * 所有数据操作经 IPC 到主进程的 JsonStore;渲染进程不直接接触 Node。
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { Api, WindowKind } from '../shared/api';
import type { Material, Formula, AppSettings, WeighSheet } from '../core/types';

const api: Api = {
  getDb: () => ipcRenderer.invoke('db:get'),

  saveMaterial: (material: Material) => ipcRenderer.invoke('material:save', material),
  deleteMaterial: (id: string) => ipcRenderer.invoke('material:delete', id),

  saveFormula: (formula: Formula) => ipcRenderer.invoke('formula:save', formula),
  deleteFormula: (id: string) => ipcRenderer.invoke('formula:delete', id),
  duplicateFormula: (id: string) => ipcRenderer.invoke('formula:duplicate', id),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  restoreSeed: () => ipcRenderer.invoke('db:restore-seed'),

  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  exportBackup: () => ipcRenderer.invoke('data:export-backup'),
  importBackup: () => ipcRenderer.invoke('data:import-backup'),

  openWindow: (kind: WindowKind, formulaId?: string) =>
    ipcRenderer.invoke('window:open', kind, formulaId),

  openPrintSheet: (sheet: WeighSheet) => ipcRenderer.invoke('print:open-sheet', sheet),
  getPrintSheet: () => ipcRenderer.invoke('print:get-sheet'),
  printSheet: () => ipcRenderer.invoke('print:do-print'),
  exportSheetPdf: () => ipcRenderer.invoke('print:export-pdf'),

  onDbChanged: (cb: (kind: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, kind: string) => cb(kind);
    ipcRenderer.on('db-changed', handler);
    return () => ipcRenderer.removeListener('db-changed', handler);
  },
  onNavigate: (cb: (payload: { kind: WindowKind; formulaId?: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { kind: WindowKind; formulaId?: string }) => cb(payload);
    ipcRenderer.on('navigate', handler);
    return () => ipcRenderer.removeListener('navigate', handler);
  },
  onAppAction: (cb: (action: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, action: string) => cb(action);
    ipcRenderer.on('app-action', handler);
    return () => ipcRenderer.removeListener('app-action', handler);
  },
  onPrintSheet: (cb: (sheet: WeighSheet) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, sheet: WeighSheet) => cb(sheet);
    ipcRenderer.on('print-sheet', handler);
    return () => ipcRenderer.removeListener('print-sheet', handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
