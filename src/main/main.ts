/**
 * Electron 主进程:
 *  - 三个功能窗口(配方计算 / 原料库 / 试烧记录)+ 一个打印称重单窗口
 *  - 本地 JSON 存储(JsonStore)与 IPC
 *  - 应用菜单、备份导入导出、数据目录、打印 / 导出 PDF
 *  - --smoke 模式:自动建窗、检查渲染层 API 与首屏渲染后退出(供自动化验证)
 */
import { app, BrowserWindow, ipcMain, dialog, Menu, shell, type WebContents } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { JsonStore } from './store';
import { buildWeighSheet, today } from '../core/chemistry';
import type { WindowKind, BackupResult } from '../shared/api';
import type { WeighSheet, DbShape, Material, Formula, AppSettings } from '../core/types';

const isSmoke = process.argv.includes('--smoke');
const store = new JsonStore();
const pageErrors: string[] = [];

// 收集所有窗口(含打印窗口)的页面错误
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (_ev, level, message) => {
    if (level >= 3) pageErrors.push(`[${wc.getURL()}] ${message}`);
  });
  wc.on('render-process-gone', (_ev, details) => pageErrors.push(`[render-gone] ${JSON.stringify(details)}`));
});

let formulaWin: BrowserWindow | null = null;
let materialsWin: BrowserWindow | null = null;
let firingsWin: BrowserWindow | null = null;
let printWin: BrowserWindow | null = null;
let pendingSheet: WeighSheet | null = null;

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');

function commonWebPreferences() {
  return {
    preload: PRELOAD_PATH,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    spellcheck: false,
  };
}

function createFormulaWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: '调釉配方计算 · 泥火陶艺工作站',
    width: 1360,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#f5f1ea',
    autoHideMenuBar: false,
    webPreferences: commonWebPreferences(),
  });
  win.loadFile(path.join(RENDERER_DIR, 'formula.html'));
  win.on('closed', () => { formulaWin = null; });
  return win;
}

function createMaterialsWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: '原料库 · 化学成分管理',
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#f5f1ea',
    webPreferences: commonWebPreferences(),
  });
  win.loadFile(path.join(RENDERER_DIR, 'materials.html'));
  win.on('closed', () => { materialsWin = null; });
  return win;
}

function createFiringsWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: '试烧记录 · 每窑结果归档',
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#f5f1ea',
    webPreferences: commonWebPreferences(),
  });
  win.loadFile(path.join(RENDERER_DIR, 'firings.html'));
  win.on('closed', () => { firingsWin = null; });
  return win;
}

function createPrintWindow(sheet: WeighSheet): BrowserWindow {
  const win = new BrowserWindow({
    title: `配料称重单 · ${sheet.formulaName}`,
    width: 900,
    height: 1050,
    minWidth: 720,
    minHeight: 800,
    backgroundColor: '#ffffff',
    webPreferences: commonWebPreferences(),
  });
  win.loadFile(path.join(RENDERER_DIR, 'print.html'));
  win.on('closed', () => { printWin = null; pendingSheet = null; });
  return win;
}

function focusOrCreate(kind: WindowKind, formulaId?: string): BrowserWindow {
  if (kind === 'materials') {
    if (!materialsWin || materialsWin.isDestroyed()) materialsWin = createMaterialsWindow();
    if (materialsWin.isMinimized()) materialsWin.restore();
    materialsWin.focus();
    materialsWin.webContents.send('navigate', { kind, formulaId });
    return materialsWin;
  }
  if (kind === 'firings') {
    if (!firingsWin || firingsWin.isDestroyed()) firingsWin = createFiringsWindow();
    if (firingsWin.isMinimized()) firingsWin.restore();
    firingsWin.focus();
    firingsWin.webContents.send('navigate', { kind, formulaId });
    return firingsWin;
  }
  if (!formulaWin || formulaWin.isDestroyed()) formulaWin = createFormulaWindow();
  if (formulaWin.isMinimized()) formulaWin.restore();
  formulaWin.focus();
  formulaWin.webContents.send('navigate', { kind, formulaId });
  return formulaWin;
}

function broadcastDbChanged(kind: string) {
  for (const win of [formulaWin, materialsWin, firingsWin]) {
    if (win && !win.isDestroyed()) win.webContents.send('db-changed', kind);
  }
}

function buildMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        {
          label: '新建配方', accelerator: 'Ctrl+N',
          click: () => formulaWin?.webContents.send('app-action', 'new-formula'),
        },
        { type: 'separator' },
        {
          label: '导出数据备份(JSON)…',
          click: () => void handleExportBackup(),
        },
        {
          label: '从备份导入…',
          click: () => void handleImportBackup(),
        },
        {
          label: '打开数据文件夹',
          click: () => void shell.openPath(store.dataDir),
        },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { label: '配方计算窗口', accelerator: 'Ctrl+1', click: () => focusOrCreate('formula') },
        { label: '原料库窗口', accelerator: 'Ctrl+2', click: () => focusOrCreate('materials') },
        { label: '试烧记录窗口', accelerator: 'Ctrl+3', click: () => focusOrCreate('firings') },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '化学计算模型说明',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: '化学计算模型说明',
              message: '塞格尔式 · 范围判定 · 膨胀估算',
              detail:
                '1) 配方按原料重量百分比输入,程序按各原料化学成分换算烧后氧化物摩尔数;\n' +
                '2) K₂O/Na₂O/Li₂O/CaO/MgO/ZnO/BaO/SrO/PbO 等助熔剂摩尔和归一为 1,Al₂O₃、SiO₂ 为相对摩尔数;\n' +
                '3) 铝、硅与铝硅比对照所选烧成温度(低/中/高)下光亮釉或无光釉的常见经验范围,越界给出提示;\n' +
                '4) 热膨胀系数用 Appen 加和法 α≈Σw·k 估算(工程近似,非检测值),与配方所选坯体系数比较,釉比坯大过多时提示开裂风险;\n' +
                '5) 反算与换料配平用非负最小二乘(NNLS)求解原料配比,结果仍需试烧验证;\n' +
                '6) 着色剂按基础釉总重的"外加百分比"单独计算克数。\n\n' +
                '原料成分与老配方为教学/典型值,正式生产请以来料化验和试烧结果为准。',
            });
          },
        },
        {
          label: '关于',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: '关于 调釉工作站',
              message: '陶艺调釉桌面工作站 v1.0',
              detail: 'TypeScript + Electron 构建\n原料库 / 塞格尔配方计算 / 反算配平 / 试烧记录 / 配料称重单打印\n数据保存在本地 JSON 文件。',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function handleExportBackup(): Promise<BackupResult> {
  const db = store.get();
  const defaultName = `调釉工作站备份-${new Date().toISOString().slice(0, 10)}.json`;
  const res = await dialog.showSaveDialog({
    title: '导出数据备份',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  await fs.writeFile(res.filePath, JSON.stringify(db, null, 2), 'utf8');
  return { canceled: false, path: res.filePath };
}

async function handleImportBackup(): Promise<BackupResult> {
  const res = await dialog.showOpenDialog({
    title: '选择备份 JSON 文件',
    properties: ['openFile'],
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  });
  if (res.canceled || res.filePaths.length === 0) return { canceled: true };
  const raw = await fs.readFile(res.filePaths[0], 'utf8');
  const parsed = JSON.parse(raw) as DbShape;
  if (!Array.isArray(parsed.materials) || !Array.isArray(parsed.formulas)) {
    throw new Error('备份文件格式不正确:缺少 materials 或 formulas 数组');
  }
  const db = await store.replaceAll(parsed);
  return { canceled: false, path: res.filePaths[0], db };
}

function registerIpc() {
  ipcMain.handle('db:get', (): DbShape => store.get());

  ipcMain.handle('material:save', (_e, m: Material) => store.saveMaterial(m));
  ipcMain.handle('material:delete', (_e, id: string) => store.deleteMaterial(id));
  ipcMain.handle('formula:save', (_e, f: Formula) => store.saveFormula(f));
  ipcMain.handle('formula:delete', (_e, id: string) => store.deleteFormula(id));
  ipcMain.handle('formula:duplicate', (_e, id: string) => store.duplicateFormula(id));
  ipcMain.handle('settings:save', (_e, s: AppSettings) => store.saveSettings(s));
  ipcMain.handle('db:restore-seed', () => store.restoreSeed());

  ipcMain.handle('app:open-data-folder', async () => {
    await fs.mkdir(store.dataDir, { recursive: true });
    const err = await shell.openPath(store.dataDir);
    return err || store.dataDir;
  });
  ipcMain.handle('data:export-backup', () => handleExportBackup());
  ipcMain.handle('data:import-backup', () => handleImportBackup());

  ipcMain.handle('window:open', (_e, kind: WindowKind, formulaId?: string) => {
    focusOrCreate(kind, formulaId);
  });

  ipcMain.handle('print:open-sheet', (_e, sheet: WeighSheet) => {
    pendingSheet = sheet;
    if (!printWin || printWin.isDestroyed()) printWin = createPrintWindow(sheet);
    else {
      printWin.webContents.send('print-sheet', sheet);
      if (printWin.isMinimized()) printWin.restore();
      printWin.focus();
    }
  });
  ipcMain.handle('print:get-sheet', () => pendingSheet);
  ipcMain.handle('print:do-print', async (e) => {
    const wc: WebContents = e.sender;
    return new Promise<{ ok: boolean }>((resolve) => {
      wc.print({ printBackground: true, pageSize: 'A4' }, (success) => resolve({ ok: !!success }));
    });
  });
  ipcMain.handle('print:export-pdf', async (e) => {
    const sheet = pendingSheet;
    const defaultName = `配料称重单-${sheet?.formulaName ?? 'glaze'}.pdf`.replace(/[\\/:*?"<>|]/g, '_');
    const res = await dialog.showSaveDialog({
      title: '导出称重单 PDF',
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true as const };
    const pdf = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4' });
    await fs.writeFile(res.filePath, pdf);
    return { canceled: false, path: res.filePath };
  });
}

// 单实例
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (formulaWin && !formulaWin.isDestroyed()) {
      if (formulaWin.isMinimized()) formulaWin.restore();
      formulaWin.focus();
    }
  });

  app.whenReady().then(async () => {
    await store.init();
    store.onChange = (kind) => broadcastDbChanged(kind);
    registerIpc();
    buildMenu();
    formulaWin = createFormulaWindow();

    if (isSmoke) {
      runSmoke().then((code) => {
        console.log(`[smoke] 完成,退出码 ${code}`);
        app.exit(code);
      });
    }
    if (process.argv.includes('--shot')) {
      runShot().then((code) => app.exit(code));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) formulaWin = createFormulaWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}

/** 自动化冒烟:打开全部窗口,检查 preload API 与首屏渲染,收集页面错误 */
async function runSmoke(): Promise<number> {
  const errors: string[] = [];
  const attach = (win: BrowserWindow, name: string) => {
    win.webContents.on('console-message', (_ev, level, message) => {
      if (level >= 3) errors.push(`[${name} console] ${message}`);
    });
    win.webContents.on('did-fail-load', (_ev, code, desc) => {
      errors.push(`[${name} did-fail-load] ${code} ${desc}`);
    });
    win.webContents.on('render-process-gone', (_ev, details) => {
      errors.push(`[${name} render-gone] ${JSON.stringify(details)}`);
    });
  };
  if (formulaWin) attach(formulaWin, 'formula');
  const mats = createMaterialsWindow();
  const firs = createFiringsWindow();
  attach(mats, 'materials');
  attach(firs, 'firings');

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(3500);

  const probe = async (win: BrowserWindow | null, name: string, expr: string) => {
    if (!win || win.isDestroyed()) { errors.push(`[smoke] ${name} 窗口不存在`); return null; }
    try {
      return await win.webContents.executeJavaScript(expr, true);
    } catch (e) {
      errors.push(`[smoke] ${name} executeJavaScript 失败: ${(e as Error).message}`);
      return null;
    }
  };

  const formulaProbe = await probe(formulaWin, 'formula', `JSON.stringify({
    api: !!(window.api && window.api.getDb),
    navButtons: document.querySelectorAll('[data-open-window]').length,
    formulaItems: document.querySelectorAll('.formula-item').length,
    title: document.title
  })`);
  const matsProbe = await probe(mats, 'materials', `JSON.stringify({
    api: !!(window.api && window.api.getDb),
    materialRows: document.querySelectorAll('.material-row').length,
    categoryChips: document.querySelectorAll('.chip').length
  })`);
  const firsProbe = await probe(firs, 'firings', `JSON.stringify({
    api: !!(window.api && window.api.getDb),
    formulaOptions: document.querySelectorAll('.firing-formula-item').length
  })`);

  const db = store.get();
  console.log('[smoke] store:', JSON.stringify({ materials: db.materials.length, formulas: db.formulas.length, settings: db.settings.studioName }));
  console.log('[smoke] formula probe:', formulaProbe);
  console.log('[smoke] materials probe:', matsProbe);
  console.log('[smoke] firings probe:', firsProbe);
  if (errors.length) {
    console.error('[smoke] 页面错误:\n' + errors.join('\n'));
    return 1;
  }
  const fp = JSON.parse(String(formulaProbe ?? '{}'));
  const mp = JSON.parse(String(matsProbe ?? '{}'));
  const rp = JSON.parse(String(firsProbe ?? '{}'));
  if (!fp.api || fp.formulaItems < 10 || !mp.api || mp.materialRows < 20 || !rp.api || rp.formulaOptions < 10) {
    console.error('[smoke] 首屏渲染计数不符合预期');
    return 1;
  }

  /* ---- 深度交互探针:驱动真实点击走完关键流程 ---- */
  const deepFormula = await probe(formulaWin, 'formula-deep', `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    await sleep(300);
    out.hasSeger = document.body.innerText.includes('塞格尔式');
    out.metricCards = document.querySelectorAll('.metric').length;
    out.alerts = document.querySelectorAll('#analysis-panel .alert').length;
    // 反算弹窗
    document.querySelector('#btn-reverse').click();
    await sleep(250);
    out.revModal = !!document.querySelector('.modal-overlay');
    const calc = [...document.querySelectorAll('.modal-foot button')].find((b) => b.textContent.includes('计算原料配比'));
    calc.click();
    await sleep(500);
    out.revResult = (document.querySelector('#rev-result')?.innerText || '').includes('匹配度');
    out.revScore = (document.querySelector('#rev-result .score-ring')?.textContent || '').trim();
    document.querySelector('.modal-overlay .modal-head .icon-btn').click();
    await sleep(200);
    // 换料弹窗
    document.querySelector('#btn-substitute').click();
    await sleep(250);
    out.subModal = !!document.querySelector('.modal-overlay');
    const subNew = document.querySelector('#sub-new');
    if (subNew) subNew.value = 'mat_nfeldspar';
    const sub = [...document.querySelectorAll('.modal-foot button')].find((b) => b.textContent.includes('计算换料结果'));
    sub.click();
    await sleep(600);
    out.subResult = (document.querySelector('#sub-result')?.innerText || '').includes('漂移');
    out.subScore = (document.querySelector('#sub-result .score-ring')?.textContent || '').trim();
    document.querySelector('.modal-overlay .modal-head .icon-btn').click();
    await sleep(200);
    // 打印弹窗 -> 生成称重单(会开打印窗口)
    document.querySelector('#btn-print-sheet').click();
    await sleep(250);
    const gen = [...document.querySelectorAll('.modal-foot button')].find((b) => b.textContent.includes('生成称重单'));
    gen.click();
    await sleep(600);
    out.printModalClosed = !document.querySelector('.modal-overlay');
    return JSON.stringify(out);
  })()`);
  console.log('[smoke] formula deep:', deepFormula);

  // 打印窗口内容探针
  await wait(800);
  const printWin = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('print.html'));
  const printProbe = await probe(printWin ?? null, 'print', `JSON.stringify({
    hasTitle: document.querySelector('#sheet h1')?.textContent?.includes('配 料 称 重 单') ?? false,
    weighRows: document.querySelectorAll('.sheet table.weigh tbody tr').length,
    hasGrams: (document.querySelector('#sheet')?.innerText || '').includes('g')
  })`);
  console.log('[smoke] print probe:', printProbe);

  // 原料编辑弹窗
  const matDeep = await probe(mats, 'materials-deep', `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('[data-edit]').click();
    await sleep(250);
    const out = { oxideInputs: document.querySelectorAll('#me-oxides input[data-oxide]').length, name: document.querySelector('#me-name')?.value ?? '' };
    document.querySelector('.modal-overlay .modal-head .icon-btn').click();
    await sleep(150);
    return JSON.stringify(out);
  })()`);
  console.log('[smoke] materials deep:', matDeep);

  // 试烧记录新增(写入临时 user-data-dir)
  const firDeep = await probe(firs, 'firings-deep', `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const before = document.querySelectorAll('.record-card').length;
    document.querySelector('#btn-add-record')?.click() || document.querySelector('#btn-add-record2')?.click();
    await sleep(250);
    const modalOpen = !!document.querySelector('.modal-overlay');
    document.querySelector('.modal-foot .btn.primary').click();
    await sleep(700);
    const after = document.querySelectorAll('.record-card').length;
    return JSON.stringify({ before, after, modalOpen });
  })()`);
  console.log('[smoke] firings deep:', firDeep);

  await wait(500);
  if (pageErrors.length) {
    console.error('[smoke] 全局页面错误:\n' + pageErrors.join('\n'));
    return 1;
  }

  const fd = JSON.parse(String(deepFormula ?? '{}'));
  const pd = JSON.parse(String(printProbe ?? '{}'));
  const md = JSON.parse(String(matDeep ?? '{}'));
  const rd = JSON.parse(String(firDeep ?? '{}'));
  const deepOk = fd.hasSeger && fd.metricCards >= 3 && fd.alerts >= 1 && fd.revModal && fd.revResult &&
    Number(fd.revScore) >= 60 && fd.subModal && fd.subResult && fd.printModalClosed &&
    pd.hasTitle && pd.weighRows >= 5 && pd.hasGrams && md.oxideInputs >= 20 && md.name &&
    rd.modalOpen && rd.after === rd.before + 1;
  if (!deepOk) {
    console.error('[smoke] 深度交互探针未通过', JSON.stringify({ fd, pd, md, rd }, null, 2));
    return 1;
  }
  console.log('[smoke] OK(含深度交互)');
  return 0;
}

/** 截图模式:打开三个窗口并把首屏保存为 PNG 到 --shot-dir 指定目录 */
async function runShot(): Promise<number> {
  const arg = process.argv.find((a) => a.startsWith('--shot-dir='));
  const dir = arg ? arg.split('=')[1] : path.join(process.cwd(), 'shots');
  await fs.mkdir(dir, { recursive: true });
  const log = (msg: string) => {
    console.log(`[shot] ${msg}`);
    void fs.appendFile(path.join(dir, 'shot.log'), `${new Date().toISOString()} ${msg}\n`).catch(() => undefined);
  };
  const withTimeout = <T,>(p: Promise<T>, ms: number, label: string): Promise<T | null> =>
    Promise.race([p, new Promise<null>((resolve) => setTimeout(() => { log(`${label} 超时`); resolve(null); }, ms))]);

  const mats = createMaterialsWindow();
  const firs = createFiringsWindow();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(4000);
  const targets: [BrowserWindow | null, string][] = [
    [formulaWin, 'formula'], [mats, 'materials'], [firs, 'firings'],
  ];
  for (const [win, name] of targets) {
    try {
      if (!win || win.isDestroyed()) { log(`${name} 窗口缺失`); continue; }
      win.show(); win.focus();
      await wait(600);
      const img = await withTimeout(win.webContents.capturePage(), 8000, `capture ${name}`);
      if (!img) continue;
      const file = path.join(dir, `${name}.png`);
      await fs.writeFile(file, img.toPNG());
      log(`${name} saved ${img.getSize().width}x${img.getSize().height}`);
    } catch (e) {
      log(`${name} 失败: ${(e as Error).message}`);
    }
  }
  // 打印称重单截图(用老方-06 霁蓝,含两种外加着色剂)
  try {
    const f6 = store.get().formulas.find((f) => f.id === 'f_lf06') ?? store.get().formulas[0];
    const sheet = buildWeighSheet(f6, store.get().materials, 1000, today(), store.get().settings.studioName, '学员甲');
    pendingSheet = sheet;
    const pw = createPrintWindow(sheet);
    await wait(2500);
    const pimg = await withTimeout(pw.webContents.capturePage(), 8000, 'capture print');
    if (pimg) {
      await fs.writeFile(path.join(dir, 'print.png'), pimg.toPNG());
      log(`print saved ${pimg.getSize().width}x${pimg.getSize().height}`);
    }
    pw.close();
  } catch (e) {
    log(`print 失败: ${(e as Error).message}`);
  }
  log('done');
  return 0;
}
