import type {
  DisposalSite,
  District,
  Driver,
  TraitId,
  Vehicle,
  WasteType,
} from "../game/types";

export const TOTAL_DAYS = 10;
export const DAY_MINUTES = 480;
export const OVERTIME_MIN = 60;
export const OVERTIME_DELAY_PENALTY = 0.15;
export const OVERTIME_WAGE_MULT = 1.5;
/** 遠方案件: 到着・出発の各移動レグに加算される時間（分） */
export const FAR_EXTRA_MIN = 50;
/** 手積み案件の基本積込時間（分）。通常は LOAD_MIN */
export const HAND_LOAD_MIN = 75;
export const LOAD_MIN = 30;
export const MONEY_START = 200_000;
export const REP_START = 50;

export const DISTRICTS: District[] = ["北区", "南区", "東区", "西区", "中央区"];

/** 車庫の所在地区。1件目への移動と処分場からの帰路は含めない簡易モデル */
export const DEPOT_DISTRICT: District = "中央区";

/** 地区間移動時間（分）。同一地区内は 10 分 */
export const TRAVEL: Record<District, Record<District, number>> = {
  北区: { 北区: 10, 南区: 60, 東区: 35, 西区: 35, 中央区: 30 },
  南区: { 北区: 60, 南区: 10, 東区: 35, 西区: 35, 中央区: 30 },
  東区: { 北区: 35, 南区: 35, 東区: 10, 西区: 60, 中央区: 25 },
  西区: { 北区: 35, 南区: 35, 東区: 60, 西区: 10, 中央区: 25 },
  中央区: { 北区: 30, 南区: 30, 東区: 25, 西区: 25, 中央区: 10 },
};

export interface WasteInfo {
  emoji: string;
  /** 報酬単価（円/t） */
  ratePerTon: number;
  /** 重量レンジ（t） */
  weightMin: number;
  weightMax: number;
}

export const WASTE_INFO: Record<WasteType, WasteInfo> = {
  がれき類: { emoji: "🧱", ratePerTon: 15_000, weightMin: 1.0, weightMax: 6.0 },
  木くず: { emoji: "🪵", ratePerTon: 19_000, weightMin: 0.5, weightMax: 4.0 },
  廃プラ: { emoji: "🧴", ratePerTon: 15_000, weightMin: 0.5, weightMax: 3.0 },
  金属くず: { emoji: "🔩", ratePerTon: 12_000, weightMin: 0.5, weightMax: 4.0 },
  汚泥: { emoji: "🛢️", ratePerTon: 23_000, weightMin: 1.0, weightMax: 5.0 },
  特管: { emoji: "☣️", ratePerTon: 38_000, weightMin: 0.5, weightMax: 2.5 },
};

/** 混載相性の良い組（順不同）。ボーナス +10% */
export const GOOD_MIX: [WasteType, WasteType][] = [
  ["がれき類", "金属くず"],
  ["木くず", "廃プラ"],
];

/** 単独積載のみ許可される品目 */
export const SOLO_ONLY: WasteType[] = ["汚泥"];

export function initialSites(): DisposalSite[] {
  return [
    {
      id: "site-anteigata",
      name: "北部安定型処分場",
      kind: "安定型",
      accepts: ["がれき類", "廃プラ", "金属くず"],
      feePerTon: 8_000,
      travelMin: { 北区: 15, 南区: 60, 東区: 30, 西区: 40, 中央区: 35 },
      entryMin: 20,
      closed: false,
      congested: false,
      contracted: true,
    },
    {
      id: "site-kanrigata",
      name: "南部管理型処分場",
      kind: "管理型",
      accepts: ["がれき類", "木くず", "廃プラ", "金属くず", "汚泥"],
      feePerTon: 14_000,
      travelMin: { 北区: 60, 南区: 15, 東区: 40, 西区: 40, 中央区: 35 },
      entryMin: 25,
      closed: false,
      congested: false,
      contracted: true,
    },
    {
      id: "site-recycle",
      name: "中央リサイクルセンター",
      kind: "中間処理",
      accepts: ["がれき類", "木くず", "廃プラ", "金属くず", "汚泥", "特管"],
      feePerTon: 22_000,
      travelMin: { 北区: 30, 南区: 30, 東区: 25, 西区: 25, 中央区: 15 },
      entryMin: 15,
      closed: false,
      congested: false,
      contracted: true,
    },
    {
      id: "site-ecoplant",
      name: "東部エコプラント",
      kind: "中間処理",
      accepts: ["がれき類", "木くず", "廃プラ", "金属くず", "汚泥", "特管"],
      feePerTon: 18_000,
      travelMin: { 北区: 35, 南区: 35, 東区: 15, 西区: 55, 中央区: 25 },
      entryMin: 20,
      closed: false,
      congested: false,
      contracted: false,
    },
  ];
}

export function initialDrivers(): Driver[] {
  return [
    {
      id: "drv-sato",
      name: "佐藤",
      traits: ["ベテラン", "長距離向き"],
      wage: 18_000,
      absent: false,
    },
    {
      id: "drv-suzuki",
      name: "鈴木",
      traits: ["危険物資格", "朝型"],
      wage: 16_000,
      absent: false,
    },
    {
      id: "drv-tanaka",
      name: "田中",
      traits: ["新人", "積込みが速い"],
      wage: 10_000,
      absent: false,
    },
  ];
}

export function initialVehicles(): Vehicle[] {
  return [
    {
      id: "veh-2t-1",
      name: "2t車",
      cls: "2t",
      capacity: 2.0,
      speedFactor: 0.9,
      wear: 0.1,
      broken: false,
    },
    {
      id: "veh-4t-1",
      name: "4tダンプ",
      cls: "4t",
      capacity: 4.0,
      speedFactor: 1.0,
      wear: 0.2,
      broken: false,
    },
    {
      id: "veh-8t-1",
      name: "8t大型（中古）",
      cls: "8t",
      capacity: 8.0,
      speedFactor: 1.15,
      wear: 0.55,
      broken: false,
    },
  ];
}

export const DRIVER_NAME_POOL = [
  "高橋",
  "伊藤",
  "渡辺",
  "山本",
  "中村",
  "小林",
  "加藤",
  "吉田",
  "山田",
  "松本",
];

export const CLIENT_POOL = [
  "丸山建設",
  "青空解体",
  "港南工務店",
  "ひばりハウジング",
  "東都メッキ工業",
  "みどり造園",
  "第一プラント",
  "共栄自動車",
  "山川リフォーム",
  "市営住宅課",
  "北浜製作所",
  "旭フーズ工場",
];

export interface TraitInfo {
  emoji: string;
  desc: string;
}

export const TRAIT_INFO: Record<TraitId, TraitInfo> = {
  朝型: { emoji: "🌅", desc: "午前中の積込時間 −20%" },
  危険物資格: { emoji: "🎖️", desc: "特管案件を担当できる" },
  ベテラン: { emoji: "👷", desc: "遅延・事故の確率が半減" },
  新人: {
    emoji: "🐣",
    desc: "日給が安い。特管・重要顧客・8t大型は担当不可",
  },
  積込みが速い: { emoji: "⚡", desc: "積込時間 −30%" },
  長距離向き: { emoji: "🛣️", desc: "移動時間 −15%" },
};

/** 業界用語ツールチップ辞書 */
export const TERMS: Record<string, string> = {
  特管: "特別管理産業廃棄物。爆発性・毒性・感染性など。扱うには資格が必要",
  安定型: "性状が安定した廃棄物のみ受け入れる処分場。処分費が安い",
  管理型: "遮水工などを備え、汚泥なども受け入れられる処分場",
  中間処理:
    "破砕・選別などで廃棄物を処理する施設。大抵なんでも受けてくれるが高い",
  マニフェスト: "産業廃棄物管理票。廃棄物と一緒に処理の流れを追跡する伝票",
  逆有償: "売れるはずの有価物が、相場下落で逆に処理費を払う側になること",
  展開検査: "処分場が搬入物を広げて中身を確認する検査。不適物が出ると大問題",
  スケール: "処分場入口の計量器。混雑すると計量待ちの列ができる",
  積載率: "最大積載量に対する実際の積載量の割合。高いほど美しい配車",
  混載: "複数の廃棄物を一台に積むこと。相性の悪い組み合わせは不可",
  遠方: "郊外の現場。行き帰りの移動に各 +50 分かかるが報酬は 1.5 倍。長距離向きドライバーと好相性",
  手積み:
    "重機が入らず手作業で積み込む現場。積込 75 分かかるが報酬は 1.35 倍。積込みが速いドライバーと好相性",
};
