import { DEFAULT_MATERIALS, DEFAULT_RECIPES } from '../src/shared/defaultData';
import { recipeMoles, toUnity, expansionAlpha, siAlRatio, glazeWarnings } from '../src/shared/glaze';
import { solveForFormula } from '../src/shared/solver';

// 1. 透明釉的塞格式：助熔剂必须归一为 1
const r = DEFAULT_RECIPES[0];
const { base } = recipeMoles(r, DEFAULT_MATERIALS);
const f = toUnity(base);
const fluxSum = Object.values(f.fluxes).reduce((a, b) => a + b, 0);
console.log('配方:', r.name);
console.log('  助熔剂合计 =', fluxSum.toFixed(9));
console.log('  助熔剂 =', Object.entries(f.fluxes).map(([k, v]) => `${k}:${v.toFixed(3)}`).join(' '));
console.log('  Al2O3 =', f.al2o3.toFixed(3), ' SiO2 =', f.sio2.toFixed(3), ' 硅铝比 =', siAlRatio(f).toFixed(2));
console.log('  估算膨胀系数 =', (expansionAlpha(base) * 1e6).toFixed(2), '×10^-6/K');
if (Math.abs(fluxSum - 1) > 1e-9) throw new Error('助熔剂未归一为 1');

// 2. 提示检查
const warns = glazeWarnings(f, r.cone, r.glazeType, 6.5, expansionAlpha(base) * 1e6);
console.log('  提示:', warns.length ? warns : '（无，全部在范围内）');

// 3. 反算往返：以透明釉的釉式为目标，用同样的原料应解回原来的百分比
const ids = r.base.map((l) => l.materialId);
const sol = solveForFormula(f, ids, DEFAULT_MATERIALS);
if (!sol) throw new Error('反算求解失败');
let maxDev = 0;
for (let i = 0; i < sol.materialIds.length; i++) {
  const orig = r.base.find((l) => l.materialId === sol.materialIds[i])?.percent ?? 0;
  const dev = Math.abs(orig - sol.weights[i]);
  maxDev = Math.max(maxDev, dev);
  console.log(`  ${sol.materialIds[i]}: 原 ${orig}% -> 解出 ${sol.weights[i].toFixed(2)}%`);
}
console.log('反算往返最大偏差 =', maxDev.toFixed(3), '%');
if (maxDev > 0.5) throw new Error('反算偏差过大');

// 4. 换料模拟：把钾长石换成钠长石，应仍能有解（其余原料补偿）
const swapIds = ids.map((id) => (id === 'mat-kfeldspar' ? 'mat-nafeldspar' : id));
const sol2 = solveForFormula(f, swapIds, DEFAULT_MATERIALS);
console.log('换料（钾长石->钠长石）:', sol2 ? '有解 ' + sol2.weights.map((w) => w.toFixed(1)).join('/') : '无解');
if (!sol2) throw new Error('换料求解失败');

// 5. 全部老配方都能算出釉式
for (const rr of DEFAULT_RECIPES) {
  const { base: b2 } = recipeMoles(rr, DEFAULT_MATERIALS);
  const f2 = toUnity(b2);
  const fs = Object.values(f2.fluxes).reduce((a, x) => a + x, 0);
  if (Math.abs(fs - 1) > 1e-9) throw new Error(`${rr.name} 助熔剂未归一`);
  console.log(`${rr.name}: Al2O3=${f2.al2o3.toFixed(2)} SiO2=${f2.sio2.toFixed(2)} 硅铝比=${siAlRatio(f2).toFixed(1)} α=${(expansionAlpha(b2) * 1e6).toFixed(2)}`);
}

console.log('\n全部检查通过 OK');
