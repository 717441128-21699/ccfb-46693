import { Material, Recipe, Settings, StoreData, FiringRecord } from './types';

/** 初始原料库：成分为重量百分比（%），烧失量单列 */
export const DEFAULT_MATERIALS: Material[] = [
  { id: 'mat-kfeldspar', name: '钾长石', category: '长石类', loi: 0.5, note: '江西星子产', oxides: { SiO2: 65.5, Al2O3: 18.5, K2O: 11.5, Na2O: 3.0, CaO: 0.5 } },
  { id: 'mat-nafeldspar', name: '钠长石', category: '长石类', loi: 0.5, note: '湖南衡山产', oxides: { SiO2: 68.0, Al2O3: 19.5, Na2O: 10.5, K2O: 0.8, CaO: 1.0 } },
  { id: 'mat-quartz', name: '石英粉', category: '硅质原料', loi: 0.3, note: '325 目', oxides: { SiO2: 99.0 } },
  { id: 'mat-kaolin', name: '高岭土', category: '粘土类', loi: 14.0, note: '苏州土', oxides: { SiO2: 47.0, Al2O3: 38.0, Fe2O3: 0.5 } },
  { id: 'mat-limestone', name: '石灰石', category: '钙质原料', loi: 43.5, note: '方解石', oxides: { CaO: 55.0 } },
  { id: 'mat-dolomite', name: '白云石', category: '镁质原料', loi: 47.0, note: '', oxides: { CaO: 30.5, MgO: 21.5 } },
  { id: 'mat-talc', name: '滑石', category: '镁质原料', loi: 6.0, note: '煅烧滑石', oxides: { SiO2: 62.0, MgO: 31.0 } },
  { id: 'mat-wollastonite', name: '硅灰石', category: '钙质原料', loi: 1.0, note: '', oxides: { SiO2: 51.0, CaO: 48.0 } },
  { id: 'mat-zinc', name: '氧化锌', category: '熔剂类', loi: 0, note: '煅烧氧化锌', oxides: { ZnO: 99.5 } },
  { id: 'mat-barium', name: '碳酸钡', category: '熔剂类', loi: 22.0, note: '有毒，称量戴手套口罩', oxides: { BaO: 77.7 } },
  { id: 'mat-boneash', name: '骨灰', category: '熔剂类', loi: 3.0, note: '牛骨灰', oxides: { CaO: 55.0, P2O5: 42.0 } },
  { id: 'mat-zircon', name: '硅酸锆', category: '乳浊剂', loi: 0.5, note: '锆英粉', oxides: { ZrO2: 65.0, SiO2: 33.0 } },
  { id: 'mat-ironred', name: '氧化铁红', category: '着色剂', loi: 1.0, note: '', oxides: { Fe2O3: 96.0, SiO2: 2.0 } },
  { id: 'mat-cobalt', name: '氧化钴', category: '着色剂', loi: 0, note: '', oxides: { CoO: 98.0 } },
  { id: 'mat-copper', name: '氧化铜', category: '着色剂', loi: 0, note: '', oxides: { CuO: 98.0 } },
  { id: 'mat-manganese', name: '二氧化锰', category: '着色剂', loi: 0, note: '', oxides: { MnO2: 95.0 } },
  { id: 'mat-chrome', name: '氧化铬绿', category: '着色剂', loi: 0, note: '', oxides: { Cr2O3: 98.0 } },
  { id: 'mat-titanium', name: '二氧化钛', category: '着色剂', loi: 0, note: '金红石型', oxides: { TiO2: 98.0 } },
];

function rec(
  id: string,
  name: string,
  cone: string,
  glazeType: 'glossy' | 'matte',
  base: [string, number][],
  colorants: [string, number][] = [],
  note = '',
  firings: FiringRecord[] = [],
): Recipe {
  return {
    id, name, cone, glazeType, note, firings,
    base: base.map(([materialId, percent]) => ({ materialId, percent })),
    colorants: colorants.map(([materialId, percent]) => ({ materialId, percent })),
  };
}

/** 初始配方：手抄本上整理下来的老配方 */
export const DEFAULT_RECIPES: Recipe[] = [
  rec('r-touming', '透明釉（高温）', 'cone10', 'glossy',
    [['mat-kfeldspar', 44], ['mat-quartz', 27], ['mat-limestone', 14], ['mat-kaolin', 10], ['mat-zinc', 5]],
    [], '基础透明釉，浸釉浇釉均可',
    [
      { id: 'f-t1', date: '2026-03-12', kiln: '一号气窑', cone: 'cone 10 还原', result: '正常', notes: '釉面光亮，偶有针孔，下次保温延长 10 分钟' },
      { id: 'f-t2', date: '2026-05-08', kiln: '一号气窑', cone: 'cone 10 还原', result: '流釉', notes: '釉上厚了，下部流釉粘棚板，浸釉时间从 4 秒改 2.5 秒' },
    ]),
  rec('r-qingci', '粉青釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 50], ['mat-quartz', 22], ['mat-limestone', 13], ['mat-kaolin', 8], ['mat-talc', 7]],
    [['mat-ironred', 1.2]], '还原焰烧成，釉层要厚才显色',
    [
      { id: 'f-q1', date: '2026-04-02', kiln: '二号气窑', cone: 'cone 10 强还原', result: '发色好', notes: '粉青发色正，还原从 950°C 开始' },
    ]),
  rec('r-wuguang', '无光白釉', 'cone10', 'matte',
    [['mat-kfeldspar', 38], ['mat-quartz', 18], ['mat-kaolin', 16], ['mat-dolomite', 12], ['mat-wollastonite', 10], ['mat-zinc', 6]],
    [], '白云石无光，别烧过，过了就亮'),
  rec('r-tianmu', '天目黑釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 55], ['mat-quartz', 20], ['mat-limestone', 12], ['mat-kaolin', 8], ['mat-talc', 5]],
    [['mat-ironred', 8]], '高铁黑釉，氧化焰也行'),
  rec('r-chayemo', '茶叶末', 'cone10', 'matte',
    [['mat-kfeldspar', 48], ['mat-quartz', 24], ['mat-limestone', 14], ['mat-kaolin', 9], ['mat-talc', 5]],
    [['mat-ironred', 5], ['mat-manganese', 2]], '还原烧成，黄绿色结晶'),
  rec('r-junhong', '钧红釉（铜红）', 'cone10', 'glossy',
    [['mat-kfeldspar', 46], ['mat-quartz', 26], ['mat-limestone', 12], ['mat-kaolin', 10], ['mat-zinc', 4], ['mat-barium', 2]],
    [['mat-copper', 0.5], ['mat-titanium', 1]], '强还原，铜易挥发，釉层要厚，窑位靠里'),
  rec('r-jilan', '祭蓝釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 47], ['mat-quartz', 25], ['mat-limestone', 13], ['mat-kaolin', 10], ['mat-zinc', 5]],
    [['mat-cobalt', 1.2]], '钴蓝，氧化还原均可'),
  rec('r-tiexiu', '铁锈花', 'cone10', 'glossy',
    [['mat-kfeldspar', 52], ['mat-quartz', 21], ['mat-limestone', 12], ['mat-kaolin', 8], ['mat-talc', 7]],
    [['mat-ironred', 10]], '高铁，红褐色带金属光'),
  rec('r-liewen', '裂纹釉（开片）', 'cone10', 'glossy',
    [['mat-nafeldspar', 60], ['mat-quartz', 20], ['mat-limestone', 10], ['mat-kaolin', 10]],
    [], '故意高钠低硅，膨胀大出开片，可染墨'),
  rec('r-rubai', '乳白釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 42], ['mat-quartz', 24], ['mat-limestone', 12], ['mat-kaolin', 10], ['mat-zinc', 6], ['mat-zircon', 6]],
    [], '硅酸锆乳浊'),
  rec('r-huangyou', '铁黄釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 50], ['mat-quartz', 23], ['mat-limestone', 14], ['mat-kaolin', 9], ['mat-zinc', 4]],
    [['mat-ironred', 3.5]], '氧化焰烧，还原会发青'),
  rec('r-douqing', '豆青釉', 'cone10', 'glossy',
    [['mat-kfeldspar', 49], ['mat-quartz', 23], ['mat-limestone', 13], ['mat-kaolin', 9], ['mat-talc', 6]],
    [['mat-ironred', 0.8], ['mat-chrome', 0.1]], '比粉青浅，弱还原'),
  rec('r-zhongwen', '中温透明釉', 'cone6', 'glossy',
    [['mat-kfeldspar', 35], ['mat-nafeldspar', 20], ['mat-quartz', 22], ['mat-limestone', 10], ['mat-kaolin', 8], ['mat-zinc', 5]],
    [], '电窑 cone 6 用'),
];

export const DEFAULT_SETTINGS: Settings = {
  bodyExpansion: 6.5,
  precision: 0.1,
};

export const DEFAULT_STORE: StoreData = {
  materials: DEFAULT_MATERIALS,
  recipes: DEFAULT_RECIPES,
  settings: DEFAULT_SETTINGS,
};
