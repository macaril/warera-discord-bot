import { Resvg } from '@resvg/resvg-js';
import {
  FALLBACK_VECTOR_PATHS,
  RARITY_COLORS,
  resolveAssetDataUri,
} from './assetLoader.js';
import { fmtNum, fmtInt } from './format.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtShortK(val) {
  const n = Number(val || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toFixed(1)}`;
}

const COMBAT_SKILL_SHORT = [
  { label: 'ATK', color: '#f87171' },
  { label: 'PRC', color: '#38bdf8' },
  { label: 'CRT%', color: '#fbbf24' },
  { label: 'CDMG', color: '#fb923c' },
  { label: 'ARM', color: '#94a3b8' },
  { label: 'DDG', color: '#34d399' },
  { label: 'HP', color: '#f43f5e' },
  { label: 'LOOT', color: '#c084fc' },
  { label: 'HUN', color: '#eab308' },
];

const ECO_SKILL_SHORT = [
  { key: 'mgmtLvl', label: 'MGMT', color: '#c084fc' },
  { key: 'compLvl', label: 'COMP', color: '#fcd34d' },
  { key: 'enLvl', label: 'NRGY', color: '#93c5fd' },
  { key: 'prodLvl', label: 'PROD', color: '#fdba74' },
];

function renderTileIconSvg(assetUri, fallbackKey, x, y, size, glowColor) {
  const pad = 10;
  const inner = size - pad * 2;
  if (assetUri) {
    return `<image href="${assetUri}" x="${x + pad}" y="${y + 5}" width="${inner}" height="${inner - 6}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const pathD = FALLBACK_VECTOR_PATHS[fallbackKey] || FALLBACK_VECTOR_PATHS.chest;
  const scale = (inner - 8) / 24;
  const tx = x + pad + 4;
  const ty = y + 6;
  return `
    <g transform="translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${scale.toFixed(3)})">
      <path d="${pathD}" fill="${glowColor}" fill-opacity="0.92"/>
    </g>
  `;
}

/**
 * Render 3 Optimal Builds (Soldier or Looter) into a single high-res PNG Dashboard.
 * Automatically uses custom images from `assets/` if available, or vector silhouettes over
 * the exact rarity background colors (Abu, Hijau, Biru, Ungu, Gold, Merah).
 */
export async function renderBuildSimulatorCard({
  role,
  battleBonusPct,
  player,
  builds = [],
}) {
  // Preload all needed asset data URIs in parallel
  const neededKeys = new Set([
    'helmet', 'gloves', 'chest', 'pants', 'boots',
    'knife', 'gun', 'rifle', 'sniper', 'tank', 'jet',
    'lightAmmo', 'ammo', 'heavyAmmo',
    'bread', 'steak', 'cookedFish', 'cocain',
  ]);
  const uriEntries = await Promise.all(
    [...neededKeys].map(async (k) => [k, await resolveAssetDataUri(k)])
  );
  const assetMap = new Map(uriEntries);

  const isSoldier = role === 'soldier';
  const cardCount = Math.max(1, builds.length);
  const width = 1060;
  const headerH = 116;
  const cardH = 236;
  const cardGap = 18;
  const height = headerH + cardCount * cardH + (cardCount - 1) * cardGap + 42;

  const soldierBadges = [
    { tag: 'BUILD #1 — OPTIMAL HEMAT', accent: '#10b981' },
    { tag: 'BUILD #2 — OPTIMAL SEIMBANG', accent: '#38bdf8' },
    { tag: 'BUILD #3 — HIGH / MAX DAMAGE', accent: '#f59e0b' },
  ];
  const looterBadges = [
    { tag: 'LOOTER #1 — MAX DAILY PROFIT', accent: '#10b981' },
    { tag: 'LOOTER #2 — BALANCED LOOTER', accent: '#c084fc' },
    { tag: 'LOOTER #3 — MAX CASES / DAY', accent: '#f59e0b' },
  ];

  let cardsSvg = '';

  builds.forEach((b, idx) => {
    const cy = headerH + idx * (cardH + cardGap);
    const cx = 28;
    const cw = width - 56;
    const badgeMeta = (isSoldier ? soldierBadges : looterBadges)[idx] || soldierBadges[0];

    // 1. LEFT PANEL: Damage / Profit + Cost/1M + Breakdown
    const effPer1M = Number.isFinite(b.costPer1M) ? Math.round(b.costPer1M) : 0;
    const effSign = effPer1M > 0 ? `${effPer1M}` : `${effPer1M}`;
    const effColor = effPer1M <= 0 ? '#34d399' : effPer1M <= 80 ? '#38bdf8' : '#fbbf24';

    const mainHeadline = isSoldier
      ? `${fmtShortK(b.totalDamage)} DMG`
      : `${b.dailyProfit >= 0 ? '+' : ''}${fmtShortK(b.dailyProfit)} G/day`;
    const subHeadline = isSoldier
      ? `Avg Daily Damage (${Math.round(b.hitsPerDay)} hits · ${fmtShortK(b.dmgPerHit)}/hit)`
      : `${fmtNum(b.casesPerDay, 1)} Cases/day (+${fmtNum(b.eliteCasesPerDay, 2)} Elite)`;

    const effPillText = isSoldier
      ? `${effPer1M} / 1M`
      : `${fmtShortK(b.totalDamage)} DMG/d`;

    const netCostLine =
      b.netCost <= 0
        ? `Net Profit: +${fmtShortK(Math.abs(b.netCost))} G/day`
        : `Net Daily Cost: ${fmtShortK(b.netCost)} G/day`;
    const netCostColor = b.netCost <= 0 ? '#4ade80' : '#f87171';

    const leftSvg = `
      <!-- Card Badge -->
      <rect x="${cx + 18}" y="${cy + 16}" width="232" height="24" rx="6" fill="${badgeMeta.accent}" fill-opacity="0.18" stroke="${badgeMeta.accent}" stroke-opacity="0.6" stroke-width="1"/>
      <text x="${cx + 30}" y="${cy + 32}" fill="${badgeMeta.accent}" font-size="11" font-weight="bold">${esc(badgeMeta.tag)}</text>

      <!-- Main Metric -->
      <text x="${cx + 18}" y="${cy + 74}" fill="#f8fafc" font-size="30" font-weight="bold">${esc(mainHeadline)}</text>
      <text x="${cx + 18}" y="${cy + 94}" fill="#94a3b8" font-size="12">${esc(subHeadline)}</text>

      <!-- Efficiency Pill (Cost / 1M) -->
      <rect x="${cx + 18}" y="${cy + 108}" width="136" height="30" rx="7" fill="#1e293b" stroke="${effColor}" stroke-width="1.4"/>
      <text x="${cx + 86}" y="${cy + 128}" fill="${effColor}" font-family="Consolas" font-size="15" font-weight="bold" text-anchor="middle">${esc(effPillText)}</text>

      ${
        b.pillUsed
          ? `<rect x="${cx + 162}" y="${cy + 108}" width="88" height="30" rx="7" fill="#442e66" stroke="#c084fc" stroke-width="1.2"/>
             <text x="${cx + 206}" y="${cy + 128}" fill="#e9d5ff" font-size="12" font-weight="bold" text-anchor="middle">PILL ON</text>`
          : `<rect x="${cx + 162}" y="${cy + 108}" width="88" height="30" rx="7" fill="#1e293b" stroke="#475569" stroke-width="1"/>
             <text x="${cx + 206}" y="${cy + 128}" fill="#94a3b8" font-size="12" font-weight="bold" text-anchor="middle">NO PILL</text>`
      }

      <!-- Daily Cost & Offsets -->
      <text x="${cx + 18}" y="${cy + 162}" fill="${netCostColor}" font-size="13" font-weight="bold">${esc(netCostLine)}</text>
      <text x="${cx + 18}" y="${cy + 182}" fill="#ef4444" font-size="11">- Gear ${esc(fmtShortK(b.gearCost))}G  ·  - Cons. ${esc(fmtShortK(b.consumablesCost))}G</text>
      <text x="${cx + 18}" y="${cy + 200}" fill="#10b981" font-size="11">+ Scraps/Case/1-Battle Loot ${esc(fmtShortK(b.scrapValue + b.totalCaseValue + b.lootValue))}G</text>
      <text x="${cx + 18}" y="${cy + 217}" fill="#38bdf8" font-size="11">+ Eco/Work/Base ${esc(fmtShortK(b.econIncome.total))}G</text>
    `;

    // 2. MIDDLE PANEL: 9 Combat Skills + 4 Eco Skills Grid
    const sx0 = cx + 286;
    const sy0 = cy + 44;
    const tileW = 54;
    const tileH = 48;
    const gapX = 7;
    const gapY = 8;

    let skillsSvg = `
      <text x="${sx0}" y="${cy + 30}" fill="#cbd5e1" font-size="13" font-weight="bold">SKILLS (${b.spUsed}/${b.totalSkillPoints} SP)</text>
    `;

    // Row 1 & Row 2: 9 Combat Skills (5 on row 1, 4 on row 2)
    const stratCombatKeys = { 1: 'precision', 6: 'health', 7: 'loot' };
    COMBAT_SKILL_SHORT.forEach((sk, sIdx) => {
      const col = sIdx % 5;
      const row = Math.floor(sIdx / 5);
      const tx = sx0 + col * (tileW + gapX);
      const ty = sy0 + row * (tileH + gapY);
      const lvl = b.combatSkills[sIdx] || 0;
      const prest = b.prestigeSkills?.[sIdx] || 0;
      const hasAlliance = stratCombatKeys[sIdx] && (player.strategic?.[stratCombatKeys[sIdx]] || 0) > 0;
      const active = lvl > 0 || prest > 0 || hasAlliance;

      skillsSvg += `
        <rect x="${tx}" y="${ty}" width="${tileW}" height="${tileH}" rx="7" fill="${active ? '#172033' : '#0f1420'}" stroke="${active ? sk.color : '#1e293b'}" stroke-opacity="${active ? '0.8' : '0.6'}" stroke-width="1.2"/>
        ${hasAlliance ? `<circle cx="${tx + tileW - 7}" cy="${ty + 7}" r="3" fill="#34d399"/>` : ''}
        <text x="${tx + tileW / 2}" y="${ty + 16}" fill="${active ? sk.color : '#64748b'}" font-size="10" font-weight="bold" text-anchor="middle">${sk.label}</text>
        <text x="${tx + tileW / 2}" y="${ty + 38}" fill="${active ? '#f8fafc' : '#475569'}" font-family="Consolas" font-size="18" font-weight="bold" text-anchor="middle">${lvl}${prest > 0 ? `+${prest}` : ''}</text>
      `;
    });

    // Row 3: 4 Eco Skills (MGMT, COMP, NRGY, PROD)
    const stratEcoKeys = { mgmtLvl: 'management', enLvl: 'energy', prodLvl: 'production' };
    ECO_SKILL_SHORT.forEach((ek, eIdx) => {
      const tx = sx0 + eIdx * (tileW + gapX);
      const ty = sy0 + 2 * (tileH + gapY) + 4;
      const lvl = b[ek.key] || 0;
      const hasAlliance = stratEcoKeys[ek.key] && (player.strategic?.[stratEcoKeys[ek.key]] || 0) > 0;
      const active = lvl > 0 || hasAlliance;

      skillsSvg += `
        <rect x="${tx}" y="${ty}" width="${tileW}" height="${tileH}" rx="7" fill="${active ? '#1c192b' : '#0f1420'}" stroke="${active ? ek.color : '#1e293b'}" stroke-opacity="${active ? '0.75' : '0.5'}" stroke-width="1.2"/>
        ${hasAlliance ? `<circle cx="${tx + tileW - 7}" cy="${ty + 7}" r="3" fill="#34d399"/>` : ''}
        <text x="${tx + tileW / 2}" y="${ty + 16}" fill="${active ? ek.color : '#64748b'}" font-size="10" font-weight="bold" text-anchor="middle">${ek.label}</text>
        <text x="${tx + tileW / 2}" y="${ty + 38}" fill="${active ? '#f8fafc' : '#475569'}" font-family="Consolas" font-size="17" font-weight="bold" text-anchor="middle">${lvl}</text>
      `;
    });

    // 3. RIGHT PANEL: 6 Gear Slots + Ammo + Food (2 rows x 4 square rarity-colored tiles!)
    const gx0 = cx + 616;
    const gy0 = cy + 44;
    const gSize = 82;
    const gGapX = 12;
    const gGapY = 12;

    let gearSvg = `
      <text x="${gx0}" y="${cy + 30}" fill="#cbd5e1" font-size="13" font-weight="bold">EQUIPMENT, WEAPON &amp; CONSUMABLES</text>
    `;

    const formatRollShort = (mods = {}) => {
      const vals = Object.values(mods).filter((v) => v > 0).map((v) => Math.round(v));
      return vals.length ? vals.join('/') : '';
    };

    const displayTiles = [
      // Row 1: Weapon, Helmet, Gloves, Chest
      ...b.gearItems.slice(0, 4).map((g) => ({
        kind: 'gear',
        slotTitle: g.slot === 'weapon' ? (g.isNone ? 'No Wpn' : g.marketName) : g.slot.charAt(0).toUpperCase() + g.slot.slice(1),
        rollTag: g.isNone ? '' : formatRollShort(g.mods),
        colorMeta: RARITY_COLORS[g.tierKey] || RARITY_COLORS.none,
        assetKey: g.isNone ? null : g.assetKey,
        fallbackKey: g.slot === 'weapon' ? (g.tierKey === 'none' ? 'knife' : g.tierKey) : g.slot,
        bottomBadge: g.isNone ? 'NONE' : `${g.durabilityPct}%`,
        isNone: g.isNone,
      })),
      // Row 2: Pants, Boots, Ammo, Food
      ...b.gearItems.slice(4, 6).map((g) => ({
        kind: 'gear',
        slotTitle: g.slot.charAt(0).toUpperCase() + g.slot.slice(1),
        rollTag: g.isNone ? '' : formatRollShort(g.mods),
        colorMeta: RARITY_COLORS[g.tierKey] || RARITY_COLORS.none,
        assetKey: g.isNone ? null : g.assetKey,
        fallbackKey: g.slot,
        bottomBadge: g.isNone ? 'NONE' : `${g.durabilityPct}%`,
        isNone: g.isNone,
      })),
      {
        kind: 'ammo',
        slotTitle: b.ammoKey === 'noAmmo' ? 'No Ammo' : b.ammoKey === 'lightAmmo' ? 'L.Ammo' : b.ammoKey === 'heavyAmmo' ? 'H.Ammo' : 'Ammo',
        colorMeta: b.ammoKey === 'noAmmo' ? RARITY_COLORS.none : RARITY_COLORS[b.ammoKey],
        assetKey: b.ammoKey === 'noAmmo' ? null : b.ammoKey,
        fallbackKey: b.ammoKey === 'noAmmo' ? 'ammo' : b.ammoKey,
        bottomBadge: b.ammoKey === 'noAmmo' ? '—' : `x${b.ammoQty >= 1000 ? fmtShortK(b.ammoQty) : fmtInt(b.ammoQty)}`,
        isNone: b.ammoKey === 'noAmmo',
      },
      {
        kind: 'food',
        slotTitle: b.foodKey === 'noFood' ? 'No Food' : b.foodKey === 'cookedFish' ? 'Fish' : b.foodKey.charAt(0).toUpperCase() + b.foodKey.slice(1),
        colorMeta: b.foodKey === 'noFood' ? RARITY_COLORS.none : RARITY_COLORS[b.foodKey],
        assetKey: b.foodKey === 'noFood' ? null : b.foodKey,
        fallbackKey: b.foodKey === 'noFood' ? 'bread' : b.foodKey,
        bottomBadge: b.foodKey === 'noFood' ? '—' : `x${b.foodQty >= 1000 ? fmtShortK(b.foodQty) : fmtInt(b.foodQty)}`,
        isNone: b.foodKey === 'noFood',
      },
    ];

    displayTiles.forEach((tile, tIdx) => {
      const col = tIdx % 4;
      const row = Math.floor(tIdx / 4);
      const tx = gx0 + col * (gSize + gGapX);
      const ty = gy0 + row * (gSize + gGapY);
      const c = tile.colorMeta || RARITY_COLORS.none;
      const uri = tile.assetKey ? assetMap.get(tile.assetKey) : null;

      gearSvg += `
        <rect x="${tx}" y="${ty}" width="${gSize}" height="${gSize}" rx="10" fill="${c.bg}" stroke="${c.border}" stroke-width="${tile.isNone ? '1' : '2'}"/>
        ${
          tile.isNone
            ? `<text x="${tx + gSize / 2}" y="${ty + 45}" fill="#64748b" font-size="12" font-weight="bold" text-anchor="middle">Empty</text>`
            : renderTileIconSvg(uri, tile.fallbackKey, tx, ty, gSize - 10, c.glow)
        }
        ${
          tile.rollTag
            ? `<rect x="${tx + 4}" y="${ty + 4}" width="${Math.max(24, tile.rollTag.length * 6.5 + 8).toFixed(0)}" height="16" rx="4" fill="#090d16" fill-opacity="0.76"/>
               <text x="${tx + 8}" y="${ty + 15}" fill="#f8fafc" font-family="Consolas" font-size="10" font-weight="bold">+${esc(tile.rollTag)}</text>`
            : ''
        }
        <!-- Bottom label strip inside tile -->
        <rect x="${tx + 2}" y="${ty + gSize - 24}" width="${gSize - 4}" height="22" rx="6" fill="#090d16" fill-opacity="0.82"/>
        <text x="${tx + 7}" y="${ty + gSize - 9}" fill="#e2e8f0" font-size="10" font-weight="bold">${esc(tile.slotTitle.slice(0, 8))}</text>
        <text x="${tx + gSize - 7}" y="${ty + gSize - 9}" fill="${c.glow}" font-family="Consolas" font-size="10" font-weight="bold" text-anchor="end">${esc(tile.bottomBadge)}</text>
      `;
    });

    cardsSvg += `
      <rect x="${cx}" y="${cy}" width="${cw}" height="${cardH}" rx="14" fill="#111827" stroke="#1f2937" stroke-width="1.5"/>
      <line x1="${cx + 270}" y1="${cy + 16}" x2="${cx + 270}" y2="${cy + cardH - 16}" stroke="#1f2937" stroke-width="1.2"/>
      <line x1="${cx + 598}" y1="${cy + 16}" x2="${cx + 598}" y2="${cy + cardH - 16}" stroke="#1f2937" stroke-width="1.2"/>
      ${leftSvg}
      ${skillsSvg}
      ${gearSvg}
    `;
  });

  const modeTitle = isSoldier ? 'SOLDIER MODE (Damage & Cost/1M)' : 'LOOTER MODE (Case Farming & Profit)';
  const modeColor = isSoldier ? '#f87171' : '#c084fc';

  const allianceLine =
    player.allianceBuffParts?.length > 0
      ? `Alliance Buffs: ${player.allianceBuffParts.join(' · ')}   |   Battle Loot: Single-Battle`
      : `Alliance Buffs: None   |   Battle Loot: Single-Battle`;

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" rx="18" fill="#090d16"/>
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="17" fill="none" stroke="#1e293b" stroke-width="2"/>

    <!-- Top Header -->
    <text x="32" y="42" fill="#f8fafc" font-size="25" font-weight="bold">WarEra Build Simulator — ${esc(player.user.username)} (Lv.${player.level})</text>
    <text x="32" y="68" fill="#94a3b8" font-size="13">Budget: ${player.level * 4} SP${player.prestigePoints > 0 ? ` + ${player.prestigePoints} Prestige` : ''}   |   Rank Bonus: +${fmtNum(player.rankBonusPct, 1)}%   |   Battle Bonus: +${battleBonusPct}%   |   Companies: ${player.ownedCompanies.length}</text>
    <text x="32" y="90" fill="#34d399" font-size="12" font-weight="bold">${esc(allianceLine)}</text>

    <rect x="${width - 318}" y="24" width="286" height="36" rx="8" fill="#172033" stroke="${modeColor}" stroke-width="1.5"/>
    <text x="${width - 175}" y="47" fill="${modeColor}" font-size="13" font-weight="bold" text-anchor="middle">${esc(modeTitle)}</text>

    ${cardsSvg}

    <text x="32" y="${height - 14}" fill="#64748b" font-size="12">Warna Rarity: Abu (Common/Knife) · Hijau (Uncommon/Pistol) · Biru (Rare/Rifle) · Ungu (Epic/Sniper) · Gold (Legendary/Tank) · Merah (Mythic/Jet)</text>
    <text x="${width - 32}" y="${height - 14}" fill="#64748b" font-size="12" text-anchor="end">WarEra Build Optimizer</text>
  </svg>`;

  const defaultSans = process.platform === 'win32' ? 'Segoe UI' : 'Liberation Sans';
  const defaultMono = process.platform === 'win32' ? 'Consolas' : 'DejaVu Sans Mono';

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: defaultSans,
      monospaceFamily: defaultMono,
    },
  });
  return resvg.render().asPng();
}
