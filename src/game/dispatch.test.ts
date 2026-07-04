import { describe, expect, it } from "vitest";
import {
  DAY_MINUTES,
  initialDrivers,
  initialSites,
  initialVehicles,
  MONEY_START,
  REP_START,
} from "../data";
import {
  assignError,
  assignmentError,
  delayChanceFor,
  evaluatePlan,
  pairError,
} from "./dispatch";
import type { Assignment, GameState, Job } from "./types";

function makeJob(over: Partial<Job> & { id: string }): Job {
  return {
    waste: "がれき類",
    weight: 1.0,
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

// 初期ドライバー: 佐藤=ベテラン+長距離向き / 鈴木=危険物資格+朝型 / 田中=新人+積込みが速い
// 初期車両: veh-2t-1(2t) / veh-4t-1(4t) / veh-8t-1(8t)

function assignment(
  driverId: string,
  vehicleId: string,
  jobIds: string[] = [],
): Assignment {
  return { driverId, vehicleId, jobIds };
}

describe("pairError（乗車可否）", () => {
  it("新人は 8t 大型に乗れない", () => {
    const s = makeState([]);
    const tanaka = s.drivers[2];
    const truck8t = s.vehicles[2];
    if (!tanaka || !truck8t) throw new Error("test setup");
    expect(pairError(tanaka, truck8t)).toMatch(/新人/);
  });

  it("新人以外は全車格に乗れる", () => {
    const s = makeState([]);
    const sato = s.drivers[0];
    const truck8t = s.vehicles[2];
    if (!sato || !truck8t) throw new Error("test setup");
    expect(pairError(sato, truck8t)).toBeNull();
  });
});

describe("assignError（担当不可）", () => {
  it("危険物資格のないドライバーに特管は割り当てられない", () => {
    const job = makeJob({ id: "j1", waste: "特管" });
    const s = makeState([job]);
    // 佐藤はベテランだが資格なし
    expect(assignError(job, assignment("drv-sato", "veh-4t-1"), s)).toMatch(
      /危険物資格/,
    );
  });

  it("資格持ちなら特管を割り当てられる", () => {
    const job = makeJob({ id: "j1", waste: "特管", weight: 1.0 });
    const s = makeState([job]);
    expect(
      assignError(job, assignment("drv-suzuki", "veh-4t-1"), s),
    ).toBeNull();
  });

  it("新人に重要顧客案件は割り当てられない", () => {
    const job = makeJob({ id: "j1", flags: ["重要顧客"] });
    const s = makeState([job]);
    expect(assignError(job, assignment("drv-tanaka", "veh-2t-1"), s)).toMatch(
      /新人/,
    );
  });

  it("汚泥は混載できない（既積載あり→汚泥）", () => {
    const j1 = makeJob({ id: "j1" });
    const j2 = makeJob({ id: "j2", waste: "汚泥" });
    const s = makeState([j1, j2]);
    expect(
      assignError(j2, assignment("drv-sato", "veh-4t-1", ["j1"]), s),
    ).toMatch(/汚泥/);
  });

  it("汚泥は混載できない（汚泥→他品目）", () => {
    const j1 = makeJob({ id: "j1", waste: "汚泥" });
    const j2 = makeJob({ id: "j2" });
    const s = makeState([j1, j2]);
    expect(
      assignError(j2, assignment("drv-sato", "veh-4t-1", ["j1"]), s),
    ).toMatch(/汚泥/);
  });

  it("積載超過は割り当てられない", () => {
    const j1 = makeJob({ id: "j1", weight: 1.5 });
    const j2 = makeJob({ id: "j2", weight: 1.0 });
    const s = makeState([j1, j2]);
    expect(
      assignError(j2, assignment("drv-sato", "veh-2t-1", ["j1"]), s),
    ).toMatch(/積載/);
  });

  it("受け入れ可能な処分場がなければ割り当てられない", () => {
    const job = makeJob({ id: "j1", waste: "特管" });
    const s = makeState([job]);
    // 特管を受けられるのは中間処理の2カ所。両方停止させる
    for (const site of s.sites) {
      if (site.kind === "中間処理") site.closed = true;
    }
    expect(assignError(job, assignment("drv-suzuki", "veh-4t-1"), s)).toMatch(
      /処分場/,
    );
  });

  it("午前締切に間に合わない割当はできない", () => {
    // 終日案件を大量に積んだ後に午前締切を追加 → 積込完了が 240 分を超える
    const fillers = Array.from({ length: 5 }, (_, i) =>
      makeJob({ id: `f${i}`, weight: 0.5, district: "南区" }),
    );
    const morning = makeJob({
      id: "jm",
      weight: 0.5,
      district: "北区",
      deadline: "午前",
    });
    const s = makeState([...fillers, morning]);
    expect(
      assignError(
        morning,
        assignment(
          "drv-sato",
          "veh-8t-1",
          fillers.map((f) => f.id),
        ),
        s,
      ),
    ).toMatch(/午前/);
  });

  it("時間予算を超える割当はできない", () => {
    // 南北往復を繰り返して 480 分を超えさせる
    const jobs = Array.from({ length: 7 }, (_, i) =>
      makeJob({
        id: `j${i}`,
        weight: 0.5,
        district: i % 2 === 0 ? "北区" : "南区",
      }),
    );
    const last = jobs[jobs.length - 1];
    if (!last) throw new Error("test setup");
    const s = makeState(jobs);
    expect(
      assignError(
        last,
        assignment(
          "drv-tanaka",
          "veh-4t-1",
          jobs.slice(0, -1).map((j) => j.id),
        ),
        s,
      ),
    ).toMatch(/時間/);
  });
});

describe("evaluatePlan（時間・コンボ・利益）", () => {
  it("空の便はゼロ評価", () => {
    const s = makeState([]);
    const plan = evaluatePlan(assignment("drv-sato", "veh-4t-1"), s);
    expect(plan.totalMin).toBe(0);
    expect(plan.expectedProfit).toBe(0);
    expect(plan.combos).toEqual([]);
  });

  it("時間内訳を正しく計算する（佐藤=長距離向き・晴れ）", () => {
    const j1 = makeJob({ id: "j1", weight: 2.0, reward: 24_000 });
    const j2 = makeJob({
      id: "j2",
      waste: "金属くず",
      weight: 1.5,
      reward: 13_500,
    });
    const s = makeState([j1, j2]);
    const plan = evaluatePlan(
      assignment("drv-sato", "veh-4t-1", ["j1", "j2"]),
      s,
    );
    // 中央→北 30*0.85=25.5 / 積込30 / 北→北 10*0.85=8.5 / 積込30
    // 北部安定型へ 15*0.85=12.75 / 搬入20 → 合計 126.75
    expect(plan.totalMin).toBeCloseTo(126.75, 2);
    expect(plan.pickupTimes[0]).toBeCloseTo(55.5, 2);
    expect(plan.pickupTimes[1]).toBeCloseTo(94.0, 2);
    expect(plan.loadRate).toBeCloseTo(3.5 / 4.0, 5);
    expect(plan.siteIds).toEqual(["site-anteigata"]);

    const comboIds = plan.combos.map((c) => c.id);
    expect(comboIds).toContain("同一地区連続");
    expect(comboIds).toContain("まとめ搬入");
    expect(comboIds).toContain("混載相性");
    expect(comboIds).not.toContain("満載ボーナス");

    // 報酬 37,500 / 地区コンボ +7,500 / 相性 +3,750
    // 処分費 8000*3.5=28,000 → まとめ搬入 -30% → 19,600
    expect(plan.grossReward).toBe(37_500);
    expect(plan.disposalCost).toBeCloseTo(19_600, 5);
    expect(plan.expectedProfit).toBeCloseTo(37_500 + 7_500 + 3_750 - 19_600, 2);
    expect(plan.delayChance).toBe(0);
    // 故障確率 = wear 0.2 * (126.75/480) * 0.3
    expect(plan.breakdownChance).toBeCloseTo(0.2 * (126.75 / 480) * 0.3, 5);
  });

  it("雨は移動時間を 1.2 倍にする", () => {
    const j1 = makeJob({ id: "j1", weight: 2.0 });
    const sunny = makeState([j1]);
    const rainy = makeState([j1], {
      condition: { weather: "雨", trafficDistrict: null, events: [] },
    });
    const a = assignment("drv-tanaka", "veh-4t-1", ["j1"]);
    const dry = evaluatePlan(a, sunny);
    const wet = evaluatePlan(a, rainy);
    // 田中=積込みが速い(積込21分)。移動部分のみ 1.2 倍
    const dryTravel = dry.totalMin - 21 - 20;
    const wetTravel = wet.totalMin - 21 - 20;
    expect(wetTravel).toBeCloseTo(dryTravel * 1.2, 2);
  });

  it("満載ボーナス（積載率90%以上）と特性一致（朝型×午前）を検知する", () => {
    const j1 = makeJob({
      id: "j1",
      weight: 1.9,
      deadline: "午前",
      reward: 22_800,
    });
    const s = makeState([j1]);
    const plan = evaluatePlan(assignment("drv-suzuki", "veh-2t-1", ["j1"]), s);
    const comboIds = plan.combos.map((c) => c.id);
    expect(comboIds).toContain("満載ボーナス");
    expect(comboIds).toContain("特性一致");
  });

  it("朝型は午前中の積込が 20% 速い", () => {
    const j1 = makeJob({ id: "j1", weight: 1.0 });
    const s = makeState([j1]);
    // 鈴木=朝型: 積込 30*0.8=24。田中=積込みが速い: 30*0.7=21。佐藤: 30
    const suzuki = evaluatePlan(
      assignment("drv-suzuki", "veh-4t-1", ["j1"]),
      s,
    );
    const sato = evaluatePlan(assignment("drv-sato", "veh-4t-1", ["j1"]), s);
    // 佐藤は長距離向きなので移動を除いた積込時間で比較する
    const suzukiLoad = suzuki.pickupTimes[0];
    const satoLoad = sato.pickupTimes[0];
    if (suzukiLoad === undefined || satoLoad === undefined)
      throw new Error("test setup");
    expect(suzukiLoad - 30 * 1.0).toBeCloseTo(24, 2); // 移動30 + 積込24
    expect(satoLoad - 30 * 0.85).toBeCloseTo(30, 2); // 移動25.5 + 積込30
  });
});

describe("時間を食う案件条件（遠方・手積み）", () => {
  it("遠方案件は到着・出発の移動に +50 分ずつかかる", () => {
    const near = makeJob({ id: "jn", weight: 2.0 });
    const far = makeJob({ id: "jf", weight: 2.0, flags: ["遠方"] });
    const s = makeState([near, far]);
    const nearPlan = evaluatePlan(
      assignment("drv-sato", "veh-4t-1", ["jn"]),
      s,
    );
    const farPlan = evaluatePlan(assignment("drv-sato", "veh-4t-1", ["jf"]), s);
    // 佐藤=長距離向き 0.85: 到着 +50*0.85=42.5、処分場への出発 +50*0.85=42.5
    expect(farPlan.totalMin - nearPlan.totalMin).toBeCloseTo(85, 1);
  });

  it("手積み案件は積込が 75 分かかる（積込みが速いで短縮可）", () => {
    const hand = makeJob({ id: "jh", weight: 1.0, flags: ["手積み"] });
    const s = makeState([hand]);
    // 佐藤（特性なし相当の積込）: 75分
    const sato = evaluatePlan(assignment("drv-sato", "veh-4t-1", ["jh"]), s);
    const satoLoad = sato.pickupTimes[0];
    if (satoLoad === undefined) throw new Error("test setup");
    expect(satoLoad - 30 * 0.85).toBeCloseTo(75, 1);
    // 田中（積込みが速い）: 75*0.7=52.5分
    const tanaka = evaluatePlan(
      assignment("drv-tanaka", "veh-4t-1", ["jh"]),
      s,
    );
    const tanakaLoad = tanaka.pickupTimes[0];
    if (tanakaLoad === undefined) throw new Error("test setup");
    expect(tanakaLoad - 30).toBeCloseTo(52.5, 1);
  });

  it("特性一致コンボ: 長距離向き×遠方・積込みが速い×手積み", () => {
    const far = makeJob({ id: "jf", weight: 2.0, flags: ["遠方"] });
    const hand = makeJob({ id: "jh", weight: 1.0, flags: ["手積み"] });
    const s = makeState([far, hand]);
    // 佐藤=長距離向き
    const farPlan = evaluatePlan(assignment("drv-sato", "veh-4t-1", ["jf"]), s);
    expect(
      farPlan.combos.filter((c) => c.id === "特性一致").length,
    ).toBeGreaterThanOrEqual(1);
    // 田中=積込みが速い
    const handPlan = evaluatePlan(
      assignment("drv-tanaka", "veh-4t-1", ["jh"]),
      s,
    );
    expect(
      handPlan.combos.filter((c) => c.id === "特性一致").length,
    ).toBeGreaterThanOrEqual(1);
    // 鈴木は長距離向きでも積込みが速いでもない → 特性一致なし
    const none = evaluatePlan(assignment("drv-suzuki", "veh-4t-1", ["jf"]), s);
    expect(none.combos.filter((c) => c.id === "特性一致").length).toBe(0);
  });
});

describe("残業指示（overtime）", () => {
  // 田中×4t で 北/南 を往復する 6 件ルート: 移動330 + 積込126 + 搬入80 = 536分
  // 480分は超えるが 540分（残業）には収まる
  const overtimeJobs = Array.from({ length: 6 }, (_, i) =>
    makeJob({
      id: `j${i}`,
      weight: 0.5,
      district: i % 2 === 0 ? "北区" : "南区",
    }),
  );

  it("通常は時間超過でも、残業指示なら割当できる", () => {
    const last = overtimeJobs[overtimeJobs.length - 1];
    if (!last) throw new Error("test setup");
    const s = makeState(overtimeJobs);
    const base = assignment(
      "drv-tanaka",
      "veh-4t-1",
      overtimeJobs.slice(0, -1).map((j) => j.id),
    );
    expect(assignError(last, base, s)).toMatch(/時間/);
    expect(assignError(last, { ...base, overtime: true }, s)).toBeNull();
  });

  it("残業便の時間内訳と遅延ペナルティ +15%", () => {
    const s = makeState(overtimeJobs);
    const a = {
      ...assignment(
        "drv-tanaka",
        "veh-4t-1",
        overtimeJobs.map((j) => j.id),
      ),
      overtime: true,
    };
    const plan = evaluatePlan(a, s);
    expect(plan.totalMin).toBeCloseTo(536, 1);
    // 余裕 4 分（<10分: 0.45）+ 残業ペナルティ 0.15
    expect(plan.delayChance).toBeCloseTo(0.6, 5);
  });

  it("delayChanceFor はペナルティを加算し、ベテランは合算後に半減", () => {
    expect(delayChanceFor(120, false, 0.15)).toBeCloseTo(0.15, 5);
    expect(delayChanceFor(120, true, 0.15)).toBeCloseTo(0.075, 5);
    expect(delayChanceFor(20, false, 0.15)).toBeCloseTo(0.45, 5);
  });
});

describe("assignmentError（便全体の検証・並べ替え用）", () => {
  it("午前締切の案件を後ろに並べ替えると不可、先頭なら可", () => {
    const fillers = Array.from({ length: 5 }, (_, i) =>
      makeJob({ id: `f${i}`, weight: 0.5, district: "南区" }),
    );
    const morning = makeJob({
      id: "jm",
      weight: 0.5,
      district: "北区",
      deadline: "午前",
    });
    const s = makeState([...fillers, morning]);
    const late = assignment("drv-sato", "veh-8t-1", [
      ...fillers.map((f) => f.id),
      "jm",
    ]);
    const early = assignment("drv-sato", "veh-8t-1", [
      "jm",
      ...fillers.map((f) => f.id),
    ]);
    expect(assignmentError(late, s)).toMatch(/午前/);
    expect(assignmentError(early, s)).toBeNull();
  });
});

describe("delayChanceFor（遅延確率の境界値）", () => {
  it.each([
    [60, 0],
    [59, 0.15],
    [30, 0.15],
    [29, 0.3],
    [10, 0.3],
    [9, 0.45],
    [0, 0.45],
  ])("余裕 %i 分 → %f", (slack, expected) => {
    expect(delayChanceFor(slack, false)).toBeCloseTo(expected, 5);
  });

  it("ベテランは遅延確率が半減する", () => {
    expect(delayChanceFor(20, true)).toBeCloseTo(0.15, 5);
  });

  it("時間予算はデータ定数と一致（480分）", () => {
    expect(DAY_MINUTES).toBe(480);
  });
});
