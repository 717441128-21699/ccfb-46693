import { Material, Recipe } from './types';
import { MW, FLUX_OXIDES, EXPANSION_COEFF } from './oxides';

/** 归一化后的塞格式（釉式）：助熔剂合计 = 1 */
export interface UnityFormula {
  /** 各助熔剂氧化物摩尔数，合计为 1 */
  fluxes: Record<string, number>;
  al2o3: number;
  sio2: number;
  /** 其余氧化物（TiO2、ZrO2、P2O5、着色氧化物等） */
  others: Record<string, number>;
}

/** 每克原料中各氧化物的摩尔数 */
export function molesPerGram(m: Material): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ox of Object.keys(m.oxides)) {
    const mw = MW[ox];
    if (!mw) continue;
    const v = (m.oxides[ox] || 0) / 100 / mw;
    if (v > 0) out[ox] = (out[ox] || 0) + v;
  }
  return out;
}

/**
 * 计算一个配方的氧化物摩尔数。
 * base：仅基础原料（合计 100%）；total：再叠加上外加的着色剂。
 */
export function recipeMoles(
  recipe: Recipe,
  mats: Material[],
): { base: Record<string, number>; total: Record<string, number> } {
  const index = new Map(mats.map((m) => [m.id, m]));
  const add = (acc: Record<string, number>, materialId: string, percent: number) => {
    const m = index.get(materialId);
    if (!m || !percent) return;
    const mpg = molesPerGram(m);
    for (const ox of Object.keys(mpg)) {
      acc[ox] = (acc[ox] || 0) + (mpg[ox] * percent) / 100;
    }
  };
  const base: Record<string, number> = {};
  for (const l of recipe.base) add(base, l.materialId, l.percent);
  const total = { ...base };
  for (const l of recipe.colorants) add(total, l.materialId, l.percent);
  return { base, total };
}

export function fluxSumOf(moles: Record<string, number>): number {
  return FLUX_OXIDES.reduce((s, o) => s + (moles[o] || 0), 0);
}

/** 摩尔数 -> 塞格式：助熔剂各氧化物归一化为合计 1 */
export function toUnity(moles: Record<string, number>): UnityFormula {
  let fluxSum = fluxSumOf(moles);
  if (fluxSum <= 0) fluxSum = 1;
  const fluxes: Record<string, number> = {};
  for (const o of FLUX_OXIDES) {
    if (moles[o]) fluxes[o] = (moles[o] || 0) / fluxSum;
  }
  const others: Record<string, number> = {};
  for (const o of Object.keys(moles)) {
    if (FLUX_OXIDES.includes(o) || o === 'Al2O3' || o === 'SiO2') continue;
    others[o] = (moles[o] || 0) / fluxSum;
  }
  return {
    fluxes,
    al2o3: (moles['Al2O3'] || 0) / fluxSum,
    sio2: (moles['SiO2'] || 0) / fluxSum,
    others,
  };
}

/** 硅铝比 SiO2 / Al2O3（摩尔比） */
export function siAlRatio(f: UnityFormula): number {
  return f.al2o3 > 1e-9 ? f.sio2 / f.al2o3 : Infinity;
}

/**
 * 按 Appen 加和系数估算釉的热膨胀系数，返回 α（1/K）。
 * α = Σ(氧化物摩尔分数 × 系数×10^-6)
 */
export function expansionAlpha(moles: Record<string, number>): number {
  let tot = 0;
  let acc = 0;
  for (const o of Object.keys(moles)) {
    const k = EXPANSION_COEFF[o];
    if (k === undefined) continue;
    tot += moles[o];
    acc += moles[o] * k;
  }
  return tot > 0 ? (acc / tot) * 1e-6 : 0;
}

interface RangeDef {
  al: [number, number];
  si: [number, number];
  siAl: [number, number];
}

/** 各烧成温度档下，光亮釉 / 无光釉的常见范围（塞格式摩尔数） */
export const CONE_RANGES: Record<string, { label: string; glossy: RangeDef; matte: RangeDef }> = {
  cone06: {
    label: '低温釉 cone 06–04（约 1000–1060°C）',
    glossy: { al: [0.15, 0.3], si: [2.0, 3.0], siAl: [8, 12] },
    matte: { al: [0.25, 0.4], si: [1.6, 2.6], siAl: [5, 8] },
  },
  cone6: {
    label: '中温釉 cone 5–6（约 1180–1230°C）',
    glossy: { al: [0.25, 0.4], si: [2.8, 4.0], siAl: [8, 11] },
    matte: { al: [0.35, 0.55], si: [2.2, 3.4], siAl: [5, 8] },
  },
  cone10: {
    label: '高温釉 cone 9–10（约 1280–1310°C）',
    glossy: { al: [0.3, 0.5], si: [3.5, 5.0], siAl: [7.5, 11] },
    matte: { al: [0.45, 0.7], si: [2.8, 4.2], siAl: [4.5, 8] },
  },
  cone13: {
    label: '高温釉 cone 12–13（约 1320–1360°C）',
    glossy: { al: [0.35, 0.55], si: [4.0, 6.0], siAl: [8, 12] },
    matte: { al: [0.5, 0.8], si: [3.2, 4.8], siAl: [5, 8] },
  },
};

/**
 * 根据塞格式、烧成温度、釉类型和坯体膨胀系数，给出提示。
 * glazeAlpha / bodyAlpha 单位均为 ×10^-6/K。
 */
export function glazeWarnings(
  f: UnityFormula,
  cone: string,
  type: 'glossy' | 'matte',
  bodyAlpha: number,
  glazeAlpha: number,
): string[] {
  const out: string[] = [];
  const range = CONE_RANGES[cone]?.[type];
  const tname = type === 'glossy' ? '光亮釉' : '无光釉';
  if (range) {
    if (f.al2o3 < range.al[0])
      out.push(`Al₂O₃ 摩尔数 ${f.al2o3.toFixed(2)} 低于${tname}常见范围（${range.al[0]}–${range.al[1]}），釉可能偏流、易流釉`);
    if (f.al2o3 > range.al[1])
      out.push(`Al₂O₃ 摩尔数 ${f.al2o3.toFixed(2)} 高于${tname}常见范围（${range.al[0]}–${range.al[1]}），釉可能烧不熟、失透`);
    if (f.sio2 < range.si[0])
      out.push(`SiO₂ 摩尔数 ${f.sio2.toFixed(2)} 低于${tname}常见范围（${range.si[0]}–${range.si[1]}），釉面易开裂、化学稳定性差`);
    if (f.sio2 > range.si[1])
      out.push(`SiO₂ 摩尔数 ${f.sio2.toFixed(2)} 高于${tname}常见范围（${range.si[0]}–${range.si[1]}），釉可能难熔、釉面粗糙`);
    const r = siAlRatio(f);
    if (isFinite(r) && (r < range.siAl[0] || r > range.siAl[1]))
      out.push(`硅铝比 ${r.toFixed(1)} 不在${tname}常见范围（${range.siAl[0]}–${range.siAl[1]}）内`);
  }
  if (bodyAlpha > 0 && glazeAlpha > 0) {
    if (glazeAlpha > bodyAlpha * 1.12)
      out.push(`釉的估算膨胀系数（${glazeAlpha.toFixed(2)}×10⁻⁶/K）明显大于坯体（${bodyAlpha}×10⁻⁶/K），冷却时釉层受拉，可能开裂（开片）`);
    if (glazeAlpha < bodyAlpha * 0.85)
      out.push(`釉的估算膨胀系数（${glazeAlpha.toFixed(2)}×10⁻⁶/K）明显小于坯体（${bodyAlpha}×10⁻⁶/K），釉层受压，可能剥釉（崩釉）`);
  }
  return out;
}
