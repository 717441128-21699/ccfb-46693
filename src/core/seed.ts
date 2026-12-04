/**
 * 内置种子数据:一批常用原料(化学成分按典型矿物料分析值编排)
 * 与 15 个"手抄本老配方"(含若干历史试烧记录)。
 * 首次启动且本地数据文件不存在时写入用户数据目录。
 * 化学成分 wt% 为教学/估算用典型值,实际应以本厂来料化验报告为准。
 */
import type { DbShape, Material, Formula, FiringRecord } from './types';

const now = '2026-11-20T09:00:00.000Z';

function mat(
  id: string, name: string, category: Material['category'],
  oxides: Material['oxides'], note?: string, aliases?: string,
): Material {
  return {
    id, name, category, aliases, oxides, note,
    builtin: true, createdAt: now, updatedAt: now,
  };
}

export const SEED_MATERIALS: Material[] = [
  // ---------------- 长石类 ----------------
  mat('mat_kfeldspar', '钾长石', 'feldspar',
    { SiO2: 65.8, Al2O3: 18.2, K2O: 12.2, Na2O: 2.6, Fe2O3: 0.25, CaO: 0.4, MgO: 0.15, LOI: 0.4 },
    '典型钾长石(KAlSi3O8)风化矿,助熔主力,熔融区间宽、釉面温润。', 'K-feldspar / 长石'),
  mat('mat_nfeldspar', '钠长石', 'feldspar',
    { SiO2: 68.0, Al2O3: 18.5, Na2O: 10.2, K2O: 1.5, CaO: 0.9, Fe2O3: 0.2, LOI: 0.7 },
    '钠长石(Albite),助熔温度比钾长石略低,黏度低、光泽亮,膨胀偏大。', 'Albite / 钠长石'),
  mat('mat_lifeldspar', '锂长石', 'feldspar',
    { SiO2: 76.5, Al2O3: 16.8, Li2O: 4.6, Na2O: 0.6, K2O: 0.5, Fe2O3: 0.2, LOI: 0.8 },
    '透锂长石(Petalite),含锂,可降低膨胀与烧成温度、改善热稳定性。', 'Petalite / 锂辉石类'),
  mat('mat_nepheline', '霞石正长岩', 'feldspar',
    { SiO2: 59.5, Al2O3: 23.5, Na2O: 8.5, K2O: 5.5, CaO: 1.2, MgO: 0.4, Fe2O3: 0.3, TiO2: 0.1, LOI: 0.5 },
    '霞石正长岩,铝钠钾都高,助熔强且带来较高铝,常用于低温/快烧釉。', 'Nepheline Syenite'),

  // ---------------- 硅质 ----------------
  mat('mat_quartz', '石英粉', 'silica',
    { SiO2: 98.6, Al2O3: 0.6, Fe2O3: 0.15, LOI: 0.65 },
    '水洗石英/硅石粉,釉中网络形成体,提高硬度、耐酸与熔融温度。', 'Quartz / 硅石'),

  // ---------------- 黏土 ----------------
  mat('mat_kaolin', '高岭土', 'clay',
    { SiO2: 46.8, Al2O3: 37.2, LOI: 14.4, K2O: 0.4, Na2O: 0.15, Fe2O3: 0.5, TiO2: 0.25, CaO: 0.2, MgO: 0.1 },
    '水洗苏州高岭土(高岭石为主),提供 Al2O3 与悬浮性;烧失约 14%。', 'Kaolin / 苏州土'),
  mat('mat_ballclay', '球黏土', 'clay',
    { SiO2: 52.0, Al2O3: 30.0, LOI: 12.5, Fe2O3: 1.8, TiO2: 1.0, K2O: 1.6, Na2O: 0.3, CaO: 0.4, MgO: 0.4 },
    '高塑性球黏土(木节土),增强生坯强度与釉浆悬浮,含铁钛较高。', 'Ball Clay / 木节土'),

  // ---------------- 熔剂原料 ----------------
  mat('mat_limestone', '石灰石', 'flux',
    { CaO: 55.4, LOI: 43.6, MgO: 0.6, SiO2: 0.3, Fe2O3: 0.1 },
    '方解石(CaCO3),石灰釉主熔剂,高温降黏强、易流釉;烧失为 CO2。', 'Limestone / 方解石'),
  mat('mat_dolomite', '白云石', 'flux',
    { CaO: 30.4, MgO: 21.6, LOI: 47.0, SiO2: 0.6, Fe2O3: 0.2, Al2O3: 0.2 },
    '白云石 CaMg(CO3)2,同时引入 CaO 与 MgO,拓宽烧成范围、促无光结晶。', 'Dolomite'),
  mat('mat_talc', '滑石', 'flux',
    { MgO: 31.5, SiO2: 62.5, LOI: 5.0, CaO: 0.5, Fe2O3: 0.3, Al2O3: 0.2 },
    '滑石(含水硅酸镁),引镁助熔、降低膨胀,是无光釉与日用瓷常用料。', 'Talc / 滑石块粉'),
  mat('mat_wollastonite', '硅灰石', 'flux',
    { CaO: 48.0, SiO2: 51.5, Fe2O3: 0.2, Al2O3: 0.3 },
    '硅灰石 CaSiO3,不含烧失、配方稳定,提供钙与硅,可减少釉面针孔。', 'Wollastonite'),
  mat('mat_zno', '氧化锌', 'flux',
    { ZnO: 99.2, Al2O3: 0.3, Fe2O3: 0.2, SiO2: 0.3 },
    '锌白,强助熔兼乳浊/促结晶,增光、拓宽熔融范围;用量过高易缩釉。', 'Zinc Oxide / 锌氧粉'),
  mat('mat_borax', '硼砂', 'flux',
    { Na2O: 16.2, B2O3: 36.6, LOI: 47.2 },
    '十水硼砂,低温强助熔,显著降成熟温度与膨胀;含水高,称量注意结晶水。', 'Borax / 月石'),
  mat('mat_frit_boron', '无铅硼熔块', 'flux',
    { SiO2: 52.0, Al2O3: 6.0, B2O3: 18.0, Na2O: 8.0, K2O: 4.0, CaO: 8.0, ZnO: 4.0 },
    '预熔硼硅酸盐熔块,成分稳定、溶解性低,用于中低温光亮釉。', 'Borax Frit / 熔块'),
  mat('mat_bariumcarbonate', '碳酸钡', 'flux',
    { BaO: 77.7, LOI: 22.3 },
    '碳酸钡,引入 BaO,助熔并促无光/结晶(钡釉),有毒性,注意粉尘。', 'Barium Carbonate / 钡白'),
  mat('mat_leadred', '铅丹(旧方用)', 'flux',
    { PbO: 97.0, LOI: 3.0 },
    '手抄旧方中的铅丹(Pb3O4),低温强助熔、釉面极亮;含铅有毒,仅限历史配方研究,严禁用于食器与学员实操。', 'Lead Red / 红丹'),

  // ---------------- 辅助 / 乳浊 ----------------
  mat('mat_boneash', '骨灰', 'auxiliary',
    { CaO: 53.5, P2O5: 41.5, MgO: 1.0, SiO2: 1.5, LOI: 2.5 },
    '牛骨灰(磷酸钙为主),传统骨灰瓷与窑变釉用,促成乳光与磷光效果。', 'Bone Ash'),
  mat('mat_tio2', '二氧化钛', 'opacifier',
    { TiO2: 98.5, Al2O3: 0.8, LOI: 0.7 },
    '钛白,强乳浊剂,用量 3%~8% 可得乳白;过量易发黄、促结晶。', 'Titanium Dioxide / 钛白粉'),
  mat('mat_sno2', '氧化锡', 'opacifier',
    { SnO2: 99.0, LOI: 1.0 },
    '锡灰,经典乳浊剂,乳浊力强、对白釉与铜红釉有保护作用,价格高。', 'Tin Oxide / 锡灰'),
  mat('mat_rutile', '金红石', 'opacifier',
    { TiO2: 94.0, Fe2O3: 4.0, SiO2: 2.0 },
    '天然金红石,含铁钛,用于天目/窑变釉促结晶与丝缕纹理。', 'Rutile / 钛铁矿类'),

  // ---------------- 着色剂(均为外加) ----------------
  mat('mat_fe2o3', '氧化铁红', 'colorant',
    { Fe2O3: 98.5, SiO2: 0.6, Al2O3: 0.4, LOI: 0.5 },
    '铁红(Fe2O3):氧化焰呈黄褐-红棕,还原焰呈青灰-黑;青釉/天目主色剂。', 'Iron Oxide Red / 铁红'),
  mat('mat_mno2', '二氧化锰', 'colorant',
    { MnO2: 90.0, Fe2O3: 3.0, SiO2: 3.5, Al2O3: 1.5, LOI: 2.0 },
    '锰粉:呈紫褐-黑,与铁合用成茶叶末、紫金、锰紫釉。', 'Manganese Dioxide / 锰粉'),
  mat('mat_coo', '氧化钴', 'colorant',
    { CoO: 97.0, Fe2O3: 1.0, SiO2: 1.0, LOI: 1.0 },
    '氧化钴(商用常为 Co3O4):呈色力极强,0.5%~1.5% 即得深蓝/霁蓝。', 'Cobalt Oxide / 钴氧'),
  mat('mat_cuo', '氧化铜', 'colorant',
    { CuO: 98.0, Fe2O3: 0.5, LOI: 1.5 },
    '氧化铜:氧化焰呈孔雀绿,还原焰呈铜红;对温度与气氛极敏感。', 'Copper Oxide / 铜灰'),
  mat('mat_cr2o3', '氧化铬绿', 'colorant',
    { Cr2O3: 98.5, LOI: 1.5 },
    '铬绿:呈稳定翠绿,与锡/锌合用可调暖绿;高温下仍稳定。', 'Chromium Oxide Green'),
  mat('mat_nio', '氧化镍', 'colorant',
    { NiO: 98.0, LOI: 2.0 },
    '氧化镍:呈灰绿-褐,常与铁钴合用调含蓄的灰调、窑变。', 'Nickel Oxide'),
];

function rec(
  id: string, date: string, result: FiringRecord['result'],
  opts: Partial<FiringRecord> = {},
): FiringRecord {
  return { id, date, result, createdAt: new Date(`${date}T10:00:00.000Z`).toISOString(), ...opts };
}

function formula(f: Omit<Formula, 'createdAt' | 'updatedAt'>): Formula {
  return { ...f, createdAt: now, updatedAt: now };
}

export const SEED_FORMULAS: Formula[] = [
  formula({
    id: 'f_lf01', name: '老坊一号 · 高温透明长石釉', code: '老方-01', glazeFamily: '长石透明釉',
    firingTempC: 1280, cone: '锥10', glazeType: 'glossy', bodyCTE: 5.8,
    source: '王师傅手抄本 · 釉方第1页',
    note: '工作室最常用的基准透明釉,罩在青花/刻坯上,釉面清亮、硬度高。',
    lines: [
      { id: 'l01a', materialId: 'mat_kfeldspar', percent: 52 },
      { id: 'l01b', materialId: 'mat_quartz', percent: 24 },
      { id: 'l01c', materialId: 'mat_kaolin', percent: 14 },
      { id: 'l01d', materialId: 'mat_limestone', percent: 10 },
    ],
    colorants: [],
    records: [
      rec('r01-1', '2026-09-05', 'success', { kiln: '1号气窑(还原)', tempC: 1285, cone: '锥10', atmosphere: 'reduction', rating: 5, title: '基准方稳定', notes: '满窑 36 件全部透亮,青花发色正常,釉面无针孔。' }),
      rec('r01-2', '2026-10-18', 'minor', { kiln: '2号电窑', tempC: 1275, cone: '锥10', atmosphere: 'oxidation', rating: 4, title: '降温偏快略有惊声', notes: '开窑时听到 2 件轻微"叮"声,口沿未见裂纹;下次降温到 700℃ 前放慢。' }),
    ],
  }),
  formula({
    id: 'f_lf02', name: '仿龙泉 · 石灰青釉', code: '老方-02', glazeFamily: '石灰釉 / 青釉',
    firingTempC: 1265, cone: '锥9', glazeType: 'glossy', bodyCTE: 5.8,
    source: '王师傅手抄本 · 釉方第3页',
    note: '高钙石灰釉,铁 1.2% 外加、还原烧成,追求粉青/梅子青。',
    lines: [
      { id: 'l02a', materialId: 'mat_kfeldspar', percent: 38 },
      { id: 'l02b', materialId: 'mat_quartz', percent: 26 },
      { id: 'l02c', materialId: 'mat_kaolin', percent: 12 },
      { id: 'l02d', materialId: 'mat_limestone', percent: 20 },
      { id: 'l02e', materialId: 'mat_ballclay', percent: 4 },
    ],
    colorants: [{ id: 'c02a', materialId: 'mat_fe2o3', additionPercent: 1.2 }],
    records: [
      rec('r02-1', '2026-09-20', 'success', { kiln: '1号气窑', tempC: 1268, cone: '锥9', atmosphere: 'reduction', rating: 5, title: '粉青成色好', notes: '强还原 40 分钟,釉色粉青、玉质感强,有少量气泡但不影响。' }),
      rec('r02-2', '2026-11-02', 'color-off', { kiln: '1号气窑', tempC: 1260, cone: '锥9', atmosphere: 'oxidation', rating: 2, title: '还原不足偏黄', notes: '氧化焰烧,釉色发黄发灰,不是青釉;与配方无关,是气氛问题。' }),
    ],
  }),
  formula({
    id: 'f_lf03', name: '影青 · 传统高钙石灰釉', code: '老方-03', glazeFamily: '石灰釉 / 影青',
    firingTempC: 1280, cone: '锥10', glazeType: 'glossy', bodyCTE: 5.8,
    source: '手抄本 · 釉方第5页(传抄自老瓷厂)',
    note: '钙含量高、高温黏度低,釉薄处泛白、厚处闪青,典型影青。',
    lines: [
      { id: 'l03a', materialId: 'mat_limestone', percent: 22 },
      { id: 'l03b', materialId: 'mat_kfeldspar', percent: 30 },
      { id: 'l03c', materialId: 'mat_quartz', percent: 32 },
      { id: 'l03d', materialId: 'mat_kaolin', percent: 16 },
    ],
    colorants: [{ id: 'c03a', materialId: 'mat_fe2o3', additionPercent: 0.8 }],
    records: [
      rec('r03-1', '2026-10-02', 'success', { kiln: '1号气窑', tempC: 1282, cone: '锥10', atmosphere: 'reduction', rating: 4, title: '影青透亮', notes: '刻花纹饰积釉处呈水绿色,效果到位;个别大件底部稍流。' }),
    ],
  }),
  formula({
    id: 'f_lf04', name: '孔雀绿 · 铜蓝低温釉', code: '老方-04', glazeFamily: '低温铜绿釉',
    firingTempC: 1120, cone: '锥03', glazeType: 'glossy', bodyCTE: 7.2,
    source: '手抄本 · 釉方第8页',
    note: '硼熔块+硼砂低温体系,CuO 3.5% 外加,氧化焰得孔雀绿。',
    lines: [
      { id: 'l04a', materialId: 'mat_frit_boron', percent: 30 },
      { id: 'l04b', materialId: 'mat_borax', percent: 12 },
      { id: 'l04c', materialId: 'mat_kfeldspar', percent: 28 },
      { id: 'l04d', materialId: 'mat_quartz', percent: 18 },
      { id: 'l04e', materialId: 'mat_kaolin', percent: 8 },
      { id: 'l04f', materialId: 'mat_limestone', percent: 4 },
    ],
    colorants: [{ id: 'c04a', materialId: 'mat_cuo', additionPercent: 3.5 }],
    records: [
      rec('r04-1', '2026-09-15', 'success', { kiln: '3号电窑', tempC: 1120, cone: '锥03', atmosphere: 'oxidation', rating: 4, title: '孔雀绿鲜艳', notes: '1120℃ 保温 20 分钟,颜色翠绿偏蓝,釉面光亮。' }),
      rec('r04-2', '2026-10-25', 'crack', { kiln: '3号电窑', tempC: 1130, cone: '锥02', atmosphere: 'oxidation', rating: 2, title: '碗口惊釉开裂', notes: '烧在中温白胎(α 偏高?)上,8 件中 3 件口沿龟裂;怀疑釉膨胀偏大 + 降温快。已在软件中核对膨胀系数。' }),
    ],
  }),
  formula({
    id: 'f_lf05', name: '茶叶末 · 铁镁结晶釉', code: '老方-05', glazeFamily: '铁结晶 / 无光',
    firingTempC: 1260, cone: '锥9', glazeType: 'matte', bodyCTE: 6.6,
    source: '王师傅手抄本 · 釉方第11页',
    note: '高铁高镁,缓冷析出晶体,呈茶叶末般黄绿细点;需慢冷。',
    lines: [
      { id: 'l05a', materialId: 'mat_kfeldspar', percent: 40 },
      { id: 'l05b', materialId: 'mat_quartz', percent: 20 },
      { id: 'l05c', materialId: 'mat_kaolin', percent: 8 },
      { id: 'l05d', materialId: 'mat_limestone', percent: 12 },
      { id: 'l05e', materialId: 'mat_dolomite', percent: 10 },
      { id: 'l05f', materialId: 'mat_talc', percent: 10 },
    ],
    colorants: [
      { id: 'c05a', materialId: 'mat_fe2o3', additionPercent: 4.5 },
      { id: 'c05b', materialId: 'mat_mno2', additionPercent: 1.5 },
    ],
    records: [
      rec('r05-1', '2026-09-28', 'success', { kiln: '1号气窑', tempC: 1262, cone: '锥9', atmosphere: 'oxidation', rating: 5, title: '经典茶叶末', notes: '1260℃ 后 1000℃ 段缓冷 2 小时,晶体细密,蟹壳青底带茶末点。' }),
      rec('r05-2', '2026-11-15', 'run', { kiln: '1号气窑', tempC: 1285, cone: '锥10', atmosphere: 'oxidation', rating: 2, title: '温度过高流釉粘底', notes: '冲到锥10,釉黏度太低,器物底部流釉粘棚板;此方上限约 1265℃。' }),
    ],
  }),
  formula({
    id: 'f_lf06', name: '霁蓝 · 钴深蓝釉', code: '老方-06', glazeFamily: '钴蓝釉',
    firingTempC: 1280, cone: '锥10', glazeType: 'glossy', bodyCTE: 5.8,
    source: '手抄本 · 釉方第14页',
    note: 'CoO 0.9% 外加,高温烧成宝石蓝;钴称料必须精准,学员易称错。',
    lines: [
      { id: 'l06a', materialId: 'mat_kfeldspar', percent: 50 },
      { id: 'l06b', materialId: 'mat_quartz', percent: 25 },
      { id: 'l06c', materialId: 'mat_kaolin', percent: 13 },
      { id: 'l06d', materialId: 'mat_limestone', percent: 12 },
    ],
    colorants: [
      { id: 'c06a', materialId: 'mat_coo', additionPercent: 0.9 },
      { id: 'c06b', materialId: 'mat_fe2o3', additionPercent: 0.4 },
    ],
    records: [
      rec('r06-1', '2026-10-10', 'success', { kiln: '1号气窑', tempC: 1280, cone: '锥10', atmosphere: 'oxidation', rating: 5, title: '霁蓝深沉', notes: '颜色如宝石蓝,釉面匀净;钴料用千分秤称。' }),
      rec('r06-2', '2026-11-22', 'color-off', { kiln: '2号电窑', tempC: 1278, cone: '锥10', atmosphere: 'oxidation', rating: 3, title: '钴多了发墨黑', notes: '学员把 CoO 0.9g 称成 1.8g(按 1kg  batch),整窑偏黑;称重单改用克数后未再错。' }),
    ],
  }),
  formula({
    id: 'f_lf07', name: '苍山绿 · 铬绿哑光釉', code: '老方-07', glazeFamily: '铬绿无光',
    firingTempC: 1230, cone: '锥6', glazeType: 'matte', bodyCTE: 6.6,
    source: '王师傅手抄本 · 釉方第17页',
    note: '高铝+白云石体系,Cr2O3 2.5% 外加,哑光翠绿,适合茶具。',
    lines: [
      { id: 'l07a', materialId: 'mat_nfeldspar', percent: 42 },
      { id: 'l07b', materialId: 'mat_quartz', percent: 18 },
      { id: 'l07c', materialId: 'mat_kaolin', percent: 18 },
      { id: 'l07d', materialId: 'mat_limestone', percent: 10 },
      { id: 'l07e', materialId: 'mat_dolomite', percent: 12 },
    ],
    colorants: [{ id: 'c07a', materialId: 'mat_cr2o3', additionPercent: 2.5 }],
    records: [
      rec('r07-1', '2026-10-20', 'success', { kiln: '2号电窑', tempC: 1232, cone: '锥6', atmosphere: 'oxidation', rating: 5, title: '哑光绿匀净', notes: '釉面丝光、绿色稳定,无铬绿常见的发黑;适合学员作品。' }),
    ],
  }),
  formula({
    id: 'f_lf08', name: '紫檀 · 锰紫釉', code: '老方-08', glazeFamily: '锰釉 / 紫',
    firingTempC: 1220, cone: '锥6', glazeType: 'glossy', bodyCTE: 7.2,
    source: '手抄本 · 釉方第19页',
    note: '硼砂助熔 + 锰 3%、钴 0.3%,得紫檀紫;温度敏感。',
    lines: [
      { id: 'l08a', materialId: 'mat_kfeldspar', percent: 45 },
      { id: 'l08b', materialId: 'mat_quartz', percent: 22 },
      { id: 'l08c', materialId: 'mat_kaolin', percent: 10 },
      { id: 'l08d', materialId: 'mat_limestone', percent: 13 },
      { id: 'l08e', materialId: 'mat_borax', percent: 10 },
    ],
    colorants: [
      { id: 'c08a', materialId: 'mat_mno2', additionPercent: 3.0 },
      { id: 'c08b', materialId: 'mat_coo', additionPercent: 0.3 },
    ],
    records: [
      rec('r08-1', '2026-10-28', 'minor', { kiln: '2号电窑', tempC: 1218, cone: '锥6', atmosphere: 'oxidation', rating: 3, title: '紫调偏暗', notes: '锰量略高 + 保温长,颜色偏酱紫;下次锰降到 2.5%。' }),
    ],
  }),
  formula({
    id: 'f_lf09', name: '甜白 · 锡乳浊釉', code: '老方-09', glazeFamily: '乳浊白釉',
    firingTempC: 1200, cone: '锥5', glazeType: 'glossy', bodyCTE: 7.2,
    source: '手抄本 · 釉方第22页',
    note: 'SnO2 8% 外加乳浊,遮盖偏灰胎体,呈甜白/奶白。',
    lines: [
      { id: 'l09a', materialId: 'mat_kfeldspar', percent: 44 },
      { id: 'l09b', materialId: 'mat_quartz', percent: 24 },
      { id: 'l09c', materialId: 'mat_kaolin', percent: 12 },
      { id: 'l09d', materialId: 'mat_limestone', percent: 12 },
      { id: 'l09e', materialId: 'mat_borax', percent: 8 },
    ],
    colorants: [{ id: 'c09a', materialId: 'mat_sno2', additionPercent: 8.0 }],
    records: [
      rec('r09-1', '2026-11-05', 'success', { kiln: '3号电窑', tempC: 1205, cone: '锥5', atmosphere: 'oxidation', rating: 4, title: '奶白温润', notes: '乳浊强、胎色被盖住;锡价高,学员练习可用 TiO2 代部分。' }),
    ],
  }),
  formula({
    id: 'f_lf10', name: '月白 · 高温无光白釉', code: '老方-10', glazeFamily: '无光白',
    firingTempC: 1280, cone: '锥10', glazeType: 'matte', bodyCTE: 5.8,
    source: '王师傅手抄本 · 釉方第25页',
    note: '高铝 + 钾钠长石 + 白云石,高温哑光,釉面如月光。',
    lines: [
      { id: 'l10a', materialId: 'mat_kfeldspar', percent: 30 },
      { id: 'l10b', materialId: 'mat_nfeldspar', percent: 15 },
      { id: 'l10c', materialId: 'mat_quartz', percent: 18 },
      { id: 'l10d', materialId: 'mat_kaolin', percent: 22 },
      { id: 'l10e', materialId: 'mat_limestone', percent: 8 },
      { id: 'l10f', materialId: 'mat_dolomite', percent: 7 },
    ],
    colorants: [{ id: 'c10a', materialId: 'mat_tio2', additionPercent: 1.0 }],
    records: [
      rec('r10-1', '2026-11-08', 'success', { kiln: '1号气窑', tempC: 1282, cone: '锥10', atmosphere: 'oxidation', rating: 5, title: '月白柔光', notes: '哑光细腻、手感如绸;铝高,注意釉浆要过 200 目。' }),
      rec('r10-2', '2026-11-20', 'pinhole', { kiln: '2号电窑', tempC: 1270, cone: '锥10', atmosphere: 'oxidation', rating: 3, title: '低温一窑针孔多', notes: '1270℃ 未完全成熟,高铝方需要足够温度;提到 1280 后消失。' }),
    ],
  }),
  formula({
    id: 'f_lf11', name: '建盏 · 天目黑釉', code: '老方-11', glazeFamily: '铁天目',
    firingTempC: 1290, cone: '锥10', glazeType: 'glossy', bodyCTE: 6.6,
    source: '手抄本 · 釉方第28页(建阳老盏方)',
    note: '高铁(6% 外加)、高钙与球黏土,高温流动析出铁晶体成兔毫。',
    lines: [
      { id: 'l11a', materialId: 'mat_kfeldspar', percent: 35 },
      { id: 'l11b', materialId: 'mat_quartz', percent: 22 },
      { id: 'l11c', materialId: 'mat_kaolin', percent: 10 },
      { id: 'l11d', materialId: 'mat_limestone', percent: 18 },
      { id: 'l11e', materialId: 'mat_ballclay', percent: 15 },
    ],
    colorants: [
      { id: 'c11a', materialId: 'mat_fe2o3', additionPercent: 6.0 },
      { id: 'c11b', materialId: 'mat_rutile', additionPercent: 2.0 },
    ],
    records: [
      rec('r11-1', '2026-10-15', 'success', { kiln: '柴窑', tempC: 1295, cone: '锥10', atmosphere: 'reduction', rating: 5, title: '兔毫丝缕', notes: '柴窑灰落 + 还原,盏内银灰兔毫清晰,釉泪自然。' }),
      rec('r11-2', '2026-11-12', 'run', { kiln: '1号气窑', tempC: 1300, cone: '锥11', atmosphere: 'oxidation', rating: 2, title: '釉水流底', notes: '温度过高 + 钙高,釉整体流下,圈足粘板;控温 1290 以内。' }),
    ],
  }),
  formula({
    id: 'f_lf12', name: '窑变 · 铜红一花釉', code: '老方-12', glazeFamily: '铜红 / 窑变',
    firingTempC: 1280, cone: '锥10', glazeType: 'glossy', bodyCTE: 5.8,
    source: '王师傅手抄本 · 釉方第31页',
    note: '铜 1.2% + 锡 2% + 骨灰,还原烧成红绿窑变;气氛决定成败。',
    lines: [
      { id: 'l12a', materialId: 'mat_kfeldspar', percent: 42 },
      { id: 'l12b', materialId: 'mat_quartz', percent: 24 },
      { id: 'l12c', materialId: 'mat_kaolin', percent: 12 },
      { id: 'l12d', materialId: 'mat_limestone', percent: 10 },
      { id: 'l12e', materialId: 'mat_dolomite', percent: 6 },
      { id: 'l12f', materialId: 'mat_boneash', percent: 6 },
    ],
    colorants: [
      { id: 'c12a', materialId: 'mat_cuo', additionPercent: 1.2 },
      { id: 'c12b', materialId: 'mat_fe2o3', additionPercent: 1.0 },
      { id: 'c12c', materialId: 'mat_sno2', additionPercent: 2.0 },
    ],
    records: [
      rec('r12-1', '2026-11-01', 'success', { kiln: '1号气窑', tempC: 1282, cone: '锥10', atmosphere: 'reduction', rating: 5, title: '窑变红绿交融', notes: '还原三段控制得当,口沿红、腹身绿蓝,意外出了两件精品。' }),
      rec('r12-2', '2026-11-18', 'color-off', { kiln: '2号电窑', tempC: 1280, cone: '锥10', atmosphere: 'oxidation', rating: 2, title: '全绿无红', notes: '电窑氧化焰,铜呈孔雀绿而非红;铜红必须还原。' }),
    ],
  }),
  formula({
    id: 'f_lf13', name: '教学基准 · 学员透明釉', code: '教学-01', glazeFamily: '教学通用',
    firingTempC: 1240, cone: '锥6', glazeType: 'glossy', bodyCTE: 6.6,
    source: '工作室教学配方(由老方-01 简化)',
    note: '学员入门第一方,原料少、容错宽;配合打印称重单练习称料。',
    lines: [
      { id: 'l13a', materialId: 'mat_kfeldspar', percent: 55 },
      { id: 'l13b', materialId: 'mat_quartz', percent: 22 },
      { id: 'l13c', materialId: 'mat_kaolin', percent: 12 },
      { id: 'l13d', materialId: 'mat_limestone', percent: 11 },
    ],
    colorants: [],
    records: [
      rec('r13-1', '2026-09-10', 'success', { kiln: '2号电窑', tempC: 1240, cone: '锥6', atmosphere: 'oxidation', rating: 5, title: '教学窑正常', notes: '首期学员 12 人按称重单称料,烧成全部合格。' }),
      rec('r13-2', '2026-11-10', 'pinhole', { kiln: '2号电窑', tempC: 1242, cone: '锥6', atmosphere: 'oxidation', rating: 2, title: '高岭土称错导致生烧', notes: '学员把高岭土 120g 称成 60g(1kg 料),铝硅失衡、釉面无光带针孔;用软件核对配方后定位为称料问题。' }),
    ],
  }),
  formula({
    id: 'f_lf14', name: '云岫 · 白云石哑光釉', code: '老方-14', glazeFamily: '镁质无光',
    firingTempC: 1250, cone: '锥8', glazeType: 'matte', bodyCTE: 6.6,
    source: '王师傅手抄本 · 釉方第35页',
    note: '钠长石+白云石+滑石,高镁哑光;近期在试把钠长石换成钾长石。',
    lines: [
      { id: 'l14a', materialId: 'mat_nfeldspar', percent: 38 },
      { id: 'l14b', materialId: 'mat_quartz', percent: 16 },
      { id: 'l14c', materialId: 'mat_kaolin', percent: 16 },
      { id: 'l14d', materialId: 'mat_dolomite', percent: 20 },
      { id: 'l14e', materialId: 'mat_talc', percent: 10 },
    ],
    colorants: [],
    records: [
      rec('r14-1', '2026-10-30', 'success', { kiln: '2号电窑', tempC: 1252, cone: '锥8', atmosphere: 'oxidation', rating: 4, title: '哑光青灰', notes: '釉面哑光细腻,镁结晶均匀;底色偏灰。' }),
      rec('r14-2', '2026-11-25', 'minor', { kiln: '2号电窑', tempC: 1250, cone: '锥8', atmosphere: 'oxidation', rating: 3, title: '换钾长石试验', notes: '按等质量把钠长石换成钾长石试烧,釉色偏暖、哑光略弱;待软件配平后再试。' }),
    ],
  }),
  formula({
    id: 'f_lf15', name: '旧藏 · 铅硼亮釉(含铅,仅存档)', code: '老方-15(废)', glazeFamily: '低温铅釉(历史)',
    firingTempC: 1080, cone: '锥06', glazeType: 'glossy', bodyCTE: 5.8,
    source: '手抄本残页 · 不明年代旧方',
    note: '旧坊遗留铅釉方,釉极亮、烧成快;含铅有毒且膨胀高,已停用。保留用于演示"配方问题定位"与膨胀预警。',
    lines: [
      { id: 'l15a', materialId: 'mat_leadred', percent: 42 },
      { id: 'l15b', materialId: 'mat_borax', percent: 12 },
      { id: 'l15c', materialId: 'mat_kfeldspar', percent: 20 },
      { id: 'l15d', materialId: 'mat_quartz', percent: 16 },
      { id: 'l15e', materialId: 'mat_kaolin', percent: 6 },
      { id: 'l15f', materialId: 'mat_limestone', percent: 4 },
    ],
    colorants: [{ id: 'c15a', materialId: 'mat_cuo', additionPercent: 2.0 }],
    records: [
      rec('r15-1', '2026-08-20', 'crack', { kiln: '旧窑(已停用)', tempC: 1080, cone: '锥06', atmosphere: 'oxidation', rating: 1, title: '大面积龟裂', notes: '旧方在瓷胎上烧,出窑即普遍龟裂、并有铅析出顾虑;王师傅批注"此方不可再用"。' }),
    ],
  }),
];

export function buildSeedDb(): DbShape {
  return {
    version: 1,
    seededAt: new Date().toISOString(),
    settings: {
      studioName: '泥火陶艺工作室',
      bodyCTEDefault: 6.6,
    },
    materials: SEED_MATERIALS.map((m) => ({ ...m, oxides: { ...m.oxides } })),
    formulas: SEED_FORMULAS.map((f) => ({
      ...f,
      lines: f.lines.map((l) => ({ ...l })),
      colorants: f.colorants.map((c) => ({ ...c })),
      records: f.records.map((r) => ({ ...r })),
    })),
  };
}
