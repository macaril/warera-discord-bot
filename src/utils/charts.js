import { Resvg } from '@resvg/resvg-js';
import { fmtMoney, fmtNum, fmtInt, fmtCompact, fmtPct } from './format.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const DEFAULT_SANS_FONT = process.platform === 'win32' ? 'Segoe UI' : 'Liberation Sans';
const DEFAULT_MONO_FONT = process.platform === 'win32' ? 'Consolas' : 'DejaVu Sans Mono';

function svgToPng(svg) {
  const normalizedSvg =
    process.platform === 'win32'
      ? svg
      : svg.replace(/font-family="Consolas"/g, 'font-family="DejaVu Sans Mono, Liberation Mono, monospace"');
  const resvg = new Resvg(normalizedSvg, {
    fitTo: { mode: 'original' },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: DEFAULT_SANS_FONT,
      monospaceFamily: DEFAULT_MONO_FONT,
    },
  });
  return resvg.render().asPng();
}

/**
 * 1. Price History & Volume PNG Chart (`history` / `lhistory`)
 */
export function renderPriceHistoryChart({
  itemCode,
  days,
  series = [],
  spotPrice = 0,
  bestSellHourText = 'N/A',
}) {
  const width = 920;
  const height = 540;
  const pts = series.length ? series : [{ valueAt: 'Today', avgValue: spotPrice, totalQuantity: 0 }];

  const prices = pts.map((p) => Number(p.avgValue || 0));
  const vols = pts.map((p) => Number(p.totalQuantity || 0));
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const padP = (maxP - minP) * 0.12 || maxP * 0.05 || 1;
  const lowYVal = Math.max(0, minP - padP);
  const highYVal = maxP + padP;
  const maxVol = Math.max(...vols, 1);

  const firstP = prices[0] || spotPrice;
  const lastP = spotPrice || prices[prices.length - 1] || 0;
  const diff = lastP - firstP;
  const diffPct = firstP > 0 ? (diff / firstP) * 100 : 0;
  const isUp = diff >= 0;
  const accent = isUp ? '#10b981' : '#ef4444';
  const totalVol = vols.reduce((a, b) => a + b, 0);

  const cLeft = 82;
  const cRight = width - 40;
  const cW = cRight - cLeft;
  const pTop = 120;
  const pBot = 340;
  const pH = pBot - pTop;

  const vTop = 375;
  const vBot = 465;
  const vH = vBot - vTop;

  const xAt = (i) => (pts.length === 1 ? cLeft + cW / 2 : cLeft + (i / (pts.length - 1)) * cW);
  const yAt = (v) => pBot - ((v - lowYVal) / (highYVal - lowYVal || 1)) * pH;

  const polyPoints = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.avgValue).toFixed(1)}`).join(' ');
  const areaPath =
    pts.length > 1
      ? `M ${xAt(0).toFixed(1)} ${pBot} ` +
        pts.map((p, i) => `L ${xAt(i).toFixed(1)} ${yAt(p.avgValue).toFixed(1)}`).join(' ') +
        ` L ${xAt(pts.length - 1).toFixed(1)} ${pBot} Z`
      : '';

  let gridSvg = '';
  for (let g = 0; g <= 4; g++) {
    const val = lowYVal + ((4 - g) / 4) * (highYVal - lowYVal);
    const y = pTop + (g / 4) * pH;
    gridSvg += `
      <line x1="${cLeft}" y1="${y.toFixed(1)}" x2="${cRight}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-width="1" stroke-dasharray="4,4"/>
      <text x="${cLeft - 10}" y="${(y + 4).toFixed(1)}" fill="#94a3b8" font-size="12" text-anchor="end">$${esc(fmtNum(val, val < 1 ? 4 : 2))}</text>
    `;
  }

  const barW = Math.max(6, Math.min(28, (cW / Math.max(pts.length, 1)) * 0.65));
  let volSvg = '';
  const stepLabel = Math.max(1, Math.ceil(pts.length / 7));
  pts.forEach((p, i) => {
    const x = xAt(i);
    const bh = Math.max(2, (Number(p.totalQuantity || 0) / maxVol) * vH);
    const by = vBot - bh;
    volSvg += `<rect x="${(x - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="#3b82f6" fill-opacity="0.55"/>`;
    if (i % stepLabel === 0 || i === pts.length - 1) {
      const label = String(p.valueAt || '').slice(5);
      volSvg += `<text x="${x.toFixed(1)}" y="${vBot + 20}" fill="#94a3b8" font-size="11" text-anchor="middle">${esc(label)}</text>`;
    }
  });

  let dotsSvg = '';
  pts.forEach((p, i) => {
    const x = xAt(i);
    const y = yAt(p.avgValue);
    if (pts.length <= 15 || i === 0 || i === pts.length - 1 || p.avgValue === maxP || p.avgValue === minP) {
      dotsSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${accent}" stroke="#0f172a" stroke-width="2"/>`;
    }
  });

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="priceGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.36"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.01"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" rx="16" fill="#0f172a"/>
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="15" fill="none" stroke="#1e293b" stroke-width="2"/>

    <text x="36" y="44" fill="#f8fafc" font-size="24" font-weight="bold">${esc(itemCode.toUpperCase())} — Price History (${days}d)</text>
    <text x="36" y="72" fill="#94a3b8" font-size="14">High: $${esc(fmtNum(maxP, 3))}   |   Low: $${esc(fmtNum(minP, 3))}   |   Vol (${days}d): ${esc(fmtCompact(totalVol))} units</text>

    <text x="${width - 36}" y="44" fill="#f8fafc" font-size="24" font-weight="bold" text-anchor="end">$${esc(fmtNum(lastP, lastP < 1 ? 4 : 3))}</text>
    <text x="${width - 36}" y="70" fill="${accent}" font-size="15" font-weight="bold" text-anchor="end">${isUp ? '+' : ''}${esc(fmtNum(diff, 3))} (${esc(fmtPct(diffPct))})</text>

    ${gridSvg}
    ${areaPath ? `<path d="${areaPath}" fill="url(#priceGrad)"/>` : ''}
    ${pts.length > 1 ? `<polyline fill="none" stroke="${accent}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${polyPoints}"/>` : ''}
    ${dotsSvg}

    <text x="${cLeft}" y="${vTop - 8}" fill="#64748b" font-size="11" font-weight="bold">DAILY VOLUME</text>
    <line x1="${cLeft}" y1="${vBot}" x2="${cRight}" y2="${vBot}" stroke="#1e293b" stroke-width="1"/>
    ${volSvg}

    <rect x="36" y="495" width="${width - 72}" height="30" rx="8" fill="#1e293b"/>
    <text x="52" y="515" fill="#cbd5e1" font-size="13">Best Time to Sell: <tspan fill="#38bdf8" font-weight="bold">${esc(bestSellHourText)}</tspan></text>
    <text x="${width - 52}" y="515" fill="#64748b" font-size="12" text-anchor="end">WarEra Market Intelligence</text>
  </svg>`;

  return svgToPng(svg);
}

/**
 * 2. Country Donation Ranking & Daily Breakdown Image (`donation` / `ldonation`)
 */
export function renderDonationImage({
  countryName,
  countryCode,
  weeksLabel,
  totalDonated,
  donorCount,
  topDonors = [],
  dailySeries = [],
}) {
  const width = 940;
  const height = 560;
  const maxDonorAmt = Math.max(...topDonors.map((d) => d.amount), 1);
  const maxDailyAmt = Math.max(...dailySeries.map((d) => d.amount), 1);

  let donorsSvg = '';
  topDonors.slice(0, 10).forEach((d, idx) => {
    const y = 138 + idx * 38;
    const rankColors = ['#f59e0b', '#94a3b8', '#d97706'];
    const badgeColor = idx < 3 ? rankColors[idx] : '#334155';
    const barMaxW = 190;
    const bw = Math.max(4, (d.amount / maxDonorAmt) * barMaxW);

    donorsSvg += `
      <rect x="34" y="${y - 20}" width="440" height="32" rx="6" fill="${idx % 2 === 0 ? '#1e293b' : '#172033'}"/>
      <rect x="42" y="${y - 14}" width="26" height="20" rx="4" fill="${badgeColor}"/>
      <text x="55" y="${y}" fill="#0f172a" font-size="12" font-weight="bold" text-anchor="middle">#${idx + 1}</text>
      <text x="78" y="${y}" fill="#f1f5f9" font-size="13" font-weight="bold">${esc(d.username.slice(0, 18))}</text>
      <rect x="215" y="${y - 9}" width="${bw.toFixed(1)}" height="10" rx="5" fill="#38bdf8" fill-opacity="0.75"/>
      <text x="464" y="${y}" fill="#10b981" font-size="13" font-weight="bold" text-anchor="end">${esc(fmtMoney(d.amount, 2))}</text>
    `;
  });

  if (!topDonors.length) {
    donorsSvg = `<text x="254" y="300" fill="#64748b" font-size="15" text-anchor="middle">Belum ada donasi uang pada periode ini</text>`;
  }

  const cLeft = 515;
  const cRight = 904;
  const cW = cRight - cLeft;
  const cTop = 150;
  const cBot = 470;
  const cH = cBot - cTop;

  let dailySvg = '';
  const days = dailySeries.length ? dailySeries : [{ day: 'N/A', amount: 0 }];
  const bw = Math.max(8, Math.min(34, (cW / days.length) * 0.68));
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));

  days.forEach((d, i) => {
    const x = cLeft + ((i + 0.5) / days.length) * cW;
    const h = Math.max(3, (d.amount / maxDailyAmt) * cH);
    const y = cBot - h;
    dailySvg += `<rect x="${(x - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="#10b981"/>`;
    if (d.amount > 0 && days.length <= 10) {
      dailySvg += `<text x="${x.toFixed(1)}" y="${(y - 6).toFixed(1)}" fill="#cbd5e1" font-size="10" text-anchor="middle">$${esc(fmtCompact(d.amount, 1))}</text>`;
    }
    if (i % labelEvery === 0 || i === days.length - 1) {
      dailySvg += `<text x="${x.toFixed(1)}" y="${cBot + 18}" fill="#94a3b8" font-size="11" text-anchor="middle">${esc(String(d.day).slice(5))}</text>`;
    }
  });

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" rx="16" fill="#0f172a"/>
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="15" fill="none" stroke="#1e293b" stroke-width="2"/>

    <text x="36" y="44" fill="#f8fafc" font-size="24" font-weight="bold">${esc(countryName)} (${esc(String(countryCode || '').toUpperCase())}) — Treasury Donations</text>
    <text x="36" y="70" fill="#94a3b8" font-size="14">Periode: ${esc(weeksLabel)}   |   Unique Donors: ${donorCount}</text>

    <text x="${width - 36}" y="44" fill="#10b981" font-size="24" font-weight="bold" text-anchor="end">${esc(fmtMoney(totalDonated, 2))}</text>
    <text x="${width - 36}" y="68" fill="#64748b" font-size="13" text-anchor="end">Total Donated</text>

    <text x="36" y="106" fill="#38bdf8" font-size="14" font-weight="bold">TOP 10 DONORS</text>
    <text x="515" y="106" fill="#38bdf8" font-size="14" font-weight="bold">DAILY BREAKDOWN</text>

    ${donorsSvg}

    <rect x="502" y="118" width="412" height="384" rx="10" fill="#162032"/>
    <line x1="${cLeft}" y1="${cBot}" x2="${cRight}" y2="${cBot}" stroke="#334155" stroke-width="1"/>
    ${dailySvg}

    <text x="${width - 36}" y="535" fill="#64748b" font-size="12" text-anchor="end">WarEra Economy Intelligence</text>
  </svg>`;

  return svgToPng(svg);
}

/**
 * 3. Employee Move / Swap Suggestions Image (`moves` / `lmoves`)
 */
export function renderEmployeeMovesImage({
  username,
  currentDailyNet,
  projectedDailyNet,
  suggestions = [],
  companies = [],
}) {
  const shownSuggestions = suggestions.slice(0, 20);
  const shownCompanies = companies.slice(0, 20);
  const width = 940;
  const height =
    shownSuggestions.length > 0
      ? Math.max(320, 185 + shownSuggestions.length * 56)
      : Math.max(360, 255 + shownCompanies.length * 48);
  const gain = projectedDailyNet - currentDailyNet;

  let bodySvg = '';
  if (shownSuggestions.length > 0) {
    bodySvg += `<text x="36" y="122" fill="#38bdf8" font-size="14" font-weight="bold">RECOMMENDED MOVES / SWAPS (${suggestions.length})</text>`;
    shownSuggestions.forEach((s, i) => {
      const y = 142 + i * 56;
      bodySvg += `
        <rect x="36" y="${y}" width="${width - 72}" height="46" rx="8" fill="#1e293b"/>
        <rect x="48" y="${y + 11}" width="64" height="24" rx="5" fill="${s.kind === 'SWAP' ? '#8b5cf6' : '#0ea5e9'}"/>
        <text x="80" y="${y + 27}" fill="#f8fafc" font-size="12" font-weight="bold" text-anchor="middle">${esc(s.kind)}</text>
        <text x="126" y="${y + 21}" fill="#f1f5f9" font-size="14" font-weight="bold">${esc(s.title)}</text>
        <text x="126" y="${y + 38}" fill="#94a3b8" font-size="12">${esc(s.reason)}</text>
        <text x="${width - 52}" y="${y + 28}" fill="#10b981" font-size="15" font-weight="bold" text-anchor="end">+${esc(fmtMoney(s.dailyGain, 2))}/day</text>
      `;
    });
  } else {
    bodySvg += `
      <rect x="36" y="120" width="${width - 72}" height="52" rx="8" fill="#064e3b" fill-opacity="0.45" stroke="#10b981" stroke-width="1"/>
      <text x="56" y="151" fill="#34d399" font-size="15" font-weight="bold">Susunan karyawan sudah optimal! Tidak ada swap/move yang meningkatkan profit harian.</text>
      <text x="36" y="202" fill="#38bdf8" font-size="14" font-weight="bold">RINGKASAN SELURUH PERUSAHAAN (${companies.length})</text>
    `;
    shownCompanies.forEach((c, i) => {
      const y = 216 + i * 48;
      bodySvg += `
        <rect x="36" y="${y}" width="${width - 72}" height="40" rx="7" fill="#1e293b"/>
        <text x="52" y="${y + 25}" fill="#f8fafc" font-size="14" font-weight="bold">${esc(c.name)} (${esc(c.itemCode)})</text>
        <text x="410" y="${y + 25}" fill="#94a3b8" font-size="13">AE Lv.${c.aeLevel} | Workers: ${c.workerCount}/${c.cap} | Prod: ${esc(fmtNum(c.hourlyProd, 1))} PP/h</text>
        <text x="${width - 52}" y="${y + 25}" fill="#10b981" font-size="14" font-weight="bold" text-anchor="end">${esc(fmtMoney(c.dailyNet, 2))}/day</text>
      `;
    });
  }

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" rx="16" fill="#0f172a"/>
    <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="15" fill="none" stroke="#1e293b" stroke-width="2"/>

    <text x="36" y="44" fill="#f8fafc" font-size="24" font-weight="bold">Employee Move &amp; Swap Optimizer — ${esc(username)}</text>
    <text x="36" y="72" fill="#94a3b8" font-size="14">Current Employee Net: ${esc(fmtMoney(currentDailyNet, 2))}/day   ->   Optimized: ${esc(fmtMoney(projectedDailyNet, 2))}/day</text>

    <text x="${width - 36}" y="46" fill="${gain > 0 ? '#10b981' : '#38bdf8'}" font-size="22" font-weight="bold" text-anchor="end">+${esc(fmtMoney(Math.max(0, gain), 2))}/day</text>
    <text x="${width - 36}" y="70" fill="#64748b" font-size="13" text-anchor="end">Potential Gain</text>

    ${bodySvg}

    <text x="${width - 36}" y="${height - 18}" fill="#64748b" font-size="12" text-anchor="end">WarEra Workforce Intelligence</text>
  </svg>`;

  return svgToPng(svg);
}

/**
 * 4. Dual-Page Order Book Depth Table PNG Generator (`orderbook` / `lob`)
 * Matches the reference aesthetic:
 * Columns: Depth | Size | Price (with volume bar) | Ord  ||  Ord | Price (with volume bar) | Size | Depth
 * Footer: Giant green Last Market Price!
 */
export function renderOrderBookPages({
  itemTitle,
  bidLevels = [],
  askLevels = [],
  lastPrice = 0,
  rowsPerPage = 30,
}) {
  const maxLevels = Math.max(bidLevels.length, askLevels.length, 1);
  const totalPages = Math.min(2, Math.max(1, Math.ceil(maxLevels / rowsPerPage)));
  const maxLevelSize = Math.max(
    ...bidLevels.map((l) => l.size),
    ...askLevels.map((l) => l.size),
    1
  );

  const buffers = [];

  for (let p = 0; p < totalPages; p++) {
    const start = p * rowsPerPage;
    const end = start + rowsPerPage;
    const pageBids = bidLevels.slice(start, end);
    const pageAsks = askLevels.slice(start, end);
    const rowCount = Math.max(pageBids.length, pageAsks.length, 1);

    const width = 900;
    const rowH = 28;
    const tableTop = 100;
    const tableHeight = 50 + rowCount * rowH + 12;
    const height = tableTop + tableHeight + 105;

    const tblX = 56;
    const tblW = width - tblX * 2;
    const midX = width / 2;

    let rowsSvg = '';
    for (let r = 0; r < rowCount; r++) {
      const y = tableTop + 52 + r * rowH;
      const bid = pageBids[r];
      const ask = pageAsks[r];

      if (r % 2 === 0) {
        rowsSvg += `<rect x="${tblX + 4}" y="${y - 18}" width="${tblW - 8}" height="${rowH - 2}" rx="4" fill="#13151f"/>`;
      }

      if (bid) {
        const barW = Math.max(8, Math.min(115, (bid.size / maxLevelSize) * 115));
        const priceRightX = midX - 42;
        rowsSvg += `
          <rect x="${(priceRightX - barW + 4).toFixed(1)}" y="${y - 16}" width="${barW.toFixed(1)}" height="${rowH - 6}" rx="3" fill="#10b981" fill-opacity="0.28"/>
          <text x="${tblX + 18}" y="${y}" fill="#e2e8f0" font-family="Consolas" font-size="13">${esc(fmtInt(bid.depth))}</text>
          <text x="${tblX + 145}" y="${y}" fill="#e2e8f0" font-family="Consolas" font-size="13">${esc(fmtInt(bid.size))}</text>
          <text x="${priceRightX}" y="${y}" fill="#4ade80" font-family="Consolas" font-size="13" font-weight="bold" text-anchor="end">${esc(bid.price.toFixed(4))}</text>
          <text x="${midX - 16}" y="${y}" fill="#cbd5e1" font-family="Consolas" font-size="13" text-anchor="middle">${bid.count}</text>
        `;
      }

      if (ask) {
        const barW = Math.max(8, Math.min(115, (ask.size / maxLevelSize) * 115));
        const priceLeftX = midX + 42;
        rowsSvg += `
          <rect x="${(priceLeftX - 4).toFixed(1)}" y="${y - 16}" width="${barW.toFixed(1)}" height="${rowH - 6}" rx="3" fill="#ef4444" fill-opacity="0.28"/>
          <text x="${midX + 16}" y="${y}" fill="#cbd5e1" font-family="Consolas" font-size="13" text-anchor="middle">${ask.count}</text>
          <text x="${priceLeftX}" y="${y}" fill="#f87171" font-family="Consolas" font-size="13" font-weight="bold">${esc(ask.price.toFixed(4))}</text>
          <text x="${midX + 190}" y="${y}" fill="#e2e8f0" font-family="Consolas" font-size="13">${esc(fmtInt(ask.size))}</text>
          <text x="${tblX + tblW - 18}" y="${y}" fill="#e2e8f0" font-family="Consolas" font-size="13" text-anchor="end">${esc(fmtInt(ask.depth))}</text>
        `;
      }
    }

    const pageTag = totalPages > 1 ? ` (${p + 1}/${totalPages})` : '';
    const footerY = tableTop + tableHeight + 52;

    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" rx="18" fill="#090a0f"/>
      <rect x="8" y="8" width="${width - 16}" height="${height - 16}" rx="14" fill="none" stroke="#1e1b2e" stroke-width="1.5"/>

      <!-- Decorative Header -->
      <line x1="120" y1="54" x2="250" y2="54" stroke="#f472b6" stroke-width="2" stroke-opacity="0.65"/>
      <circle cx="262" cy="54" r="4" fill="#f472b6"/>
      <circle cx="275" cy="54" r="3" fill="#4ade80"/>
      <text x="${midX}" y="61" fill="#fce7f3" font-size="22" font-weight="bold" text-anchor="middle">Order Book — ${esc(itemTitle)}${esc(pageTag)}</text>
      <circle cx="${width - 275}" cy="54" r="3" fill="#4ade80"/>
      <circle cx="${width - 262}" cy="54" r="4" fill="#f472b6"/>
      <line x1="${width - 250}" y1="54" x2="${width - 120}" y2="54" stroke="#f472b6" stroke-width="2" stroke-opacity="0.65"/>

      <!-- Outer Table Frame -->
      <rect x="${tblX}" y="${tableTop}" width="${tblW}" height="${tableHeight}" rx="12" fill="#0d0f17" stroke="#f472b6" stroke-opacity="0.45" stroke-width="1.5"/>

      <!-- Column Headers -->
      <text x="${tblX + 18}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold">Depth</text>
      <text x="${tblX + 145}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold">Size</text>
      <text x="${midX - 42}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold" text-anchor="end">Price</text>
      <text x="${midX - 16}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold" text-anchor="middle">Ord</text>

      <text x="${midX + 16}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold" text-anchor="middle">Ord</text>
      <text x="${midX + 42}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold">Price</text>
      <text x="${midX + 190}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold">Size</text>
      <text x="${tblX + tblW - 18}" y="${tableTop + 23}" fill="#94a3b8" font-size="12" font-weight="bold" text-anchor="end">Depth</text>

      <line x1="${tblX}" y1="${tableTop + 32}" x2="${tblX + tblW}" y2="${tableTop + 32}" stroke="#334155" stroke-width="1"/>
      <line x1="${midX}" y1="${tableTop}" x2="${midX}" y2="${tableTop + tableHeight}" stroke="#f472b6" stroke-opacity="0.35" stroke-width="1.2"/>

      ${rowsSvg}

      <!-- Bottom Divider & Last Market Price -->
      <line x1="140" y1="${tableTop + tableHeight + 16}" x2="${midX - 24}" y2="${tableTop + tableHeight + 16}" stroke="#f472b6" stroke-opacity="0.45" stroke-width="1.5"/>
      <circle cx="${midX}" cy="${tableTop + tableHeight + 16}" r="4" fill="#f472b6"/>
      <line x1="${midX + 24}" y1="${tableTop + tableHeight + 16}" x2="${width - 140}" y2="${tableTop + tableHeight + 16}" stroke="#f472b6" stroke-opacity="0.45" stroke-width="1.5"/>

      <text x="${midX}" y="${footerY}" fill="#4ade80" font-family="Consolas" font-size="28" font-weight="bold" text-anchor="middle">${esc(Number(lastPrice || 0).toFixed(4))}</text>
      <text x="${midX}" y="${footerY + 22}" fill="#94a3b8" font-size="13" text-anchor="middle">Last Market Price</text>
    </svg>`;

    buffers.push(svgToPng(svg));
  }

  return buffers;
}
