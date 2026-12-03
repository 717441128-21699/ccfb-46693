/** 氧化物分子量 (g/mol) */
export const MW: Record<string, number> = {
  K2O: 94.196,
  Na2O: 61.9789,
  Li2O: 29.8814,
  CaO: 56.0774,
  MgO: 40.3044,
  BaO: 153.326,
  SrO: 103.62,
  ZnO: 81.379,
  B2O3: 69.6202,
  Al2O3: 101.9613,
  SiO2: 60.0843,
  TiO2: 79.8788,
  ZrO2: 123.2228,
  SnO2: 150.7088,
  P2O5: 141.9445,
  Fe2O3: 159.6882,
  CuO: 79.545,
  CoO: 74.9326,
  MnO2: 86.9368,
  Cr2O3: 151.9904,
  NiO: 74.6928,
};

/** 塞格式中归入"助熔剂"一列（R2O + RO，含 B2O3）的氧化物 */
export const FLUX_OXIDES = ['K2O', 'Na2O', 'Li2O', 'CaO', 'MgO', 'BaO', 'SrO', 'ZnO', 'B2O3'];

export const COLORANT_OXIDES = ['Fe2O3', 'CuO', 'CoO', 'MnO2', 'Cr2O3', 'NiO'];

/** 界面展示顺序 */
export const ALL_OXIDES = [
  'K2O', 'Na2O', 'Li2O', 'CaO', 'MgO', 'BaO', 'SrO', 'ZnO', 'B2O3',
  'Al2O3', 'SiO2', 'TiO2', 'ZrO2', 'SnO2', 'P2O5',
  'Fe2O3', 'CuO', 'CoO', 'MnO2', 'Cr2O3', 'NiO',
];

export const OXIDE_LABEL: Record<string, string> = {
  K2O: '氧化钾', Na2O: '氧化钠', Li2O: '氧化锂',
  CaO: '氧化钙', MgO: '氧化镁', BaO: '氧化钡', SrO: '氧化锶',
  ZnO: '氧化锌', B2O3: '氧化硼',
  Al2O3: '氧化铝', SiO2: '二氧化硅',
  TiO2: '二氧化钛', ZrO2: '二氧化锆', SnO2: '二氧化锡', P2O5: '五氧化二磷',
  Fe2O3: '氧化铁', CuO: '氧化铜', CoO: '氧化钴',
  MnO2: '二氧化锰', Cr2O3: '氧化铬', NiO: '氧化镍',
};

/**
 * 各氧化物的摩尔热膨胀系数（×10^-7/K，Appen 经验系数，仅供估算对比）。
 * 釉的膨胀系数 ≈ Σ(氧化物摩尔分数 × 系数)。
 * 系数单位 ×10^-6/K 每摩尔分数（Appen 经验系数量级，仅供估算对比）；
 * 标定参照：钠钙玻璃 ≈ 9×10^-6/K，典型高温釉 5–7×10^-6/K。
 */
export const EXPANSION_COEFF: Record<string, number> = {
  SiO2: 0.8, Al2O3: 1.7, B2O3: 0.5,
  Na2O: 45.0, K2O: 55.0, Li2O: 40.0,
  CaO: 20.0, MgO: 6.0, BaO: 15.0, SrO: 16.0, ZnO: 9.0,
  TiO2: 5.0, ZrO2: 2.5, SnO2: 2.5, P2O5: 4.0,
  Fe2O3: 6.0, CuO: 8.0, CoO: 8.0, MnO2: 8.0, Cr2O3: 6.0, NiO: 8.0,
};

const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅' };

/** K2O -> K₂O */
export function fmtOxide(formula: string): string {
  return formula.replace(/\d/g, (d) => SUB[d] ?? d);
}
