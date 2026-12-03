import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { DEFAULT_STORE } from '../shared/defaultData';
import { StoreData } from '../shared/types';

function dataFile(): string {
  return path.join(app.getPath('userData'), 'glaze-data.json');
}

function loadStore(): StoreData {
  try {
    const raw = fs.readFileSync(dataFile(), 'utf8');
    const data = JSON.parse(raw);
    return {
      materials: data.materials ?? DEFAULT_STORE.materials,
      recipes: data.recipes ?? DEFAULT_STORE.recipes,
      settings: { ...DEFAULT_STORE.settings, ...(data.settings ?? {}) },
    };
  } catch {
    // 首次运行：用内置原料库和老配方做种子
    return JSON.parse(JSON.stringify(DEFAULT_STORE));
  }
}

function saveStore(data: StoreData): void {
  fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, dataFile());
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    title: '陶艺调釉助手',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  ipcMain.handle('store:load', () => loadStore());
  ipcMain.handle('store:save', (_e, data: StoreData) => {
    saveStore(data);
    return true;
  });
  ipcMain.handle('store:path', () => dataFile());
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
