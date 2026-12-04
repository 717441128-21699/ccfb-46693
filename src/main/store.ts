/**
 * 本地文件存储:数据目录下三个 JSON 文件
 *   materials.json  原料库
 *   formulas.json   配方(含试烧记录)
 *   settings.json   应用设置
 * 首次启动自动写入内置种子数据。所有写入采用"临时文件 + 重命名"原子落盘。
 */
import { app } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { DbShape, Material, Formula, AppSettings } from '../core/types';
import { buildSeedDb } from '../core/seed';

const DEFAULT_SETTINGS: AppSettings = {
  studioName: '泥火陶艺工作室',
  bodyCTEDefault: 6.6,
};

export class JsonStore {
  readonly dataDir: string;
  private materialsPath: string;
  private formulasPath: string;
  private settingsPath: string;
  private db: DbShape | null = null;
  /** 数据变更回调(主进程用于广播给所有窗口) */
  onChange: ((kind: 'materials' | 'formulas' | 'settings') => void) | null = null;

  constructor() {
    this.dataDir = path.join(app.getPath('userData'), 'data');
    this.materialsPath = path.join(this.dataDir, 'materials.json');
    this.formulasPath = path.join(this.dataDir, 'formulas.json');
    this.settingsPath = path.join(this.dataDir, 'settings.json');
  }

  async init(): Promise<DbShape> {
    await fs.mkdir(this.dataDir, { recursive: true });
    const seed = buildSeedDb();

    const materialsRaw = await this.readIfExists(this.materialsPath);
    const formulasRaw = await this.readIfExists(this.formulasPath);
    const settingsRaw = await this.readIfExists(this.settingsPath);

    if (materialsRaw === null || formulasRaw === null) {
      // 首次运行:写入种子
      await this.writeJson(this.materialsPath, seed.materials);
      await this.writeJson(this.formulasPath, seed.formulas);
      await this.writeJson(this.settingsPath, seed.settings);
      this.db = seed;
      console.log(`[store] 已写入种子数据到 ${this.dataDir}(原料 ${seed.materials.length} / 配方 ${seed.formulas.length})`);
    } else {
      const materials = JSON.parse(materialsRaw) as Material[];
      const formulas = JSON.parse(formulasRaw) as Formula[];
      const settings = settingsRaw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(settingsRaw) as AppSettings) } : DEFAULT_SETTINGS;
      this.db = { version: 1, materials, formulas, settings };
      console.log(`[store] 已加载本地数据 ${this.dataDir}(原料 ${materials.length} / 配方 ${formulas.length})`);
    }
    return this.db;
  }

  get(): DbShape {
    if (!this.db) throw new Error('Store 尚未初始化');
    return this.db;
  }

  async saveMaterial(material: Material): Promise<Material> {
    const db = this.get();
    const idx = db.materials.findIndex((m) => m.id === material.id);
    const now = new Date().toISOString();
    const toSave: Material = { ...material, updatedAt: now, createdAt: material.createdAt || now };
    if (idx >= 0) db.materials[idx] = toSave;
    else db.materials.push(toSave);
    await this.writeJson(this.materialsPath, db.materials);
    this.onChange?.('materials');
    return toSave;
  }

  async deleteMaterial(id: string): Promise<void> {
    const db = this.get();
    db.materials = db.materials.filter((m) => m.id !== id);
    await this.writeJson(this.materialsPath, db.materials);
    this.onChange?.('materials');
  }

  async saveFormula(formula: Formula): Promise<Formula> {
    const db = this.get();
    const idx = db.formulas.findIndex((f) => f.id === formula.id);
    const now = new Date().toISOString();
    const toSave: Formula = { ...formula, updatedAt: now, createdAt: formula.createdAt || now };
    if (idx >= 0) db.formulas[idx] = toSave;
    else db.formulas.push(toSave);
    await this.writeJson(this.formulasPath, db.formulas);
    this.onChange?.('formulas');
    return toSave;
  }

  async deleteFormula(id: string): Promise<void> {
    const db = this.get();
    db.formulas = db.formulas.filter((f) => f.id !== id);
    await this.writeJson(this.formulasPath, db.formulas);
    this.onChange?.('formulas');
  }

  async duplicateFormula(id: string): Promise<Formula | null> {
    const db = this.get();
    const src = db.formulas.find((f) => f.id === id);
    if (!src) return null;
    const now = new Date().toISOString();
    const copy: Formula = {
      ...JSON.parse(JSON.stringify(src)),
      id: `f_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      name: `${src.name}（副本）`,
      code: src.code ? `${src.code}-复` : '',
      builtin: false,
      records: [],
      createdAt: now,
      updatedAt: now,
    };
    copy.lines = copy.lines.map((l) => ({ ...l, id: `l_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }));
    copy.colorants = copy.colorants.map((c) => ({ ...c, id: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }));
    db.formulas.push(copy);
    await this.writeJson(this.formulasPath, db.formulas);
    this.onChange?.('formulas');
    return copy;
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    const db = this.get();
    db.settings = settings;
    await this.writeJson(this.settingsPath, settings);
    this.onChange?.('settings');
    return settings;
  }

  async restoreSeed(): Promise<DbShape> {
    const seed = buildSeedDb();
    this.db = seed;
    await this.writeJson(this.materialsPath, seed.materials);
    await this.writeJson(this.formulasPath, seed.formulas);
    await this.writeJson(this.settingsPath, seed.settings);
    this.onChange?.('materials');
    this.onChange?.('formulas');
    this.onChange?.('settings');
    return seed;
  }

  /** 用导入的数据库整体覆盖 */
  async replaceAll(db: DbShape): Promise<DbShape> {
    const normalized: DbShape = {
      version: 1,
      seededAt: new Date().toISOString(),
      settings: { ...DEFAULT_SETTINGS, ...(db.settings ?? {}) },
      materials: Array.isArray(db.materials) ? db.materials : [],
      formulas: Array.isArray(db.formulas) ? db.formulas : [],
    };
    this.db = normalized;
    await this.writeJson(this.materialsPath, normalized.materials);
    await this.writeJson(this.formulasPath, normalized.formulas);
    await this.writeJson(this.settingsPath, normalized.settings);
    this.onChange?.('materials');
    this.onChange?.('formulas');
    this.onChange?.('settings');
    return normalized;
  }

  async exportJson(): Promise<string> {
    const db = this.get();
    const file = path.join(this.dataDir, `glaze-studio-backup-${new Date().toISOString().slice(0, 10)}.json`);
    await this.writeJson(file, db);
    return file;
  }

  private async readIfExists(p: string): Promise<string | null> {
    try {
      return await fs.readFile(p, 'utf8');
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  private async writeJson(p: string, data: unknown): Promise<void> {
    const tmp = `${p}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, p);
  }
}
