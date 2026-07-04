import { describe, expect, it } from "vitest";
import { finalScore } from "./score";
import type { GameState, RunStats } from "./types";

function stateWithStats(
  stats: Partial<RunStats>,
  over: Partial<GameState> = {},
): GameState {
  return {
    day: 11,
    money: 500_000,
    reputation: 50,
    runSeed: 1,
    seedState: 1,
    drivers: [],
    vehicles: [],
    sites: [],
    jobs: [],
    condition: { weather: "晴れ", trafficDistrict: null, events: [] },
    assignments: [],
    phase: "gameover",
    lastTrips: null,
    investChoices: [],
    log: [],
    stats: {
      totalProfit: 300_000,
      totalCombos: 10,
      delays: 2,
      breakdowns: 0,
      loadRateSum: 8,
      tripCount: 10,
      jobsCompleted: 40,
      jobsFailed: 2,
      perfectDays: 3,
      hazmatDone: 0,
      vipDone: 0,
      overtimeTrips: 0,
      investCount: 0,
      stormCleanDays: 0,
      ...stats,
    },
    ...over,
  };
}

describe("finalScore", () => {
  it("スコア = 総利益 + 信用×2000 + 積載率ボーナス + コンボ×5000", () => {
    const s = stateWithStats(
      { totalProfit: 300_000, totalCombos: 10, loadRateSum: 8, tripCount: 10 },
      { reputation: 50 },
    );
    const r = finalScore(s);
    // 積載率ボーナス = 平均0.8 × 200,000 = 160,000
    expect(r.score).toBe(300_000 + 100_000 + 160_000 + 50_000);
  });

  it("ランク境界: S≥1,200,000 / A≥800,000 / B≥450,000 / C", () => {
    const mk = (profit: number) =>
      finalScore(
        stateWithStats(
          { totalProfit: profit, totalCombos: 0, loadRateSum: 0, tripCount: 0 },
          { reputation: 0 },
        ),
      );
    expect(mk(1_200_000).rank).toBe("S");
    expect(mk(1_199_999).rank).toBe("A");
    expect(mk(800_000).rank).toBe("A");
    expect(mk(799_999).rank).toBe("B");
    expect(mk(450_000).rank).toBe("B");
    expect(mk(449_999).rank).toBe("C");
  });

  it("称号: 無遅延・無故障で「安全第一」", () => {
    const r = finalScore(stateWithStats({ delays: 0, breakdowns: 0 }));
    expect(r.titles).toContain("安全第一");
  });

  it("称号: 平均積載率 85% 以上で「積載率の鬼」", () => {
    const r = finalScore(stateWithStats({ loadRateSum: 8.6, tripCount: 10 }));
    expect(r.titles).toContain("積載率の鬼");
  });

  it("積載率の鬼: 表示上 85% になる値（84.5%〜）なら達成扱い", () => {
    // 平均 0.8495 → 表示は 85% → 判定も一致させる
    const r = finalScore(stateWithStats({ loadRateSum: 8.495, tripCount: 10 }));
    const oni = r.achievements.find((a) => a.name === "積載率の鬼");
    expect(oni?.actual).toContain("85%");
    expect(oni?.achieved).toBe(true);
  });

  it("カジュアル称号: 特管・重要顧客・残業・悪天候・投資・コンボ・パーフェクトデー", () => {
    const r = finalScore(
      stateWithStats({
        totalCombos: 15,
        perfectDays: 1,
        hazmatDone: 3,
        vipDone: 3,
        overtimeTrips: 1,
        investCount: 5,
        stormCleanDays: 1,
      }),
    );
    for (const name of [
      "段取り上手",
      "美しい配車",
      "特管の心得",
      "お得意様",
      "残業上等",
      "雨ニモマケズ",
      "攻めの経営",
    ]) {
      const a = r.achievements.find((x) => x.name === name);
      expect(a?.achieved, name).toBe(true);
      expect(r.titles).toContain(name);
    }
    // 境界の下は未達
    const r2 = finalScore(
      stateWithStats({
        totalCombos: 14,
        perfectDays: 0,
        hazmatDone: 2,
        vipDone: 2,
        overtimeTrips: 0,
        investCount: 4,
        stormCleanDays: 0,
      }),
    );
    for (const name of ["段取り上手", "特管の心得", "攻めの経営"]) {
      expect(r2.achievements.find((x) => x.name === name)?.achieved, name).toBe(
        false,
      );
    }
  });

  it("称号: コンボ 50 以上で「配車の神」", () => {
    const r = finalScore(stateWithStats({ totalCombos: 50 }));
    expect(r.titles).toContain("配車の神");
    expect(
      finalScore(stateWithStats({ totalCombos: 49 })).titles,
    ).not.toContain("配車の神");
  });

  it("ベース称号はランクに連動する（S でも新米にならない）", () => {
    const mk = (profit: number) =>
      finalScore(
        stateWithStats(
          {
            totalProfit: profit,
            totalCombos: 0,
            loadRateSum: 0,
            tripCount: 0,
            delays: 3,
            breakdowns: 1,
            perfectDays: 0,
          },
          { reputation: 0, money: 0 },
        ),
      );
    expect(mk(1_200_000).titles).toContain("カリスマ配車係");
    expect(mk(800_000).titles).toContain("一人前の配車係");
    expect(mk(450_000).titles).toContain("駆け出し配車係");
    expect(mk(100_000).titles).toEqual(["新米配車係"]);
  });

  it("実績称号は達成状況・条件・実績値つきで全件返る", () => {
    const r = finalScore(
      stateWithStats(
        {
          delays: 0,
          breakdowns: 0,
          totalCombos: 32,
          loadRateSum: 8.6,
          tripCount: 10,
          perfectDays: 2,
        },
        { money: 500_000 },
      ),
    );
    expect(r.achievements).toHaveLength(12);
    const god = r.achievements.find((a) => a.name === "配車の神");
    expect(god?.achieved).toBe(false);
    expect(god?.condition).toContain("50");
    expect(god?.actual).toContain("32");
    const safety = r.achievements.find((a) => a.name === "安全第一");
    expect(safety?.achieved).toBe(true);
    const oni = r.achievements.find((a) => a.name === "積載率の鬼");
    expect(oni?.achieved).toBe(true);
    expect(oni?.actual).toContain("86");
    // 達成済みの実績称号は titles にも入る
    expect(r.titles).toContain("安全第一");
    expect(r.titles).toContain("積載率の鬼");
    expect(r.titles).not.toContain("配車の神");
  });
});
