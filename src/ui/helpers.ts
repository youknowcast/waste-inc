import { TERMS } from "../data";

export function yen(v: number): string {
  const sign = v < 0 ? "−" : "";
  return `${sign}¥${Math.abs(Math.round(v)).toLocaleString()}`;
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function minutes(v: number): string {
  const h = Math.floor(v / 60);
  const m = Math.round(v % 60);
  return h > 0 ? `${h}h${m.toString().padStart(2, "0")}m` : `${m}m`;
}

/** 8:00 始業として時刻表示にする */
export function clock(v: number): string {
  const total = 8 * 60 + v;
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return `${h}:${m.toString().padStart(2, "0")}`;
}

/** 業界用語ならツールチップ付き span にする */
export function term(word: string): string {
  const tip = TERMS[word];
  if (!tip) return word;
  return `<span class="term" data-tip="${tip}">${word}</span>`;
}

export function moneyClass(v: number): string {
  return v < 0 ? "minus" : "";
}
