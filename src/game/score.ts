import type { FinalScore, GameState, Rank, ScoreRow } from "./types";

/** 最終スコア・ランク・称号を算出する */
export function finalScore(s: GameState): FinalScore {
  const { stats } = s;
  const avgLoad = stats.tripCount > 0 ? stats.loadRateSum / stats.tripCount : 0;

  const breakdown: ScoreRow[] = [
    { label: "総利益", value: Math.round(stats.totalProfit) },
    { label: "信用ボーナス", value: s.reputation * 2_000 },
    { label: "積載率ボーナス", value: Math.round(avgLoad * 200_000) },
    { label: "コンボボーナス", value: stats.totalCombos * 5_000 },
  ];
  const score = breakdown.reduce((sum, row) => sum + row.value, 0);

  let rank: Rank;
  if (score >= 1_200_000) rank = "S";
  else if (score >= 800_000) rank = "A";
  else if (score >= 450_000) rank = "B";
  else rank = "C";

  const titles: string[] = [];
  if (stats.totalCombos >= 50) titles.push("配車の神");
  if (avgLoad >= 0.85) titles.push("積載率の鬼");
  if (stats.delays === 0 && stats.breakdowns === 0) titles.push("安全第一");
  if (stats.perfectDays >= 5) titles.push("完璧主義");
  if (s.money >= 1_500_000) titles.push("敏腕経営者");
  if (titles.length === 0) titles.push("新米配車係");

  return { score, rank, titles, breakdown };
}
