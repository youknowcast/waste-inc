import {
  DAY_MINUTES,
  OVERTIME_MIN,
  TERMS,
  TOTAL_DAYS,
  TRAIT_INFO,
  WASTE_INFO,
} from "../data";
import { assignError, evaluatePlan, pairError } from "../game/dispatch";
import { finalScore } from "../game/score";
import type {
  Assignment,
  DayLog,
  Driver,
  GameState,
  Job,
  PlanEval,
  TripResult,
} from "../game/types";
import { avatar } from "./avatar";
import { clock, minutes, moneyClass, pct, term, yen } from "./helpers";
import { isMuted } from "./sound";

const LOGO_SVG = `
<svg class="title-logo" viewBox="0 0 360 168" role="img" aria-label="Waste Inc. ロゴ">
  <defs>
    <linearGradient id="lg-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3d4c66"/>
      <stop offset="0.55" stop-color="#2a3446"/>
      <stop offset="1" stop-color="#1a212c"/>
    </linearGradient>
    <radialGradient id="lg-sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffe27a"/>
      <stop offset="0.7" stop-color="#ffb020"/>
      <stop offset="1" stop-color="#ff8c1a"/>
    </radialGradient>
    <pattern id="lg-hazard" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="16" height="16" fill="#ffd23f"/>
      <rect width="8" height="16" fill="#20242c"/>
    </pattern>
  </defs>

  <!-- 空 -->
  <rect x="4" y="4" width="352" height="160" rx="18" fill="url(#lg-sky)" stroke="#3a4a5e" stroke-width="2"/>
  <circle cx="282" cy="54" r="34" fill="#ffb020" opacity="0.16"/>
  <circle cx="282" cy="54" r="22" fill="url(#lg-sun)"/>

  <!-- 工場スカイライン -->
  <g fill="#141a22" opacity="0.92">
    <rect x="18" y="82" width="34" height="34" />
    <rect x="40" y="62" width="9" height="54"/>
    <rect x="66" y="92" width="30" height="24"/>
    <rect x="230" y="88" width="34" height="28"/>
    <rect x="258" y="72" width="12" height="44"/>
    <rect x="300" y="84" width="42" height="32"/>
    <rect x="318" y="70" width="8" height="46"/>
  </g>
  <!-- 煙突の煙 -->
  <g fill="#3a4656" opacity="0.55">
    <circle cx="45" cy="56" r="5"/>
    <circle cx="52" cy="47" r="6.5"/>
    <circle cx="62" cy="38" r="8"/>
  </g>
  <!-- クレーン -->
  <g stroke="#141a22" stroke-width="4" opacity="0.92">
    <path d="M180 116 V60 M156 62 H222 M222 62 V78"/>
  </g>
  <circle cx="222" cy="82" r="4" fill="#141a22" opacity="0.92"/>

  <!-- 道路 -->
  <rect x="6" y="112" width="348" height="6" fill="url(#lg-hazard)"/>
  <rect x="6" y="118" width="348" height="44" rx="14" fill="#20242c"/>
  <line x1="18" y1="140" x2="342" y2="140" stroke="#46566a" stroke-width="3" stroke-dasharray="16 12"/>

  <!-- スピード線 -->
  <g stroke="#58b7ff" stroke-width="3" stroke-linecap="round" opacity="0.35">
    <path d="M18 76 h26 M12 88 h20 M22 100 h24"/>
  </g>

  <!-- トラック -->
  <g transform="translate(58,50)">
    <!-- 荷台 -->
    <path d="M0 26 L88 20 L94 58 H6 Z" fill="#5a6c80" stroke="#2e3946" stroke-width="3"/>
    <path d="M7 32 L86 26.5 L90 52 H12 Z" fill="#6d8199"/>
    <path d="M7 32 L86 26.5 L87 33 H9 Z" fill="#7f93a9"/>
    <!-- 荷（がれき） -->
    <circle cx="24" cy="18" r="8.5" fill="#8d9aa8"/>
    <circle cx="45" cy="12" r="10.5" fill="#77828f"/>
    <circle cx="66" cy="16" r="8.5" fill="#98a5b3"/>
    <path d="M33 10 l7 -6 6 7 z" fill="#a5b2c0"/>
    <!-- キャブ -->
    <path d="M98 30 h32 q4 0 7 3 l11 11 q2 2 2 5 v6 q0 3 -3 3 h-49 z" fill="#ffb020" stroke="#8a5f00" stroke-width="3"/>
    <path d="M103 35 h19 v11 h-19 z" fill="#bfe3ff" stroke="#8a5f00" stroke-width="1.5"/>
    <!-- 運転手 -->
    <circle cx="112" cy="43" r="3.6" fill="#f2c9a0"/>
    <path d="M108.4 42 a3.6 3.6 0 0 1 7.2 0 z" fill="#ecf1f6"/>
    <!-- ドア線・ライト -->
    <path d="M126 35 v20" stroke="#8a5f00" stroke-width="2"/>
    <circle cx="147" cy="53" r="3" fill="#ffe27a" stroke="#8a5f00" stroke-width="1.5"/>
    <!-- 車輪 -->
    <g>
      <circle cx="24" cy="60" r="11.5" fill="#20242c" stroke="#495a6e" stroke-width="4"/>
      <circle cx="24" cy="60" r="3.5" fill="#9db0c3"/>
      <circle cx="52" cy="60" r="11.5" fill="#20242c" stroke="#495a6e" stroke-width="4"/>
      <circle cx="52" cy="60" r="3.5" fill="#9db0c3"/>
      <circle cx="124" cy="60" r="11.5" fill="#20242c" stroke="#495a6e" stroke-width="4"/>
      <circle cx="124" cy="60" r="3.5" fill="#9db0c3"/>
    </g>
    <!-- 排ガス -->
    <g fill="#39424e">
      <circle cx="158" cy="30" r="5" opacity="0.9"/>
      <circle cx="168" cy="21" r="7" opacity="0.7"/>
      <circle cx="181" cy="11" r="9" opacity="0.5"/>
    </g>
  </g>
</svg>`;

function driverChips(d: Driver): string {
  return d.traits
    .map((t) => {
      const info = TRAIT_INFO[t];
      return `<span class="chip chip-blue term" data-tip="${info.desc}">${info.emoji} ${t}</span>`;
    })
    .join("");
}

function flagChip(f: string): string {
  if (f === "重要顧客") return `<span class="chip chip-red">👑 ${f}</span>`;
  if (f === "急ぎ") return `<span class="chip chip-amber">⏰ ${f}</span>`;
  if (f === "遠方")
    return `<span class="chip chip-blue term" data-tip="${TERMS.遠方}">🏔️ ${f}</span>`;
  if (f === "手積み")
    return `<span class="chip chip-amber term" data-tip="${TERMS.手積み}">🧤 ${f}</span>`;
  return `<span class="chip chip-blue">📦 ${f}</span>`;
}

export function hud(s: GameState): string {
  const w =
    s.condition.weather === "晴れ"
      ? "☀️"
      : s.condition.weather === "雨"
        ? "☔"
        : "🌀";
  return `<header class="hud">
    <span class="logo-mini">🚛 WASTE INC.</span>
    <span class="day-pill">DAY ${s.day}/${TOTAL_DAYS}</span>
    <span>${w} ${s.condition.weather}</span>
    <span class="money ${moneyClass(s.money)}">${yen(s.money)}</span>
    <span class="rep"><small>${term("信用")}</small>
      <div class="bar"><i style="width:${s.reputation}%" class="${s.reputation < 30 ? "danger" : s.reputation < 55 ? "warn" : ""}"></i></div>
    </span>
    <button class="mute-btn" data-action="toggle-mute" title="効果音の ON/OFF">${isMuted() ? "🔇" : "🔊"}</button>
  </header>`;
}

export function titleView(): string {
  return `<div class="title-screen">
    ${LOGO_SVG}
    <h1>WASTE INC.</h1>
    <p class="subtitle">— 産廃配車ローグライク —</p>
    <div class="howto">
      <h2>あなたは配車担当です</h2>
      <ul>
        <li>毎朝届く受注を、ドライバーと車両に割り当てて回収に出そう</li>
        <li>${term("積載率")}・ルート・${term("混載")}相性でコンボを狙うと報酬アップ</li>
        <li>詰め込みすぎると遅延・故障のリスクが上がる。どこまで欲張るかはあなた次第</li>
        <li>稼いだ資金で車両・人材・${term("中間処理")}契約に投資して会社を大きくしよう</li>
        <li>${TOTAL_DAYS}営業日後、あなたの配車手腕にランクが付きます</li>
      </ul>
    </div>
    <button class="btn btn-primary btn-big" data-action="start">🚛 出社する</button>
  </div>`;
}

export function briefingView(s: GameState): string {
  const w =
    s.condition.weather === "晴れ"
      ? "☀️"
      : s.condition.weather === "雨"
        ? "☔"
        : "🌀";
  const events =
    s.condition.events.length === 0
      ? `<div class="event-card"><b>📋 通常営業</b><small>特に変わったことはなさそうだ。</small></div>`
      : s.condition.events
          .map(
            (e, i) =>
              `<div class="event-card" style="animation-delay:${i * 0.15}s"><b>${e.label}</b><small>${e.detail}</small></div>`,
          )
          .join("");
  const drivers = s.drivers
    .map(
      (d) =>
        `<span class="chip roster-chip ${d.absent ? "off" : ""}">${avatar(d, 18)} ${d.name}${d.absent ? "（欠勤）" : ""}</span>`,
    )
    .join("");
  const vehicles = s.vehicles
    .map(
      (v) =>
        `<span class="chip ${v.broken ? "off" : ""}">${v.name}${v.broken ? "（故障）" : ""}</span>`,
    )
    .join("");
  return `${hud(s)}<div class="briefing">
    <div class="stripe"></div>
    <div class="day-title">DAY ${s.day} 朝礼</div>
    <div class="weather-line">${w}</div>
    ${events}
    <div class="roster">
      <div class="box"><h3>👷 出勤ドライバー</h3>${drivers}</div>
      <div class="box"><h3>🚛 稼働車両</h3>${vehicles}</div>
    </div>
    <p style="text-align:center;color:var(--muted)">本日の受注: <b style="color:var(--text)">${s.jobs.length} 件</b></p>
    <div class="center"><button class="btn btn-primary btn-big" data-action="to-dispatch">配車を組む ▶</button></div>
  </div>`;
}

function jobCard(job: Job, s: GameState, active: Assignment | null): string {
  const info = WASTE_INFO[job.waste];
  const assignedTo = s.assignments.find((a) => a.jobIds.includes(job.id));
  const assignedDriver = assignedTo
    ? s.drivers.find((d) => d.id === assignedTo.driverId)
    : null;

  let cls = "job-card";
  let corner = "";
  let action = "";
  if (assignedTo) {
    cls += " assigned";
    corner = `<span class="who">${assignedDriver ? avatar(assignedDriver, 16) : ""} ${assignedDriver?.name ?? "?"} 車に積載中</span>`;
    action = `data-action="unassign-job" data-driver="${assignedTo.driverId}" data-job="${job.id}"`;
  } else if (active?.vehicleId) {
    const err = assignError(job, active, s);
    if (err) {
      cls += " disabled";
      corner = `<span class="why">⚠ ${err}</span>`;
    } else {
      action = `data-action="assign-job" data-job="${job.id}"`;
    }
  } else {
    cls += " disabled";
  }

  const flags = job.flags.map(flagChip).join("");
  const deadline =
    job.deadline === "午前"
      ? `<span class="chip chip-amber">🌅 午前まで</span>`
      : "";
  return `<div class="${cls}" ${action}>
    <div class="row1">
      <span class="emoji">${info.emoji}</span>
      <b>${term(job.waste)} ${job.weight}t</b>
      <span class="reward ${moneyClass(job.reward)}">${yen(job.reward)}</span>
    </div>
    <div class="row2">
      <span>📍 ${job.district}</span><span>${job.client}</span>${deadline}${flags}
    </div>
    ${corner}
  </div>`;
}

function truckPanel(
  a: Assignment,
  s: GameState,
  isActive: boolean,
  plan: PlanEval | null,
): string {
  const driver = s.drivers.find((d) => d.id === a.driverId);
  if (!driver) return "";
  const vehicle = s.vehicles.find((v) => v.id === a.vehicleId) ?? null;

  const usedByOthers = new Set(
    s.assignments
      .filter((x) => x.driverId !== a.driverId)
      .map((x) => x.vehicleId),
  );
  const options = s.vehicles
    .filter((v) => !v.broken && !usedByOthers.has(v.id))
    .filter((v) => pairError(driver, v) === null)
    .map(
      (v) =>
        `<option value="${v.id}" ${v.id === a.vehicleId ? "selected" : ""}>${v.name} (${v.capacity}t)</option>`,
    )
    .join("");
  const noVehicle = `<option value="" ${a.vehicleId === "" ? "selected" : ""}>— 車両なし —</option>`;

  const otToggle = `<label class="ot ${a.overtime ? "on" : ""}">
    <input type="checkbox" data-action="toggle-overtime" data-driver="${a.driverId}" ${a.overtime ? "checked" : ""}/>
    🌙 残業指示 <span class="term" data-tip="時間予算 +1h。ただし遅延確率 +15%、日給 1.5 倍">(+1h／遅延+15%／日給1.5倍)</span>
  </label>`;

  let body = "";
  if (vehicle && plan) {
    const weight = a.jobIds.reduce(
      (sum, id) => sum + (s.jobs.find((j) => j.id === id)?.weight ?? 0),
      0,
    );
    const loadCls =
      plan.loadRate > 1 ? "danger" : plan.loadRate >= 0.9 ? "" : "warn";
    const budget = DAY_MINUTES + (a.overtime ? OVERTIME_MIN : 0);
    const timeRate = plan.totalMin / budget;
    const timeCls = timeRate > 0.98 ? "danger" : timeRate > 0.85 ? "warn" : "";

    const route = a.jobIds
      .map((id, i) => {
        const job = s.jobs.find((j) => j.id === id);
        if (!job) return "";
        const t = plan.pickupTimes[i];
        const mv =
          a.jobIds.length > 1
            ? `<button class="mv" data-action="move-job" data-driver="${a.driverId}" data-job="${id}" data-dir="up" ${i === 0 ? "disabled" : ""}>▲</button>
             <button class="mv" data-action="move-job" data-driver="${a.driverId}" data-job="${id}" data-dir="down" ${i === a.jobIds.length - 1 ? "disabled" : ""}>▼</button>`
            : "";
        return `<li><span class="n">${i + 1}</span>${WASTE_INFO[job.waste].emoji} ${job.district} ${job.weight}t
          <span class="t">${t !== undefined ? clock(t) : ""}</span>${mv}
          <button class="x" data-action="unassign-job" data-driver="${a.driverId}" data-job="${id}">✕</button></li>`;
      })
      .join("");
    const sites = plan.siteIds
      .map((id) => s.sites.find((x) => x.id === id)?.name)
      .filter(Boolean)
      .join("・");
    const siteLine =
      a.jobIds.length > 0
        ? `<li class="site-line">🏭 → ${sites || "?"}</li>`
        : "";

    const combos = plan.combos
      .map(
        (c) =>
          `<span class="chip chip-green">✨ ${c.label} ${yen(c.bonus)}</span>`,
      )
      .join("");

    const delayCls =
      plan.delayChance >= 0.3 ? "hi" : plan.delayChance > 0 ? "mid" : "";
    const brkCls = plan.breakdownChance >= 0.05 ? "mid" : "";

    body = `
      <div class="meters">
        <span>積載 ${weight.toFixed(1)} / ${vehicle.capacity.toFixed(1)}t（${pct(plan.loadRate)}）
          <div class="bar"><i class="${loadCls}" style="width:${Math.min(100, plan.loadRate * 100)}%"></i></div>
        </span>
        <span>時間 ${minutes(plan.totalMin)} / ${a.overtime ? 9 : 8}h（帰着 ${clock(plan.totalMin)}）
          <div class="bar"><i class="${timeCls}" style="width:${Math.min(100, timeRate * 100)}%"></i></div>
        </span>
      </div>
      <ul class="route">${route}${siteLine}</ul>
      ${otToggle}
      <div class="combo-chips">${combos}</div>
      <div class="risk">遅延 <span class="${delayCls}">${pct(plan.delayChance)}</span> ／ 故障 <span class="${brkCls}">${pct(plan.breakdownChance)}</span>
        ／ 処分費 ${yen(plan.disposalCost)}</div>
      <div class="profit ${moneyClass(plan.expectedProfit)}">予想利益 ${yen(plan.expectedProfit)}</div>`;
  } else {
    body = `<p style="color:var(--muted);font-size:0.85rem">車両を選択してください</p>`;
  }

  return `<div class="truck ${isActive ? "active" : ""}" data-action="select-truck" data-driver="${a.driverId}">
    <div class="head">
      <span class="name">${avatar(driver, 30)} ${driver.name}</span>${driverChips(driver)}
      <select data-action="set-vehicle" data-driver="${a.driverId}">${noVehicle}${options}</select>
    </div>
    ${body}
  </div>`;
}

export function dispatchView(s: GameState, activeDriverId: string): string {
  const active =
    s.assignments.find((a) => a.driverId === activeDriverId) ?? null;
  const jobCards = s.jobs.map((j) => jobCard(j, s, active)).join("");

  const panels = s.assignments
    .map((a) => {
      const plan = a.vehicleId ? evaluatePlan(a, s) : null;
      return truckPanel(a, s, a.driverId === activeDriverId, plan);
    })
    .join("");

  const totalProfit = s.assignments
    .filter((a) => a.vehicleId && a.jobIds.length > 0)
    .reduce((sum, a) => sum + evaluatePlan(a, s).expectedProfit, 0);
  const wages = s.drivers
    .filter((d) => !d.absent)
    .reduce((sum, d) => sum + d.wage, 0);

  const assignedIds = new Set(s.assignments.flatMap((a) => a.jobIds));
  const vipUnassigned = s.jobs.filter(
    (j) => j.flags.includes("重要顧客") && !assignedIds.has(j.id),
  ).length;
  const vipWarn =
    vipUnassigned > 0
      ? `<span class="warn-vip">⚠ 重要顧客 ${vipUnassigned} 件が未割当（信用 −10/件）</span>`
      : "";

  return `${hud(s)}<div class="dispatch">
    <aside class="job-list">
      <h2>📋 本日の受注（${s.jobs.length}件 / 割当 ${assignedIds.size}件）— クリックで選択中の便に積む</h2>
      ${jobCards}
    </aside>
    <section class="trucks">
      <h2>🚛 便（クリックで選択 → 受注カードを積む）</h2>
      <div class="truck-grid">${panels}</div>
    </section>
  </div>
  <div class="footer-bar">
    <span class="sum">予想利益合計 <b>${yen(totalProfit)}</b>（人件費 ${yen(wages)} 別）</span>
    ${vipWarn}
    <button class="btn btn-primary btn-big" data-action="depart">🚀 出発！</button>
  </div>`;
}

export function departingView(s: GameState): string {
  const active = s.assignments.filter(
    (a) => a.vehicleId && a.jobIds.length > 0,
  );
  const rows = active
    .map((a, i) => {
      const driver = s.drivers.find((d) => d.id === a.driverId);
      const vehicle = s.vehicles.find((v) => v.id === a.vehicleId);
      return `<div class="depart-row">
        <span class="depart-truck" style="animation-delay:${(i * 0.45).toFixed(2)}s">🚛</span>
        <span class="depart-label">${driver ? avatar(driver, 16) : ""} ${driver?.name ?? "?"} × ${vehicle?.name ?? "?"} — ${a.jobIds.length}件</span>
      </div>`;
    })
    .join("");
  const none = `<p style="text-align:center;color:var(--muted)">今日は出発する便がない。事務所で電話番…</p>`;
  return `${hud(s)}<div class="departing">
    <div class="stripe"></div>
    <h2>🏗️ 各車、出発！</h2>
    ${active.length > 0 ? rows : none}
    <p class="depart-status">運行中<span class="dots"></span></p>
  </div>`;
}

function tripCard(t: TripResult, s: GameState, i: number): string {
  const driver = s.drivers.find((d) => d.id === t.assignment.driverId);
  const vehicle = s.vehicles.find((v) => v.id === t.assignment.vehicleId);
  const cls = t.brokeDown ? "broken" : t.delayed ? "delayed" : "";
  const badge = t.brokeDown
    ? `<span class="chip chip-red">🔧 故障</span>`
    : t.delayed
      ? `<span class="chip chip-amber">🐢 遅延</span>`
      : `<span class="chip chip-green">✅ 完了</span>`;
  const combos = t.brokeDown
    ? ""
    : t.plan.combos
        .map((c) => `<span class="chip chip-green">✨ ${c.label}</span>`)
        .join("");
  const failed =
    t.failedJobIds.length > 0
      ? `<li>❌ ${t.failedJobIds.length} 件が回収できず（信用 −5/件）</li>`
      : "";
  const events = t.events.map((e) => `<li>${e}</li>`).join("");
  return `<div class="trip-card ${cls}" style="animation-delay:${(0.3 + i * 0.7).toFixed(2)}s">
    <div class="head">
      <b>${driver ? avatar(driver, 22) : ""} ${driver?.name ?? "?"} × ${vehicle?.name ?? "?"}</b>
      ${badge}${combos}
      <span class="profit ${moneyClass(t.profit)}">${yen(t.profit)}</span>
    </div>
    <ul>${events}${failed}</ul>
  </div>`;
}

export function resultsView(s: GameState): string {
  const trips = s.lastTrips ?? [];
  const idle = `<p style="text-align:center;color:var(--muted)">出発した便はなかった…（人件費だけが飛んでいく）</p>`;
  const cards =
    trips.length === 0 ? idle : trips.map((t, i) => tripCard(t, s, i)).join("");

  const today = s.log[s.log.length - 1];
  const dayProfit = today?.profit ?? 0;
  const wages = s.drivers
    .filter((d) => !d.absent)
    .reduce((sum, d) => sum + d.wage, 0);
  const isLast = s.day >= TOTAL_DAYS;
  const nextLabel = isLast ? "🏁 最終結果へ" : "💼 投資フェーズへ";
  const nextAction = isLast ? "finish" : "to-invest";

  return `${hud(s)}<div class="results">
    <div class="stripe"></div>
    <h2 style="text-align:center">DAY ${s.day} 業務終了</h2>
    ${cards}
    <div class="day-summary" style="animation-delay:${(0.5 + trips.length * 0.7).toFixed(2)}s">
      <span>本日収支 <span class="${dayProfit >= 0 ? "plus" : "minus"}">${yen(dayProfit)}</span></span>
      <span>人件費 <span class="minus">${yen(-wages)}</span></span>
      <span>${term("信用")} ${s.reputation}/100</span>
    </div>
    <div class="center"><button class="btn btn-primary btn-big" data-action="${nextAction}">${nextLabel}</button></div>
  </div>`;
}

export function investView(s: GameState, bought: Set<string>): string {
  const cards = s.investChoices
    .map((o) => {
      const isBought = bought.has(o.id);
      const afford = s.money >= o.cost;
      const cls = isBought ? "bought" : afford ? "" : "disabled";
      const action =
        !isBought && afford ? `data-action="buy" data-opt="${o.id}"` : "";
      const tag = isBought
        ? `<span class="chip chip-green">✅ 実行済み</span>`
        : `<span class="cost">${yen(o.cost)}</span>`;
      return `<div class="invest-card ${cls}" ${action}>
        <div style="display:flex;gap:8px;align-items:center"><b>${o.driver ? avatar(o.driver, 24) : ""} ${o.label}</b><span style="margin-left:auto">${tag}</span></div>
        <small>${o.detail}</small>
      </div>`;
    })
    .join("");
  return `${hud(s)}<div class="invest">
    <div class="stripe"></div>
    <h2 style="text-align:center">💼 投資フェーズ</h2>
    <p style="text-align:center;color:var(--muted)">利益を会社の成長に回そう。何もしなくてもよい。</p>
    <div class="invest-grid">${cards}</div>
    <div class="center"><button class="btn btn-primary btn-big" data-action="next-day">🌙 翌日へ</button></div>
  </div>`;
}

export interface BestInfo {
  prev: { score: number; rank: string } | null;
  isNew: boolean;
}

/** 日別収支のバーチャート */
function profitChart(log: DayLog[]): string {
  if (log.length === 0) return "";
  const w = 380;
  const h = 112;
  const baseline = 52;
  const amp = 38;
  const maxAbs = Math.max(...log.map((d) => Math.abs(d.profit)), 1);
  const barW = Math.min(28, (w - 20) / log.length - 8);
  const bars = log
    .map((d, i) => {
      const x = 14 + i * ((w - 20) / log.length);
      const bh = Math.max(2, (Math.abs(d.profit) / maxAbs) * amp);
      const y = d.profit >= 0 ? baseline - bh : baseline;
      const color = d.profit >= 0 ? "var(--green)" : "var(--red)";
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${color}"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" font-size="9" fill="var(--muted)">${d.day}</text>`;
    })
    .join("");
  return `<div class="chart-box">
    <h3>日別収支</h3>
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="日別収支グラフ">
      <line x1="10" y1="${baseline}" x2="${w - 10}" y2="${baseline}" stroke="var(--line)" stroke-width="1"/>
      ${bars}
    </svg>
  </div>`;
}

export function gameoverView(s: GameState, best: BestInfo | null): string {
  const r = finalScore(s);
  const rows = r.breakdown
    .map((row) => `<tr><td>${row.label}</td><td>${yen(row.value)}</td></tr>`)
    .join("");
  const titles = [
    `<span class="chip chip-amber">🏅 ${r.baseTitle}</span>`,
    ...r.achievements
      .filter((a) => a.achieved)
      .map(
        (a) =>
          `<span class="chip chip-green term" data-tip="${a.condition}">🏆 ${a.name}</span>`,
      ),
  ].join("");
  const achievementRows = r.achievements
    .map(
      (a) => `<tr class="${a.achieved ? "got" : ""}">
        <td>${a.achieved ? "✅" : "—"}</td>
        <td>${a.name}</td>
        <td>${a.condition}</td>
        <td>${a.actual}</td>
      </tr>`,
    )
    .join("");
  const avgLoad =
    s.stats.tripCount > 0 ? s.stats.loadRateSum / s.stats.tripCount : 0;
  const bestLine = best
    ? best.isNew
      ? `<p class="best-banner">🎉 自己ベスト更新！${best.prev ? `（これまで: ${yen(best.prev.score)} / ${best.prev.rank}）` : ""}</p>`
      : `<p class="best-line">自己ベスト: ${yen(best.prev?.score ?? 0)}（${best.prev?.rank ?? "-"}）</p>`
    : "";
  return `<div class="gameover">
    <div class="stripe"></div>
    <h2>10営業日の結果</h2>
    <div class="rank-letter rank-${r.rank}">${r.rank}</div>
    <p style="color:var(--muted)">配車ランク</p>
    ${bestLine}
    <table class="score-table">
      ${rows}
      <tr class="total"><td>総合スコア</td><td>${yen(r.score)}</td></tr>
    </table>
    ${profitChart(s.log)}
    <div class="titles">${titles}</div>
    <details class="achievement-box">
      <summary>🏆 実績称号の条件を見る</summary>
      <table class="achievement-table">${achievementRows}</table>
    </details>
    <p style="color:var(--muted);font-size:0.9rem">
      完了 ${s.stats.jobsCompleted} 件 ／ 失敗 ${s.stats.jobsFailed} 件 ／
      平均${term("積載率")} ${pct(avgLoad)} ／ 遅延 ${s.stats.delays} 回 ／ 故障 ${s.stats.breakdowns} 回
    </p>
    <button class="btn btn-primary btn-big" data-action="replay">🔄 もう一度出社する</button>
    <p class="seed-note">RUN SEED: <a href="?seed=${s.runSeed}">${s.runSeed}</a> — このリンクを開くと同じ10日間に再挑戦できます</p>
  </div>`;
}

export function render(
  s: GameState,
  activeDriverId: string,
  bought: Set<string>,
  best: BestInfo | null,
): string {
  switch (s.phase) {
    case "title":
      return titleView();
    case "briefing":
      return briefingView(s);
    case "dispatch":
      return dispatchView(s, activeDriverId);
    case "departing":
      return departingView(s);
    case "results":
      return resultsView(s);
    case "invest":
      return investView(s, bought);
    case "gameover":
      return gameoverView(s, best);
  }
}
