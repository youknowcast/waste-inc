import { DRIVER_NAME_POOL } from "../data";
import type { Rng } from "./rng";
import type {
  Driver,
  GameState,
  InvestOption,
  TraitId,
  Vehicle,
  VehicleClass,
} from "./types";

const VEHICLE_SPECS: Record<
  VehicleClass,
  { capacity: number; speedFactor: number; newPrice: number }
> = {
  "2t": { capacity: 2.0, speedFactor: 0.9, newPrice: 450_000 },
  "4t": { capacity: 4.0, speedFactor: 1.0, newPrice: 650_000 },
  "8t": { capacity: 8.0, speedFactor: 1.15, newPrice: 1_000_000 },
};

const HIRE_TRAITS: TraitId[] = [
  "朝型",
  "危険物資格",
  "ベテラン",
  "新人",
  "積込みが速い",
  "長距離向き",
];

function wageFor(traits: TraitId[]): number {
  let wage = 12_000;
  if (traits.includes("ベテラン")) wage += 6_000;
  if (traits.includes("危険物資格")) wage += 4_000;
  if (traits.includes("積込みが速い")) wage += 2_000;
  if (traits.includes("長距離向き")) wage += 2_000;
  if (traits.includes("朝型")) wage += 1_000;
  if (traits.includes("新人")) wage = 8_000;
  return wage;
}

function rollDriver(s: GameState, rng: Rng, seq: number): Driver {
  const used = new Set(s.drivers.map((d) => d.name));
  const names = DRIVER_NAME_POOL.filter((n) => !used.has(n));
  const name = names.length > 0 ? rng.pick(names) : `新町${seq}`;
  const first = rng.pick(HIRE_TRAITS);
  const traits: TraitId[] = [first];
  if (rng.chance(0.4)) {
    const second = rng.pick(HIRE_TRAITS.filter((t) => t !== first));
    // 新人とベテランは両立しない
    const conflict =
      (first === "新人" && second === "ベテラン") ||
      (first === "ベテラン" && second === "新人");
    if (!conflict) traits.push(second);
  }
  return {
    id: `drv-hire-d${s.day}-${seq}`,
    name,
    traits,
    wage: wageFor(traits),
    absent: false,
  };
}

function rollVehicle(
  s: GameState,
  rng: Rng,
  used: boolean,
  seq: number,
): { vehicle: Vehicle; cost: number } {
  const cls = rng.pick(["2t", "4t", "8t"] as const);
  const spec = VEHICLE_SPECS[cls];
  const wear = used ? 0.4 + rng.next() * 0.2 : 0;
  const count = s.vehicles.filter((v) => v.cls === cls).length + 1;
  return {
    vehicle: {
      id: `veh-buy-d${s.day}-${seq}`,
      name: used
        ? `${cls}車 ${count}号（中古）`
        : `${cls}車 ${count}号（新車）`,
      cls,
      capacity: spec.capacity,
      speedFactor: spec.speedFactor,
      wear: Math.round(wear * 100) / 100,
      broken: false,
    },
    cost: used ? Math.round(spec.newPrice * 0.55) : spec.newPrice,
  };
}

/** 投資フェーズの選択肢を 3〜4 件生成する */
export function investOptions(s: GameState, rng: Rng): InvestOption[] {
  const options: InvestOption[] = [];
  let seq = 0;

  // 車両（中古 or 新車のどちらか1枠）
  {
    const used = rng.chance(0.6);
    const { vehicle, cost } = rollVehicle(s, rng, used, seq++);
    options.push({
      id: `opt-vehicle`,
      kind: used ? "vehicle_used" : "vehicle_new",
      label: `${vehicle.name}を購入`,
      detail: used
        ? `積載 ${vehicle.capacity}t。老朽度 ${Math.round(vehicle.wear * 100)}% — 安いが故障に注意`
        : `積載 ${vehicle.capacity}t。新車なので故障の心配なし`,
      cost,
      vehicle,
    });
  }

  // 採用
  {
    const driver = rollDriver(s, rng, seq++);
    options.push({
      id: `opt-hire`,
      kind: "hire",
      label: `ドライバー ${driver.name} を採用`,
      detail: `特性: ${driver.traits.join("・")} / 日給 ¥${driver.wage.toLocaleString()}`,
      cost: 100_000,
      driver,
    });
  }

  // 整備（故障中の車を最優先、なければ老朽度の高い車）
  const needsService = [...s.vehicles].sort(
    (a, b) => Number(b.broken) - Number(a.broken) || b.wear - a.wear,
  )[0];
  if (needsService && (needsService.broken || needsService.wear > 0.25)) {
    options.push({
      id: `opt-service`,
      kind: "service",
      label: `${needsService.name}を整備`,
      detail: needsService.broken
        ? `故障中 → 修理して明日から復帰。老朽度も 5% に回復`
        : `老朽度 ${Math.round(needsService.wear * 100)}% → 5% に回復。故障リスクを大幅軽減`,
      cost: 80_000,
      vehicle: needsService,
    });
  }

  // 処分場契約 or 単価交渉
  const uncontracted = s.sites.filter((site) => !site.contracted);
  if (uncontracted.length > 0) {
    const site = rng.pick(uncontracted);
    options.push({
      id: `opt-site`,
      kind: "contract",
      label: `${site.name}と契約`,
      detail: `新しい搬入先を解禁（${site.kind} / ¥${site.feePerTon.toLocaleString()}/t）`,
      cost: 200_000,
      siteId: site.id,
    });
  } else if (options.length < 4) {
    const contracted = s.sites.filter((site) => site.contracted);
    const site = rng.pick(contracted);
    options.push({
      id: `opt-site`,
      kind: "discount",
      label: `${site.name}と単価交渉`,
      detail: `処分費 ¥${site.feePerTon.toLocaleString()}/t → ¥${Math.round(site.feePerTon * 0.85).toLocaleString()}/t`,
      cost: 150_000,
      siteId: site.id,
    });
  }

  return options.slice(0, 4);
}

/** 投資を適用した新しい state を返す。資金不足なら例外 */
export function applyInvest(s: GameState, opt: InvestOption): GameState {
  if (s.money < opt.cost) {
    throw new Error(`資金不足: ${opt.label}`);
  }
  const next: GameState = {
    ...s,
    money: s.money - opt.cost,
    stats: { ...s.stats, investCount: s.stats.investCount + 1 },
  };
  switch (opt.kind) {
    case "vehicle_used":
    case "vehicle_new":
      if (!opt.vehicle) throw new Error("vehicle option without vehicle");
      next.vehicles = [...s.vehicles, { ...opt.vehicle }];
      break;
    case "hire":
      if (!opt.driver) throw new Error("hire option without driver");
      next.drivers = [...s.drivers, { ...opt.driver }];
      break;
    case "service":
      if (!opt.vehicle) throw new Error("service option without vehicle");
      next.vehicles = s.vehicles.map((v) =>
        v.id === opt.vehicle?.id
          ? { ...v, wear: Math.min(v.wear, 0.05), broken: false }
          : v,
      );
      break;
    case "contract":
      next.sites = s.sites.map((site) =>
        site.id === opt.siteId ? { ...site, contracted: true } : site,
      );
      break;
    case "discount":
      next.sites = s.sites.map((site) =>
        site.id === opt.siteId
          ? { ...site, feePerTon: Math.round(site.feePerTon * 0.85) }
          : site,
      );
      break;
  }
  return next;
}
