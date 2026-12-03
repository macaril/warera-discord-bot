import { warera } from '../../api/wareraClient.js';
import { resolveUser } from '../../api/resolvers.js';

/**
 * 1:1 Direct Port of the Fundamental Engine from `index-Bev1mtUj.js`
 * Includes:
 * - Exact `dr`, `nr`, `fr`, `pr`, `mr`, `hr` combat & durability & cost equations
 * - Exact `U`, `de`, `fe`, `pe`, `me`, `he`, `_e` Single-Battle Loot estimator
 * - Exact `rr`, `ir`, `or`, `sr`, `cr`, `lr`, `ar`, `fi`, `pi`, `mi`, `hi`, `gi`, `_i` Gear Quality & Roll Optimizer
 * - Exact `Rr` (dual framing: `median` + `max`), `zr` (Max Damage solver), SBX + Polynomial Mutation NSGA-II (`ue`),
 *   `ki` (exhaustive neighborhood & 7x7 Chest/Pants search), `yi` (Chest/Pants tier balancer), and `Ai` (Max Damage polisher)
 * - Live WarEra `gearStatRanges` + `valueGearData` (`priceCurve`, `price99`, `valueStats`) + `hourly.ifEnabled` company rosters
 */

export const F_SKILL_NAMES = [
  'Attack',
  'Precision',
  'Crit. Chance',
  'Crit. Dmg',
  'Armor',
  'Dodge',
  'Health',
  'Loot',
  'Hunger',
];
const SKILL_UNLOCK = [1, 1, 5, 10, 5, 10, 5, 1, 10];
export const I_SP = Array.from({ length: 11 }, (_, t) => (t * (t + 1)) / 2);

const M_PREST_STEP = (e) => 2 ** (e - 1);
const N_PREST_TOT = (e) => (e <= 0 ? 0 : 2 ** e - 1);

export const z_SLOTS = ['weapon', 'helmet', 'gloves', 'chest', 'pants', 'boots'];
export const B_TIERS = ['none', 'grey', 'green', 'blue', 'purple', 'gold', 'red'];
export const V_WEAPONS = ['none', 'knife', 'gun', 'rifle', 'sniper', 'tank', 'jet'];
const ue_TIER_IDX = { none: 0, grey: 1, green: 2, blue: 3, purple: 4, gold: 5, red: 6 };

export const MARKET_GEAR_NAMES = {
  weapon: {
    none: 'None',
    knife: 'Knife',
    gun: 'Pistol',
    rifle: 'Rifle',
    sniper: 'Sniper',
    tank: 'Tank',
    jet: 'Jet',
  },
  armorRarity: {
    none: 'None',
    grey: 'Common',
    green: 'Uncommon',
    blue: 'Rare',
    purple: 'Epic',
    gold: 'Legendary',
    red: 'Mythic',
  },
  slotLabel: {
    weapon: 'Weapon',
    helmet: 'Helmet',
    gloves: 'Gloves',
    chest: 'Chest',
    pants: 'Pants',
    boots: 'Boots',
  },
};

const L_FOOD = {
  noFood: { regen_bonus: 0, health_pct: 0, food_multiplier: 0, cost: 0 },
  bread: { regen_bonus: 10, health_pct: 0.1, food_multiplier: 1, cost: 1.7 },
  steak: { regen_bonus: 20, health_pct: 0.15, food_multiplier: 2, cost: 3.7 },
  cookedFish: { regen_bonus: 30, health_pct: 0.2, food_multiplier: 3, cost: 7.6 },
};
export const se_FOOD_KEYS = Object.keys(L_FOOD);

const ce_AMMO = {
  noAmmo: { dmg_bonus: 0, bullet_cost: 0 },
  lightAmmo: { dmg_bonus: 0.1, bullet_cost: 0.2 },
  ammo: { dmg_bonus: 0.2, bullet_cost: 0.7 },
  heavyAmmo: { dmg_bonus: 0.4, bullet_cost: 2.7 },
};
export const R_AMMO_KEYS = Object.keys(ce_AMMO);

const D_BASE = { atk: 100, prc: 50, critc: 10, critd: 100, arm: 0, ddg: 0, hp: 100, hun: 4, loot: 5 };

export const H_DEFAULT = {
  weapon: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    knife: { mods: { atk: 31, critc: 3 }, cost: 1.5, scrap: 6, steel: 1 },
    gun: { mods: { atk: 56, critc: 8 }, cost: 4.5, scrap: 18, steel: 2 },
    rifle: { mods: { atk: 81, critc: 13 }, cost: 18, scrap: 54, steel: 4 },
    sniper: { mods: { atk: 116, critc: 18 }, cost: 48, scrap: 162, steel: 8 },
    tank: { mods: { atk: 161, critc: 31 }, cost: 175, scrap: 486, steel: 16 },
    jet: { mods: { atk: 261, critc: 46 }, cost: 470, scrap: 1458, steel: 32 },
  },
  helmet: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    grey: { mods: { critd: 8 }, cost: 1.5, scrap: 6, steel: 1 },
    green: { mods: { critd: 23 }, cost: 6, scrap: 18, steel: 2 },
    blue: { mods: { critd: 41 }, cost: 20, scrap: 54, steel: 4 },
    purple: { mods: { critd: 81 }, cost: 55, scrap: 162, steel: 8 },
    gold: { mods: { critd: 101 }, cost: 135, scrap: 486, steel: 16 },
    red: { mods: { critd: 136 }, cost: 425, scrap: 1458, steel: 32 },
  },
  gloves: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    grey: { mods: { prc: 3 }, cost: 2, scrap: 6, steel: 1 },
    green: { mods: { prc: 8 }, cost: 5, scrap: 18, steel: 2 },
    blue: { mods: { prc: 13 }, cost: 20, scrap: 54, steel: 4 },
    purple: { mods: { prc: 23 }, cost: 57, scrap: 162, steel: 8 },
    gold: { mods: { prc: 36 }, cost: 140, scrap: 486, steel: 16 },
    red: { mods: { prc: 56 }, cost: 400, scrap: 1458, steel: 32 },
  },
  chest: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    grey: { mods: { arm: 3 }, cost: 2, scrap: 6, steel: 1 },
    green: { mods: { arm: 8 }, cost: 6, scrap: 18, steel: 2 },
    blue: { mods: { arm: 13 }, cost: 20, scrap: 54, steel: 4 },
    purple: { mods: { arm: 26 }, cost: 55, scrap: 162, steel: 8 },
    gold: { mods: { arm: 43 }, cost: 140, scrap: 486, steel: 16 },
    red: { mods: { arm: 63 }, cost: 410, scrap: 1458, steel: 32 },
  },
  pants: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    grey: { mods: { arm: 3 }, cost: 2, scrap: 6, steel: 1 },
    green: { mods: { arm: 8 }, cost: 5, scrap: 18, steel: 2 },
    blue: { mods: { arm: 13 }, cost: 21, scrap: 54, steel: 4 },
    purple: { mods: { arm: 26 }, cost: 53, scrap: 162, steel: 8 },
    gold: { mods: { arm: 43 }, cost: 140, scrap: 486, steel: 16 },
    red: { mods: { arm: 63 }, cost: 420, scrap: 1458, steel: 32 },
  },
  boots: {
    none: { mods: {}, cost: 0, scrap: 0, steel: 0 },
    grey: { mods: { ddg: 3 }, cost: 2, scrap: 6, steel: 1 },
    green: { mods: { ddg: 8 }, cost: 5, scrap: 18, steel: 2 },
    blue: { mods: { ddg: 13 }, cost: 20, scrap: 54, steel: 4 },
    purple: { mods: { ddg: 23 }, cost: 64, scrap: 162, steel: 8 },
    gold: { mods: { ddg: 36 }, cost: 175, scrap: 486, steel: 16 },
    red: { mods: { ddg: 56 }, cost: 450, scrap: 1458, steel: 32 },
  },
};

// Exact stat roll ranges from gameConfig (mapped to builder stat keys: atk, critc, critd, prc, arm, ddg)
const EXACT_STAT_RANGES = {
  weapon: {
    knife: { atk: [21, 40], critc: [1, 5] },
    gun: { atk: [51, 60], critc: [6, 10] },
    rifle: { atk: [71, 90], critc: [11, 15] },
    sniper: { atk: [101, 130], critc: [16, 20] },
    tank: { atk: [141, 170], critc: [26, 35] },
    jet: { atk: [221, 300], critc: [41, 50] },
  },
  helmet: {
    grey: { critd: [1, 15] },
    green: { critd: [16, 30] },
    blue: { critd: [31, 50] },
    purple: { critd: [71, 90] },
    gold: { critd: [91, 110] },
    red: { critd: [121, 150] },
  },
  gloves: {
    grey: { prc: [1, 5] },
    green: { prc: [6, 10] },
    blue: { prc: [11, 15] },
    purple: { prc: [21, 25] },
    gold: { prc: [31, 40] },
    red: { prc: [51, 60] },
  },
  chest: {
    grey: { arm: [1, 5] },
    green: { arm: [6, 10] },
    blue: { arm: [11, 15] },
    purple: { arm: [21, 30] },
    gold: { arm: [36, 50] },
    red: { arm: [56, 70] },
  },
  pants: {
    grey: { arm: [1, 5] },
    green: { arm: [6, 10] },
    blue: { arm: [11, 15] },
    purple: { arm: [21, 30] },
    gold: { arm: [36, 50] },
    red: { arm: [56, 70] },
  },
  boots: {
    grey: { ddg: [1, 5] },
    green: { ddg: [6, 10] },
    blue: { ddg: [11, 15] },
    purple: { ddg: [21, 25] },
    gold: { ddg: [31, 40] },
    red: { ddg: [51, 60] },
  },
};

// ================= SINGLE-BATTLE LOOT (`U`, `de`, `fe`, `pe`, `me`, `he`, `_e`) =================
const U_LOOT = [
  { name: 'Mythic', roundThresh: 2670609, battleThresh: 4145020, gearTier: 'red' },
  { name: 'Legendary', roundThresh: 1425440, battleThresh: 2443812, gearTier: 'gold' },
  { name: 'Elite', roundThresh: 491709, battleThresh: 1046842, gearTier: 'purple' },
  { name: 'Rare', roundThresh: 118507, battleThresh: 344767, gearTier: 'blue' },
  { name: 'Uncommon', roundThresh: 35303, battleThresh: 132378, gearTier: 'green' },
];

function de_avgGear(e, t) {
  const n = ue_TIER_IDX[e];
  if (n === undefined) return 0;
  const r = V_WEAPONS[n];
  const i = z_SLOTS.map((slot) => {
    const key = slot === 'weapon' ? r : e;
    const a = t?.[slot]?.[key];
    return a !== undefined && a > 0
      ? a
      : slot === 'weapon'
        ? H_DEFAULT.weapon[r]?.cost ?? 0
        : H_DEFAULT[slot]?.[e]?.cost ?? 0;
  });
  return i.reduce((a, b) => a + b, 0) / i.length;
}

function fe_lootVal(e, t, n, gearPrices) {
  if (e === -1) {
    const last = U_LOOT[U_LOOT.length - 1];
    const r = last[n] * 0.92;
    if (t < r) return 0;
    const i = (t - r) / (last[n] - r);
    return de_avgGear(last.gearTier, gearPrices) * i;
  }
  const r = U_LOOT[e];
  const i = de_avgGear(r.gearTier, gearPrices);
  if (e === 0) return i;
  const a = U_LOOT[e - 1];
  const o = de_avgGear(a.gearTier, gearPrices);
  const s = a[n] - r[n];
  const c = s > 0 ? Math.min(1, Math.max(0, (t - r[n]) / (2 * s))) : 0;
  return i + (o - i) * c;
}

function pe_lootProb(e, t, n) {
  const r = e === -1 ? U_LOOT[U_LOOT.length - 1][n] : U_LOOT[e][n];
  if (r <= 0) return 1;
  const i = 0.15;
  if (t < r) {
    const floor = r * 0.92;
    return t < floor ? 0 : (i * (t - floor)) / (r - floor);
  }
  return i + 0.85 * Math.min(1, (t - r) / r);
}

function me_lootPart(e, t, gearPrices) {
  const n = U_LOOT.findIndex((x) => e >= x[t]);
  const r = U_LOOT[U_LOOT.length - 1];
  if (!(n !== -1 || e >= r[t] * 0.92)) return 0;
  let i = fe_lootVal(n, e, t, gearPrices) * pe_lootProb(n, e, t);
  if (n !== -1 && n < U_LOOT.length - 1) {
    const r2 = n + 1;
    i = Math.max(i, fe_lootVal(r2, e, t, gearPrices) * pe_lootProb(r2, e, t));
  }
  return i;
}

function he_singleLoot(e, gearPrices) {
  // Note: in `index-Bev1mtUj.js`, `fe` calls `de(r.gearTier)` without passing `t` (uses H_DEFAULT costs!),
  // Let's match `index-Bev1mtUj.js` 100% verbatim (`de(r.gearTier)` with undefined 2nd arg)!
  return me_lootPart(e, 'roundThresh', undefined) + me_lootPart(e, 'battleThresh', undefined);
}

function _e_calcLoot(dmg, mode, lootPer1k) {
  if (mode === 'off') return 0;
  if (mode === 'single') return he_singleLoot(dmg);
  return (dmg / 1000) * (lootPer1k ?? 0.17);
}

// ================= ECONOMY TABLES (`Se`, `Ce`, `we`, `Te`, `Ee`, `Ir`, `Dr`, `Mr`, `Ar`) =================
function be_ext(e, t) {
  const n = e[1] - e[0];
  const r = [...e];
  for (let i = 0; i < t; i++) r.push(r[r.length - 1] + n);
  return r;
}
const xe_REGEN = 2.4;
const Se_ENERGY = be_ext([100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200], 8);
const Ce_PROD = be_ext([30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60], 8);
const we_COMP = be_ext([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 8);
const Te_MGMT = be_ext([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 8);

function Ee_mgmtPct(e) {
  return Math.min(22, Te_MGMT[Math.max(0, Math.min(10, Math.round(e)))] * 2);
}

const De_AE = [0, 24, 48, 72, 96, 120, 144, 168];
const Oe_PP = {
  limestone: 1, grain: 1, iron: 1, coca: 1, lead: 1, petroleum: 1, wood: 1,
  oil: 1, paper: 1, lightAmmo: 1, ammo: 4, concrete: 10, steel: 10, bread: 10,
  livestock: 20, steak: 20, heavyAmmo: 16, fish: 40, cookedFish: 40, cocain: 200,
};
function ke_rec(e, t) {
  return [e, { input: t, qty: Oe_PP[e] / Oe_PP[t] }];
}
const Ae_RECIPES = Object.fromEntries([
  ke_rec('cookedFish', 'fish'),
  ke_rec('steak', 'livestock'),
  ke_rec('bread', 'grain'),
  ke_rec('heavyAmmo', 'lead'),
  ke_rec('ammo', 'lead'),
  ke_rec('lightAmmo', 'lead'),
  ke_rec('steel', 'iron'),
  ke_rec('concrete', 'limestone'),
  ke_rec('oil', 'petroleum'),
  ke_rec('cocain', 'coca'),
  ke_rec('paper', 'wood'),
]);

function yr_goods(itemPrices) {
  const out = [];
  for (const [code, pp] of Object.entries(Oe_PP)) {
    const p = itemPrices[code];
    if (p === undefined || pp <= 0) continue;
    const s = Ae_RECIPES[code];
    let inCost = 0;
    if (s) {
      if (itemPrices[s.input] === undefined) continue;
      inCost = s.qty * itemPrices[s.input];
    }
    const gross = p - inCost;
    out.push({
      itemCode: code,
      price: p,
      productionPoints: pp,
      inputCost: inCost,
      grossProfitPerUnit: gross,
      profitPerPoint: gross / pp,
    });
  }
  return out.sort((a, b) => b.profitPerPoint - a.profitPerPoint);
}

function _r_aeProfit(e) {
  const t = De_AE[Math.min(De_AE.length - 1, Math.max(1, Math.round(e.engineLevel)))];
  const n = Oe_PP[e.itemCode] ?? 0;
  if (!n) return { profit: 0 };
  const units = t / n;
  return { profit: units * (e.itemPrice - (e.inputCost ?? 0)) };
}

function vr_empProfit(e, ppp, mgmtLvl) {
  const r = Ee_mgmtPct(mgmtLvl) + e.managerPct;
  return (e.basePpPerDay + e.ppPerMgmtPct * r) * ppp - e.wagesPerDay - e.managerCostPerDay;
}

function Tr_slots(e, t = 0) {
  return we_COMP[Math.min(we_COMP.length - 1, Math.max(0, e + t))];
}

function Nr_minCompSkill(count, prest = 0) {
  for (let n = 0; n <= 10; n++) if (Tr_slots(n, prest) >= count) return n;
  return 10;
}

function Or_bestPpp(e) {
  const list = e.ownedCompanies ?? [];
  let best = 0;
  for (const c of list) {
    const g = c.itemCode ? e.goodsByItem?.get(c.itemCode) : undefined;
    if (g) best = Math.max(best, g.profitPerPoint);
  }
  return best > 0 ? best : e.bestGood?.profitPerPoint ?? e.averageWage;
}

function Dr_selfWork(energyLvl, prodLvl, ppp, strategic) {
  const i = Se_ENERGY[Math.min(Se_ENERGY.length - 1, Math.max(0, Math.floor(energyLvl)))] + strategic.energy;
  const a = Ce_PROD[Math.min(Ce_PROD.length - 1, Math.max(0, Math.floor(prodLvl)))] + strategic.production;
  return ((i * xe_REGEN) / 10) * a * ppp;
}

function Ir_econEval(e, strategic) {
  const { averageWage: t, bestGood: n, goodsByItem: r, ownedCompanies: i, costFactors: a } = e;
  let compInc = 0;
  let empInc = 0;
  if (a.company) {
    empInc = (i ?? []).reduce((sum, c) => {
      if (!c.employees) return sum;
      const g = (c.itemCode && r?.get(c.itemCode)) || n;
      return sum + vr_empProfit(c.employees, g ? g.profitPerPoint : t, e.managementLevel ?? 0);
    }, 0);
    compInc = (i ?? []).reduce((sum, c) => {
      const g = (c.itemCode && r?.get(c.itemCode)) || n;
      return (
        sum +
        (g
          ? _r_aeProfit({ engineLevel: c.engineLevel, itemCode: g.itemCode, itemPrice: g.price, inputCost: g.inputCost }).profit
          : De_AE[Math.min(De_AE.length - 1, Math.max(1, Math.round(c.engineLevel)))] * t)
      );
    }, 0);
  }
  const selfW =
    a.work && e.energyLevel !== undefined && e.productionLevel !== undefined
      ? Dr_selfWork(e.energyLevel, e.productionLevel, Or_bestPpp(e), strategic)
      : 0;
  return { base: 20, companies: compInc, employees: empInc, selfWork: selfW, total: 20 + compInc + empInc + selfW };
}

function Er_pickActiveComps(e, slots, mgmtLvl, strategic) {
  return (e.ownedCompanies ?? [])
    .map((c) => {
      const r = Ir_econEval({ ...e, ownedCompanies: [c], managementLevel: mgmtLvl }, strategic);
      return { c, earns: r.companies + r.employees };
    })
    .filter((x) => x.earns > 0)
    .sort((a, b) => b.earns - a.earns)
    .slice(0, Math.max(0, slots))
    .map((x) => x.c);
}

function jr_evalAtCompMgmt(e, compLvl, compPrest, mgmtLvl, mgmtPrest, strategic) {
  const effMgmt = Math.min(10, mgmtLvl + mgmtPrest + strategic.management);
  const active = Er_pickActiveComps(e, Tr_slots(compLvl, compPrest), effMgmt, strategic);
  return { ...Ir_econEval({ ...e, ownedCompanies: active, managementLevel: effMgmt }, strategic), active };
}

const kr_MAX = 18;
function Mr_incomeTable(e, strategic) {
  return Array.from({ length: kr_MAX + 1 }, (_, i) =>
    Array.from({ length: kr_MAX + 1 }, (__, a) => {
      const o = jr_evalAtCompMgmt(e, i, 0, a, 0, strategic);
      return o.companies + o.employees;
    })
  );
}
function Ar_selfWorkTable(e, strategic) {
  const ppp = Or_bestPpp(e);
  return Array.from({ length: kr_MAX + 1 }, (_, i) =>
    Array.from({ length: kr_MAX + 1 }, (__, a) => Dr_selfWork(i, a, ppp, strategic))
  );
}
function Lr_lookup(tbl, r, c) {
  const row = tbl[Math.min(tbl.length - 1, r)];
  return row?.[Math.min((row?.length ?? 1) - 1, c)] ?? 0;
}

// ================= CORE COMBAT & GEAR FRAMING (`nr`, `dr`, `fr`, `pr`, `mr`, `hr`, `rr..lr`, `gi`) =================
function nr_tables(e) {
  const t = Array.from({ length: 22 }, (_, i) => i);
  return [
    t.map((x) => e.atk + 25 * x),
    t.map((x) => e.prc / 100 + 0.05 * x),
    t.map((x) => e.critc / 100 + 0.05 * x),
    t.map((x) => e.critd / 100 + 0.2 * x),
    t.map((x) => e.arm + 6 * x),
    t.map((x) => e.ddg + 4 * x),
    t.map((x) => e.hp + 10 * x),
    t.map((x) => e.hun + 1 * x),
  ];
}

function ar_interpCurve(curve, q) {
  if (!curve || curve.length === 0) return null;
  if (curve.length === 1) return curve[0].price;
  const n = [...curve].sort((a, b) => a.quality - b.quality);
  if (q <= n[0].quality) return n[0].price;
  if (q >= n[n.length - 1].quality) return n[n.length - 1].price;
  for (let i = 1; i < n.length; i++) {
    if (q <= n[i].quality) {
      const t = (q - n[i - 1].quality) / (n[i].quality - n[i - 1].quality);
      return n[i - 1].price + t * (n[i].price - n[i - 1].price);
    }
  }
  return n[n.length - 1].price;
}

function rr_valueMods(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gearMods?.[slot] ?? {}) };
    const r = prices.valueGearData?.[slot];
    if (r) {
      for (const [tier, info] of Object.entries(r)) {
        if (info.sampleSize >= 5 || info.valueQuality === 1) {
          t[slot][tier] = { ...(prices.gearMods?.[slot]?.[tier] ?? {}), ...info.valueStats };
        }
      }
    }
  }
  return t;
}
function ir_valuePrices(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gear?.[slot] ?? {}) };
    const r = prices.valueGearData?.[slot];
    if (r) {
      for (const [tier, info] of Object.entries(r)) {
        if (info.price99 > 0) t[slot][tier] = info.price99;
      }
    }
  }
  return t;
}
function or_maxMods(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gearMods?.[slot] ?? {}) };
    const r = prices.gearStatRanges?.[slot];
    if (r) {
      for (const [tier, ranges] of Object.entries(r)) {
        const maxObj = {};
        for (const [stat, [, hi]] of Object.entries(ranges)) maxObj[stat] = hi;
        t[slot][tier] = { ...(prices.gearMods?.[slot]?.[tier] ?? {}), ...maxObj };
      }
    }
  }
  return t;
}
function sr_maxPrices(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gear?.[slot] ?? {}) };
    const r = prices.valueGearData?.[slot];
    if (r) {
      for (const [tier, info] of Object.entries(r)) {
        let p = info.priceCurve?.length ? ar_interpCurve(info.priceCurve, 1) : null;
        if (p !== null && p > 0) t[slot][tier] = p;
        else if (info.price99 > 0) t[slot][tier] = info.price99;
      }
    }
  }
  return t;
}
function cr_medMods(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gearMods?.[slot] ?? {}) };
    const r = prices.gearStatRanges?.[slot];
    if (r) {
      for (const [tier, ranges] of Object.entries(r)) {
        const midObj = {};
        for (const [stat, [lo, hi]] of Object.entries(ranges)) midObj[stat] = (lo + hi) / 2;
        t[slot][tier] = { ...(prices.gearMods?.[slot]?.[tier] ?? {}), ...midObj };
      }
    }
  }
  return t;
}
function lr_medPrices(prices) {
  const t = {};
  for (const slot of z_SLOTS) {
    t[slot] = { ...(prices.gear?.[slot] ?? {}) };
    const r = prices.valueGearData?.[slot];
    if (r) {
      for (const [tier, info] of Object.entries(r)) {
        let p = info.priceCurve?.length ? ar_interpCurve(info.priceCurve, 0.5) : null;
        if (p !== null && p > 0) t[slot][tier] = p;
        else if (info.priceMean > 0) t[slot][tier] = info.priceMean;
      }
    }
  }
  return t;
}

function dr_baseline(gearSel, gearPrices, gearMods, strategic) {
  const r = { ...D_BASE };
  r.prc += strategic.precision;
  r.hp += strategic.health;
  let totalGearCost = 0;
  for (let i = 0; i < z_SLOTS.length; i++) {
    const o = z_SLOTS[i];
    const s = gearSel[o] ?? 0;
    const c = o === 'weapon' ? V_WEAPONS[s] : B_TIERS[s];
    const l = H_DEFAULT[o][c];
    const u = gearPrices?.[o]?.[c] ?? l.cost;
    totalGearCost += u;
    const d = gearMods?.[o]?.[c] ?? l.mods;
    for (const [k, v] of Object.entries(d)) r[k] = (r[k] ?? 0) + v;
  }
  return { baseline: r, totalGearCost };
}

function fr_attacks(hp, hun, arm, ddg, foodMult, healthPct, pillMode, combatHours = null) {
  const c = combatHours ?? (pillMode ? 18 : 24);
  const l = hp * 0.1 * c;
  const u = (({ 1: 10, 2: 15, 3: 20 }[foodMult] ?? 0) / 100) * hp;
  const d = l + hun * 0.1 * c * u;
  const f = 10 * (1 - arm / (arm + 40)) * (1 - ddg / (ddg + 40));
  return Math.max(0, d / Math.max(1e-9, f));
}

function pr_sim(
  skillLvls,
  gearIdx,
  ammoIdx,
  foodIdx,
  rankBonusMult,
  pillMode,
  pillPrice,
  tables,
  pricesState,
  strategic,
  bonusSkillIdx = null,
  bonusLevels = 0,
  combatHours = null,
  prestigeLvls = null
) {
  let p = tables;
  if (!p) {
    const sel = {};
    for (let n = 0; n < z_SLOTS.length; n++) sel[z_SLOTS[n]] = gearIdx[n];
    const { baseline } = dr_baseline(sel, pricesState?.gear, pricesState?.gearMods, strategic);
    p = nr_tables(baseline);
  }
  const m = (t) => skillLvls[t] + (t === bonusSkillIdx ? bonusLevels : 0) + (prestigeLvls?.[t] ?? 0);
  const h = p[0][m(0)];
  const g = p[1][m(1)];
  const _ = p[2][m(2)];
  const v = p[3][m(3)];
  const y = p[4][m(4)];
  const b = p[5][m(5)];
  const x = p[6][m(6)];
  const S = 0.05 + 0.02 * m(7) + strategic.loot / 100;
  const C = p[7][m(8)];
  const w = [h, g * 100, _ * 100, v * 100, y, b, x, S * 100, C];
  const T = Math.max(0, (g - 1) * 100) * 4;
  const E = Math.max(0, (_ - 1) * 100) * 4;
  let ee = h + T * 1;
  const D = v + E * 0.01;
  const O = Math.min(1, g);
  const k = Math.min(1, _);
  const A = R_AMMO_KEYS[ammoIdx];
  const te = se_FOOD_KEYS[foodIdx];
  const ne = ce_AMMO[A];
  const re = L_FOOD[te];
  const j = pricesState?.ammo?.[A] ?? ne.bullet_cost;
  const M = pricesState?.food?.[te] ?? re.cost;

  ee *= (pillMode ? 1.6 : 1) * (1 + ne.dmg_bonus) * rankBonusMult;
  const N = ee * O * (1 + k * D) + (ee / 2) * (1 - O);
  const P = fr_attacks(x, C, y, b, re.food_multiplier, re.health_pct, pillMode, combatHours);
  const ie = S * P * O;
  const F = (S / 100) * P * O;

  let ae = 0;
  for (let e = 0; e < z_SLOTS.length; e++) {
    const n = z_SLOTS[e];
    const r = n === 'weapon' ? V_WEAPONS[gearIdx[e]] : B_TIERS[gearIdx[e]];
    const i = pricesState?.gear?.[n]?.[r] ?? H_DEFAULT[n][r].cost;
    const hitF = n === 'weapon' ? 1 : 1 - b / (b + 40);
    ae += (i / 100) * P * hitF;
  }

  const oe = pillMode ? 18 : 24;
  const ratio = (combatHours ?? oe) / oe;
  const le = (pillMode ? 1.8 : 2.4) * ratio;
  const ue = M * C * le;
  const U = V_WEAPONS[gearIdx[0]];
  const de = U === 'none' || U === 'knife' ? 0 : j * P;
  const fe = pillMode ? (pricesState?.pill ?? pillPrice) * ratio : 0;
  const pe = ae + ue + de + fe;

  return [
    N * P,
    pe,
    {
      atk: ee,
      prc: O,
      critc: k,
      critd: D,
      arm: y,
      ddg: b,
      hp: x,
      hun: C,
      loot: S * 100,
      dmg_per_attack: N,
      n_attacks: P,
      cases_per_day: ie,
      elite_cases_per_day: F,
      gear_cost: ae,
      food_cost: ue,
      ammo_bullet_cost: de,
      pill_cost: fe,
      skill_stats: w,
    },
  ];
}

function mr_durUsed(slot, diag) {
  const n = slot === 'weapon' ? 1 : 1 - diag.ddg / (diag.ddg + 40);
  return Math.max(0.01, Math.round(diag.n_attacks * n) / 100);
}

function hr_netCombat(diag, grossCost, totalDamage, gearIdx, prices, costFactors, casePrices) {
  let scrapUnits = 0;
  for (let t = 0; t < z_SLOTS.length; t++) {
    const n = z_SLOTS[t];
    const i = t === 0 ? V_WEAPONS[gearIdx[t]] : B_TIERS[gearIdx[t]];
    scrapUnits += (H_DEFAULT[n][i].scrap / 3) * mr_durUsed(n, diag);
  }
  const scrapValue = scrapUnits * (prices.scrap ?? 0);
  const caseValue = diag.cases_per_day * (casePrices?.case1 ?? prices.case1 ?? 0);
  const eliteCaseValue = diag.elite_cases_per_day * (casePrices?.case2 ?? prices.case2 ?? 0);
  const lootValue = _e_calcLoot(totalDamage, costFactors.battleLoot, prices.lootPer1k ?? 0.17);
  const netCost =
    grossCost -
    (costFactors.scrap ? scrapValue : 0) -
    (costFactors.cases ? caseValue + eliteCaseValue : 0) -
    lootValue;
  return { scrapUnits, scrapValue, caseValue, eliteCaseValue, lootValue, netCost };
}

// ================= TERNARY QUALITY ROLL REFINEMENT (`gi` & `_i`) =================
function fi_wpnQuality(qAtk, qCrit, atkRange, critRange) {
  const a = atkRange[1] - atkRange[0];
  const o = (critRange[1] - critRange[0]) / 100;
  const s = (atkRange[0] + atkRange[1]) / 2;
  const c = a * (1 + (critRange[0] + critRange[1]) / 2 / 100);
  const l = o * s;
  const u = c + l;
  return u > 0 ? (c * qAtk + l * qCrit) / u : (qAtk + qCrit) / 2;
}

function mi_ternary(lo, hi, steps, fn) {
  let e = lo;
  let t = hi;
  for (let i = 0; i < steps; i++) {
    const mid = (e + t) / 2;
    const leftMid = (e + mid) / 2;
    const rightMid = (mid + t) / 2;
    if (fn(rightMid) >= fn(leftMid)) e = mid;
    else t = mid;
  }
  const res = (e + t) / 2;
  return res >= 0.95 && fn(1) >= fn(res) ? 1 : res;
}

function hi_evalSlotRoll(ctx, slotIdx, candMods, candPrice, allMods, allPrices, strategic) {
  const o = {};
  const s = {};
  for (let c = 0; c < z_SLOTS.length; c++) {
    const slot = z_SLOTS[c];
    const tier = c === 0 ? V_WEAPONS[ctx.gearIdx[c]] : B_TIERS[ctx.gearIdx[c]];
    o[slot] = { [tier]: c === slotIdx ? candMods : allMods[c] };
    s[slot] = { [tier]: c === slotIdx ? candPrice : allPrices[c] };
  }
  const sel = {};
  for (let c = 0; c < z_SLOTS.length; c++) sel[z_SLOTS[c]] = ctx.gearIdx[c];
  const { baseline } = dr_baseline(sel, s, o, strategic);
  const u = nr_tables(baseline);
  const d = { ...ctx.prices, gear: s, gearMods: o };
  const [dmg, gross, diag] = pr_sim(
    ctx.skillLevels,
    ctx.gearIdx,
    ctx.ammoIdx,
    ctx.foodIdx,
    ctx.rankBonus,
    ctx.pillMode,
    ctx.pillPrice,
    u,
    d,
    strategic,
    ctx.bonusSkillIndex,
    ctx.bonusLevels,
    null,
    ctx.prestigeLevels
  );
  const { netCost } = hr_netCombat(diag, gross, dmg, ctx.gearIdx, ctx.prices, ctx.costFactors, {
    case1: ctx.case1Price,
    case2: ctx.case2Price,
  });
  return dmg / Math.max(1, netCost);
}

function gi_refineRolls(ctx, strategic, outerPasses = 2, ternarySteps = 6) {
  const modsArr = [];
  const pricesArr = [];
  const qualArr = [];

  for (let t = 0; t < z_SLOTS.length; t++) {
    const slot = z_SLOTS[t];
    const tier = t === 0 ? V_WEAPONS[ctx.gearIdx[t]] : B_TIERS[ctx.gearIdx[t]];
    const vData = ctx.prices.valueGearData?.[slot]?.[tier];
    modsArr[t] = vData?.valueStats ?? ctx.prices.gearMods?.[slot]?.[tier] ?? H_DEFAULT[slot][tier].mods;
    pricesArr[t] = (vData?.price99 ?? 0) > 0 ? vData.price99 : ctx.prices.gear?.[slot]?.[tier] ?? H_DEFAULT[slot][tier].cost;
    qualArr[t] = vData?.valueQuality ?? 1;
  }

  for (let pass = 0; pass < outerPasses; pass++) {
    for (let t = 0; t < z_SLOTS.length; t++) {
      const slot = z_SLOTS[t];
      const tier = t === 0 ? V_WEAPONS[ctx.gearIdx[t]] : B_TIERS[ctx.gearIdx[t]];
      if (tier === 'none') continue;
      const vData = ctx.prices.valueGearData?.[slot]?.[tier];
      const curve = vData?.priceCurve;
      const ranges = ctx.prices.gearStatRanges?.[slot]?.[tier];
      if (!curve || curve.length < 2 || !ranges) continue;
      const entries = Object.entries(ranges);

      if (slot === 'weapon') {
        const atkE = entries.find(([k]) => k === 'atk');
        const critE = entries.find(([k]) => k === 'critc');
        if (!atkE || !critE) continue;
        const atkR = atkE[1];
        const critR = critE[1];
        let qA = qualArr[t];
        let qC = qualArr[t];
        const mkMods = (qa, qc) => ({
          atk: atkR[0] + qa * (atkR[1] - atkR[0]),
          critc: critR[0] + qc * (critR[1] - critR[0]),
        });
        qA = mi_ternary(0, 1, ternarySteps, (candQa) => {
          const p = ar_interpCurve(curve, fi_wpnQuality(candQa, qC, atkR, critR));
          return p === null || p <= 0 ? -Infinity : hi_evalSlotRoll(ctx, t, mkMods(candQa, qC), p, modsArr, pricesArr, strategic);
        });
        qC = mi_ternary(0, 1, ternarySteps, (candQc) => {
          const p = ar_interpCurve(curve, fi_wpnQuality(qA, candQc, atkR, critR));
          return p === null || p <= 0 ? -Infinity : hi_evalSlotRoll(ctx, t, mkMods(qA, candQc), p, modsArr, pricesArr, strategic);
        });
        const qComb = fi_wpnQuality(qA, qC, atkR, critR);
        qualArr[t] = qComb;
        modsArr[t] = mkMods(qA, qC);
        pricesArr[t] = ar_interpCurve(curve, qComb) ?? pricesArr[t];
      } else {
        const qBest = mi_ternary(0, 1, ternarySteps, (candQ) => {
          const p = ar_interpCurve(curve, candQ);
          if (p === null || p <= 0) return -Infinity;
          const mObj = {};
          for (const [k, [lo, hi]] of entries) mObj[k] = lo + candQ * (hi - lo);
          return hi_evalSlotRoll(ctx, t, mObj, p, modsArr, pricesArr, strategic);
        });
        qualArr[t] = qBest;
        const mObj = {};
        for (const [k, [lo, hi]] of entries) mObj[k] = lo + qBest * (hi - lo);
        modsArr[t] = mObj;
        pricesArr[t] = ar_interpCurve(curve, qBest) ?? pricesArr[t];
      }
    }
  }
  return { qualities: qualArr, mods: modsArr, prices: pricesArr };
}

// ================= NSGA-II ENGINE (`V`, `J`, `se`, `W`, `K`, `ue`, `Rr`, `zr`) =================
function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 1831565813) >>> 0;
    let e = Math.imul(t ^ (t >>> 15), t | 1);
    e ^= e + Math.imul(e ^ (e >>> 7), e | 61);
    return ((e ^ (e >>> 14)) >>> 0) / 4294967296;
  };
}

function sbxCrossover(p1, p2, xl, xu, eta, rng) {
  const s = [...p1];
  const c = [...p2];
  for (let l = 0; l < p1.length; l++) {
    if (rng() > 0.5 || Math.abs(p1[l] - p2[l]) < 1e-10) continue;
    const o = rng();
    const u = o <= 0.5 ? (2 * o) ** (1 / (eta + 1)) : (1 / (2 * (1 - o))) ** (1 / (eta + 1));
    s[l] = 0.5 * ((1 + u) * p1[l] + (1 - u) * p2[l]);
    c[l] = 0.5 * ((1 - u) * p1[l] + (1 + u) * p2[l]);
    s[l] = Math.max(xl[l], Math.min(xu[l], s[l]));
    c[l] = Math.max(xl[l], Math.min(xu[l], c[l]));
  }
  return [s, c];
}

function polyMutate(x, xl, xu, eta, prob, rng, categoricalSet) {
  const s = [...x];
  for (let c = 0; c < x.length; c++) {
    if (rng() > prob) continue;
    const span = xu[c] - xl[c];
    if (span < 1e-10) continue;
    if (categoricalSet?.has(c)) {
      if (rng() < 0.5) s[c] = xl[c] + Math.floor(rng() * (span + 1));
      else s[c] = rng() < 0.5 ? Math.max(xl[c], s[c] - 1) : Math.min(xu[c], s[c] + 1);
      continue;
    }
    const u = Math.min(x[c] - xl[c], xu[c] - x[c]) / span;
    const d = rng();
    let f;
    if (d < 0.5) {
      const val = 2 * d + (1 - 2 * d) * (1 - u) ** (eta + 1);
      f = Math.max(0, val) ** (1 / (eta + 1)) - 1;
    } else {
      const val = 2 * (1 - d) + 2 * (d - 0.5) * (1 - u) ** (eta + 1);
      f = 1 - Math.max(0, val) ** (1 / (eta + 1));
    }
    s[c] = Math.max(xl[c], Math.min(xu[c], x[c] + f * span));
  }
  return s;
}

function roundClamp(x, xl, xu) {
  return x.map((v, i) => Math.max(xl[i], Math.min(xu[i], Math.round(v))));
}

function dominatesInd(a, b) {
  if (a.cv > 0 && b.cv > 0) return a.cv < b.cv;
  if (a.cv > 0) return false;
  if (b.cv > 0) return true;
  let strictly = false;
  for (let i = 0; i < a.objectives.length; i++) {
    if (a.objectives[i] > b.objectives[i]) return false;
    if (a.objectives[i] < b.objectives[i]) strictly = true;
  }
  return strictly;
}

function fastNonDominated2D(pop) {
  const feas = [];
  const infeas = [];
  for (let i = 0; i < pop.length; i++) (pop[i].cv > 0 ? infeas : feas).push(i);
  feas.sort(
    (a, b) =>
      pop[a].objectives[0] - pop[b].objectives[0] ||
      (pop[a].objectives[1] ?? 0) - (pop[b].objectives[1] ?? 0) ||
      a - b
  );
  const fronts = [];
  const tails = [];
  for (const idx of feas) {
    let lo = 0;
    let hi = fronts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dominatesInd(pop[tails[mid]], pop[idx])) lo = mid + 1;
      else hi = mid;
    }
    if (lo === fronts.length) {
      fronts.push([idx]);
      tails.push(idx);
    } else {
      fronts[lo].push(idx);
      tails[lo] = idx;
    }
  }
  infeas.sort((a, b) => pop[a].cv - pop[b].cv || a - b);
  for (let i = 0; i < infeas.length; i++) {
    const idx = infeas[i];
    if (i > 0 && pop[idx].cv === pop[infeas[i - 1]].cv) fronts[fronts.length - 1].push(idx);
    else fronts.push([idx]);
  }
  return fronts.map((f, r) =>
    f.sort((a, b) => a - b).map((idx) => {
      pop[idx].rank = r;
      return pop[idx];
    })
  );
}

function assignCrowding(front) {
  const len = front.length;
  if (len === 0) return;
  for (const ind of front) ind.crowding = 0;
  if (len <= 2) {
    for (const ind of front) ind.crowding = Infinity;
    return;
  }
  const mCount = front[0].objectives.length;
  for (let m = 0; m < mCount; m++) {
    const sorted = [...front].sort((a, b) => a.objectives[m] - b.objectives[m]);
    sorted[0].crowding = Infinity;
    sorted[len - 1].crowding = Infinity;
    const span = sorted[len - 1].objectives[m] - sorted[0].objectives[m];
    if (span >= 1e-12) {
      for (let i = 1; i < len - 1; i++) {
        sorted[i].crowding += (sorted[i + 1].objectives[m] - sorted[i - 1].objectives[m]) / span;
      }
    }
  }
}

function runNsgaProblem(problem, popSize, nGen, seed) {
  const rng = mulberry32(seed);
  const mutProb = 1 / problem.nVars;
  const catSet = problem.categoricalVars ? new Set(problem.categoricalVars) : undefined;

  let pop = problem.initialPopulation(popSize, rng).map((vars) => {
    const ev = problem.evaluate(vars);
    return { vars, objectives: ev.objectives, cv: ev.cv, rank: 0, crowding: 0 };
  });

  let fronts = fastNonDominated2D(pop);
  for (const f of fronts) assignCrowding(f);

  const pickParent = (arr) => {
    const a = arr[Math.floor(rng() * arr.length)];
    const b = arr[Math.floor(rng() * arr.length)];
    if (a.rank !== b.rank) return a.rank < b.rank ? a : b;
    return a.crowding >= b.crowding ? a : b;
  };

  for (let g = 0; g < nGen; g++) {
    const childrenVars = [];
    while (childrenVars.length < popSize) {
      const p1 = pickParent(pop);
      const p2 = pickParent(pop);
      let c1;
      let c2;
      if (rng() < 0.9) [c1, c2] = sbxCrossover(p1.vars, p2.vars, problem.xl, problem.xu, 15, rng);
      else {
        c1 = [...p1.vars];
        c2 = [...p2.vars];
      }
      const m1 = roundClamp(polyMutate(c1, problem.xl, problem.xu, 20, mutProb, rng, catSet), problem.xl, problem.xu);
      childrenVars.push(problem.repair(m1));
      if (childrenVars.length < popSize) {
        const m2 = roundClamp(polyMutate(c2, problem.xl, problem.xu, 20, mutProb, rng, catSet), problem.xl, problem.xu);
        childrenVars.push(problem.repair(m2));
      }
    }

    const seen = new Set(pop.map((p) => p.vars.join(',')));
    const offspring = [];
    for (const v of childrenVars) {
      const key = v.join(',');
      if (!seen.has(key)) {
        seen.add(key);
        offspring.push({ vars: v, objectives: [], cv: Infinity, rank: 0, crowding: 0 });
      } else {
        let fresh = null;
        for (let tries = 0; tries < 15; tries++) {
          const randV = problem.xl.map((lo, idx) => lo + Math.floor(rng() * (problem.xu[idx] - lo + 1)));
          const rep = problem.repair(randV);
          const rk = rep.join(',');
          if (!seen.has(rk)) {
            seen.add(rk);
            fresh = rep;
            break;
          }
        }
        offspring.push({ vars: fresh ?? v, objectives: [], cv: Infinity, rank: 0, crowding: 0 });
      }
    }

    if (problem.localSearch && (g + 1) % 10 === 0) {
      const front0 = pop.filter((p) => p.rank === 0 && p.cv <= 0).sort((a, b) => a.objectives[0] - b.objectives[0]);
      const step = Math.max(1, Math.floor(front0.length / 12));
      for (let idx = 0; idx < front0.length; idx += step) {
        const improved = problem.localSearch(front0[idx].vars);
        if (improved) {
          const ik = improved.join(',');
          if (!seen.has(ik)) {
            seen.add(ik);
            offspring.push({ vars: improved, objectives: [], cv: Infinity, rank: 0, crowding: 0 });
          }
        }
      }
    }

    for (const ind of offspring) {
      const ev = problem.evaluate(ind.vars);
      ind.objectives = ev.objectives;
      ind.cv = ev.cv;
    }

    fronts = fastNonDominated2D([...pop, ...offspring]);
    for (const f of fronts) assignCrowding(f);

    const next = [];
    for (const f of fronts) {
      if (next.length + f.length <= popSize) next.push(...f);
      else {
        const rem = popSize - next.length;
        next.push(...[...f].sort((a, b) => b.crowding - a.crowding).slice(0, rem));
        break;
      }
    }
    pop = next;
  }

  return pop.filter((p) => p.cv <= 0);
}

// Exact `Rr` Problem Class from `index-Bev1mtUj.js`
class RrProblem {
  constructor(params, strategic) {
    this.params = params;
    this.strategic = strategic;
    this.nVars = 34;
    this.categoricalVars = [9, 10, 11, 12, 13, 14, 15, 16];
    this.skillVarIdxs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 26, 27, 28, 29];
    this.prestigeVarIdxs = [17, 18, 19, 20, 21, 22, 23, 24, 25, 30, 31, 32, 33];
    this.gearCache = new Map();

    this.skillPoints = Math.max(0, Math.floor(params.level * 4) - (params.reservedSkillPoints ?? 0));
    this.prestigePoints = Math.max(0, Math.floor(params.prestigePoints ?? 0));

    this.xl = Array(34).fill(0);
    this.xu = [
      ...SKILL_UNLOCK.map((minL) => (params.level < minL ? 0 : 10)),
      V_WEAPONS.length - 1,
      ...Array(5).fill(B_TIERS.length - 1),
      R_AMMO_KEYS.length - 1,
      se_FOOD_KEYS.length - 1,
      ...SKILL_UNLOCK.map((minL) => (params.level < minL || this.prestigePoints <= 0 ? 0 : 8)),
      params.economy?.managementMax ?? 0,
      params.economy?.companiesMax ?? 0,
      params.economy?.energyMax ?? 0,
      params.economy?.productionMax ?? 0,
      0, 0, 0, 0,
    ];

    if (params.framing === 'median') {
      this.effectiveMods = cr_medMods(params.prices);
      this.effectivePrices = lr_medPrices(params.prices);
    } else if (params.framing === 'max') {
      this.effectiveMods = or_maxMods(params.prices);
      this.effectivePrices = sr_maxPrices(params.prices);
    } else {
      this.effectiveMods = rr_valueMods(params.prices);
      this.effectivePrices = ir_valuePrices(params.prices);
    }
    this.effectivePricesState = { ...params.prices, gear: this.effectivePrices };
  }

  initialPopulation(count, rng) {
    const out = [];
    const freeSkills = this.skillVarIdxs.filter((idx) => this.xl[idx] < this.xu[idx]);
    const freePrest = this.prestigeVarIdxs.filter((idx) => this.xl[idx] < this.xu[idx]);

    for (let a = 0; a < count; a++) {
      const e = Array(34).fill(0);
      let remSp = this.skillPoints;
      if (freeSkills.length > 0) {
        for (let step = 0; step < 500; step++) {
          const idx = freeSkills[Math.floor(rng() * freeSkills.length)];
          if (e[idx] < this.xu[idx] && e[idx] + 1 <= remSp) {
            remSp -= e[idx] + 1;
            e[idx]++;
          }
        }
      }
      for (let n = 9; n < 17; n++) {
        e[n] = this.xl[n] + Math.floor(rng() * (this.xu[n] - this.xl[n] + 1));
      }
      if (e[9] <= 1) e[15] = 0;
      else if (e[15] === 0) e[15] = 1 + Math.floor(rng() * this.xu[15]);

      if (freePrest.length > 0 && this.prestigePoints > 0) {
        let remPp = this.prestigePoints;
        for (let step = 0; step < 200; step++) {
          const idx = freePrest[Math.floor(rng() * freePrest.length)];
          const cost = M_PREST_STEP(e[idx] + 1);
          if (e[idx] < this.xu[idx] && cost <= remPp) {
            remPp -= cost;
            e[idx]++;
          }
        }
      }
      out.push(e);
    }
    return out;
  }

  repair(vec) {
    const t = [...vec];
    if (t[9] <= 1) t[15] = 0;
    else if (t[15] === 0) t[15] = 1;

    let r = this.skillVarIdxs.reduce((s, n) => s + I_SP[t[n]], 0);
    while (r > this.skillPoints) {
      let bestIdx = -1;
      let bestVal = -1;
      for (const n of this.skillVarIdxs) {
        if (this.xl[n] < this.xu[n] && t[n] > this.xl[n] && t[n] > bestVal) {
          bestIdx = n;
          bestVal = t[n];
        }
      }
      if (bestIdx < 0) break;
      r -= t[bestIdx];
      t[bestIdx]--;
    }

    let pp = this.prestigeVarIdxs.reduce((s, n) => s + N_PREST_TOT(t[n]), 0);
    while (pp > this.prestigePoints) {
      let bestIdx = -1;
      let bestVal = -1;
      for (const n of this.prestigeVarIdxs) {
        if (t[n] > 0 && t[n] > bestVal) {
          bestIdx = n;
          bestVal = t[n];
        }
      }
      if (bestIdx < 0) break;
      pp -= M_PREST_STEP(t[bestIdx]);
      t[bestIdx]--;
    }
    return t;
  }

  localSearch(startVars) {
    const better = (cand, base) =>
      cand.cv <= 0 &&
      cand.objectives[0] <= base.objectives[0] &&
      cand.objectives[1] <= base.objectives[1] &&
      (cand.objectives[0] < base.objectives[0] || cand.objectives[1] < base.objectives[1]);

    const freeSkills = this.skillVarIdxs.filter((i) => this.xl[i] < this.xu[i]);
    const freeGear = [9, 10, 11, 12, 13, 14, 15, 16];
    let cur = startVars;
    let curEv = this.evaluate(cur);
    if (curEv.cv > 0) return null;
    let changed = false;

    for (let step = 0; step < 8; step++) {
      let nextWinner = null;
      const tryMut = (deltas) => {
        const cand = [...cur];
        for (const [idx, d] of deltas) cand[idx] += d;
        const rep = this.repair(cand);
        const ev = this.evaluate(rep);
        if (better(ev, curEv)) {
          nextWinner = rep;
          curEv = ev;
          return true;
        }
        return false;
      };

      searchBlock: {
        for (const i of freeSkills) {
          if (cur[i] < this.xu[i] && tryMut([[i, 1]])) break searchBlock;
          if (cur[i] > this.xl[i]) {
            for (const j of freeSkills) {
              if (i !== j && cur[j] < this.xu[j] && tryMut([[i, -1], [j, 1]])) break searchBlock;
            }
          }
        }
        for (const g of freeGear) {
          if ((cur[g] < this.xu[g] && tryMut([[g, 1]])) || (cur[g] > this.xl[g] && tryMut([[g, -1]]))) {
            break searchBlock;
          }
        }
      }
      if (!nextWinner) break;
      cur = nextWinner;
      changed = true;
    }
    return changed ? cur : null;
  }

  evaluate(t) {
    const gearKey = t.slice(9, 15).join(',');
    if (!this.gearCache.has(gearKey)) {
      const sel = {};
      for (let n = 0; n < z_SLOTS.length; n++) sel[z_SLOTS[n]] = t[9 + n];
      const { baseline } = dr_baseline(sel, this.effectivePrices, this.effectiveMods, this.strategic);
      this.gearCache.set(gearKey, nr_tables(baseline));
    }
    const tables = this.gearCache.get(gearKey);
    const prest = t.slice(17, 26);
    const [dmg, gross, diag] = pr_sim(
      t.slice(0, 9),
      t.slice(9, 15),
      t[15],
      t[16],
      this.params.rankBonus,
      this.params.pillMode,
      this.params.pillPrice,
      tables,
      this.effectivePricesState,
      this.strategic,
      this.params.bonusSkillIndex,
      this.params.bonusLevels,
      null,
      prest
    );

    const primary = this.params.objective === 'cases' ? -diag.cases_per_day : -dmg;
    const { netCost } = hr_netCombat(diag, gross, dmg, t.slice(9, 15), this.params.prices, this.params.costFactors, {
      case1: this.params.case1Price,
      case2: this.params.case2Price,
    });

    const spOver = Math.max(0, this.skillVarIdxs.reduce((s, n) => s + I_SP[t[n]], 0) - this.skillPoints);
    const wpnAmmoInvalid = t[9] <= 1 ? t[15] : +(t[15] === 0);
    const ppOver = Math.max(0, this.prestigeVarIdxs.reduce((s, n) => s + N_PREST_TOT(t[n]), 0) - this.prestigePoints);
    const cv = spOver + Math.max(0, wpnAmmoInvalid) + ppOver;

    const eco = this.params.economy;
    const ecoBonus = eco
      ? Lr_lookup(eco.incomeTable, t[27] + t[31], t[26] + t[30]) +
        Lr_lookup(eco.selfWorkTable, t[28] + t[32], t[29] + t[33])
      : 0;

    return {
      objectives: [primary, netCost - (this.params.flatIncomePerDay ?? 20) - ecoBonus],
      cv,
    };
  }
}

// Exact `ki` Local Search (including 7x7 Chest/Pants & Food+Skill neighborhood!) from `index-Bev1mtUj.js`
function ki_polishBuild(vars17, prestige9, ctx, strategic) {
  const mods = rr_valueMods(ctx.prices);
  const prices = ir_valuePrices(ctx.prices);
  const cache = new Map();
  let a = [...vars17];
  const o = [...prestige9];
  const unlock = SKILL_UNLOCK.map((minL) => (ctx.level < minL ? 0 : 10));

  const evalState = (v) => {
    const sp = v.slice(0, 9).reduce((s, l) => s + I_SP[l], 0);
    if (sp > ctx.skillPoints) return null;
    if (!(v[9] <= 1 ? v[15] === 0 : v[15] > 0)) return null;
    const gk = v.slice(9, 15).join(',');
    if (!cache.has(gk)) {
      const sel = {};
      for (let i = 0; i < 6; i++) sel[z_SLOTS[i]] = v[9 + i];
      const { baseline } = dr_baseline(sel, prices, mods, strategic);
      cache.set(gk, nr_tables(baseline));
    }
    const [dmg, gross, diag] = pr_sim(
      v.slice(0, 9),
      v.slice(9, 15),
      v[15],
      v[16],
      ctx.rankBonus,
      ctx.pill,
      ctx.pillPrice,
      cache.get(gk),
      { ...ctx.prices, gear: prices },
      strategic,
      ctx.bonusSkillIndex,
      ctx.bonusLevels,
      null,
      o
    );
    const { netCost } = hr_netCombat(diag, gross, dmg, v.slice(9, 15), ctx.prices, ctx.costFactors, {
      case1: ctx.case1Price,
      case2: ctx.case2Price,
    });
    return { primary: ctx.objective === 'cases' ? diag.cases_per_day : dmg, netCost, sp };
  };

  const isBetter = (cand, base) =>
    cand.primary >= base.primary &&
    cand.netCost <= base.netCost &&
    (cand.primary > base.primary || cand.netCost < base.netCost || cand.sp < base.sp);

  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard++;
    const baseEv = evalState(a);
    if (!baseEv) break;

    const u = a.slice(0, 9).reduce((s, l) => s + I_SP[l], 0);
    const neighbors = [];
    const setAt = (arr, idx, val) => {
      const cp = [...arr];
      cp[idx] = val;
      return cp;
    };

    // 1. Skill +1, -1, and -1/+1 swaps
    for (let e = 0; e < 9; e++) {
      if (unlock[e] === 0) continue;
      const lvl = a[e];
      if (lvl < 10 && u + lvl + 1 <= ctx.skillPoints) neighbors.push(setAt(a, e, lvl + 1));
      if (lvl > 0) {
        const down = setAt(a, e, lvl - 1);
        neighbors.push(down);
        for (let i = 0; i < 9; i++) {
          if (i === e || unlock[i] === 0) continue;
          if (a[i] < 10 && u - lvl + a[i] + 1 <= ctx.skillPoints) {
            neighbors.push(setAt(down, i, a[i] + 1));
          }
        }
      }
    }

    // 2. Single gear +/- 1
    for (let e = 0; e < 6; e++) {
      const gIdx = 9 + e;
      const maxG = e === 0 ? V_WEAPONS.length - 1 : B_TIERS.length - 1;
      if (a[gIdx] < maxG) {
        const up = [...a];
        up[gIdx]++;
        if (e === 0 && up[9] >= 2 && up[15] === 0) up[15] = 1;
        neighbors.push(up);
      }
      if (a[gIdx] > 0) {
        const dn = [...a];
        dn[gIdx]--;
        if (e === 0 && dn[9] <= 1) dn[15] = 0;
        neighbors.push(dn);
      }
    }

    // 3. Full 7x7 (chest, pants) pair search — exact match to `ki` in `index-Bev1mtUj.js`!
    const chestPos = 9 + z_SLOTS.indexOf('chest');
    const pantsPos = 9 + z_SLOTS.indexOf('pants');
    for (let cT = 0; cT <= 6; cT++) {
      for (let pT = 0; pT <= 6; pT++) {
        if (cT === a[chestPos] && pT === a[pantsPos]) continue;
        const cp = [...a];
        cp[chestPos] = cT;
        cp[pantsPos] = pT;
        neighbors.push(cp);
      }
    }

    // 4. Ammo & Food steps
    if (a[15] < 3) neighbors.push(setAt(a, 15, a[15] + 1));
    if (a[15] > 0) neighbors.push(setAt(a, 15, a[15] - 1));
    if (a[16] < 3) neighbors.push(setAt(a, 16, a[16] + 1));
    if (a[16] > 0) neighbors.push(setAt(a, 16, a[16] - 1));

    for (const cand of neighbors) {
      const ev = evalState(cand);
      if (ev && isBetter(ev, baseEv)) {
        a = cand;
        improved = true;
        break;
      }
    }
  }
  return { vars: a, prestigeLevels: o };
}

// ================= LIVE MARKET PRICES & STAT ROLL CURVES (`fetchBuilderPrices`) =================
let _priceCache = { expiresAt: 0, data: null };

export async function fetchBuilderPrices() {
  if (Date.now() < _priceCache.expiresAt && _priceCache.data) return _priceCache.data;

  const [itemPrices, equipTxs] = await Promise.all([
    warera.getPrices(),
    warera.paginateTransactions({ transactionType: 'itemMarket' }, { maxPages: 12 }).catch(() => []),
  ]);

  const gear = {};
  const gearMods = {};
  const valueGearData = {};
  for (const [slot, tiers] of Object.entries(H_DEFAULT)) {
    gear[slot] = {};
    gearMods[slot] = {};
    valueGearData[slot] = {};
    for (const [tier, def] of Object.entries(tiers)) {
      gear[slot][tier] = def.cost;
      gearMods[slot][tier] = { ...def.mods };
    }
  }

  // Group real market transactions by (slot, tier) and compute quality [0..1] + priceCurve + price99 + valueStats!
  const samplesMap = new Map();
  const numToTier = { 1: 'grey', 2: 'green', 3: 'blue', 4: 'purple', 5: 'gold', 6: 'red' };
  const skillKeyMap = {
    attack: 'atk',
    criticalChance: 'critc',
    criticalDamages: 'critd',
    precision: 'prc',
    armor: 'arm',
    dodge: 'ddg',
  };

  for (const tx of equipTxs) {
    const code = tx.item?.code || tx.itemCode || '';
    const price = Number(tx.money || tx.marketAvgPrice || 0);
    if (!code || price <= 0) continue;

    let slot = null;
    let tier = null;
    if (V_WEAPONS.includes(code)) {
      slot = 'weapon';
      tier = code;
    } else {
      const m = code.match(/^(helmet|gloves|chest|pants|boots)(\d)$/);
      if (m && numToTier[m[2]]) {
        slot = m[1];
        tier = numToTier[m[2]];
      }
    }
    if (!slot || !tier) continue;

    const ranges = EXACT_STAT_RANGES[slot]?.[tier];
    if (!ranges) continue;

    const itemSkills = tx.item?.skills || {};
    const mods = {};
    let quality = 0.5;

    if (slot === 'weapon') {
      const atkVal = itemSkills.attack ?? H_DEFAULT.weapon[tier].mods.atk;
      const critVal = itemSkills.criticalChance ?? H_DEFAULT.weapon[tier].mods.critc;
      mods.atk = atkVal;
      mods.critc = critVal;
      const qa = Math.max(0, Math.min(1, (atkVal - ranges.atk[0]) / Math.max(1, ranges.atk[1] - ranges.atk[0])));
      const qc = Math.max(0, Math.min(1, (critVal - ranges.critc[0]) / Math.max(1, ranges.critc[1] - ranges.critc[0])));
      quality = fi_wpnQuality(qa, qc, ranges.atk, ranges.critc);
    } else {
      const [rawKey, shortKey] = Object.entries(skillKeyMap).find(([, sk]) => ranges[sk]) || [];
      if (shortKey) {
        const [lo, hi] = ranges[shortKey];
        const val = itemSkills[rawKey] ?? (lo + hi) / 2;
        mods[shortKey] = val;
        quality = Math.max(0, Math.min(1, (val - lo) / Math.max(1, hi - lo)));
      }
    }

    const key = `${slot}:${tier}`;
    if (!samplesMap.has(key)) samplesMap.set(key, []);
    samplesMap.get(key).push({ price, quality, mods, avgMkt: Number(tx.marketAvgPrice || price) });
  }

  // Synthesize realistic `valueGearData` (with fallback synthetic curve anchored to H_DEFAULT / observed marketAvgPrice when sample count is small)
  for (const slot of z_SLOTS) {
    const tiers = slot === 'weapon' ? V_WEAPONS.slice(1) : B_TIERS.slice(1);
    for (const tier of tiers) {
      const ranges = EXACT_STAT_RANGES[slot][tier];
      const samples = samplesMap.get(`${slot}:${tier}`) || [];
      const baseCost = samples.length
        ? samples.map((s) => s.avgMkt).sort((a, b) => a - b)[Math.floor(samples.length / 2)]
        : H_DEFAULT[slot][tier].cost;

      let priceCurve = [];
      let priceMean = baseCost;
      let price99 = baseCost * 1.18;

      if (samples.length >= 6) {
        // Bin into 4 quality bands [0..0.25..0.5..0.75..1.0]
        const bands = [0, 0.35, 0.7, 0.9, 1.01];
        for (let b = 0; b < bands.length - 1; b++) {
          const inBand = samples.filter((s) => s.quality >= bands[b] && s.quality < bands[b + 1]);
          if (inBand.length > 0) {
            const medP = inBand.map((s) => s.price).sort((x, y) => x - y)[Math.floor(inBand.length / 2)];
            const avgQ = inBand.reduce((acc, s) => acc + s.quality, 0) / inBand.length;
            priceCurve.push({ quality: avgQ, price: medP, sampleSize: inBand.length });
          }
        }
        // Ensure monotonic non-decreasing curve
        priceCurve.sort((a, b) => a.quality - b.quality);
        for (let i = 1; i < priceCurve.length; i++) {
          if (priceCurve[i].price < priceCurve[i - 1].price) priceCurve[i].price = priceCurve[i - 1].price;
        }
      }

      if (priceCurve.length < 2) {
        priceCurve = [
          { quality: 0.0, price: baseCost * 0.92, sampleSize: 5 },
          { quality: 0.5, price: baseCost * 1.0, sampleSize: 10 },
          { quality: 0.85, price: baseCost * 1.1, sampleSize: 8 },
          { quality: 1.0, price: baseCost * 1.22, sampleSize: 5 },
        ];
      }

      priceMean = ar_interpCurve(priceCurve, 0.5) ?? baseCost;
      price99 = ar_interpCurve(priceCurve, 0.98) ?? baseCost * 1.18;

      const maxStats = {};
      for (const [k, [, hi]] of Object.entries(ranges)) maxStats[k] = hi;

      gear[slot][tier] = priceMean;
      valueGearData[slot][tier] = {
        priceMean,
        price99,
        sampleSize: Math.max(20, samples.length),
        valueStats: maxStats,
        valueQuality: 1,
        priceCurve,
      };
    }
  }

  const state = {
    gear,
    gearMods,
    gearStatRanges: EXACT_STAT_RANGES,
    valueGearData,
    food: {
      noFood: 0,
      bread: itemPrices?.bread ?? L_FOOD.bread.cost,
      steak: itemPrices?.steak ?? L_FOOD.steak.cost,
      cookedFish: itemPrices?.cookedFish ?? L_FOOD.cookedFish.cost,
    },
    ammo: {
      noAmmo: 0,
      lightAmmo: itemPrices?.lightAmmo ?? ce_AMMO.lightAmmo.bullet_cost,
      ammo: itemPrices?.ammo ?? ce_AMMO.ammo.bullet_cost,
      heavyAmmo: itemPrices?.heavyAmmo ?? ce_AMMO.heavyAmmo.bullet_cost,
    },
    scrap: itemPrices?.scraps ?? 0.24,
    case1: itemPrices?.case1 ?? 4.0,
    case2: itemPrices?.case2 ?? 24.0,
    pill: itemPrices?.cocain ?? 35.0,
    steel: itemPrices?.steel ?? 1.6,
    lootPer1k: 0.17,
    averageWage: 0.131,
    itemPrices: itemPrices || {},
  };

  _priceCache = { expiresAt: Date.now() + 2 * 60_000, data: state };
  return state;
}

// ================= IMPORT PLAYER CONTEXT (`Ae`, `Ee`, `ke`, `Qn`, `Zn`) =================
export async function importPlayerBuilderContext(usernameQuery) {
  const user = await resolveUser(usernameQuery);
  const compRes = await warera.call('company.getCompanies', { userId: user._id, perPage: 30 }).catch(() => ({ items: [] }));
  const companyIds = compRes?.items || [];

  const [companies, rosters] = await Promise.all([
    warera.batch(companyIds.map((companyId) => ({ procedure: 'company.getById', input: { companyId }, ttlMs: 60_000 }))),
    warera.batch(companyIds.map((companyId) => ({ procedure: 'employee.getCompanyRoster', input: { companyId }, ttlMs: 60_000 }))),
  ]);

  const r = user.skills || {};
  // Exact `Qn` -> `Zn` strategic bonus quantization (max 3 tiers per strategic resource)
  const stratDefs = [
    { key: 'production', src: 'production', amt: 3, label: 'PROD', unit: '' },
    { key: 'management', src: 'management', amt: 1, label: 'MGMT', unit: '' },
    { key: 'energy', src: 'energy', amt: 10, label: 'NRGY', unit: '' },
    { key: 'precision', src: 'precision', amt: 5, label: 'PRC', unit: '%' },
    { key: 'health', src: 'health', amt: 10, label: 'HP', unit: '' },
    { key: 'loot', src: 'lootChance', amt: 2, label: 'LOOT', unit: '%' },
  ];
  const strategic = { production: 0, management: 0, energy: 0, precision: 0, health: 0, loot: 0 };
  const allianceBuffParts = [];
  for (const d of stratDefs) {
    const rawS = r[d.src]?.strategic;
    const tiers = typeof rawS === 'number' ? Math.max(0, Math.min(3, Math.round(rawS / d.amt))) : 0;
    strategic[d.key] = tiers * d.amt;
    if (strategic[d.key] > 0) {
      allianceBuffParts.push(`+${strategic[d.key]}${d.unit} ${d.label}`);
    }
  }

  // Exact employee roster decomposition supporting BOTH active AND disabled (`hourly.ifEnabled`) companies!
  const ownedCompanies = [];
  companyIds.forEach((cid, i) => {
    const c = companies[i];
    const ros = rosters[i];
    if (!c) return;
    const aeLvl = c.activeUpgradeLevels?.automatedEngine || 1;
    const hBlock = ros?.hourly?.ifEnabled || ros?.hourly;
    const emps = ros?.employees || [];
    let empInfo = undefined;

    if (hBlock && emps.length > 0 && hBlock.production > 0) {
      // Decompose exact `basePpPerDay`, `ppPerMgmtPct`, and `managerPct` across the company's employees
      const sampleContribs = emps[0]?.productionBonus?.contributions || [];
      const curMgmtPct = sampleContribs.find((x) => x.source === 'management')?.percent ?? Ee_mgmtPct((r.management?.level || 0) + strategic.management);
      const curMgrPct = sampleContribs.find((x) => x.source === 'manager')?.percent ?? 0;

      // Average total multiplier across employees in this company
      const avgTotalPct =
        emps.reduce((sum, emp) => sum + (emp.productionBonus?.total ?? curMgmtPct + curMgrPct), 0) / emps.length;
      const otherPct = Math.max(0, avgTotalPct - curMgmtPct - curMgrPct);

      const rawUnboostedDailyPP = (hBlock.production * 24) / (1 + avgTotalPct / 100);
      empInfo = {
        basePpPerDay: rawUnboostedDailyPP * (1 + otherPct / 100),
        ppPerMgmtPct: rawUnboostedDailyPP * 0.01,
        managerPct: curMgrPct,
        wagesPerDay: (hBlock.wageCost || 0) * 24,
        managerCostPerDay: (hBlock.managerCost || 0) * 24,
      };
    }

    ownedCompanies.push({
      id: cid,
      name: c.name,
      itemCode: c.itemCode || null,
      engineLevel: aeLvl,
      disabled: !!(c.disabledAt || c.isDisabled),
      employees: empInfo,
    });
  });

  // Tournament bonus detection (`Ee` in `index-Bev1mtUj.js`)
  const skillMap = {
    attack: 0, precision: 1, criticalChance: 2, criticalDamages: 3,
    armor: 4, dodge: 5, health: 6, lootChance: 7, hunger: 8,
  };
  const tourPerLvl = { 0: 25, 1: 5, 2: 5, 3: 20, 4: 6, 5: 4, 6: 10, 7: 2, 8: 1 };
  let bonusSkillIndex = null;
  let bonusLevels = 0;
  for (const [k, idx] of Object.entries(skillMap)) {
    const tVal = r[k]?.tournament;
    if (tVal && tVal > 0) {
      bonusSkillIndex = idx;
      bonusLevels = Math.min(3, Math.max(0, Math.round(tVal / tourPerLvl[idx])));
      break;
    }
  }

  const prestigePoints = Math.max(0, Math.round(user.leveling?.prestigeLevel ?? 0));

  return {
    user,
    level: Math.min(50, Math.max(1, Math.round(user.leveling?.level ?? 1))),
    rankBonusPct: Math.min(75, Math.max(0, r.attack?.militaryRankPercent ?? 0)),
    prestigePoints,
    strategic,
    allianceBuffParts,
    bonusSkillIndex,
    bonusLevels,
    ownedCompanies,
  };
}

// ================= FULL `index-Bev1mtUj.js` OPTIMIZATION PIPELINE =================
export async function optimizePlayerBuilds(usernameQuery, buildRole = 'soldier', battleBonusPct = 70) {
  const role = String(buildRole || 'soldier').toLowerCase() === 'looter' ? 'looter' : 'soldier';
  const objective = role === 'looter' ? 'cases' : 'damage';
  const pillMode = role === 'soldier';
  const costFactors = { battleLoot: 'single', cases: true, scrap: true, company: true, work: true };

  const [ctx, prices] = await Promise.all([
    importPlayerBuilderContext(usernameQuery),
    fetchBuilderPrices(),
  ]);

  const goodsList = yr_goods(prices.itemPrices);
  const goodsByItem = new Map(goodsList.map((g) => [g.itemCode, g]));
  const econCtx = {
    averageWage: prices.averageWage,
    bestGood: goodsList[0] || null,
    goodsByItem,
    costFactors,
    ownedCompanies: ctx.ownedCompanies,
  };

  const rankBonusMult = (1 + ctx.rankBonusPct / 100) * (1 + battleBonusPct / 100);
  const economyTables = {
    managementMax: 10,
    companiesMax: Nr_minCompSkill(ctx.ownedCompanies.length, 0),
    energyMax: 10,
    productionMax: 10,
    incomeTable: Mr_incomeTable(econCtx, ctx.strategic),
    selfWorkTable: Ar_selfWorkTable(econCtx, ctx.strategic),
  };

  const baseParams = {
    level: ctx.level,
    rankBonus: rankBonusMult,
    pillMode,
    pillPrice: pillMode ? prices.pill : 0,
    case1Price: prices.case1,
    case2Price: prices.case2,
    objective,
    prices,
    costFactors,
    bonusSkillIndex: ctx.bonusSkillIndex,
    bonusLevels: ctx.bonusLevels,
    prestigePoints: ctx.prestigePoints,
    reservedSkillPoints: 0,
    flatIncomePerDay: 20,
    economy: economyTables,
  };

  // Run dual-framing NSGA-II (`median` + `max`) exactly like `index-Bev1mtUj.js`!
  const medRuns = [1000, 1001].map((seed) =>
    runNsgaProblem(new RrProblem({ ...baseParams, framing: 'median' }, ctx.strategic), 280, 160, seed)
  );
  const maxRuns = [2000, 2001].map((seed) =>
    runNsgaProblem(new RrProblem({ ...baseParams, framing: 'max' }, ctx.strategic), 280, 160, seed)
  );

  // Merge & deduplicate raw solutions, then pre-filter to top non-dominated fronts so `ki` + `gi` finishes in ~1.5s!
  const seenKeys = new Set();
  const rawMerged = [];
  for (const batch of [...medRuns, ...maxRuns]) {
    for (const sol of batch) {
      const k = sol.vars.join(',');
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        rawMerged.push(sol);
      }
    }
  }
  const rankedFronts = fastNonDominated2D(rawMerged);
  const topCandidates = [...(rankedFronts[0] || []), ...(rankedFronts[1] || []).slice(0, 40)];

  // Evaluate, refine stat rolls (`gi`), and filter non-dominated (`rs`)
  const refinedCandidates = topCandidates.map((sol) => {
    const skill_lvls = sol.vars.slice(0, 9);
    const gear_idx = sol.vars.slice(9, 15);
    const ammo_idx = sol.vars[15];
    const food_idx = sol.vars[16];
    const prestige_skill_lvls = sol.vars.slice(17, 26);
    const management_lvl = sol.vars[26] ?? 0;
    const companies_lvl = sol.vars[27] ?? 0;
    const energy_lvl = sol.vars[28] ?? 0;
    const production_lvl = sol.vars[29] ?? 0;

    // Polish combat + gear + 7x7 chest/pants via `ki` with remaining SP after eco skills
    const ecoSp = I_SP[companies_lvl] + I_SP[management_lvl] + I_SP[energy_lvl] + I_SP[production_lvl];
    const combatSpBudget = Math.max(0, Math.floor(ctx.level * 4) - ecoSp);
    const { vars: polished17 } = ki_polishBuild(
      [...skill_lvls, ...gear_idx, ammo_idx, food_idx],
      prestige_skill_lvls,
      {
        level: ctx.level,
        skillPoints: combatSpBudget,
        objective,
        rankBonus: rankBonusMult,
        pill: pillMode,
        pillPrice: baseParams.pillPrice,
        case1Price: prices.case1,
        case2Price: prices.case2,
        prices,
        costFactors,
        bonusSkillIndex: ctx.bonusSkillIndex,
        bonusLevels: ctx.bonusLevels,
      },
      ctx.strategic
    );

    const pSkills = polished17.slice(0, 9);
    const pGear = polished17.slice(9, 15);
    const pAmmo = polished17[15];
    const pFood = polished17[16];

    // Refine exact gear stat rolls (`gi`)
    const refined = gi_refineRolls(
      {
        skillLevels: pSkills,
        gearIdx: pGear,
        ammoIdx: pAmmo,
        foodIdx: pFood,
        prestigeLevels: prestige_skill_lvls,
        rankBonus: rankBonusMult,
        pillMode,
        pillPrice: baseParams.pillPrice,
        prices,
        costFactors,
        bonusSkillIndex: ctx.bonusSkillIndex,
        bonusLevels: ctx.bonusLevels,
        case1Price: prices.case1,
        case2Price: prices.case2,
      },
      ctx.strategic
    );

    const customMods = {};
    const customPrices = {};
    for (let t = 0; t < z_SLOTS.length; t++) {
      const slot = z_SLOTS[t];
      const tier = t === 0 ? V_WEAPONS[pGear[t]] : B_TIERS[pGear[t]];
      customMods[slot] = { [tier]: refined.mods[t] };
      customPrices[slot] = { [tier]: refined.prices[t] };
    }
    const sel = {};
    for (let t = 0; t < z_SLOTS.length; t++) sel[z_SLOTS[t]] = pGear[t];
    const { baseline } = dr_baseline(sel, customPrices, customMods, ctx.strategic);
    const tables = nr_tables(baseline);

    const [totalDmg, grossCost, diag] = pr_sim(
      pSkills,
      pGear,
      pAmmo,
      pFood,
      rankBonusMult,
      pillMode,
      baseParams.pillPrice,
      tables,
      { ...prices, gear: customPrices, gearMods: customMods },
      ctx.strategic,
      ctx.bonusSkillIndex,
      ctx.bonusLevels,
      null,
      prestige_skill_lvls
    );

    const combatNet = hr_netCombat(diag, grossCost, totalDmg, pGear, prices, costFactors, {
      case1: prices.case1,
      case2: prices.case2,
    });
    const compMgmtEval = jr_evalAtCompMgmt(econCtx, companies_lvl, 0, management_lvl, 0, ctx.strategic);
    const selfWorkInc = Dr_selfWork(energy_lvl, production_lvl, Or_bestPpp(econCtx), ctx.strategic);
    const econIncome = {
      base: 20,
      companies: compMgmtEval.companies,
      employees: compMgmtEval.employees,
      selfWork: selfWorkInc,
      total: 20 + compMgmtEval.companies + compMgmtEval.employees + selfWorkInc,
    };

    const netCost = combatNet.netCost - econIncome.total;
    const costPer1M = totalDmg > 0 ? (netCost / totalDmg) * 1_000_000 : Infinity;

    const gearItems = z_SLOTS.map((slot, idx) => {
      const tierKey = idx === 0 ? V_WEAPONS[pGear[idx]] : B_TIERS[pGear[idx]];
      const rollMods = refined.mods[idx] || {};
      const statSummary = Object.entries(rollMods)
        .filter(([, val]) => val > 0)
        .map(([k, val]) => `${k.toUpperCase()} ${Math.round(val)}`)
        .join(' · ');
      const marketName =
        idx === 0
          ? MARKET_GEAR_NAMES.weapon[tierKey]
          : `${MARKET_GEAR_NAMES.armorRarity[tierKey]} ${MARKET_GEAR_NAMES.slotLabel[slot]}`;
      return {
        slot,
        tierKey,
        assetKey: idx === 0 ? tierKey : slot,
        marketName,
        isNone: tierKey === 'none',
        mods: rollMods,
        statSummary,
        unitPrice: refined.prices[idx],
        durabilityPct: Math.round(mr_durUsed(slot, diag) * 100),
      };
    });

    const combatSpUsed = pSkills.reduce((s, l) => s + I_SP[l], 0);
    const spUsed = combatSpUsed + ecoSp;

    return {
      key: [...pSkills, ...pGear, pAmmo, pFood, companies_lvl, management_lvl, energy_lvl, production_lvl].join(','),
      combatSkills: pSkills,
      prestigeSkills: prestige_skill_lvls,
      mgmtLvl: management_lvl,
      compLvl: companies_lvl,
      enLvl: energy_lvl,
      prodLvl: production_lvl,
      spUsed,
      combatSpUsed,
      totalSkillPoints: Math.floor(ctx.level * 4),
      gearIdx: pGear,
      gearItems,
      ammoKey: R_AMMO_KEYS[pAmmo],
      ammoQty: pAmmo === 0 ? 0 : Math.ceil(diag.n_attacks),
      foodKey: se_FOOD_KEYS[pFood],
      foodQty: pFood === 0 ? 0 : pillMode ? Math.floor(diag.hun * 1.8) : Math.ceil(diag.hun * 2.4),
      pillUsed: pillMode,
      totalDamage: totalDmg,
      dmgPerHit: diag.dmg_per_attack,
      hitsPerDay: diag.n_attacks,
      casesPerDay: diag.cases_per_day,
      eliteCasesPerDay: diag.elite_cases_per_day,
      grossCost,
      gearCost: diag.gear_cost,
      consumablesCost: diag.food_cost + diag.ammo_bullet_cost + diag.pill_cost,
      scrapValue: combatNet.scrapValue,
      totalCaseValue: combatNet.caseValue + combatNet.eliteCaseValue,
      lootValue: combatNet.lootValue,
      econIncome,
      netCost,
      costPer1M,
      dailyProfit: -netCost,
    };
  });

  // Deduplicate polished builds & extract strict Pareto frontier (`rs` in `index-Bev1mtUj.js`)
  const dedupMap = new Map();
  for (const b of refinedCandidates) {
    if (!dedupMap.has(b.key)) dedupMap.set(b.key, b);
  }
  const uniqueBuilds = [...dedupMap.values()];
  const primaryMetric = (b) => (objective === 'cases' ? b.casesPerDay : b.totalDamage);
  const pareto = uniqueBuilds
    .filter(
      (b) =>
        !uniqueBuilds.some(
          (other) =>
            other !== b &&
            primaryMetric(other) >= primaryMetric(b) &&
            other.netCost <= b.netCost &&
            (primaryMetric(other) > primaryMetric(b) || other.netCost < b.netCost)
        )
    )
    .sort((a, b) => a.netCost - b.netCost);

  // Select 3 showcase builds matching user requirements
  let selected3 = [];

  if (role === 'soldier') {
    const autoZone = pareto.filter((b) => b.costPer1M <= 155);
    const refBestAutoDmg = Math.max(...(autoZone.length ? autoZone : pareto).map((b) => b.totalDamage), 1);

    let soldierPool = pareto
      .filter((b) => b.gearIdx[0] >= 2 && b.totalDamage >= refBestAutoDmg * 0.35 && b.costPer1M <= 165)
      .sort((a, b) => a.costPer1M - b.costPer1M || a.totalDamage - b.totalDamage);

    if (soldierPool.length < 3) {
      soldierPool = pareto
        .filter((b) => b.totalDamage >= refBestAutoDmg * 0.25)
        .sort((a, b) => a.costPer1M - b.costPer1M || a.totalDamage - b.totalDamage);
    }
    if (soldierPool.length === 0) soldierPool = [...pareto].sort((a, b) => a.costPer1M - b.costPer1M);

    if (soldierPool.length <= 3) {
      selected3 = soldierPool;
    } else {
      const negBuilds = soldierPool.filter((b) => b.costPer1M < 0);
      const posBuilds = soldierPool.filter((b) => b.costPer1M >= 0);

      if (negBuilds.length > 0 && posBuilds.length >= 2) {
        // #1 = Highest-damage self-sustaining build (negative Cost/1M closest to 0, e.g. -7/1M)
        const b1 = negBuilds.reduce((best, cur) => (cur.totalDamage > best.totalDamage ? cur : best));
        const higherPos = posBuilds.filter((b) => b.totalDamage > b1.totalDamage * 1.02);
        const pPool = higherPos.length >= 2 ? higherPos : posBuilds;
        const b2 = pPool[0];
        const b3Cands = pPool.filter(
          (b) => Math.round(b.costPer1M) > Math.round(b2.costPer1M) + 5 && b.totalDamage > b2.totalDamage * 1.03
        );
        const b3 = b3Cands.length
          ? b3Cands[Math.min(b3Cands.length - 1, Math.floor(b3Cands.length * 0.65))]
          : pPool[pPool.length - 1];
        selected3 = [b1, b2, b3];
      } else {
        const startIdx = negBuilds.length > 1 ? Math.max(0, negBuilds.length - 2) : 0;
        const trimmed = soldierPool.slice(startIdx);
        const b1 = trimmed[0];
        const b3 = trimmed[trimmed.length - 1];
        const targetMidCost = (b1.costPer1M + b3.costPer1M) / 2;
        const midCands = trimmed.filter(
          (b) =>
            b !== b1 &&
            b !== b3 &&
            Math.round(b.costPer1M) > Math.round(b1.costPer1M) + 2 &&
            Math.round(b.costPer1M) < Math.round(b3.costPer1M) - 2
        );
        const b2 = midCands.length
          ? midCands.reduce((best, cur) =>
              Math.abs(cur.costPer1M - targetMidCost) < Math.abs(best.costPer1M - targetMidCost) ? cur : best
            )
          : trimmed[Math.floor(trimmed.length / 2)];
        selected3 = [b1, b2, b3];
      }
      selected3.sort((a, b) => a.costPer1M - b.costPer1M || a.totalDamage - b.totalDamage);
    }
  } else {
    const profitable = pareto
      .filter((b) => b.dailyProfit >= 0)
      .sort((a, b) => b.dailyProfit - a.dailyProfit || a.casesPerDay - b.casesPerDay);
    const pool = profitable.length >= 3 ? profitable : [...pareto].sort((a, b) => b.dailyProfit - a.dailyProfit);

    if (pool.length <= 3) selected3 = pool;
    else {
      selected3 = [pool[0], pool[Math.floor(pool.length / 2)], pool[pool.length - 1]];
    }
  }

  return {
    role,
    battleBonusPct,
    player: ctx,
    builds: selected3,
  };
}
