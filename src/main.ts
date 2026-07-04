import "./style.css";
import {
  initialDrivers,
  initialSites,
  initialVehicles,
  MONEY_START,
  REP_START,
  TOTAL_DAYS,
} from "./data";
import { generateDay } from "./game/daygen";
import {
  assignError,
  assignmentError,
  findJob,
  pairError,
} from "./game/dispatch";
import { applyInvest, investOptions } from "./game/invest";
import { resolveDay } from "./game/resolve";
import { createRng, type Rng } from "./game/rng";
import { finalScore } from "./game/score";
import type { GameState } from "./game/types";
import { sfx, toggleMuted } from "./ui/sound";
import { type BestInfo, render } from "./ui/views";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("#app not found");

let state: GameState = freshState(0);
let rng: Rng = createRng(0);
let activeDriverId = "";
const bought = new Set<string>();
let bestInfo: BestInfo | null = null;
const BEST_KEY = "waste-inc-best";

function freshState(seed: number): GameState {
  return {
    day: 1,
    money: MONEY_START,
    reputation: REP_START,
    runSeed: seed,
    seedState: seed,
    drivers: initialDrivers(),
    vehicles: initialVehicles(),
    sites: initialSites(),
    jobs: [],
    condition: { weather: "晴れ", trafficDistrict: null, events: [] },
    assignments: [],
    phase: "title",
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
  };
}

function startRun(): void {
  // シードは URL の ?seed= から読む（リザルト画面の再挑戦リンク用）
  const param = new URLSearchParams(window.location.search).get("seed");
  const parsed = param ? Number.parseInt(param, 10) : Number.NaN;
  const seed = Number.isFinite(parsed) ? parsed : Date.now() % 2147483647;
  rng = createRng(seed);
  state = freshState(seed);
  beginDay();
}

/** 当日の受注・条件を生成して朝礼へ */
function beginDay(): void {
  const setup = generateDay(state, rng);
  state = {
    ...state,
    ...setup,
    assignments: [],
    lastTrips: null,
    phase: "briefing",
  };
}

function toDispatch(): void {
  const present = state.drivers.filter((d) => !d.absent);
  const working = [...state.vehicles]
    .filter((v) => !v.broken)
    .sort((a, b) => b.capacity - a.capacity);
  const used = new Set<string>();
  const assignments = present.map((d) => {
    const v = working.find((x) => !used.has(x.id) && pairError(d, x) === null);
    if (v) used.add(v.id);
    return { driverId: d.id, vehicleId: v?.id ?? "", jobIds: [] as string[] };
  });
  activeDriverId = assignments[0]?.driverId ?? "";
  state = { ...state, assignments, phase: "dispatch" };
}

function assignJob(jobId: string): void {
  const a = state.assignments.find((x) => x.driverId === activeDriverId);
  if (!a?.vehicleId) return;
  const job = findJob(state, jobId);
  if (assignError(job, a, state)) return;
  state = {
    ...state,
    assignments: state.assignments.map((x) =>
      x === a ? { ...x, jobIds: [...x.jobIds, jobId] } : x,
    ),
  };
}

function unassignJob(driverId: string, jobId: string): void {
  state = {
    ...state,
    assignments: state.assignments.map((x) =>
      x.driverId === driverId
        ? { ...x, jobIds: x.jobIds.filter((id) => id !== jobId) }
        : x,
    ),
  };
  activeDriverId = driverId;
}

function setVehicle(driverId: string, vehicleId: string): void {
  state = {
    ...state,
    assignments: state.assignments.map((x) => {
      if (x.driverId !== driverId) return x;
      // 車両変更後も割当可能な案件だけ残す（積載量が変わるため）
      const next = { ...x, vehicleId, jobIds: [] as string[] };
      if (vehicleId) {
        for (const id of x.jobIds) {
          const job = findJob(state, id);
          if (!assignError(job, next, state)) next.jobIds.push(id);
        }
      }
      return next;
    }),
  };
  activeDriverId = driverId;
}

function depart(): void {
  if (state.phase !== "dispatch") return;
  const activeTrips = state.assignments.filter(
    (a) => a.vehicleId && a.jobIds.length > 0,
  ).length;
  state = { ...state, phase: "departing" };
  // トラックが走り抜ける演出を見せてから結果を出す
  const wait = activeTrips === 0 ? 1200 : 2200 + activeTrips * 450;
  window.setTimeout(() => {
    if (state.phase !== "departing") return;
    const { state: next, trips } = resolveDay(state, rng);
    state = next;
    renderApp();
    // 結果カードの順次公開に合わせて効果音を鳴らす
    trips.forEach((t, i) => {
      window.setTimeout(
        () => {
          if (t.brokeDown) sfx.tripBreak();
          else if (t.delayed) sfx.tripDelay();
          else sfx.tripGood();
        },
        (0.3 + i * 0.7) * 1000,
      );
    });
  }, wait);
}

function toInvest(): void {
  bought.clear();
  state = {
    ...state,
    phase: "invest",
    investChoices: investOptions(state, rng),
  };
}

function buy(optId: string): void {
  const opt = state.investChoices.find((o) => o.id === optId);
  if (!opt || bought.has(opt.id) || state.money < opt.cost) return;
  state = applyInvest(state, opt);
  bought.add(opt.id);
}

function nextDay(): void {
  state = { ...state, day: state.day + 1 };
  beginDay();
}

function moveJob(driverId: string, jobId: string, dir: string): void {
  const a = state.assignments.find((x) => x.driverId === driverId);
  if (!a) return;
  const i = a.jobIds.indexOf(jobId);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= a.jobIds.length) return;
  const jobIds = [...a.jobIds];
  const [tmp] = jobIds.splice(i, 1);
  if (tmp === undefined) return;
  jobIds.splice(j, 0, tmp);
  const next = { ...a, jobIds };
  // 並べ替えで締切・時間制約が壊れる場合は適用しない
  if (assignmentError(next, state)) return;
  state = {
    ...state,
    assignments: state.assignments.map((x) => (x === a ? next : x)),
  };
  activeDriverId = driverId;
}

function toggleOvertime(driverId: string): void {
  const a = state.assignments.find((x) => x.driverId === driverId);
  if (!a) return;
  const next = { ...a, overtime: !a.overtime };
  // 残業解除で時間オーバーになるなら解除できない
  if (!next.overtime && assignmentError(next, state)) return;
  state = {
    ...state,
    assignments: state.assignments.map((x) => (x === a ? next : x)),
  };
  activeDriverId = driverId;
}

function finish(): void {
  const result = finalScore(state);
  let prev: BestInfo["prev"] = null;
  try {
    prev = JSON.parse(localStorage.getItem(BEST_KEY) ?? "null");
  } catch {
    prev = null;
  }
  const isNew = !prev || result.score > prev.score;
  if (isNew) {
    try {
      localStorage.setItem(
        BEST_KEY,
        JSON.stringify({ score: result.score, rank: result.rank }),
      );
    } catch {
      // localStorage が使えない環境では保存しない
    }
  }
  bestInfo = { prev, isNew };
  state = { ...state, phase: "gameover" };
  window.setTimeout(() => sfx.fanfare(result.rank), 500);
  if (isNew && prev) window.setTimeout(() => sfx.newBest(), 1300);
}

function renderApp(): void {
  if (!app) return;
  app.innerHTML = render(state, activeDriverId, bought, bestInfo);
}

app.addEventListener("click", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLElement>(
    "[data-action]",
  );
  if (!target) return;
  const action = target.dataset.action;
  if (action === "set-vehicle") return; // change イベントで処理
  switch (action) {
    case "start":
      sfx.depart();
      startRun();
      break;
    case "to-dispatch":
      sfx.select();
      toDispatch();
      break;
    case "select-truck":
      sfx.select();
      activeDriverId = target.dataset.driver ?? activeDriverId;
      break;
    case "assign-job":
      sfx.assign();
      assignJob(target.dataset.job ?? "");
      break;
    case "unassign-job":
      sfx.unassign();
      unassignJob(target.dataset.driver ?? "", target.dataset.job ?? "");
      break;
    case "move-job":
      sfx.select();
      moveJob(
        target.dataset.driver ?? "",
        target.dataset.job ?? "",
        target.dataset.dir ?? "up",
      );
      break;
    case "toggle-overtime":
      sfx.select();
      toggleOvertime(target.dataset.driver ?? "");
      break;
    case "toggle-mute":
      toggleMuted();
      break;
    case "depart":
      sfx.depart();
      depart();
      break;
    case "to-invest":
      sfx.select();
      toInvest();
      break;
    case "buy":
      sfx.buy();
      buy(target.dataset.opt ?? "");
      break;
    case "next-day": {
      sfx.select();
      if (state.day >= TOTAL_DAYS) finish();
      else nextDay();
      break;
    }
    case "finish":
      finish();
      break;
    case "replay":
      sfx.select();
      bestInfo = null;
      state = freshState(0);
      break;
    default:
      return;
  }
  renderApp();
});

app.addEventListener("change", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLSelectElement>(
    "select[data-action='set-vehicle']",
  );
  if (!target) return;
  setVehicle(target.dataset.driver ?? "", target.value);
  renderApp();
});

renderApp();
