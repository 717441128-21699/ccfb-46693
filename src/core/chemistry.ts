/**
 * 调釉核心计算:
 *  1. 原料重量百分比 → 烧后氧化物 → 塞格尔式(助熔剂摩尔和归一为 1)
 *  2. 铝/硅/铝硅比对照烧成温度×釉型的经验范围
 *  3. Appen 加和法估算釉热膨胀系数并与坯体比较
 *  4. 目标塞格尔式 → NNLS 反算原料配比
 *  5. 换原料配平(以现有配方的塞格尔式为目标反算)
 *  6. 称重单克数计算(着色剂按外加百分比)
 */
import {
  OXIDES, FLUX_OXIDES, SEGER_RANGES, tempBand,
  type SegerRange,
} from './oxides';
import { nnls } from './nnls';
import type {
  Material, Formula, RecipeLine, ColorantLine, OxideKey,
  SegerFormula, FormulaAnalysis, RangeCheck, CteResult,
  TargetSeger, ReverseResult, WeighSheet, WeighLine, WarningLevel,
} from './types';

export function uid(prefix = 'id'): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

export function today(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function getMaterial(materials: Material[], id: string): Material | undefined {
  return materials.find((m) => m.id === id);
}

/** 把若干原料行(百分比)换算为各氧化物质量(以 100 份配方为基准,单位克) */
export function oxideMassFromLines(
  lines: { materialId: string; percent: number }[],
  materials: Material[],
): { masses: Partial<Record<OxideKey, number>>; percentSum: number; missing: string[] } {
  const masses: Partial<Record<OxideKey, number>> = {};
  const missing: string[] = [];
  let percentSum = 0;
  for (const line of lines) {
    percentSum += Number(line.percent) || 0;
    const mat = getMaterial(materials, line.materialId);
    if (!mat) {
      if (line.materialId) missing.push(line.materialId);
      continue;
    }
    const p = Number(line.percent) || 0;
    for (const [key, pct] of Object.entries(mat.oxides) as [OxideKey, number][]) {
      if (!pct) continue;
      masses[key] = (masses[key] ?? 0) + (p * pct) / 100;
    }
  }
  return { masses, percentSum, missing };
}

/** 由氧化物质量映射计算塞格尔式 */
export function segerFromOxideMasses(
  masses: Partial<Record<OxideKey, number>>,
  basePercentSum: number,
): SegerFormula {
  const rawMoles: Partial<Record<OxideKey, number>> = {};
  for (const key of Object.keys(masses) as OxideKey[]) {
    const mm = OXIDES[key]?.molarMass ?? 0;
    if (key === 'LOI' || mm <= 0) continue;
    rawMoles[key] = (masses[key] ?? 0) / mm;
  }

  let fluxTotal = 0;
  for (const f of FLUX_OXIDES) fluxTotal += rawMoles[f] ?? 0;

  const flux: Partial<Record<OxideKey, number>> = {};
  if (fluxTotal > 1e-12) {
    for (const f of FLUX_OXIDES) {
      const v = rawMoles[f] ?? 0;
      if (v > 1e-12) flux[f] = v / fluxTotal;
    }
  }

  const al2o3 = fluxTotal > 1e-12 ? (rawMoles.Al2O3 ?? 0) / fluxTotal : 0;
  const sio2 = fluxTotal > 1e-12 ? (rawMoles.SiO2 ?? 0) / fluxTotal : 0;
  const b2o3 = fluxTotal > 1e-12 ? (rawMoles.B2O3 ?? 0) / fluxTotal : 0;
  const alSiRatio = sio2 > 1e-12 ? al2o3 / sio2 : 0;

  // 烧后氧化物重量分数(不含 LOI)
  const firedWeightFraction: Partial<Record<OxideKey, number>> = {};
  let firedMass = 0;
  for (const key of Object.keys(masses) as OxideKey[]) {
    if (key === 'LOI') continue;
    firedMass += masses[key] ?? 0;
  }
  if (firedMass > 1e-12) {
    for (const key of Object.keys(masses) as OxideKey[]) {
      if (key === 'LOI') continue;
      firedWeightFraction[key] = (masses[key] ?? 0) / firedMass;
    }
  }

  return {
    flux, al2o3, sio2, b2o3, alSiRatio,
    rawMoles, firedWeightFraction,
    basePercentSum,
    loiMass: masses.LOI ?? 0,
    fluxMoleTotal: fluxTotal,
  };
}

/** 完整正向分析 */
export function analyzeFormula(formula: Formula, materials: Material[]): FormulaAnalysis {
  const base = oxideMassFromLines(formula.lines, materials);
  const color = oxideMassFromLines(
    formula.colorants.map((c) => ({ materialId: c.materialId, percent: c.additionPercent })),
    materials,
  );

  const seger = segerFromOxideMasses(base.masses, base.percentSum);

  // 膨胀系数:基础釉 + 外加着色剂的烧后氧化物合并估算
  const combined: Partial<Record<OxideKey, number>> = { ...base.masses };
  for (const [k, v] of Object.entries(color.masses) as [OxideKey, number][]) {
    if (k === 'LOI') continue;
    combined[k] = (combined[k] ?? 0) + (v ?? 0);
  }
  const cte = estimateCTE(combined, formula.bodyCTE);

  const band = tempBand(formula.firingTempC);
  const range: SegerRange = SEGER_RANGES[formula.glazeType][band];
  const checks: RangeCheck[] = [
    rangeCheck('al2o3', 'Al₂O₃ 摩尔数', seger.al2o3, '', range.al2o3,
      '铝是釉的骨架中间体:提高釉的硬度、化学稳定性与熔融黏度;过高则难熔、易生烧针孔,过低则釉软、易流釉。'),
    rangeCheck('sio2', 'SiO₂ 摩尔数', seger.sio2, '', range.sio2,
      '硅是玻璃网络主体:提高熔融温度、硬度与耐酸性;过高则成熟温度不足、釉面干涩,过低则膨胀大、易开裂流釉。'),
    rangeCheck('alSiRatio', '铝硅比 Al₂O₃/SiO₂', seger.alSiRatio, '', range.alSiRatio,
      '铝硅比决定釉的熔融性格与光泽:比值偏高趋向无光/结晶与高黏度,偏低趋向光亮、易流动。'),
  ];

  const warnings: FormulaAnalysis['warnings'] = [];

  // 结构性问题
  if (base.missing.length > 0) {
    warnings.push({ level: 'error', text: `配方中有 ${base.missing.length} 行原料在原料库中找不到(可能已被删除)`, hint: '请重新选择原料或恢复原料库数据。' });
  }
  if (base.percentSum < 100 - 0.5 || base.percentSum > 100 + 0.5) {
    warnings.push({
      level: 'warn',
      text: `基础配方百分比合计为 ${round2(base.percentSum)}%,不是 100%`,
      hint: '配方各行按占基础釉的重量百分比输入,合计应为 100%;塞格尔式为比例值不受总量影响,但称重单克数会按百分数直接换算。',
    });
  }
  if (seger.fluxMoleTotal <= 1e-12) {
    warnings.push({ level: 'error', text: '配方中没有任何助熔剂氧化物(K/Na/Li/Ca/Mg/Zn/Ba/Sr/Pb),无法构成塞格尔式', hint: '请加入长石、石灰石、白云石、滑石等助熔性原料。' });
  }
  if (formula.colorants.some((c) => {
    const m = getMaterial(materials, c.materialId);
    return m && m.category !== 'colorant' && m.category !== 'opacifier';
  })) {
    warnings.push({ level: 'info', text: '着色剂列表中包含非着色剂类原料', hint: '外加料一般只放氧化物着色剂/乳浊剂;基础熔剂应放在基础配方行中。' });
  }

  // 助熔剂组成提示
  const fluxShares = fluxShareSummary(seger);
  if (seger.fluxMoleTotal > 1e-12) {
    if (fluxShares.alkali > 0.62) {
      warnings.push({ level: 'info', text: `助熔剂中碱金属(K₂O+Na₂O+Li₂O)占 ${(fluxShares.alkali * 100).toFixed(0)}%,以长石/碱金属为主`, hint: '釉熔融快、光泽好,但热膨胀偏高,注意与坯体匹配。' });
    }
    if (fluxShares.calcia > 0.55) {
      warnings.push({ level: 'info', text: `助熔剂中 CaO 占 ${(fluxShares.calcia * 100).toFixed(0)}%,属石灰釉体系`, hint: '石灰釉高温黏度低、易流釉、光泽强;传统青釉常见。' });
    }
    if (fluxShares.magnesia > 0.35) {
      warnings.push({ level: 'info', text: `助熔剂中 MgO 占 ${(fluxShares.magnesia * 100).toFixed(0)}%,含镁较高`, hint: '镁能拓宽烧成范围、抑制开裂,高镁易促成无光/结晶。' });
    }
    if ((seger.b2o3 ?? 0) > 0.25) {
      warnings.push({ level: 'info', text: `B₂O₃ 相对摩尔数为 ${round2(seger.b2o3)},含硼较高`, hint: '硼是强助熔剂、显著降低成熟温度与膨胀;但硼砂含水、用量大时需注意烧失与窑炉腐蚀。' });
    }
  }

  // 范围检查转警告
  for (const c of checks) {
    if (c.level === 'error' || c.level === 'warn') {
      warnings.push({ level: c.level, text: c.message, hint: c.hint });
    }
  }
  if (cte.level === 'error' || cte.level === 'warn' || cte.level === 'info') {
    warnings.push({ level: cte.level, text: cte.message, hint: cte.hint });
  }

  // 原料贡献明细(供界面/报告)
  const materialContributions = formula.lines.map((line) => {
    const mat = getMaterial(materials, line.materialId);
    const oxides: Partial<Record<OxideKey, number>> = {};
    if (mat) {
      for (const [k, pct] of Object.entries(mat.oxides) as [OxideKey, number][]) {
        oxides[k] = (Number(line.percent) || 0) * pct / 100;
      }
    }
    return { materialId: line.materialId, name: mat?.name ?? '(已删除原料)', percent: Number(line.percent) || 0, oxides };
  });

  return { seger, checks, cte, warnings, materialContributions, colorantOxides: color.masses };
}

function rangeCheck(
  key: RangeCheck['key'], label: string, value: number, unit: string,
  r: [number, number], hint: string,
): RangeCheck {
  const [min, max] = r;
  const span = max - min;
  let level: WarningLevel = 'ok';
  let message = `落在${label === '铝硅比 Al₂O₃/SiO₂' ? '铝硅比' : label.replace(/\s.*$/, '')}常见范围 [${min}~${max}] 内`;
  if (value < min || value > max) {
    const below = value < min;
    const dist = below ? min - value : value - max;
    const severe = dist > span * 0.55;
    level = severe ? 'error' : 'warn';
    message = below
      ? `${label}=${round3(value)} 低于${min}~${max} 的常见范围(偏低)`
      : `${label}=${round3(value)} 高于${min}~${max} 的常见范围(偏高)`;
  }
  return { key, label, value: round3(value), unit, min, max, level, message, hint };
}

export function fluxShareSummary(seger: SegerFormula) {
  const f = seger.flux;
  const alkali = (f.K2O ?? 0) + (f.Na2O ?? 0) + (f.Li2O ?? 0);
  const calcia = f.CaO ?? 0;
  const magnesia = f.MgO ?? 0;
  const zinc = f.ZnO ?? 0;
  const other = (f.BaO ?? 0) + (f.SrO ?? 0) + (f.PbO ?? 0);
  return { alkali, calcia, magnesia, zinc, other };
}

/** Appen 加和法估算釉热膨胀系数 */
export function estimateCTE(
  oxideMasses: Partial<Record<OxideKey, number>>,
  bodyCTE: number,
): CteResult {
  const contributions: CteResult['contributions'] = [];
  let firedMass = 0;
  for (const key of Object.keys(oxideMasses) as OxideKey[]) {
    if (key === 'LOI') continue;
    firedMass += oxideMasses[key] ?? 0;
  }
  let glaze = 0;
  if (firedMass > 1e-12) {
    for (const key of Object.keys(oxideMasses) as OxideKey[]) {
      if (key === 'LOI') continue;
      const w = (oxideMasses[key] ?? 0) / firedMass;
      const k = OXIDES[key]?.cteK ?? 0;
      const c = w * k;
      glaze += c;
      if (c > 0.005) contributions.push({ key, cte: round3(c), weight: round3(w) });
    }
  }
  contributions.sort((a, b) => b.cte - a.cte);

  const delta = glaze - (Number(bodyCTE) || 0);
  let level: WarningLevel = 'ok';
  let message = `釉的估算热膨胀系数 α≈${glaze.toFixed(2)}×10⁻⁶/℃,坯体 α=${(Number(bodyCTE) || 0).toFixed(1)}×10⁻⁶/℃,差值 ${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`;
  let hint = '釉与坯膨胀匹配良好:冷却后釉层略带压应力,不易开裂。';

  if (delta >= 2.6) {
    level = 'error';
    message += ';釉比坯体大太多';
    hint = '冷却时釉收缩大于坯体,釉层受张应力,极可能出现龟裂/惊釉(开裂)。应提高 SiO₂、Al₂O₃ 比例,或减少 Na₂O、K₂O、CaO、PbO 等高膨胀助熔剂;也可换用膨胀更低的坯体。';
  } else if (delta >= 1.1) {
    level = 'warn';
    message += ';釉膨胀明显高于坯体';
    hint = '存在开裂(龟裂)风险。建议小幅增加石英/高岭土,或用部分 MgO、Li₂O、ZnO 替代 CaO/碱金属,并在试烧中重点检查出窑冷却阶段。';
  } else if (delta <= -1.8) {
    level = 'info';
    message += ';釉膨胀明显低于坯体';
    hint = '釉层受压、一般不易开裂;但若差值过大,可能出现剥釉(釉层剥落),可适当增加助熔剂。';
  }

  return { glazeCTE: round2(glaze), bodyCTE: Number(bodyCTE) || 0, delta: round2(delta), level, message, hint, contributions };
}

/* ---------------- 反算:目标塞格尔式 → 原料配比 ---------------- */

/** 默认参与反算的原料(典型釉用原料;按名称在 seed 中固定 id) */
export const DEFAULT_REVERSE_MATERIAL_IDS = [
  'mat_kfeldspar', 'mat_nfeldspar', 'mat_quartz', 'mat_kaolin',
  'mat_limestone', 'mat_dolomite', 'mat_talc', 'mat_zno', 'mat_borax',
];

/**
 * 用 NNLS 求解原料克数向量。
 * 矩阵 A[氧化物][原料] = 每克原料提供的氧化物摩尔数;
 * b[氧化物] = 目标塞格尔摩尔数(助熔剂基准和=1)。
 * 解出的克数按比例换算为配方百分比(总量尺度任意)。
 */
export function reverseSolve(
  target: TargetSeger,
  materials: Material[],
  allowedIds: string[],
): ReverseResult {
  // 归一化目标助熔剂
  const fluxEntries = (Object.entries(target.flux) as [OxideKey, number][])
    .filter(([, v]) => Number.isFinite(v) && v > 0);
  const fluxSum = fluxEntries.reduce((s, [, v]) => s + v, 0);
  const targetFlux: Partial<Record<OxideKey, number>> = {};
  for (const [k, v] of fluxEntries) targetFlux[k] = fluxSum > 1e-9 ? v / fluxSum : v;

  const targetOxides: OxideKey[] = [];
  const targetVec: number[] = [];
  for (const f of FLUX_OXIDES) {
    targetOxides.push(f);
    targetVec.push(targetFlux[f] ?? 0);
  }
  targetOxides.push('Al2O3'); targetVec.push(Number(target.al2o3) || 0);
  targetOxides.push('SiO2'); targetVec.push(Number(target.sio2) || 0);
  if ((Number(target.b2o3) || 0) > 0) {
    targetOxides.push('B2O3'); targetVec.push(Number(target.b2o3) || 0);
  }

  const candidates = allowedIds
    .map((id) => getMaterial(materials, id))
    .filter((m): m is Material => !!m);

  const A: number[][] = targetOxides.map((o) =>
    candidates.map((mat) => {
      const pct = mat.oxides[o] ?? 0;
      const mm = OXIDES[o]?.molarMass ?? 1;
      return pct / 100 / mm; // mol oxide per g material
    }),
  );

  const x = nnls(A, targetVec);
  const totalX = x.reduce((s, v) => s + v, 0);

  const lines: RecipeLine[] = [];
  const warnings: string[] = [];
  if (totalX <= 1e-9) {
    warnings.push('求解失败:所选原料无法凑出目标化学式,请增加可选原料(如长石、石英、高岭土、石灰石)。');
  } else {
    candidates.forEach((mat, j) => {
      const pct = (x[j] / totalX) * 100;
      if (pct >= 0.05) {
        lines.push({ id: uid('line'), materialId: mat.id, percent: round2(pct) });
      }
    });
    // 归一化修正到 100
    const sum = lines.reduce((s, l) => s + l.percent, 0);
    if (sum > 0) lines.forEach((l) => { l.percent = round2((l.percent / sum) * 100); });
  }

  // 用正向引擎校验解出的配方
  const pseudoFormula: Formula = {
    id: 'reverse_preview', name: '反算预览', firingTempC: 1200, glazeType: 'glossy',
    bodyCTE: 6.5, lines, colorants: [], records: [], createdAt: '', updatedAt: '',
  };
  const analysis = analyzeFormula(pseudoFormula, materials);
  const achieved = analysis.seger;

  // 偏差与匹配度
  const deviations: ReverseResult['deviations'] = [];
  const consider: { key: OxideKey; t: number; a: number }[] = [];
  for (const f of FLUX_OXIDES) {
    const t = targetFlux[f] ?? 0;
    const a = achieved.flux[f] ?? 0;
    if (t > 0.001 || a > 0.001) consider.push({ key: f, t, a });
  }
  consider.push({ key: 'Al2O3', t: Number(target.al2o3) || 0, a: achieved.al2o3 });
  consider.push({ key: 'SiO2', t: Number(target.sio2) || 0, a: achieved.sio2 });
  if ((Number(target.b2o3) || 0) > 0) consider.push({ key: 'B2O3', t: Number(target.b2o3) || 0, a: achieved.b2o3 });

  let errSum = 0;
  for (const c of consider) {
    const denom = Math.max(Math.abs(c.t), 0.12);
    const rel = Math.abs(c.a - c.t) / denom;
    errSum += rel;
    deviations.push({ key: c.key, target: round3(c.t), achieved: round3(c.a), relError: round3(rel) });
  }
  const meanErr = consider.length ? errSum / consider.length : 1;
  const matchScore = clamp(Math.round(100 * (1 - meanErr)), 0, 100);

  const residual = Math.sqrt(
    targetOxides.reduce((s, o, i) => {
      let ax = 0;
      for (let j = 0; j < candidates.length; j++) ax += A[i][j] * x[j];
      const r = targetVec[i] - ax;
      return s + r * r;
    }, 0),
  );

  if (matchScore < 75) {
    const bad = deviations.filter((d) => d.relError > 0.25).map((d) => `${OXIDES[d.key].formula} 偏差 ${(d.relError * 100).toFixed(0)}%`);
    warnings.push(`匹配度 ${matchScore} 分,偏差较大的氧化物:${bad.join('、') || '整体'}`);
    warnings.push('建议:勾选更多同类原料(如另一种长石、白云石/滑石),或放宽目标范围;反算结果仍需试烧验证。');
  } else if (matchScore < 92) {
    warnings.push(`匹配度 ${matchScore} 分:化学式基本接近,可填入后用"换原料配平"或手工微调。`);
  }

  return { lines, achieved, target, deviations, matchScore, residual: round3(residual), warnings };
}

/** 换原料:以当前配方的塞格尔式为目标,在"其余原料 + 新原料 + 常用调节料"中重新配平 */
export function substituteMaterial(
  formula: Formula,
  materials: Material[],
  oldMaterialId: string,
  newMaterialId: string,
): ReverseResult {
  const analysis = analyzeFormula(formula, materials);
  const target: TargetSeger = {
    flux: { ...analysis.seger.flux },
    al2o3: analysis.seger.al2o3,
    sio2: analysis.seger.sio2,
    b2o3: analysis.seger.b2o3 > 0.01 ? analysis.seger.b2o3 : undefined,
  };
  const ids = new Set<string>();
  for (const line of formula.lines) {
    if (line.materialId !== oldMaterialId) ids.add(line.materialId);
  }
  ids.add(newMaterialId);
  // 加入常用"调节料",帮助 solver 补偿成分差异
  for (const adjuster of ['mat_quartz', 'mat_kaolin', 'mat_limestone']) {
    if (getMaterial(materials, adjuster)) ids.add(adjuster);
  }
  return reverseSolve(target, materials, [...ids]);
}

/** 简单的等质量直接替换(不重新配平),用于对比 */
export function directSwapLines(formula: Formula, oldMaterialId: string, newMaterialId: string): RecipeLine[] {
  return formula.lines.map((l) => (l.materialId === oldMaterialId ? { ...l, materialId: newMaterialId } : { ...l }));
}

/* ---------------- 称重单 ---------------- */

export function buildWeighSheet(
  formula: Formula,
  materials: Material[],
  batchGrams: number,
  date: string,
  studioName: string,
  preparedBy?: string,
): WeighSheet {
  const G = Number(batchGrams) > 0 ? Number(batchGrams) : 1000;
  const lines: WeighLine[] = [];
  let baseTotal = 0;
  let colorTotal = 0;

  for (const line of formula.lines) {
    const mat = getMaterial(materials, line.materialId);
    const p = Number(line.percent) || 0;
    const grams = round2((G * p) / 100);
    baseTotal += grams;
    lines.push({
      kind: 'base',
      materialId: line.materialId,
      name: mat?.name ?? '(原料已删除)',
      category: mat?.category ?? 'auxiliary',
      percent: p,
      grams,
      note: mat?.aliases,
    });
  }
  for (const c of formula.colorants) {
    const mat = getMaterial(materials, c.materialId);
    const a = Number(c.additionPercent) || 0;
    const grams = round2((G * a) / 100); // 外加:以基础釉总重为基准
    colorTotal += grams;
    lines.push({
      kind: 'colorant',
      materialId: c.materialId,
      name: mat?.name ?? '(原料已删除)',
      category: mat?.category ?? 'colorant',
      percent: a,
      grams,
      note: '外加',
    });
  }

  return {
    studioName: studioName || '陶艺工作室',
    formulaName: formula.name,
    formulaCode: formula.code,
    batchGrams: G,
    date,
    firingTempC: formula.firingTempC,
    cone: formula.cone,
    glazeType: formula.glazeType,
    lines,
    baseTotalGrams: round2(baseTotal),
    colorantTotalGrams: round2(colorTotal),
    grandTotalGrams: round2(baseTotal + colorTotal),
    note: formula.note,
    preparedBy,
  };
}

/** 新建空配方工厂 */
export function emptyFormula(): Formula {
  const now = new Date().toISOString();
  return {
    id: uid('f'),
    name: '未命名配方',
    code: '',
    glazeFamily: '',
    firingTempC: 1240,
    cone: '锥6',
    glazeType: 'glossy',
    bodyCTE: 6.6,
    lines: [],
    colorants: [],
    note: '',
    source: '',
    records: [],
    createdAt: now,
    updatedAt: now,
  };
}
