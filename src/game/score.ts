import type {
  FinalScore,
  GameState,
  Rank,
  ScoreRow,
  TitleStatus,
} from "./types";

/** ランク連動のベース称号。稼ぎに見合う肩書きが必ず付く */
const BASE_TITLES: Record<Rank, string> = {
  S: "カリスマ配車係",
  A: "一人前の配車係",
  B: "駆け出し配車係",
  C: "新米配車係",
};

/** 最終スコア・ランク・称号（条件と実績つき）を算出する */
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

  const achievements: TitleStatus[] = [
    {
      name: "配車の神",
      condition: "コンボ 50 回以上",
      achieved: stats.totalCombos >= 50,
      actual: `${stats.totalCombos} 回`,
    },
    {
      name: "積載率の鬼",
      condition: "平均積載率 85% 以上",
      achieved: avgLoad >= 0.85,
      actual: `${Math.round(avgLoad * 100)}%`,
    },
    {
      name: "安全第一",
      condition: "遅延・故障ゼロ",
      achieved: stats.delays === 0 && stats.breakdowns === 0,
      actual: `遅延 ${stats.delays} 回・故障 ${stats.breakdowns} 回`,
    },
    {
      name: "完璧主義",
      condition: "パーフェクトデー（全件消化・無遅延）5 日以上",
      achieved: stats.perfectDays >= 5,
      actual: `${stats.perfectDays} 日`,
    },
    {
      name: "敏腕経営者",
      condition: "最終資金 ¥1,500,000 以上",
      achieved: s.money >= 1_500_000,
      actual: `¥${Math.round(s.money).toLocaleString()}`,
    },
  ];

  const baseTitle = BASE_TITLES[rank];
  const titles = [
    baseTitle,
    ...achievements.filter((a) => a.achieved).map((a) => a.name),
  ];

  return { score, rank, titles, baseTitle, achievements, breakdown };
}
