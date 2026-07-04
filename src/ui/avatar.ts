import type { Driver } from "../game/types";

/** FNV-1a。ドライバー ID から見た目を決定的に導出する */
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SKINS = ["#f2c9a0", "#e6b98c", "#d19c6b", "#a9714b"];
const HELMETS = [
  "#ffb020",
  "#ff7043",
  "#ecf1f6",
  "#58b7ff",
  "#4cd97b",
  "#c9a2ff",
];
const HAIRS = ["#3b2f2a", "#54453c", "#23282e", "#6e5136"];

function pick<T>(arr: T[], n: number): T {
  const item = arr[n % arr.length];
  if (item === undefined) throw new Error("empty palette");
  return item;
}

/** 特性に応じたヘルメット正面のバッジ */
function badge(d: Driver): string {
  if (d.traits.includes("新人")) {
    // 若葉マーク
    return `
      <path d="M32 19.5 c-4.2 2.2 -5 7.6 0 10.5 z" fill="#ffd23f"/>
      <path d="M32 19.5 c4.2 2.2 5 7.6 0 10.5 z" fill="#3fbf6a"/>`;
  }
  if (d.traits.includes("危険物資格")) {
    // 危険物ダイヤ
    return `
      <path d="M32 19.5 l5.2 5.2 -5.2 5.2 -5.2 -5.2 z" fill="#ffd23f" stroke="#b3541e" stroke-width="1"/>
      <rect x="31.3" y="21.8" width="1.6" height="3.4" rx="0.8" fill="#20242c"/>
      <circle cx="32.1" cy="27.2" r="0.9" fill="#20242c"/>`;
  }
  if (d.traits.includes("ベテラン")) {
    // ベテランの星
    return `<path d="M32 19.6 l1.5 3.2 3.5 0.4 -2.6 2.4 0.7 3.5 -3.1 -1.8 -3.1 1.8 0.7 -3.5 -2.6 -2.4 3.5 -0.4 z"
      fill="#ffd23f" stroke="#8a5f00" stroke-width="0.8"/>`;
  }
  return "";
}

/**
 * ドライバー固有の顔アイコン（インライン SVG）。
 * 同じドライバーは常に同じ顔になる。
 */
export function avatar(d: Driver, size = 28): string {
  const h = hash(d.id + d.name);
  const skin = pick(SKINS, h);
  const helmet = pick(HELMETS, h >>> 3);
  const hair = pick(HAIRS, h >>> 5);
  const hasMustache = (h >>> 7) % 3 === 0;
  const hasBeard = (h >>> 9) % 4 === 0;
  const hasGlasses = (h >>> 11) % 3 === 0;
  const hasBrows = (h >>> 13) % 2 === 0;
  const smiling = (h >>> 15) % 3 !== 0;

  const mouthY = hasMustache ? 51 : 48.5;
  const mouth = smiling
    ? `<path d="M26 ${mouthY} q6 4.5 12 0" fill="none" stroke="#513c30" stroke-width="2" stroke-linecap="round"/>`
    : `<path d="M27.5 ${mouthY + 1} h9" fill="none" stroke="#513c30" stroke-width="2" stroke-linecap="round"/>`;

  const eyes = hasGlasses
    ? `<circle cx="25.5" cy="41" r="4.6" fill="none" stroke="#28313d" stroke-width="1.7"/>
       <circle cx="38.5" cy="41" r="4.6" fill="none" stroke="#28313d" stroke-width="1.7"/>
       <path d="M30.1 41 h3.8 M20.9 40.2 l-3.4 -1 M43.1 40.2 l3.4 -1" stroke="#28313d" stroke-width="1.7" fill="none"/>
       <circle cx="25.5" cy="41" r="1.9" fill="#28313d"/>
       <circle cx="38.5" cy="41" r="1.9" fill="#28313d"/>`
    : `<circle cx="25.5" cy="41" r="2.1" fill="#28313d"/>
       <circle cx="38.5" cy="41" r="2.1" fill="#28313d"/>`;

  const brows = hasBrows
    ? `<path d="M22.5 36.2 q3 -1.8 6 -0.6 M35.5 35.6 q3 -1.2 6 0.6" fill="none" stroke="${hair}" stroke-width="1.7" stroke-linecap="round"/>`
    : "";

  const mustache = hasMustache
    ? `<path d="M25 46.5 q7 4 14 0" fill="none" stroke="${hair}" stroke-width="3" stroke-linecap="round"/>`
    : "";

  const beard = hasBeard
    ? `<path d="M19.5 44 a12.5 12.5 0 0 0 25 0" fill="none" stroke="${hair}" stroke-width="4.5" stroke-linecap="round"/>`
    : "";

  return `<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 64 64" aria-label="${d.name}" role="img">
    <circle cx="32" cy="32" r="30" fill="#1c2634" stroke="#3a4a5e" stroke-width="2"/>
    <circle cx="15.5" cy="40" r="3.2" fill="${skin}"/>
    <circle cx="48.5" cy="40" r="3.2" fill="${skin}"/>
    <circle cx="32" cy="38" r="16.5" fill="${skin}"/>
    ${beard}
    <path d="M14 33.5 a18 18 0 0 1 36 0 z" fill="${helmet}" stroke="rgba(0,0,0,0.28)" stroke-width="1.4"/>
    <rect x="11" y="31.6" width="42" height="5" rx="2.5" fill="${helmet}" stroke="rgba(0,0,0,0.28)" stroke-width="1.2"/>
    <rect x="28.6" y="15.5" width="6.8" height="5" rx="2" fill="rgba(255,255,255,0.3)"/>
    ${badge(d)}
    ${brows}
    ${eyes}
    <path d="M32 42.5 v3.2" stroke="rgba(0,0,0,0.22)" stroke-width="1.6" stroke-linecap="round"/>
    ${mustache}
    ${mouth}
  </svg>`;
}
