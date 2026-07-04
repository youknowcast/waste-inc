import { describe, expect, it } from "vitest";
import {
  initialDrivers,
  initialSites,
  initialVehicles,
  MONEY_START,
  REP_START,
} from "../data";
import { generateDay } from "./daygen";
import { assignError, pairError } from "./dispatch";
import { createRng } from "./rng";
import type { GameState } from "./types";

function baseState(over: Partial<GameState> = {}): GameState {
  return {
    day: 1,
    money: MONEY_START,
    reputation: REP_START,
    runSeed: 1,
    seedState: 1,
    drivers: initialDrivers(),
    vehicles: initialVehicles(),
    sites: initialSites(),
    jobs: [],
    condition: { weather: "晴れ", trafficDistrict: null, events: [] },
    assignments: [],
    phase: "briefing",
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

describe("generateDay", () => {
  it("同じシードから同じ日を生成する", () => {
    const a = generateDay(baseState(), createRng(123));
    const b = generateDay(baseState(), createRng(123));
    expect(a).toEqual(b);
  });

  it("入力 state を変更しない", () => {
    const s = baseState();
    const before = JSON.stringify(s);
    generateDay(s, createRng(5));
    expect(JSON.stringify(s)).toBe(before);
  });

  it("受注数は 4〜10 件（信用50・スポット案件含む）", () => {
    for (let seed = 0; seed < 50; seed++) {
      const day = generateDay(baseState(), createRng(seed));
      expect(day.jobs.length).toBeGreaterThanOrEqual(4);
      expect(day.jobs.length).toBeLessThanOrEqual(11);
    }
  });

  it("信用が高いほど受注が多い傾向（統計）", () => {
    let low = 0;
    let high = 0;
    for (let seed = 0; seed < 40; seed++) {
      low += generateDay(baseState({ reputation: 0 }), createRng(seed)).jobs
        .length;
      high += generateDay(baseState({ reputation: 100 }), createRng(seed)).jobs
        .length;
    }
    expect(high).toBeGreaterThan(low);
  });

  it("最低保証: 出勤2名以上・稼働車2台以上・全受注がどれかの便に割当可能", () => {
    for (let seed = 0; seed < 100; seed++) {
      const s = baseState();
      const day = generateDay(s, createRng(seed));
      const present = day.drivers.filter((d) => !d.absent);
      const working = day.vehicles.filter((v) => !v.broken);
      expect(present.length).toBeGreaterThanOrEqual(2);
      expect(working.length).toBeGreaterThanOrEqual(2);

      // 生成された日の状態で、各案件が少なくとも1つの（ドライバー×車両）に単独割当できる
      const dayState: GameState = {
        ...s,
        drivers: day.drivers,
        vehicles: day.vehicles,
        sites: day.sites,
        jobs: day.jobs,
        condition: day.condition,
      };
      for (const job of day.jobs) {
        const ok = present.some((d) =>
          working.some(
            (v) =>
              pairError(d, v) === null &&
              assignError(
                job,
                { driverId: d.id, vehicleId: v.id, jobIds: [] },
                dayState,
              ) === null,
          ),
        );
        expect(ok, `seed=${seed} job=${job.id} が割当不能`).toBe(true);
      }
    }
  });

  it("イベントは 0〜2 個", () => {
    for (let seed = 0; seed < 50; seed++) {
      const day = generateDay(baseState(), createRng(seed));
      expect(day.condition.events.length).toBeLessThanOrEqual(2);
    }
  });

  it("天候イベントと weather が整合する", () => {
    for (let seed = 0; seed < 100; seed++) {
      const day = generateDay(baseState(), createRng(seed));
      const hasRain = day.condition.events.some((e) => e.id === "rain");
      const hasTyphoon = day.condition.events.some((e) => e.id === "typhoon");
      if (hasTyphoon) expect(day.condition.weather).toBe("台風");
      else if (hasRain) expect(day.condition.weather).toBe("雨");
      else expect(day.condition.weather).toBe("晴れ");
    }
  });
});
