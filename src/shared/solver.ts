import { Material } from './types';
import { molesPerGram, UnityFormula } from './glaze';
import { FLUX_OXIDES } from './oxides';

/** 高斯-约当消元解 n×n 线性方程组，奇异时返回 null */
function solveSquare(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    const tmp = M[col];
    M[col] = M[piv];
    M[piv] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

/** 最小二乘（法方程 + 微小正则化），行数可多于或少于未知数个数 */
export function leastSquares(rows: number[][], rhs: number[], n: number): number[] | null {
  const AtA: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const Atb = new Array(n).fill(0);
  for (let r = 0; r < rows.length; r++) {
    for (let i = 0; i < n; i++) {
      Atb[i] += rows[r][i] * rhs[r];
      for (let j = 0; j < n; j++) AtA[i][j] += rows[r][i] * rows[r][j];
    }
  }
  for (let i = 0; i < n; i++) AtA[i][i] += 1e-9;
  return solveSquare(AtA, Atb);
}

export interface SolveResult {
  /** 与 materialIds 对应的重量百分比，合计 100 */
  weights: number[];
  materialIds: string[];
}

/**
 * 由目标塞格式反算原料配比。
 *
 * 对每种氧化物 o 列方程：Σ wᵢ·mᵢₒ = tₒ · Σ wᵢ·fᵢ
 * （mᵢₒ 为每克原料 i 含氧化物 o 的摩尔数，fᵢ 为每克原料 i 的助熔剂总摩尔数，
 *   tₒ 为目标釉式中 o 的摩尔数），再加 Σ wᵢ = 1，最小二乘求解。
 * 出现负重量时把该原料踢出（置 0）重解，直到全部非负。
 */
export function solveForFormula(
  target: UnityFormula,
  materialIds: string[],
  mats: Material[],
): SolveResult | null {
  const index = new Map(mats.map((m) => [m.id, m]));
  const ids = materialIds.filter((id) => index.has(id));
  if (ids.length === 0) return null;

  // 约束的氧化物：全部助熔剂（未指定的视为 0）+ Al2O3 + SiO2 + 目标里列出的其他氧化物
  const constraints: { ox: string; t: number }[] = [];
  for (const o of FLUX_OXIDES) constraints.push({ ox: o, t: target.fluxes[o] || 0 });
  constraints.push({ ox: 'Al2O3', t: target.al2o3 });
  constraints.push({ ox: 'SiO2', t: target.sio2 });
  for (const o of Object.keys(target.others)) constraints.push({ ox: o, t: target.others[o] });

  const active = [...ids];
  for (let attempt = 0; attempt <= ids.length; attempt++) {
    const mpg = active.map((id) => molesPerGram(index.get(id)!));
    const fluxPerGram = mpg.map((v) => FLUX_OXIDES.reduce((s, o) => s + (v[o] || 0), 0));
    const rows: number[][] = [];
    const rhs: number[] = [];
    for (const { ox, t } of constraints) {
      rows.push(mpg.map((v, i) => (v[ox] || 0) - t * fluxPerGram[i]));
      rhs.push(0);
    }
    rows.push(active.map(() => 1));
    rhs.push(1);
    const w = leastSquares(rows, rhs, active.length);
    if (!w) return null;
    const minVal = Math.min(...w);
    if (minVal >= -1e-6) {
      const clamped = w.map((x) => Math.max(0, x));
      const sum = clamped.reduce((a, b) => a + b, 0) || 1;
      return { weights: clamped.map((x) => (x / sum) * 100), materialIds: [...active] };
    }
    // 踢出负得最多的原料后重解
    active.splice(w.indexOf(minVal), 1);
    if (active.length === 0) return null;
  }
  return null;
}
