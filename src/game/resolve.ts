import { OVERTIME_WAGE_MULT } from "../data";
import { evaluatePlan, findJob } from "./dispatch";
import type { Rng } from "./rng";
import type { GameState, TripResult } from "./types";

const EMERGENCY_REPAIR_COST = 60_000;
const WEAR_PER_TRIP = 0.03;

const DELAY_FLAVOR = [
  "スケール待ちの列にハマった…",
  "現場の積込に手間取った…",
  "処分場の展開検査で足止めを食らった…",
];

const BREAKDOWN_FLAVOR = [
  "エンジンから白煙！ 路肩に緊急停車…",
  "油圧ホースが破裂！ 荷が上がらない…",
];

function clampRep(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/**
 * 配車を実行し、判定結果を反映した新しい state と便ごとの結果を返す。
 * rng 消費順: 便ごとに chance(故障) →（故障しなければ）chance(遅延)
 */
export function resolveDay(
  s: GameState,
  rng: Rng,
): { state: GameState; trips: TripResult[] } {
  const trips: TripResult[] = [];
  let money = s.money;
  let rep = s.reputation;
  const stats = { ...s.stats };
  const vehicles = s.vehicles.map((v) => ({ ...v }));

  const active = s.assignments.filter((a) => a.jobIds.length > 0);
  let anyDelay = false;
  const completedIds = new Set<string>();

  for (const a of active) {
    const plan = evaluatePlan(a, s);
    const jobs = a.jobIds.map((id) => findJob(s, id));
    const events: string[] = [];
    let repDelta = 0;
    let profit: number;
    let delayed = false;
    let failedJobIds: string[] = [];

    const brokeDown = rng.chance(plan.breakdownChance);
    if (brokeDown) {
      // 行程の後半（切り上げ位置以降）の案件が失敗する
      const cut = Math.ceil(jobs.length / 2);
      failedJobIds = a.jobIds.slice(cut);
      const completed = jobs.slice(0, cut);
      const completedWeight = completed.reduce((sum, j) => sum + j.weight, 0);
      const totalWeight = jobs.reduce((sum, j) => sum + j.weight, 0);
      const reward = completed.reduce((sum, j) => sum + j.reward, 0);
      const disposal =
        totalWeight > 0
          ? plan.disposalCost * (completedWeight / totalWeight)
          : 0;
      profit = Math.round(reward - disposal);
      repDelta -= failedJobIds.length * 5;
      events.push(rng.pick(BREAKDOWN_FLAVOR));
      events.push(
        `応急修理を手配（¥${EMERGENCY_REPAIR_COST.toLocaleString()}）。明日には復帰`,
      );
      money -= EMERGENCY_REPAIR_COST;
      stats.breakdowns++;
      const veh = vehicles.find((v) => v.id === a.vehicleId);
      if (veh) {
        veh.wear = Math.min(1, veh.wear + 0.15);
        veh.broken = false;
      }
      for (const j of completed) completedIds.add(j.id);
    } else {
      delayed = rng.chance(plan.delayChance);
      const rewardBonus = plan.combos.reduce(
        (sum, c) => (c.id === "まとめ搬入" ? sum : sum + c.bonus),
        0,
      );
      const rewardPart = plan.grossReward + rewardBonus;
      if (delayed) {
        anyDelay = true;
        profit = Math.round(rewardPart * 0.8 - plan.disposalCost);
        repDelta -= 8;
        events.push(rng.pick(DELAY_FLAVOR));
        events.push("到着遅延で報酬 −20%");
        stats.delays++;
      } else {
        profit = Math.round(plan.expectedProfit);
      }
      stats.totalCombos += plan.combos.length;
      for (const j of jobs) completedIds.add(j.id);
    }

    if (a.overtime) stats.overtimeTrips++;

    // 完了案件の実績カウントと重要顧客ボーナス
    for (const j of jobs) {
      if (!completedIds.has(j.id)) continue;
      if (j.waste === "特管") stats.hazmatDone++;
      if (j.flags.includes("重要顧客")) {
        stats.vipDone++;
        repDelta += 3;
        events.push(`${j.client}（重要顧客）が満足。信用 +3`);
      }
    }

    const veh = vehicles.find((v) => v.id === a.vehicleId);
    if (veh && !brokeDown) veh.wear = Math.min(1, veh.wear + WEAR_PER_TRIP);

    money += profit;
    rep += repDelta;
    stats.tripCount++;
    stats.loadRateSum += plan.loadRate;
    stats.jobsCompleted += jobs.length - failedJobIds.length;
    stats.jobsFailed += failedJobIds.length;

    trips.push({
      assignment: a,
      plan,
      delayed,
      brokeDown,
      failedJobIds,
      profit,
      repDelta,
      events,
    });
  }

  // 未割当の重要顧客案件は信用に響く
  const assignedIds = new Set(active.flatMap((a) => a.jobIds));
  for (const job of s.jobs) {
    if (!assignedIds.has(job.id) && job.flags.includes("重要顧客")) {
      rep -= 10;
    }
  }

  // 全件消化 & 遅延なしのパーフェクトデー
  const allDone =
    s.jobs.length > 0 && s.jobs.every((j) => completedIds.has(j.id));
  const noIncident = !anyDelay && stats.breakdowns === s.stats.breakdowns;
  if (allDone && noIncident) {
    rep += 6;
    stats.perfectDays++;
  }

  // 悪天候の日を無事故で乗り切った
  const stormy = s.condition.weather === "雨" || s.condition.weather === "台風";
  if (stormy && active.length > 0 && noIncident) {
    stats.stormCleanDays++;
  }

  // 人件費（出勤者全員）。残業指示のドライバーは割増
  const overtimeDrivers = new Set(
    active.filter((a) => a.overtime).map((a) => a.driverId),
  );
  const wages = s.drivers
    .filter((d) => !d.absent)
    .reduce(
      (sum, d) =>
        sum + d.wage * (overtimeDrivers.has(d.id) ? OVERTIME_WAGE_MULT : 1),
      0,
    );
  money -= wages;

  const dayProfit = money - s.money;
  stats.totalProfit += dayProfit;

  const state: GameState = {
    ...s,
    money,
    reputation: clampRep(rep),
    vehicles,
    stats,
    lastTrips: trips,
    phase: "results",
    log: [
      ...s.log,
      { day: s.day, profit: dayProfit, reputation: clampRep(rep) },
    ],
  };
  return { state, trips };
}

export { EMERGENCY_REPAIR_COST };
