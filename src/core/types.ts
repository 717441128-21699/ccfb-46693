/**
 * 调釉工作站 —— 领域模型与化学计算核心类型
 * 所有计算均为纯函数,主进程与渲染进程共用同一份代码。
 */

/** 氧化物键名(含烧失量 LOI) */
export type OxideKey =
  | 'SiO2' | 'Al2O3' | 'B2O3'
  | 'K2O' | 'Na2O' | 'Li2O'
  | 'CaO' | 'MgO' | 'ZnO' | 'BaO' | 'SrO' | 'PbO'
  | 'Fe2O3' | 'TiO2' | 'MnO2' | 'Cr2O3' | 'CuO' | 'CoO'
  | 'NiO' | 'SnO2' | 'Sb2O3' | 'P2O5'
  | 'LOI';

/** 原料类别 */
export type MaterialCategory =
  | 'feldspar'   // 长石
  | 'silica'     // 石英/硅质
  | 'clay'       // 高岭土/黏土
  | 'flux'       // 石灰石、白云石、滑石、锌、硼砂、钡等熔剂
  | 'colorant'   // 氧化物着色剂
  | 'opacifier'  // 乳浊剂
  | 'auxiliary'; // 骨灰等辅助原料

/** 原料:化学成分以"收到基重量百分数"表示(各项之和约 100,LOI 为烧失量) */
export interface Material {
  id: string;
  name: string;
  category: MaterialCategory;
  /** 别名/俗称,如"钾长石 / K-feldspar" */
  aliases?: string;
  /** 化学成分 wt% */
  oxides: Partial<Record<OxideKey, number>>;
  /** 参考单价(元/kg),可选 */
  pricePerKg?: number;
  note?: string;
  builtin?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 基础配方行:原料占基础釉的重量百分比(各行合计应为 100) */
export interface RecipeLine {
  id: string;
  materialId: string;
  percent: number;
}

/** 着色剂/外加料行:按基础釉总重"外加"的百分比 */
export interface ColorantLine {
  id: string;
  materialId: string;
  additionPercent: number;
}

export type GlazeType = 'glossy' | 'matte';
export type Atmosphere = 'oxidation' | 'reduction' | 'neutral';
export type FiringResultKind =
  | 'success'      // 正常
  | 'minor'        // 小瑕疵可用
  | 'crack'        // 开裂/惊釉
  | 'crawl'        // 缩釉
  | 'run'          // 流釉
  | 'pinhole'      // 针孔/棕眼
  | 'color-off'    // 发色不符
  | 'other';

/** 单次试烧记录(挂在配方之下) */
export interface FiringRecord {
  id: string;
  date: string;          // YYYY-MM-DD
  kiln?: string;         // 窑炉,如"1号气窑"
  tempC?: number;        // 实际烧成温度
  cone?: string;         // 锥号,如"锥10"
  atmosphere?: Atmosphere;
  result: FiringResultKind;
  rating?: number;       // 1-5 星
  title?: string;
  notes?: string;
  createdAt: string;
}

/** 配方 */
export interface Formula {
  id: string;
  name: string;
  /** 配方编号,如"老方-03" */
  code?: string;
  /** 釉系/用途标签,如"石灰釉""天目" */
  glazeFamily?: string;
  firingTempC: number;
  cone?: string;
  glazeType: GlazeType;
  /** 坯体热膨胀系数 α ×10^-6 /℃ */
  bodyCTE: number;
  lines: RecipeLine[];
  colorants: ColorantLine[];
  note?: string;
  /** 来源,如"王师傅手抄本 p.12" */
  source?: string;
  records: FiringRecord[];
  builtin?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 应用设置 */
export interface AppSettings {
  studioName: string;
  bodyCTEDefault: number;
  dataDir?: string;
}

/** 持久化数据库 */
export interface DbShape {
  materials: Material[];
  formulas: Formula[];
  settings: AppSettings;
  seededAt?: string;
  version: number;
}

/* ---------------- 计算结果类型 ---------------- */

/** 塞格尔式(釉式):助熔剂摩尔数归一为 1 */
export interface SegerFormula {
  /** 助熔剂氧化物归一后的摩尔数(合计=1) */
  flux: Partial<Record<OxideKey, number>>;
  /** Al2O3 相对摩尔数 */
  al2o3: number;
  /** SiO2 相对摩尔数 */
  sio2: number;
  /** B2O3 相对摩尔数(硼助熔,不计入归一) */
  b2o3: number;
  /** 铝硅摩尔比 n(Al2O3)/n(SiO2) */
  alSiRatio: number;
  /** 归一前各氧化物摩尔数(每 100 份配方) */
  rawMoles: Partial<Record<OxideKey, number>>;
  /** 烧后氧化物重量分数(不含 LOI) */
  firedWeightFraction: Partial<Record<OxideKey, number>>;
  /** 基础配方百分比合计 */
  basePercentSum: number;
  /** 烧失量合计(重量份) */
  loiMass: number;
  /** 助熔剂摩尔总数(归一基准) */
  fluxMoleTotal: number;
}

export type WarningLevel = 'error' | 'warn' | 'info' | 'ok';

export interface RangeCheck {
  key: 'al2o3' | 'sio2' | 'alSiRatio' | 'cte';
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  level: WarningLevel;
  message: string;
  hint: string;
}

export interface CteResult {
  glazeCTE: number;       // ×10^-6 /℃
  bodyCTE: number;
  delta: number;          // glaze - body
  level: WarningLevel;
  message: string;
  hint: string;
  contributions: { key: OxideKey; cte: number; weight: number }[];
}

export interface FormulaAnalysis {
  seger: SegerFormula;
  checks: RangeCheck[];
  cte: CteResult;
  warnings: { level: WarningLevel; text: string; hint?: string }[];
  /** 每种原料对烧后氧化物的贡献(克/100g 基础配方) */
  materialContributions: {
    materialId: string;
    name: string;
    percent: number;
    oxides: Partial<Record<OxideKey, number>>;
  }[];
  /** 着色剂贡献的氧化物(克) */
  colorantOxides: Partial<Record<OxideKey, number>>;
}

/** 称重单行 */
export interface WeighLine {
  kind: 'base' | 'colorant';
  materialId: string;
  name: string;
  category: MaterialCategory;
  /** 配方百分比(基础行=配方%;着色行=外加%) */
  percent: number;
  /** 实际称重克数 */
  grams: number;
  note?: string;
}

export interface WeighSheet {
  studioName: string;
  formulaName: string;
  formulaCode?: string;
  batchGrams: number;
  date: string;
  firingTempC: number;
  cone?: string;
  glazeType: GlazeType;
  lines: WeighLine[];
  baseTotalGrams: number;
  colorantTotalGrams: number;
  grandTotalGrams: number;
  note?: string;
  preparedBy?: string;
}

/** 反算目标塞格尔式 */
export interface TargetSeger {
  /** 各助熔剂目标摩尔数(会自动归一) */
  flux: Partial<Record<OxideKey, number>>;
  al2o3: number;
  sio2: number;
  b2o3?: number;
}

/** 反算结果 */
export interface ReverseResult {
  /** 求解出的原料百分比(已归一到 100) */
  lines: RecipeLine[];
  /** 求解得到的塞格尔式 */
  achieved: SegerFormula;
  target: TargetSeger;
  /** 各氧化物相对偏差(%) */
  deviations: { key: OxideKey; target: number; achieved: number; relError: number }[];
  /** 0-100 匹配度 */
  matchScore: number;
  /** NNLS 残差 */
  residual: number;
  warnings: string[];
}
