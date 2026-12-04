/**
 * 化学核心自检:遍历种子配方输出塞格尔式/范围/膨胀,并做反算闭环验证。
 * 运行: npm run selftest  (先 npm run build)
 */
import { SEED_MATERIALS, SEED_FORMULAS } from './seed';
import { analyzeFormula, reverseSolve, substituteMaterial, buildWeighSheet } from './chemistry';
import { OXIDES } from './oxides';

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) { failures++; console.error(`  ✗ ASSERT FAIL: ${msg}`); }
}

console.log('=== 原料库 ===');
console.log(`原料 ${SEED_MATERIALS.length} 种;配方 ${SEED_FORMULAS.length} 个`);
for (const m of SEED_MATERIALS) {
  const sum = Object.values(m.oxides).reduce((s, v) => s + (v ?? 0), 0);
  if (sum < 97 || sum > 103) console.warn(`  ! ${m.name} 成分合计 ${sum.toFixed(1)}%`);
}

console.log('\n=== 配方正向分析 ===');
for (const f of SEED_FORMULAS) {
  const a = analyzeFormula(f, SEED_MATERIALS);
  const s = a.seger;
  const fluxStr = Object.entries(s.flux)
    .map(([k, v]) => `${OXIDES[k as keyof typeof OXIDES].formula}=${(v ?? 0).toFixed(2)}`)
    .join(' ');
  const sumLines = f.lines.reduce((t, l) => t + l.percent, 0);
  console.log(
    `\n■ ${f.code} ${f.name} [${f.firingTempC}℃ ${f.glazeType === 'glossy' ? '光亮' : '无光'}] 行合计=${sumLines}`,
  );
  console.log(`  助熔归一: ${fluxStr}  (Σ=${Object.values(s.flux).reduce((t, v) => t + (v ?? 0), 0).toFixed(4)})`);
  console.log(`  Al2O3=${s.al2o3.toFixed(3)}  SiO2=${s.sio2.toFixed(3)}  Al/Si=${s.alSiRatio.toFixed(3)}  B2O3=${s.b2o3.toFixed(3)}`);
  console.log(`  CTE 釉=${a.cte.glazeCTE} 坯=${a.cte.bodyCTE} Δ=${a.cte.delta} [${a.cte.level}]`);
  const bad = a.checks.filter((c) => c.level !== 'ok');
  for (const c of bad) console.log(`  ⚠ [${c.level}] ${c.message} (范围 ${c.min}~${c.max})`);
  const errs = a.warnings.filter((w) => w.level === 'error');
  for (const w of errs) console.log(`  ✗ [error] ${w.text}`);
  assert(Math.abs(Object.values(s.flux).reduce((t, v) => t + (v ?? 0), 0) - 1) < 1e-6 || s.fluxMoleTotal === 0,
    `${f.id} 助熔剂归一不为 1`);
  assert(sumLines === 100, `${f.id} 基础行百分比合计 ${sumLines} ≠ 100`);
  assert(s.fluxMoleTotal > 0, `${f.id} 无助熔剂`);
  assert(a.cte.glazeCTE > 2 && a.cte.glazeCTE < 14, `${f.id} CTE 越界 ${a.cte.glazeCTE}`);
}

console.log('\n=== 反算闭环(以老方-01 的塞格尔式为目标)===');
{
  const f1 = SEED_FORMULAS[0];
  const a1 = analyzeFormula(f1, SEED_MATERIALS);
  const target = {
    flux: { ...a1.seger.flux },
    al2o3: a1.seger.al2o3,
    sio2: a1.seger.sio2,
  };
  const allowed = ['mat_kfeldspar', 'mat_quartz', 'mat_kaolin', 'mat_limestone', 'mat_nfeldspar', 'mat_dolomite'];
  const r = reverseSolve(target, SEED_MATERIALS, allowed);
  console.log('  反算配方:');
  for (const l of r.lines) {
    const m = SEED_MATERIALS.find((x) => x.id === l.materialId);
    console.log(`    ${m?.name ?? l.materialId}: ${l.percent}%`);
  }
  console.log(`  匹配度=${r.matchScore} 残差=${r.residual}`);
  console.log(`  目标 Al=${target.al2o3.toFixed(3)} Si=${target.sio2.toFixed(3)} → 得到 Al=${r.achieved.al2o3.toFixed(3)} Si=${r.achieved.sio2.toFixed(3)}`);
  for (const d of r.deviations) {
    if (d.relError > 0.15) console.log(`    偏差 ${OXIDES[d.key].formula}: 目标${d.target} 得到${d.achieved} 相对${(d.relError * 100).toFixed(0)}%`);
  }
  for (const w of r.warnings) console.log(`  · ${w}`);
  assert(r.matchScore >= 70, `反算匹配度过低: ${r.matchScore}`);
  assert(r.lines.length >= 3, '反算行数过少');
}

console.log('\n=== 换料配平(老方-14 钠长石→钾长石)===');
{
  const f14 = SEED_FORMULAS.find((f) => f.id === 'f_lf14')!;
  const r = substituteMaterial(f14, SEED_MATERIALS, 'mat_nfeldspar', 'mat_kfeldspar');
  console.log('  配平后配方:');
  for (const l of r.lines) {
    const m = SEED_MATERIALS.find((x) => x.id === l.materialId);
    console.log(`    ${m?.name ?? l.materialId}: ${l.percent}%`);
  }
  console.log(`  匹配度=${r.matchScore}`);
  const before = analyzeFormula(f14, SEED_MATERIALS).seger;
  console.log(`  换前 Al=${before.al2o3.toFixed(3)} Si=${before.sio2.toFixed(3)} K=${(before.flux.K2O ?? 0).toFixed(2)} Na=${(before.flux.Na2O ?? 0).toFixed(2)}`);
  console.log(`  换后 Al=${r.achieved.al2o3.toFixed(3)} Si=${r.achieved.sio2.toFixed(3)} K=${(r.achieved.flux.K2O ?? 0).toFixed(2)} Na=${(r.achieved.flux.Na2O ?? 0).toFixed(2)}`);
  assert(r.matchScore >= 60, `换料配平匹配度过低: ${r.matchScore}`);
}

console.log('\n=== 称重单(老方-06, 1000g)===');
{
  const f6 = SEED_FORMULAS.find((f) => f.id === 'f_lf06')!;
  const sheet = buildWeighSheet(f6, SEED_MATERIALS, 1000, '2026-12-05', '泥火陶艺工作室', '学员甲');
  for (const l of sheet.lines) console.log(`  [${l.kind === 'base' ? '基础' : '外加'}] ${l.name.padEnd(10)} ${l.percent.toString().padStart(5)}% → ${l.grams} g`);
  console.log(`  基础合计 ${sheet.baseTotalGrams}g + 着色剂 ${sheet.colorantTotalGrams}g = ${sheet.grandTotalGrams}g`);
  assert(Math.abs(sheet.baseTotalGrams - 1000) < 0.5, '基础称重合计应为 1000g');
  // CoO 0.9% 外加 → 9g
  const co = sheet.lines.find((l) => l.materialId === 'mat_coo');
  assert(!!co && Math.abs(co.grams - 9) < 0.01, `CoO 外加克数错误: ${co?.grams}`);
}

console.log('\n=== 目标范围判定抽样 ===');
{
  // 故意构造一个严重高硅低铝配方,应触发 warn/error
  const weird = {
    ...SEED_FORMULAS[0], id: 'weird',
    lines: [
      { id: 'w1', materialId: 'mat_quartz', percent: 80 },
      { id: 'w2', materialId: 'mat_kfeldspar', percent: 20 },
    ],
    colorants: [],
  };
  const a = analyzeFormula(weird, SEED_MATERIALS);
  console.log(`  极端配方 Al=${a.seger.al2o3.toFixed(2)} Si=${a.seger.sio2.toFixed(2)}`);
  console.log(`  警告数=${a.warnings.length}`);
  assert(a.warnings.length >= 2, '极端配方应产生多条范围/膨胀警告');
}

if (failures > 0) {
  console.error(`\n自检失败: ${failures} 项断言未通过`);
  process.exit(1);
}
console.log('\n✓ 化学核心自检全部通过');
