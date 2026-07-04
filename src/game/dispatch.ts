import {
  DAY_MINUTES,
  DEPOT_DISTRICT,
  FAR_EXTRA_MIN,
  GOOD_MIX,
  HAND_LOAD_MIN,
  LOAD_MIN,
  OVERTIME_DELAY_PENALTY,
  OVERTIME_MIN,
  SOLO_ONLY,
  TRAVEL,
} from "../data";
import type {
  Assignment,
  Combo,
  DisposalSite,
  District,
  Driver,
  GameState,
  Job,
  PlanEval,
  Vehicle,
  WasteType,
} from "./types";

const MORNING_END = 240;

export function findDriver(s: GameState, id: string): Driver {
  const d = s.drivers.find((x) => x.id === id);
  if (!d) throw new Error(`driver not found: ${id}`);
  return d;
}

export function findVehicle(s: GameState, id: string): Vehicle {
  const v = s.vehicles.find((x) => x.id === id);
  if (!v) throw new Error(`vehicle not found: ${id}`);
  return v;
}

export function findJob(s: GameState, id: string): Job {
  const j = s.jobs.find((x) => x.id === id);
  if (!j) throw new Error(`job not found: ${id}`);
  return j;
}

/** ドライバーが車両に乗れないなら理由を返す */
export function pairError(driver: Driver, vehicle: Vehicle): string | null {
  if (driver.traits.includes("新人") && vehicle.cls === "8t") {
    return "新人は8t大型に乗車できません";
  }
  return null;
}

/** 便の時間予算（分）。残業指示で +60 分 */
export function timeBudget(a: Assignment): number {
  return DAY_MINUTES + (a.overtime ? OVERTIME_MIN : 0);
}

/** 遅延確率。余裕（分）＋ペナルティ（残業等）から算出し、ベテランは半減 */
export function delayChanceFor(
  slackMin: number,
  veteran: boolean,
  penalty = 0,
): number {
  let p: number;
  if (slackMin >= 60) p = 0;
  else if (slackMin >= 30) p = 0.15;
  else if (slackMin >= 10) p = 0.3;
  else p = 0.45;
  p += penalty;
  return veteran ? p / 2 : p;
}

/** 稼働可能（契約済み・非休業）な処分場 */
function availableSites(s: GameState): DisposalSite[] {
  return s.sites.filter((site) => site.contracted && !site.closed);
}

interface SitePlan {
  sites: DisposalSite[];
  /** まとめ搬入割引前の処分費 */
  rawCost: number;
}

/**
 * 積載品目すべてを受け入れられる処分場の組合せを選ぶ。
 * 箇所数最小 → 処分費最小 の貪欲。見つからなければ null
 */
export function chooseSites(
  wastes: { waste: WasteType; weight: number }[],
  candidates: DisposalSite[],
): SitePlan | null {
  if (wastes.length === 0) return { sites: [], rawCost: 0 };

  const costFor = (sites: DisposalSite[]): number | null => {
    let total = 0;
    for (const w of wastes) {
      const options = sites.filter((site) => site.accepts.includes(w.waste));
      if (options.length === 0) return null;
      total += Math.min(...options.map((site) => site.feePerTon * w.weight));
    }
    return total;
  };

  for (let size = 1; size <= Math.min(3, candidates.length); size++) {
    let best: SitePlan | null = null;
    for (const combo of subsets(candidates, size)) {
      const cost = costFor(combo);
      if (cost === null) continue;
      if (!best || cost < best.rawCost) best = { sites: combo, rawCost: cost };
    }
    if (best) return best;
  }
  return null;
}

function subsets<T>(arr: T[], size: number): T[][] {
  if (size === 0) return [[]];
  const out: T[][] = [];
  arr.forEach((item, i) => {
    for (const rest of subsets(arr.slice(i + 1), size - 1)) {
      out.push([item, ...rest]);
    }
  });
  return out;
}

/** 移動係数（天候・渋滞・車速・ドライバー特性）を距離（分）に適用する */
function legTime(
  baseMin: number,
  destination: District | null,
  s: GameState,
  vehicle: Vehicle,
  driver: Driver,
): number {
  let t = baseMin * vehicle.speedFactor;
  if (s.condition.weather === "雨") t *= 1.2;
  if (s.condition.weather === "台風") t *= 1.4;
  if (destination && s.condition.trafficDistrict === destination) t *= 1.3;
  if (driver.traits.includes("長距離向き")) t *= 0.85;
  return t;
}

function loadTime(driver: Driver, clock: number, job: Job): number {
  let t = job.flags.includes("手積み") ? HAND_LOAD_MIN : LOAD_MIN;
  if (driver.traits.includes("積込みが速い")) t *= 0.7;
  if (driver.traits.includes("朝型") && clock < MORNING_END) t *= 0.8;
  return t;
}

function detectCombos(
  jobs: Job[],
  driver: Driver,
  loadRate: number,
  sitePlan: SitePlan,
): { combos: Combo[]; rewardBonus: number; disposalDiscount: number } {
  const combos: Combo[] = [];
  let rewardBonus = 0;
  let disposalDiscount = 0;

  // 同一地区連続: 連続する同一地区の案件（長さ2以上の並び）の報酬 +20%
  let streakReward = 0;
  let i = 0;
  while (i < jobs.length) {
    let j = i;
    while (j + 1 < jobs.length && jobs[j + 1]?.district === jobs[i]?.district)
      j++;
    if (j > i) {
      for (let k = i; k <= j; k++) streakReward += jobs[k]?.reward ?? 0;
    }
    i = j + 1;
  }
  if (streakReward > 0) {
    const bonus = Math.round(streakReward * 0.2);
    combos.push({ id: "同一地区連続", label: "同一地区連続 +20%", bonus });
    rewardBonus += bonus;
  }

  // まとめ搬入: 処分場1カ所に2件以上 → 処分費 -30%
  if (sitePlan.sites.length === 1 && jobs.length >= 2 && sitePlan.rawCost > 0) {
    const saving = Math.round(sitePlan.rawCost * 0.3);
    combos.push({
      id: "まとめ搬入",
      label: "まとめ搬入 処分費-30%",
      bonus: saving,
    });
    disposalDiscount = saving;
  }

  // 混載相性: 相性の良い品目ペアが揃っていれば総報酬 +10%
  const wasteSet = new Set(jobs.map((j) => j.waste));
  const hasGoodMix = GOOD_MIX.some(
    ([a, b]) => wasteSet.has(a) && wasteSet.has(b),
  );
  const gross = jobs.reduce((sum, j) => sum + j.reward, 0);
  if (hasGoodMix) {
    const bonus = Math.round(gross * 0.1);
    combos.push({ id: "混載相性", label: "混載相性 +10%", bonus });
    rewardBonus += bonus;
  }

  // 満載ボーナス: 積載率 90% 以上で総報酬 +15%
  if (loadRate >= 0.9) {
    const bonus = Math.round(gross * 0.15);
    combos.push({ id: "満載ボーナス", label: "満載ボーナス +15%", bonus });
    rewardBonus += bonus;
  }

  // 特性一致: ドライバー特性が活きる案件 → 対象案件報酬 +10%
  const traitMatches: [boolean, (j: Job) => boolean, string][] = [
    [
      driver.traits.includes("朝型"),
      (j) => j.deadline === "午前",
      "朝型×午前締切",
    ],
    [
      driver.traits.includes("長距離向き"),
      (j) => j.flags.includes("遠方"),
      "長距離×遠方",
    ],
    [
      driver.traits.includes("積込みが速い"),
      (j) => j.flags.includes("手積み"),
      "積込みが速い×手積み",
    ],
  ];
  for (const [hasTrait, match, label] of traitMatches) {
    if (!hasTrait) continue;
    const matched = jobs.filter(match).reduce((sum, j) => sum + j.reward, 0);
    if (matched > 0) {
      const bonus = Math.round(matched * 0.1);
      combos.push({ id: "特性一致", label: `${label} +10%`, bonus });
      rewardBonus += bonus;
    }
  }

  return { combos, rewardBonus, disposalDiscount };
}

/** 便の評価。時間内訳・積載率・処分場・コンボ・利益・リスクを算出する */
export function evaluatePlan(a: Assignment, s: GameState): PlanEval {
  const driver = findDriver(s, a.driverId);
  const vehicle = findVehicle(s, a.vehicleId);
  const jobs = a.jobIds.map((id) => findJob(s, id));

  if (jobs.length === 0) {
    return {
      totalMin: 0,
      loadRate: 0,
      siteIds: [],
      combos: [],
      grossReward: 0,
      disposalCost: 0,
      expectedProfit: 0,
      delayChance: 0,
      breakdownChance: 0,
      pickupTimes: [],
    };
  }

  let clock = 0;
  let here: District = DEPOT_DISTRICT;
  // 遠方案件は現場が奥まっているため、到着・出発の各レグに時間が加算される
  let hereIsFar = false;
  const pickupTimes: number[] = [];
  for (const job of jobs) {
    const far = job.flags.includes("遠方");
    const extra = (hereIsFar ? FAR_EXTRA_MIN : 0) + (far ? FAR_EXTRA_MIN : 0);
    clock += legTime(
      TRAVEL[here][job.district] + extra,
      job.district,
      s,
      vehicle,
      driver,
    );
    here = job.district;
    hereIsFar = far;
    clock += loadTime(driver, clock, job);
    pickupTimes.push(clock);
  }

  const sitePlan = chooseSites(
    jobs.map((j) => ({ waste: j.waste, weight: j.weight })),
    availableSites(s),
  );
  // 受入先なしは assignError で弾かれる前提。評価上は時間∞相当にせずコスト0で返す
  const sites = sitePlan?.sites ?? [];
  for (const site of sites) {
    const extra = hereIsFar ? FAR_EXTRA_MIN : 0;
    clock += legTime(site.travelMin[here] + extra, null, s, vehicle, driver);
    clock += site.entryMin + (site.congested ? 15 : 0);
    hereIsFar = false;
  }

  const totalWeight = jobs.reduce((sum, j) => sum + j.weight, 0);
  const loadRate = totalWeight / vehicle.capacity;
  const gross = jobs.reduce((sum, j) => sum + j.reward, 0);
  const { combos, rewardBonus, disposalDiscount } = detectCombos(
    jobs,
    driver,
    loadRate,
    sitePlan ?? { sites: [], rawCost: 0 },
  );
  const disposalCost = (sitePlan?.rawCost ?? 0) - disposalDiscount;
  const slack = timeBudget(a) - clock;
  const veteran = driver.traits.includes("ベテラン");

  return {
    totalMin: clock,
    loadRate,
    siteIds: sites.map((site) => site.id),
    combos,
    grossReward: gross,
    disposalCost,
    expectedProfit: gross + rewardBonus - disposalCost,
    delayChance: delayChanceFor(
      slack,
      veteran,
      a.overtime ? OVERTIME_DELAY_PENALTY : 0,
    ),
    breakdownChance: vehicle.wear * (clock / DAY_MINUTES) * 0.3,
    pickupTimes,
  };
}

/**
 * job を便 a に追加できないなら理由を返す。
 * 判定順: 担当不可 → 混載 → 積載 → 受入先 → 午前締切 → 時間
 */
export function assignError(
  job: Job,
  a: Assignment,
  s: GameState,
): string | null {
  const driver = findDriver(s, a.driverId);
  const vehicle = findVehicle(s, a.vehicleId);
  const current = a.jobIds.map((id) => findJob(s, id));
  const rookie = driver.traits.includes("新人");

  if (job.waste === "特管" && !driver.traits.includes("危険物資格")) {
    return "危険物資格がありません";
  }
  if (rookie && job.waste === "特管") {
    return "新人は特管を担当できません";
  }
  if (rookie && job.flags.includes("重要顧客")) {
    return "新人は重要顧客を担当できません";
  }

  const soloConflict =
    (SOLO_ONLY.includes(job.waste) && current.length > 0) ||
    current.some((j) => SOLO_ONLY.includes(j.waste));
  if (soloConflict) {
    return "汚泥は混載できません";
  }

  const totalWeight = current.reduce((sum, j) => sum + j.weight, job.weight);
  if (totalWeight > vehicle.capacity) {
    return `積載量オーバー（最大 ${vehicle.capacity}t）`;
  }

  const wastes = [...current, job].map((j) => ({
    waste: j.waste,
    weight: j.weight,
  }));
  if (!chooseSites(wastes, availableSites(s))) {
    return "受け入れ可能な処分場がありません";
  }

  const next: Assignment = { ...a, jobIds: [...a.jobIds, job.id] };
  return assignmentError(next, s);
}

/**
 * 便全体の整合性（午前締切・時間予算）を検証する。
 * 並べ替え・残業トグル・車両変更後のチェックに使う
 */
export function assignmentError(a: Assignment, s: GameState): string | null {
  const plan = evaluatePlan(a, s);
  const jobs = a.jobIds.map((id) => findJob(s, id));
  for (let i = 0; i < jobs.length; i++) {
    const t = plan.pickupTimes[i];
    if (jobs[i]?.deadline === "午前" && t !== undefined && t > MORNING_END) {
      return "午前締切に間に合いません";
    }
  }
  if (plan.totalMin > timeBudget(a)) {
    return "時間内に戻れません";
  }
  return null;
}
