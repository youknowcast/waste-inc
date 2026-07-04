import { describe, expect, it } from "vitest";
import {
  initialDrivers,
  initialSites,
  initialVehicles,
  MONEY_START,
  REP_START,
} from "../data";
import { applyInvest, investOptions } from "./invest";
import { createRng } from "./rng";
import type { GameState } from "./types";

function makeState(over: Partial<GameState> = {}): GameState {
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
    phase: "invest",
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

describe("investOptions", () => {
  it("毎日 3〜4 件の選択肢を提示する", () => {
    for (let seed = 0; seed < 30; seed++) {
      const opts = investOptions(makeState(), createRng(seed));
      expect(opts.length).toBeGreaterThanOrEqual(3);
      expect(opts.length).toBeLessThanOrEqual(4);
    }
  });

  it("同じシードなら同じ選択肢", () => {
    const a = investOptions(makeState(), createRng(9));
    const b = investOptions(makeState(), createRng(9));
    expect(a).toEqual(b);
  });

  it("選択肢の ID は重複しない", () => {
    for (let seed = 0; seed < 30; seed++) {
      const opts = investOptions(makeState(), createRng(seed));
      const ids = opts.map((o) => o.id);
      expect(new Set(ids).size, `seed=${seed} ids=${ids.join(",")}`).toBe(
        ids.length,
      );
    }
  });

  it("故障車があれば老朽度が低くても整備候補になる", () => {
    const s = makeState();
    // 2t車（wear 0.1）を故障させ、他の車の wear を下げる
    for (const v of s.vehicles) v.wear = 0.1;
    const twoTon = s.vehicles[0];
    if (!twoTon) throw new Error("test setup");
    twoTon.broken = true;
    const opts = investOptions(s, createRng(1));
    const service = opts.find((o) => o.kind === "service");
    expect(service).toBeDefined();
    expect(service?.vehicle?.id).toBe(twoTon.id);
    const next = applyInvest({ ...s, money: 500_000 }, service as never);
    const repaired = next.vehicles.find((v) => v.id === twoTon.id);
    expect(repaired?.broken).toBe(false);
  });
});

describe("applyInvest", () => {
  it("車両購入: 資金が減り車両が増える", () => {
    const s = makeState({ money: 2_000_000 });
    const opt = investOptions(s, createRng(1)).find((o) =>
      o.kind.startsWith("vehicle"),
    );
    if (!opt) return; // このシードに車両選択肢がなければスキップ
    const next = applyInvest(s, opt);
    expect(next.money).toBe(2_000_000 - opt.cost);
    expect(next.vehicles.length).toBe(s.vehicles.length + 1);
  });

  it("採用: ドライバーが増える", () => {
    const s = makeState({ money: 2_000_000 });
    for (let seed = 0; seed < 20; seed++) {
      const opt = investOptions(s, createRng(seed)).find(
        (o) => o.kind === "hire",
      );
      if (!opt) continue;
      const next = applyInvest(s, opt);
      expect(next.drivers.length).toBe(s.drivers.length + 1);
      return;
    }
    throw new Error("20シード試して採用選択肢が出なかった");
  });

  it("整備: 対象車両の wear が下がる", () => {
    const s = makeState({ money: 2_000_000 });
    for (let seed = 0; seed < 20; seed++) {
      const opt = investOptions(s, createRng(seed)).find(
        (o) => o.kind === "service",
      );
      if (!opt) continue;
      const next = applyInvest(s, opt);
      const target = next.vehicles.find((v) => v.id === opt.vehicle?.id);
      expect(target?.wear).toBeLessThanOrEqual(0.05);
      return;
    }
    throw new Error("20シード試して整備選択肢が出なかった");
  });

  it("処分場契約: contracted になる", () => {
    const s = makeState({ money: 2_000_000 });
    for (let seed = 0; seed < 30; seed++) {
      const opt = investOptions(s, createRng(seed)).find(
        (o) => o.kind === "contract",
      );
      if (!opt) continue;
      const next = applyInvest(s, opt);
      const site = next.sites.find((x) => x.id === opt.siteId);
      expect(site?.contracted).toBe(true);
      return;
    }
    throw new Error("30シード試して契約選択肢が出なかった");
  });

  it("投資すると investCount が増える", () => {
    const s = makeState({ money: 2_000_000 });
    const opt = investOptions(s, createRng(1))[0];
    if (!opt) throw new Error("no option");
    const next = applyInvest(s, opt);
    expect(next.stats.investCount).toBe(1);
  });

  it("資金不足なら例外", () => {
    const s = makeState({ money: 0 });
    const opt = investOptions(s, createRng(1))[0];
    if (!opt) throw new Error("no option");
    expect(() => applyInvest(s, opt)).toThrow();
  });
});
