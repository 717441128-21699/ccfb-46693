export interface Material {
  id: string;
  name: string;
  category: string;
  /** 各氧化物重量百分比（%），键为氧化物式如 SiO2 */
  oxides: Record<string, number>;
  /** 烧失量 LOI（%） */
  loi: number;
  note: string;
}

export interface RecipeLine {
  materialId: string;
  percent: number;
}

export interface FiringRecord {
  id: string;
  date: string;
  kiln: string;
  cone: string;
  result: string;
  notes: string;
}

export interface Recipe {
  id: string;
  name: string;
  /** 烧成温度档，对应 CONE_RANGES 的键 */
  cone: string;
  glazeType: 'glossy' | 'matte';
  /** 基础配方，合计应为 100% */
  base: RecipeLine[];
  /** 着色剂，外加 %（在基础 100% 之外另加） */
  colorants: RecipeLine[];
  firings: FiringRecord[];
  note: string;
}

export interface Settings {
  /** 坯体热膨胀系数，×10^-6/K */
  bodyExpansion: number;
  /** 称量精度（g） */
  precision: number;
}

export interface StoreData {
  materials: Material[];
  recipes: Recipe[];
  settings: Settings;
}
