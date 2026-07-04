import { describe, expect, it } from "vitest";
import {
  initialDrivers,
  initialSites,
  initialVehicles,
  MONEY_START,
  REP_START,
} from "../data";
import { evaluatePlan } from "./dispatch";
import { resolveDay } from "./resolve";
import type { Rng } from "./rng";
import type { GameState, Job } from "./types";

/** chance() が scripted の値を順に返すスタブ RNG */
function stubRng(chances: boolean[]): Rng {
  let i = 0;
  return {
    next: () => 0.5,
    int: (n) => Math.min(0, n - 1),
    chance: () => {
      const v = chances[i];
      i++;
      return v ?? false;
    },
    pick: (arr) => {
      const item = arr[0];
      if (item === undefined) throw new Error("empty");
      return item;
    },
    shuffle: (arr) => [...arr],
    getState: () => 0,
    setState: () => {},
  };
}

function makeJob(over: Partial<Job> & { id: string }): Job {
  return {
    waste: "がれき類",
    weight: 2.0,
    district: "北区",
    deadline: "終日",
    reward: 30_000,
    flags: [],
    client: "丸山建設",
    ...over,
  };
}

function makeState(jobs: Job[], over: Partial<GameState> = {}): GameState {
  return {
    day: 1,
    money: MONEY_START,
    reputation: REP_START,
    runSeed: 1,
    seedState: 1,
    drivers: initialDrivers(),
    vehicles: initialVehicles(),
    sites: initialSites(),
    jobs,
    condition: { weather: "晴れ", trafficDistrict: null, events: [] },
    assignments: [],
    phase: "dispatch",
    lastTrips: null,
    investChoices: [],
    log: [],
    stats: {
      totalProfit: 0,
      totalCombos: 0,
      delays: 0,
      breakdowns: 0,
      loadRateSum: 0,
      tripCount: 0,
      jobsCompleted: 0,
      jobsFailed: 0,
      perfectDays: 0,
      hazmatDone: 0,
      vipDone: 0,
      overtimeTrips: 0,
      investCount: 0,
      stormCleanDays: 0,
    },
    ...over,
  };
}

const WAGES = 18_000 + 16_000 + 10_000; // 佐藤+鈴木+田中（全員出勤）

describe("resolveDay", () => {
  it("成功時: 予想利益がそのまま入り、全件完了で信用+6", () => {
    const job = makeJob({ id: "j1" });
    const s = makeState([job], {
      assignments: [
        { driverId: "drv-sato", vehicleId: "veh-4t-1", jobIds: ["j1"] },
      ],
    });
    const plan = evaluatePlan(
      { driverId: "drv-sato", vehicleId: "veh-4t-1", jobIds: ["j1"] },
      s,
    );
    const { state, trips } = resolveDay(s, stubRng([false, false]));
    const trip = trips[0];
    if (!trip) throw new Error("no trip");
    expect(trip.delayed).toBe(false);
    expect(trip.brokeDown).toBe(false);
    expect(trip.profit).toBe(Math.round(plan.expectedProfit));
    expect(state.money).toBe(MONEY_START + trip.profit - WAGES);
    expect(state.reputation).toBe(REP_START + 6);
    expect(state.stats.perfectDays).toBe(1);
    expect(state.stats.jobsCompleted).toBe(1);
  });

  it("遅延時: 報酬 -20%・信用 -8", () => {
    const job = makeJob({ id: "j1" });
    const a = { driverId: "drv-sato", vehicleId: "veh-4t-1", jobIds: ["j1"] };
    const s = makeState([job], { assignments: [a] });
    const plan = evaluatePlan(a, s);
    // [故障=false, 遅延=true]
    const { state, trips } = resolveDay(s, stubRng([false, true]));
    const trip = trips[0];
    if (!trip) throw new Error("no trip");
    expect(trip.delayed).toBe(true);
    const rewardPart =
      plan.grossReward +
      plan.combos.reduce(
        (sum, c) => (c.id === "まとめ搬入" ? sum : sum + c.bonus),
        0,
      );
    expect(trip.profit).toBe(Math.round(rewardPart * 0.8 - plan.disposalCost));
    expect(state.reputation).toBe(REP_START - 8);
    expect(state.stats.delays).toBe(1);
    expect(state.stats.perfectDays).toBe(0);
  });

  it("故障時: 後半の案件が失敗し、コンボ無効・応急修理費発生", () => {
    const j1 = makeJob({ id: "j1", weight: 1.0, reward: 12_000 });
    const j2 = makeJob({ id: "j2", weight: 1.0, reward: 12_000 });
    const a = {
      driverId: "drv-sato",
      vehicleId: "veh-8t-1",
      jobIds: ["j1", "j2"],
    };
    const s = makeState([j1, j2], { assignments: [a] });
    const { state, trips } = resolveDay(s, stubRng([true]));
    const trip = trips[0];
    if (!trip) throw new Error("no trip");
    expect(trip.brokeDown).toBe(true);
    expect(trip.failedJobIds).toEqual(["j2"]);
    expect(state.stats.breakdowns).toBe(1);
    expect(state.stats.jobsFailed).toBe(1);
    expect(state.stats.jobsCompleted).toBe(1);
    // 信用: 失敗1件 -5。全件完了ではないので +6 なし
    expect(state.reputation).toBe(REP_START - 5);
    // 応急修理で翌日は使える状態に戻る（費用 60,000）
    const veh = state.vehicles.find((v) => v.id === "veh-8t-1");
    expect(veh?.broken).toBe(false);
    expect(trip.events.join()).toContain("応急修理");
  });

  it("未割当の重要顧客案件は信用 -10", () => {
    const vip = makeJob({ id: "j1", flags: ["重要顧客"] });
    const s = makeState([vip], { assignments: [] });
    const { state } = resolveDay(s, stubRng([]));
    expect(state.reputation).toBe(REP_START - 10);
  });

  it("重要顧客を完了すると信用 +3（全件完了ボーナスとは別）", () => {
    const vip = makeJob({ id: "j1", flags: ["重要顧客"] });
    const a = { driverId: "drv-sato", vehicleId: "veh-4t-1", jobIds: ["j1"] };
    const s = makeState([vip], { assignments: [a] });
    const { state } = resolveDay(s, stubRng([false, false]));
    expect(state.reputation).toBe(REP_START + 3 + 6);
  });

  it("信用は 0〜100 にクランプされる", () => {
    const vip = makeJob({ id: "j1", flags: ["重要顧客"] });
    const s = makeState([vip], { assignments: [], reputation: 5 });
    const { state } = resolveDay(s, stubRng([]));
    expect(state.reputation).toBe(0);
  });

  it("残業指示のドライバーは日給 1.5 倍", () => {
    const job = makeJob({ id: "j1" });
    const a = {
      driverId: "drv-sato",
      vehicleId: "veh-4t-1",
      jobIds: ["j1"],
      overtime: true,
    };
    const s = makeState([job], { assignments: [a] });
    const { state, trips } = resolveDay(s, stubRng([false, false]));
    const trip = trips[0];
    if (!trip) throw new Error("no trip");
    // 佐藤の残業割増 18,000 × 0.5 = 9,000
    expect(state.money).toBe(MONEY_START + trip.profit - WAGES - 9_000);
  });

  it("実績カウンタ: 特管・重要顧客の完了、残業便、悪天候クリアを数える", () => {
    const hazmat = makeJob({ id: "j1", waste: "特管", weight: 1.0 });
    const vip = makeJob({ id: "j2", flags: ["重要顧客"], district: "南区" });
    const s = makeState([hazmat, vip], {
      condition: { weather: "雨", trafficDistrict: null, events: [] },
      assignments: [
        {
          driverId: "drv-suzuki",
          vehicleId: "veh-4t-1",
          jobIds: ["j1"],
          overtime: true,
        },
        { driverId: "drv-sato", vehicleId: "veh-2t-1", jobIds: ["j2"] },
      ],
    });
    // [便1: 故障F 遅延F, 便2: 故障F 遅延F]
    const { state } = resolveDay(s, stubRng([false, false, false, false]));
    expect(state.stats.hazmatDone).toBe(1);
    expect(state.stats.vipDone).toBe(1);
    expect(state.stats.overtimeTrips).toBe(1);
    // 雨の日を遅延・故障なしで乗り切った
    expect(state.stats.stormCleanDays).toBe(1);
  });

  it("使用した車両は wear が増える", () => {
    const job = makeJob({ id: "j1" });
    const a = { driverId: "drv-sato", vehicleId: "veh-4t-1", jobIds: ["j1"] };
    const s = makeState([job], { assignments: [a] });
    const before = s.vehicles.find((v) => v.id === "veh-4t-1")?.wear ?? 0;
    const { state } = resolveDay(s, stubRng([false, false]));
    const after = state.vehicles.find((v) => v.id === "veh-4t-1")?.wear ?? 0;
    expect(after).toBeGreaterThan(before);
  });
});
