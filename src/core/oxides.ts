/**
 * 氧化物基础数据:摩尔质量、中文名称、热膨胀加和系数、釉式经验范围。
 * 热膨胀系数采用 Appen 加和法的工程近似:
 *   α_釉(×10^-6 /℃) ≈ Σ w_o · k_o
 * 其中 w_o 为烧后氧化物重量分数(0~1),k_o 为各氧化物的有效加和系数。
 * 系数经过标定,使常见长石釉落在 5.5~7.5(×10^-6/℃) 的合理区间,
 * 用于"釉-坯膨胀匹配"的相对判断,不作为精密检测值。
 */
import type { OxideKey, GlazeType } from './types';

export interface OxideMeta {
  key: OxideKey;
  formula: string;
  nameCn: string;
  molarMass: number;      // g/mol
  /** 热膨胀加和系数 k(α 单位 ×10^-6/℃,乘以重量分数) */
  cteK: number;
  /** 塞格尔式中是否归入助熔剂(碱性氧化物 R2O + RO) */
  flux?: boolean;
  /** 着色/呈色氧化物 */
  colorant?: boolean;
  /** 玻璃网络形成体 */
  former?: boolean;
}

export const OXIDES: Record<OxideKey, OxideMeta> = {
  SiO2:    { key: 'SiO2',    formula: 'SiO₂',   nameCn: '二氧化硅',   molarMass: 60.08,  cteK: 0.70, former: true },
  Al2O3:   { key: 'Al2O3',   formula: 'Al₂O₃',  nameCn: '三氧化二铝', molarMass: 101.96, cteK: 2.00 },
  B2O3:    { key: 'B2O3',    formula: 'B₂O₃',   nameCn: '氧化硼',     molarMass: 69.62,  cteK: 1.50, former: true },
  K2O:     { key: 'K2O',     formula: 'K₂O',    nameCn: '氧化钾',     molarMass: 94.20,  cteK: 38.0, flux: true },
  Na2O:    { key: 'Na2O',    formula: 'Na₂O',   nameCn: '氧化钠',     molarMass: 61.98,  cteK: 48.0, flux: true },
  Li2O:    { key: 'Li2O',    formula: 'Li₂O',   nameCn: '氧化锂',     molarMass: 29.88,  cteK: 30.0, flux: true },
  CaO:     { key: 'CaO',     formula: 'CaO',    nameCn: '氧化钙',     molarMass: 56.08,  cteK: 35.0, flux: true },
  MgO:     { key: 'MgO',     formula: 'MgO',    nameCn: '氧化镁',     molarMass: 40.30,  cteK: 15.0, flux: true },
  ZnO:     { key: 'ZnO',     formula: 'ZnO',    nameCn: '氧化锌',     molarMass: 81.38,  cteK: 12.0, flux: true },
  BaO:     { key: 'BaO',     formula: 'BaO',    nameCn: '氧化钡',     molarMass: 153.33, cteK: 25.0, flux: true },
  SrO:     { key: 'SrO',     formula: 'SrO',    nameCn: '氧化锶',     molarMass: 103.62, cteK: 28.0, flux: true },
  PbO:     { key: 'PbO',     formula: 'PbO',    nameCn: '氧化铅',     molarMass: 223.20, cteK: 22.0, flux: true },
  Fe2O3:   { key: 'Fe2O3',   formula: 'Fe₂O₃',  nameCn: '三氧化二铁', molarMass: 159.69, cteK: 8.0,  colorant: true },
  TiO2:    { key: 'TiO2',    formula: 'TiO₂',   nameCn: '二氧化钛',   molarMass: 79.87,  cteK: 5.0,  colorant: true },
  MnO2:    { key: 'MnO2',    formula: 'MnO₂',   nameCn: '二氧化锰',   molarMass: 86.94,  cteK: 10.0, colorant: true },
  Cr2O3:   { key: 'Cr2O3',   formula: 'Cr₂O₃',  nameCn: '三氧化二铬', molarMass: 151.99, cteK: 8.0,  colorant: true },
  CuO:     { key: 'CuO',     formula: 'CuO',    nameCn: '氧化铜',     molarMass: 79.55,  cteK: 10.0, colorant: true },
  CoO:     { key: 'CoO',     formula: 'CoO',    nameCn: '氧化钴',     molarMass: 74.93,  cteK: 8.0,  colorant: true },
  NiO:     { key: 'NiO',     formula: 'NiO',    nameCn: '氧化镍',     molarMass: 74.69,  cteK: 8.0,  colorant: true },
  SnO2:    { key: 'SnO2',    formula: 'SnO₂',   nameCn: '氧化锡',     molarMass: 150.71, cteK: 4.0,  colorant: true },
  Sb2O3:   { key: 'Sb2O3',   formula: 'Sb₂O₃',  nameCn: '三氧化二锑', molarMass: 291.52, cteK: 10.0, colorant: true },
  P2O5:    { key: 'P2O5',    formula: 'P₂O₅',   nameCn: '五氧化二磷', molarMass: 141.94, cteK: 6.0 },
  LOI:     { key: 'LOI',     formula: '烧失',    nameCn: '烧失量(CO₂/H₂O等)', molarMass: 0, cteK: 0 },
};

/** 塞格尔归一化所用的助熔剂氧化物(碱性氧化物组) */
export const FLUX_OXIDES: OxideKey[] = [
  'K2O', 'Na2O', 'Li2O', 'CaO', 'MgO', 'ZnO', 'BaO', 'SrO', 'PbO',
];

/** 参与配方计算的全部氧化物(不含 LOI) */
export const CALC_OXIDES: OxideKey[] = (Object.keys(OXIDES) as OxideKey[]).filter((k) => k !== 'LOI');

export function oxideName(key: OxideKey): string {
  return OXIDES[key]?.nameCn ?? key;
}
export function oxideFormula(key: OxideKey): string {
  return OXIDES[key]?.formula ?? key;
}

/** 烧成温度分段 */
export type TempBand = 'low' | 'mid' | 'high';
export function tempBand(tC: number): TempBand {
  if (tC < 1150) return 'low';
  if (tC < 1250) return 'mid';
  return 'high';
}
export const TEMP_BAND_LABEL: Record<TempBand, string> = {
  low: '低温(≤1149℃,锥06~锥1)',
  mid: '中温(1150~1249℃,锥4~锥8)',
  high: '高温(≥1250℃,锥9以上)',
};

/**
 * 塞格尔式常见经验范围。
 * 数值均为"助熔剂摩尔和=1"基准下的相对摩尔数;
 * alSiRatio = n(Al2O3)/n(SiO2)。
 */
export interface SegerRange {
  al2o3: [number, number];
  sio2: [number, number];
  alSiRatio: [number, number];
  /** 范围的工艺说明 */
  note: string;
}

export const SEGER_RANGES: Record<GlazeType, Record<TempBand, SegerRange>> = {
  glossy: {
    low:  { al2o3: [0.10, 0.50], sio2: [1.5, 4.5], alSiRatio: [0.05, 0.18],
            note: '低温光亮釉(铅/硼/碱金属体系):铝低硅也低,助熔剂占比大,成熟温度低、光泽强。' },
    mid:  { al2o3: [0.25, 0.75], sio2: [2.5, 5.5], alSiRatio: [0.07, 0.19],
            note: '中温光亮釉(锥4~8):长石-石英-高岭土-石灰体系的典型区间。' },
    high: { al2o3: [0.35, 1.00], sio2: [3.2, 8.0], alSiRatio: [0.08, 0.22],
            note: '高温光亮釉(石灰釉/长石釉/瓷釉):铝硅较高,釉面硬、透光好,需足够高温成熟。' },
  },
  matte: {
    low:  { al2o3: [0.25, 0.75], sio2: [1.8, 4.8], alSiRatio: [0.09, 0.30],
            note: '低温无光釉:靠高铝或 Mg/Zn/Ba 促成微晶与漫反射。' },
    mid:  { al2o3: [0.35, 1.10], sio2: [2.2, 5.8], alSiRatio: [0.10, 0.33],
            note: '中温无光釉:高铝无光或高镁/钙结晶无光(白云石、滑石体系)。' },
    high: { al2o3: [0.30, 1.25], sio2: [2.2, 6.8], alSiRatio: [0.10, 0.36],
            note: '高温无光釉:高铝绢光或高镁结晶;铝过高易生烧针孔,镁钙高易析晶。' },
  },
};

/** 常见坯体膨胀系数预设(×10^-6/℃) */
export const BODY_CTE_PRESETS: { label: string; value: number }[] = [
  { label: '高温瓷胎(1280~1320℃)', value: 5.8 },
  { label: '炻器胎(1200~1280℃)', value: 6.6 },
  { label: '中温白胎/精陶(1100~1200℃)', value: 7.2 },
  { label: '低温陶胎/红陶(950~1100℃)', value: 8.2 },
  { label: '紫砂胎', value: 6.2 },
];

/** 烧成氛围选项 */
export const ATMOSPHERE_LABEL: Record<string, string> = {
  oxidation: '氧化焰',
  reduction: '还原焰',
  neutral: '中性焰',
};

export const RESULT_META: Record<string, { label: string; color: string; bg: string }> = {
  success:    { label: '烧成正常', color: '#1f7a4d', bg: '#e3f4ea' },
  minor:      { label: '小瑕疵可用', color: '#8a6d1f', bg: '#f7efd9' },
  crack:      { label: '开裂/惊釉', color: '#b3261e', bg: '#fbe4e2' },
  crawl:      { label: '缩釉', color: '#b3541e', bg: '#fdebdf' },
  run:        { label: '流釉', color: '#a13d8f', bg: '#f7e4f3' },
  pinhole:    { label: '针孔/棕眼', color: '#7a4a1f', bg: '#f3e8dc' },
  'color-off':{ label: '发色不符', color: '#2b5aa6', bg: '#e3ecfb' },
  other:      { label: '其他', color: '#555', bg: '#ececec' },
};

export const CATEGORY_LABEL: Record<string, string> = {
  feldspar: '长石',
  silica: '石英/硅质',
  clay: '高岭土/黏土',
  flux: '熔剂原料',
  colorant: '着色剂',
  opacifier: '乳浊剂',
  auxiliary: '辅助原料',
};
