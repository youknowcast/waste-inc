import { CLIENT_POOL, DISTRICTS, WASTE_INFO } from "../data";
import { assignError, pairError } from "./dispatch";
import type { Rng } from "./rng";
import type {
  DayCondition,
  DayEvent,
  DayEventId,
  DisposalSite,
  District,
  Driver,
  GameState,
  Job,
  JobFlag,
  Vehicle,
  WasteType,
  Weather,
} from "./types";

export interface DaySetup {
  jobs: Job[];
  condition: DayCondition;
  drivers: Driver[];
  vehicles: Vehicle[];
  sites: DisposalSite[];
}

const WASTE_WEIGHTS: [WasteType, number][] = [
  ["がれき類", 26],
  ["木くず", 18],
  ["廃プラ", 18],
  ["金属くず", 16],
  ["汚泥", 12],
  ["特管", 10],
];

function pickWaste(rng: Rng): WasteType {
  const total = WASTE_WEIGHTS.reduce((sum, [, w]) => sum + w, 0);
  let r = rng.next() * total;
  for (const [waste, w] of WASTE_WEIGHTS) {
    r -= w;
    if (r < 0) return waste;
  }
  return "がれき類";
}

function makeJob(
  s: GameState,
  rng: Rng,
  seq: number,
  scrapFactor: number,
): Job {
  const waste = pickWaste(rng);
  const info = WASTE_INFO[waste];
  const dayScale = 1 + (s.day - 1) * 0.06;

  let flags: JobFlag[] = [];
  const flagRoll = rng.next();
  const vipChance = 0.08 + s.reputation / 500;
  if (flagRoll < 0.15) flags = ["急ぎ"];
  else if (flagRoll < 0.27) flags = ["大口"];
  else if (flagRoll < 0.27 + vipChance) flags = ["重要顧客"];
  else if (flagRoll < 0.39 + vipChance) flags = ["遠方"];
  else if (flagRoll < 0.51 + vipChance) flags = ["手積み"];

  let weight = info.weightMin + rng.next() * (info.weightMax - info.weightMin);
  if (flags.includes("大口")) weight *= 1.6;
  weight = Math.min(8, Math.round(weight * 10) / 10);

  let rate = info.ratePerTon * (0.9 + rng.next() * 0.3) * dayScale;
  if (waste === "金属くず") rate *= scrapFactor;
  if (flags.includes("急ぎ")) rate *= 1.3;
  if (flags.includes("重要顧客")) rate *= 1.15;
  if (flags.includes("遠方")) rate *= 1.5;
  if (flags.includes("手積み")) rate *= 1.35;
  const reward = Math.round((weight * rate) / 500) * 500;

  const deadline = flags.includes("急ぎ") || rng.chance(0.22) ? "午前" : "終日";

  return {
    id: `job-d${s.day}-${seq}`,
    waste,
    weight,
    district: rng.pick(DISTRICTS),
    deadline,
    reward,
    flags,
    client: rng.pick(CLIENT_POOL),
  };
}

interface EventDraft {
  id: DayEventId;
  weight: number;
}

const EVENT_POOL: EventDraft[] = [
  { id: "rain", weight: 18 },
  { id: "typhoon", weight: 6 },
  { id: "traffic", weight: 14 },
  { id: "site_closed", weight: 12 },
  { id: "site_stop", weight: 10 },
  { id: "absence", weight: 12 },
  { id: "morning_breakdown", weight: 8 },
  { id: "spot_job", weight: 12 },
  { id: "scrap_boom", weight: 9 },
  { id: "scrap_negative", weight: 9 },
];

function drawEventIds(rng: Rng): DayEventId[] {
  const roll = rng.next();
  const count = roll < 0.3 ? 0 : roll < 0.75 ? 1 : 2;
  const ids: DayEventId[] = [];
  const pool = [...EVENT_POOL];
  while (ids.length < count && pool.length > 0) {
    const total = pool.reduce((sum, e) => sum + e.weight, 0);
    let r = rng.next() * total;
    let chosen = pool[0];
    for (const e of pool) {
      r -= e.weight;
      if (r < 0) {
        chosen = e;
        break;
      }
    }
    if (!chosen) break;
    ids.push(chosen.id);
    pool.splice(pool.indexOf(chosen), 1);
    // 天候イベントは1日1つまで
    if (chosen.id === "rain" || chosen.id === "typhoon") {
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        if (p && (p.id === "rain" || p.id === "typhoon")) pool.splice(i, 1);
      }
    }
  }
  return ids;
}

/** 翌営業日の受注・条件・出勤/稼働状況を生成する。入力 state は変更しない */
export function generateDay(s: GameState, rng: Rng): DaySetup {
  for (let attempt = 0; attempt < 20; attempt++) {
    const setup = tryGenerate(s, rng);
    if (setup) return setup;
  }
  // 最後の手段: イベントなしの安全な日を返す
  return tryGenerate(s, rng, true) ?? failSafe(s, rng);
}

function failSafe(s: GameState, rng: Rng): DaySetup {
  return {
    jobs: Array.from({ length: 4 }, (_, i) => {
      const job = makeJob(s, rng, i, 1);
      return { ...job, waste: "がれき類" as const, flags: [] };
    }),
    condition: { weather: "晴れ", trafficDistrict: null, events: [] },
    drivers: s.drivers.map((d) => ({ ...d, absent: false })),
    vehicles: s.vehicles.map((v) => ({ ...v })),
    sites: s.sites.map((site) => ({
      ...site,
      closed: false,
      congested: false,
    })),
  };
}

function tryGenerate(
  s: GameState,
  rng: Rng,
  forceCalm = false,
): DaySetup | null {
  const drivers = s.drivers.map((d) => ({ ...d, absent: false }));
  const vehicles = s.vehicles.map((v) => ({ ...v }));
  const sites = s.sites.map((site) => ({
    ...site,
    accepts: [...site.accepts],
    closed: false,
    congested: rng.chance(0.15),
  }));

  const eventIds = forceCalm ? [] : drawEventIds(rng);
  const events: DayEvent[] = [];
  let weather: Weather = "晴れ";
  let trafficDistrict: District | null = null;
  let scrapFactor = 1;
  let spotJob = false;

  for (const id of eventIds) {
    switch (id) {
      case "rain":
        weather = "雨";
        events.push({
          id,
          label: "☔ 雨",
          detail: "終日の雨。移動時間が 1.2 倍になる",
        });
        break;
      case "typhoon":
        weather = "台風";
        events.push({
          id,
          label: "🌀 台風接近",
          detail: "移動時間 1.4 倍。ただし本日の受注は報酬 1.5 倍",
        });
        break;
      case "traffic": {
        trafficDistrict = rng.pick(DISTRICTS);
        events.push({
          id,
          label: `🚧 ${trafficDistrict}で渋滞`,
          detail: `${trafficDistrict}方面への移動時間が 1.3 倍`,
          targetId: trafficDistrict,
        });
        break;
      }
      case "site_closed": {
        const candidates = sites.filter((site) => site.contracted);
        const site = rng.pick(candidates);
        site.closed = true;
        events.push({
          id,
          label: `🚫 ${site.name}が休業`,
          detail: "本日は搬入できない。別の処分場を使うこと",
          targetId: site.id,
        });
        break;
      }
      case "site_stop": {
        const candidates = sites.filter(
          (site) => site.contracted && site.accepts.length > 1,
        );
        const site = rng.pick(candidates);
        const stopped = rng.pick(site.accepts);
        site.accepts = site.accepts.filter((w) => w !== stopped);
        events.push({
          id,
          label: `⛔ ${site.name}が${stopped}の受入停止`,
          detail: "展開検査強化中とのこと。該当品目は別の処分場へ",
          targetId: site.id,
        });
        break;
      }
      case "absence": {
        const present = drivers.filter((d) => !d.absent);
        if (present.length <= 2) break;
        const drv = rng.pick(present);
        drv.absent = true;
        events.push({
          id,
          label: `🤒 ${drv.name}が欠勤`,
          detail: "本日は出勤できない。残りのメンバーで回すこと",
          targetId: drv.id,
        });
        break;
      }
      case "morning_breakdown": {
        const working = vehicles.filter((v) => !v.broken);
        if (working.length <= 2) break;
        const veh = rng.pick(working);
        veh.broken = true;
        events.push({
          id,
          label: `🔧 ${veh.name}が朝から故障`,
          detail: "本日は使用不可。整備すれば明日から復帰できる",
          targetId: veh.id,
        });
        break;
      }
      case "spot_job":
        spotJob = true;
        events.push({
          id,
          label: "💰 スポット案件",
          detail: "高額の飛び込み案件が入った。受けるかはあなた次第",
        });
        break;
      case "scrap_boom":
        scrapFactor = 1.6;
        events.push({
          id,
          label: "📈 スクラップ相場高騰",
          detail: "金属くずの報酬が 1.6 倍",
        });
        break;
      case "scrap_negative":
        scrapFactor = -0.3;
        events.push({
          id,
          label: "📉 金属くずが逆有償に",
          detail: "相場暴落。金属くずは引き取るとむしろ赤字",
        });
        break;
    }
  }

  const count = Math.min(
    10,
    Math.max(4, 4 + Math.floor(s.reputation / 20) + rng.int(3)),
  );
  let jobs: Job[] = Array.from({ length: count }, (_, i) =>
    makeJob(s, rng, i, scrapFactor),
  );
  if (weather === "台風") {
    jobs = jobs.map((j) => ({
      ...j,
      reward: Math.round((j.reward * 1.5) / 500) * 500,
    }));
  }
  if (spotJob) {
    const spot = makeJob(s, rng, 99, scrapFactor);
    jobs.push({
      ...spot,
      flags: ["急ぎ"],
      deadline: "午前",
      reward: Math.round((Math.abs(spot.reward) * 1.8) / 500) * 500,
    });
  }

  // 最低保証の検証
  const present = drivers.filter((d) => !d.absent);
  const working = vehicles.filter((v) => !v.broken);
  if (present.length < 2 || working.length < 2) return null;

  const probeState: GameState = {
    ...s,
    drivers,
    vehicles,
    sites,
    jobs,
    condition: { weather, trafficDistrict, events },
  };
  const assignable = jobs.filter((job) =>
    present.some((d) =>
      working.some(
        (v) =>
          pairError(d, v) === null &&
          assignError(
            job,
            { driverId: d.id, vehicleId: v.id, jobIds: [] },
            probeState,
          ) === null,
      ),
    ),
  );
  if (assignable.length < Math.max(3, Math.ceil(jobs.length / 2))) return null;

  return {
    jobs: assignable,
    condition: { weather, trafficDistrict, events },
    drivers,
    vehicles,
    sites,
  };
}
