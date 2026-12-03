/**
 * Formatting helpers for numbers, currencies, percentages, relative timestamps,
 * progress bars, item names, and country flags.
 */

export function fmtNum(n, decimals = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const val = Number(n);
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function fmtInt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  return Math.round(Number(n)).toLocaleString('en-US');
}

export function fmtCompact(n, decimals = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const val = Number(n);
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(decimals)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(decimals)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(decimals)}K`;
  return `${sign}${fmtNum(abs, decimals)}`;
}

export function fmtMoney(n, decimals = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const val = Number(n);
  const sign = val < 0 ? '-' : '';
  return `${sign}$${fmtNum(Math.abs(val), decimals)}`;
}

export function fmtSigned(n, decimals = 2, prefix = '') {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const val = Number(n);
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}${prefix}${fmtNum(Math.abs(val), decimals)}`;
}

export function fmtSignedCompact(n, decimals = 2, prefix = '') {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const val = Number(n);
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}${prefix}${fmtCompact(Math.abs(val), decimals)}`;
}

export function fmtPct(n, decimals = 2, signed = true) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '-';
  const val = Number(n);
  const sign = signed ? (val > 0 ? '+' : val < 0 ? '-' : '') : val < 0 ? '-' : '';
  return `${sign}${Math.abs(val).toFixed(decimals)}%`;
}

export function discordRelTime(isoOrDate) {
  if (!isoOrDate) return 'Unknown';
  const ms = new Date(isoOrDate).getTime();
  if (Number.isNaN(ms)) return 'Unknown';
  const sec = Math.floor(ms / 1000);
  return `<t:${sec}:R>`;
}

export function plainAgo(isoOrDate, nowMs = Date.now()) {
  if (!isoOrDate) return 'N/A';
  const ms = new Date(isoOrDate).getTime();
  if (Number.isNaN(ms)) return 'N/A';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    return m > 0 ? `${h}h ${m}m ago` : `${h}h ago`;
  }
  const d = Math.floor(diffSec / 86400);
  const h = Math.floor((diffSec % 86400) / 3600);
  return h > 0 ? `${d}d ${h}h ago` : `${d}d ago`;
}

export function progressBar(current, max, width = 10, filled = '▰', empty = '▱') {
  const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
  const fillCount = Math.round(ratio * width);
  return filled.repeat(fillCount) + empty.repeat(width - fillCount);
}

export function countryFlag(code2) {
  if (!code2 || typeof code2 !== 'string' || code2.length !== 2) return '🏳️';
  const upper = code2.toUpperCase();
  const c1 = upper.charCodeAt(0);
  const c2 = upper.charCodeAt(1);
  if (c1 < 65 || c1 > 90 || c2 < 65 || c2 > 90) return '🏳️';
  return String.fromCodePoint(0x1f1e6 + (c1 - 65), 0x1f1e6 + (c2 - 65));
}

export const ITEM_EMOJIS = {
  limestone: '🪨',
  grain: '🌾',
  livestock: '🐄',
  fish: '🐟',
  iron: '⛏️',
  coca: '🌿',
  lead: '🔩',
  petroleum: '🛢️',
  wood: '🪵',
  concrete: '🧱',
  steel: '⚙️',
  bread: '🍞',
  steak: '🥩',
  cookedFish: '🍣',
  lightAmmo: '🔸',
  ammo: '🔹',
  heavyAmmo: '🚀',
  cocain: '💊',
  oil: '⛽',
  paper: '📄',
  scraps: '♻️',
  knife: '🔪',
  gun: '🔫',
  rifle: '🎯',
  sniper: '🔭',
  tank: '🛡️',
  jet: '✈️',
  case1: '📦',
  case2: '🎁',
};

export function fmtItem(code) {
  if (!code) return 'Unknown';
  const emoji = ITEM_EMOJIS[code] || '📦';
  return `${emoji} \`${code}\``;
}

export function padRight(str, len) {
  const s = String(str ?? '');
  return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
}

export function padLeft(str, len) {
  const s = String(str ?? '');
  return s.length >= len ? s.slice(0, len) : ' '.repeat(len - s.length) + s;
}

export function parseRangeMs(rangeStr = '1d') {
  const m = String(rangeStr).trim().toLowerCase().match(/^(\d+)\s*([hdw])$/);
  if (!m) return { ms: 86_400_000, label: '1d', unit: 'd', amount: 1 };
  const amount = Math.max(1, parseInt(m[1], 10));
  const unit = m[2];
  if (unit === 'h') {
    const clamped = Math.min(744, amount);
    return { ms: clamped * 3_600_000, label: `${clamped}h`, unit: 'h', amount: clamped };
  }
  if (unit === 'w') {
    const clamped = Math.min(4, amount);
    return { ms: clamped * 7 * 86_400_000, label: `${clamped}w`, unit: 'w', amount: clamped };
  }
  const clamped = Math.min(31, amount);
  return { ms: clamped * 86_400_000, label: `${clamped}d`, unit: 'd', amount: clamped };
}
