/**
 * 非负最小二乘(NNLS),Lawson–Hanson 活动集算法的紧凑实现。
 * 用于"目标塞格尔式 → 原料配比"和"换原料后保持化学式"的配平计算。
 * 矩阵规模很小(氧化物行 × 原料列),直接用高斯消元求无约束最小二乘。
 */

/** 解 min ||A x - b||²,subject to x >= 0。A 为 m×n(行优先 number[][])。 */
export function nnls(A: number[][], b: number[], tol = 1e-10, maxIter = 500): number[] {
  const m = A.length;
  const n = A[0]?.length ?? 0;
  const x = new Array<number>(n).fill(0);
  if (m === 0 || n === 0) return x;

  // P: 允许为正的列(被动集);Z: 固定为 0 的列(主动集)
  const P = new Array<boolean>(n).fill(false);
  const Z = new Array<boolean>(n).fill(true);
  let iter = 0;

  const residualNorm = () => {
    let s = 0;
    for (let i = 0; i < m; i++) {
      let ax = 0;
      for (let j = 0; j < n; j++) ax += A[i][j] * x[j];
      const r = b[i] - ax;
      s += r * r;
    }
    return Math.sqrt(s);
  };

  while (iter++ < maxIter) {
    // 对偶向量 w = A^T (b - A x)
    const w = new Array<number>(n).fill(0);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < m; i++) {
        let ax = 0;
        for (let k = 0; k < n; k++) ax += A[i][k] * x[k];
        s += A[i][j] * (b[i] - ax);
      }
      w[j] = s;
    }

    // Z 中最大的 w 若 <= tol*尺度,则最优
    let jStar = -1;
    let wMax = 0;
    for (let j = 0; j < n; j++) {
      if (Z[j] && w[j] > wMax) {
        wMax = w[j];
        jStar = j;
      }
    }
    const scale = Math.max(1, residualNorm());
    if (jStar === -1 || wMax <= tol * scale) break;

    P[jStar] = true;
    Z[jStar] = false;

    // 在 P 上解无约束最小二乘
    let xNew = lstsqActive(A, b, P);

    // 若出现负分量,沿 x -> xNew 方向移动到第一个边界
    while (xNew.some((v, j) => P[j] && v <= 1e-12)) {
      let alpha = 1;
      for (let j = 0; j < n; j++) {
        if (P[j] && xNew[j] <= 1e-12) {
          const denom = x[j] - xNew[j];
          if (denom > 1e-18) alpha = Math.min(alpha, x[j] / denom);
        }
      }
      for (let j = 0; j < n; j++) {
        if (P[j]) x[j] = x[j] + alpha * (xNew[j] - x[j]);
      }
      for (let j = 0; j < n; j++) {
        if (P[j] && x[j] <= 1e-10) {
          x[j] = 0;
          P[j] = false;
          Z[j] = true;
        }
      }
      xNew = lstsqActive(A, b, P);
    }
    for (let j = 0; j < n; j++) if (P[j]) x[j] = Math.max(0, xNew[j]);
  }

  // 清掉数值噪声
  for (let j = 0; j < n; j++) if (x[j] < 1e-9) x[j] = 0;
  return x;
}

/** 仅在 active(为 true)列上求解超定最小二乘:正规方程 + 高斯消元 */
function lstsqActive(A: number[][], b: number[], active: boolean[]): number[] {
  const m = A.length;
  const n = A[0].length;
  const cols: number[] = [];
  for (let j = 0; j < n; j++) if (active[j]) cols.push(j);
  const k = cols.length;
  const x = new Array<number>(n).fill(0);
  if (k === 0) return x;

  // G = C^T C (k×k), rhs = C^T b
  const G: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const rhs = new Array<number>(k).fill(0);
  for (let ci = 0; ci < k; ci++) {
    const j = cols[ci];
    for (let i = 0; i < m; i++) rhs[ci] += A[i][j] * b[i];
    for (let cj = 0; cj < k; cj++) {
      const jj = cols[cj];
      let s = 0;
      for (let i = 0; i < m; i++) s += A[i][j] * A[i][jj];
      G[ci][cj] = s;
    }
  }
  // 加微小正则防止奇异
  for (let i = 0; i < k; i++) G[i][i] += 1e-10;

  const sol = gaussianSolve(G, rhs);
  for (let ci = 0; ci < k; ci++) x[cols[ci]] = sol[ci];
  return x;
}

function gaussianSolve(M: number[][], rhs: number[]): number[] {
  const n = M.length;
  const a = M.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
    if (Math.abs(a[piv][col]) < 1e-14) {
      // 奇异:返回 0(调用方活动集会处理)
      return new Array<number>(n).fill(0);
    }
    [a[col], a[piv]] = [a[piv], a[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col] / a[col][col];
      for (let c = col; c <= n; c++) a[r][c] -= factor * a[col][c];
    }
  }
  // Gauss-Jordan 后矩阵对角化:解_i = 增广列 / 对角元
  return a.map((row, i) => row[n] / row[i]);
}
