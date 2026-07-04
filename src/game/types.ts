export type WasteType =
  | "がれき類"
  | "木くず"
  | "廃プラ"
  | "金属くず"
  | "汚泥"
  | "特管";

export type District = "北区" | "南区" | "東区" | "西区" | "中央区";

export type JobFlag = "急ぎ" | "大口" | "重要顧客" | "遠方" | "手積み";

export type Deadline = "午前" | "終日";

export interface Job {
  id: string;
  waste: WasteType;
  weight: number;
  district: District;
  deadline: Deadline;
  reward: number;
  flags: JobFlag[];
  client: string;
}

export type TraitId =
  | "朝型"
  | "危険物資格"
  | "ベテラン"
  | "新人"
  | "積込みが速い"
  | "長距離向き";

export interface Driver {
  id: string;
  name: string;
  traits: TraitId[];
  wage: number;
  absent: boolean;
}

export type VehicleClass = "2t" | "4t" | "8t";

export interface Vehicle {
  id: string;
  name: string;
  cls: VehicleClass;
  capacity: number;
  /** 移動時間係数。小さいほど速い */
  speedFactor: number;
  /** 老朽度 0〜1。故障確率に影響 */
  wear: number;
  broken: boolean;
}

export type SiteKind = "安定型" | "管理型" | "中間処理";

export interface DisposalSite {
  id: string;
  name: string;
  kind: SiteKind;
  accepts: WasteType[];
  feePerTon: number;
  travelMin: Record<District, number>;
  entryMin: number;
  closed: boolean;
  congested: boolean;
  contracted: boolean;
}

export interface Assignment {
  driverId: string;
  vehicleId: string;
  jobIds: string[];
  /** 残業指示: 時間予算 +60 分／遅延確率 +15%／日給 1.5 倍 */
  overtime?: boolean;
}

export type Weather = "晴れ" | "雨" | "台風";

export type DayEventId =
  | "rain"
  | "typhoon"
  | "traffic"
  | "site_closed"
  | "site_stop"
  | "absence"
  | "morning_breakdown"
  | "spot_job"
  | "scrap_boom"
  | "scrap_negative";

export interface DayEvent {
  id: DayEventId;
  label: string;
  detail: string;
  /** 対象（処分場 ID・ドライバー ID・車両 ID・地区名など） */
  targetId?: string;
}

export interface DayCondition {
  weather: Weather;
  trafficDistrict: District | null;
  events: DayEvent[];
}

export type ComboId =
  | "同一地区連続"
  | "まとめ搬入"
  | "混載相性"
  | "満載ボーナス"
  | "特性一致";

export interface Combo {
  id: ComboId;
  label: string;
  bonus: number;
}

export interface PlanEval {
  totalMin: number;
  loadRate: number;
  siteIds: string[];
  combos: Combo[];
  grossReward: number;
  disposalCost: number;
  expectedProfit: number;
  delayChance: number;
  breakdownChance: number;
  /** 各案件の積込完了時刻（分）。午前締切判定に使う */
  pickupTimes: number[];
}

export interface TripResult {
  assignment: Assignment;
  plan: PlanEval;
  delayed: boolean;
  brokeDown: boolean;
  failedJobIds: string[];
  profit: number;
  repDelta: number;
  events: string[];
}

export type InvestKind =
  | "vehicle_used"
  | "vehicle_new"
  | "hire"
  | "service"
  | "contract"
  | "discount";

export interface InvestOption {
  id: string;
  kind: InvestKind;
  label: string;
  detail: string;
  cost: number;
  vehicle?: Vehicle;
  driver?: Driver;
  siteId?: string;
}

export interface RunStats {
  totalProfit: number;
  totalCombos: number;
  delays: number;
  breakdowns: number;
  loadRateSum: number;
  tripCount: number;
  jobsCompleted: number;
  jobsFailed: number;
  /** 全件消化かつ遅延なしの日数 */
  perfectDays: number;
  /** 完了した特管案件数 */
  hazmatDone: number;
  /** 完了した重要顧客案件数 */
  vipDone: number;
  /** 残業指示を出した便の数 */
  overtimeTrips: number;
  /** 実行した投資の数 */
  investCount: number;
  /** 雨・台風の日を遅延・故障なしで乗り切った日数 */
  stormCleanDays: number;
}

export interface DayLog {
  day: number;
  profit: number;
  reputation: number;
}

export type Phase =
  | "title"
  | "briefing"
  | "dispatch"
  | "departing"
  | "results"
  | "invest"
  | "gameover";

export interface GameState {
  day: number;
  money: number;
  reputation: number;
  runSeed: number;
  seedState: number;
  drivers: Driver[];
  vehicles: Vehicle[];
  sites: DisposalSite[];
  jobs: Job[];
  condition: DayCondition;
  assignments: Assignment[];
  phase: Phase;
  lastTrips: TripResult[] | null;
  investChoices: InvestOption[];
  log: DayLog[];
  stats: RunStats;
}

export interface ScoreRow {
  label: string;
  value: number;
}

export type Rank = "C" | "B" | "A" | "S";

export interface TitleStatus {
  name: string;
  /** 達成条件の説明 */
  condition: string;
  achieved: boolean;
  /** プレイヤーの実績値（表示用） */
  actual: string;
}

export interface FinalScore {
  score: number;
  rank: Rank;
  /** ベース称号＋達成した実績称号 */
  titles: string[];
  /** ランク連動のベース称号 */
  baseTitle: string;
  /** 実績称号の達成状況（未達も含む） */
  achievements: TitleStatus[];
  breakdown: ScoreRow[];
}
