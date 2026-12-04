/**
 * 主进程 preload 暴露给渲染进程的 API 契约。
 * preload 用 contextBridge 实现;各窗口渲染脚本通过 window.api 调用。
 */
import type { DbShape, Material, Formula, AppSettings, WeighSheet } from '../core/types';

export type WindowKind = 'materials' | 'formula' | 'firings';

export interface BackupResult {
  canceled: boolean;
  path?: string;
  db?: DbShape;
}

export interface Api {
  /** 读取整个本地数据库(原料 + 配方 + 设置) */
  getDb(): Promise<DbShape>;
  /** 新增或更新原料(按 id upsert) */
  saveMaterial(material: Material): Promise<Material>;
  deleteMaterial(id: string): Promise<void>;
  /** 新增或更新配方(含试烧记录) */
  saveFormula(formula: Formula): Promise<Formula>;
  deleteFormula(id: string): Promise<void>;
  duplicateFormula(id: string): Promise<Formula | null>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;
  /** 恢复内置种子数据(覆盖前由渲染层确认) */
  restoreSeed(): Promise<DbShape>;

  /** 在系统文件管理器中打开数据目录 */
  openDataFolder(): Promise<string>;
  /** 导出全部数据为 JSON 备份 */
  exportBackup(): Promise<BackupResult>;
  /** 从 JSON 备份导入 */
  importBackup(): Promise<BackupResult>;

  /** 打开/聚焦某个功能窗口 */
  openWindow(kind: WindowKind, formulaId?: string): Promise<void>;

  /** 打开打印称重单窗口并传入单据数据 */
  openPrintSheet(sheet: WeighSheet): Promise<void>;
  /** 打印窗口读取当前单据 */
  getPrintSheet(): Promise<WeighSheet | null>;
  /** 调起系统打印对话框 */
  printSheet(): Promise<{ ok: boolean; canceled?: boolean }>;
  /** 导出称重单为 PDF */
  exportSheetPdf(): Promise<{ canceled: boolean; path?: string }>;

  /** 数据变更广播(任一窗口写入后触发) */
  onDbChanged(cb: (kind: string) => void): () => void;
  /** 跨窗口导航(如试烧窗口请求选中某配方) */
  onNavigate(cb: (payload: { kind: WindowKind; formulaId?: string }) => void): () => void;
  /** 应用菜单动作(新建配方等) */
  onAppAction(cb: (action: string) => void): () => void;
  /** 打印窗口收到新的单据数据(重复打开时) */
  onPrintSheet(cb: (sheet: WeighSheet) => void): () => void;
}

declare global {
  interface Window {
    api: Api;
  }
}
