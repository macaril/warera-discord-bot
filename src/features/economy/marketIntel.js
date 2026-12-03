import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import { warera } from '../../api/wareraClient.js';
import { resolveItemCode, resolveUser, resolveUsersMap } from '../../api/resolvers.js';
import {
  fmtNum,
  fmtInt,
  fmtCompact,
  fmtMoney,
  fmtSigned,
  fmtPct,
  fmtItem,
  padRight,
  padLeft,
  parseRangeMs,
} from '../../utils/format.js';
import {
  renderOrderBookPages,
  renderPriceHistoryChart,
} from '../../utils/charts.js';
import {
  buildChunkedEmbedPages,
  buildPaginationRow,
  buildSafeFields,
} from '../../utils/discordSafe.js';

export function prettyItemName(code = '') {
  if (!code) return 'Unknown';
  return String(code)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

function fmtMarketGoldRate(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}K`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

function fmtObVolShort(val) {
  const n = Number(val || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

function tenBlockPressureBar(buyRatio0to1) {
  const green = Math.max(0, Math.min(10, Math.round(buyRatio0to1 * 10)));
  return '🟩'.repeat(green) + '🟥'.repeat(10 - green);
}

/**
 * Feature 4: Top 10 Stockpilers per Item (`holders` / `lholder item [days]`, 1-14 days)
 */
export async function buildTopHolders(itemQuery, daysInput = 3) {
  const days = Math.max(1, Math.min(14, parseInt(daysInput, 10) || 3));
  const itemCode = await resolveItemCode(itemQuery, { tradableOnly: true });
  const cutoffMs = Date.now() - days * 86_400_000;

  const [prices, txs] = await Promise.all([
    warera.getPrices(),
    warera.paginateTransactions(
      { itemCode, transactionType: 'trading' },
      { cutoffMs, maxPages: 25 }
    ),
  ]);

  const spot = prices?.[itemCode] ?? 0;
  const players = new Map();

  for (const tx of txs) {
    const qty = Number(tx.quantity || 0);
    const money = Number(tx.money || 0);
    if (tx.buyerId) {
      if (!players.has(tx.buyerId)) players.set(tx.buyerId, { id: tx.buyerId, buyQty: 0, buyCost: 0, sellQty: 0 });
      const b = players.get(tx.buyerId);
      b.buyQty += qty;
      b.buyCost += money;
    }
    if (tx.sellerId) {
      if (!players.has(tx.sellerId)) players.set(tx.sellerId, { id: tx.sellerId, buyQty: 0, buyCost: 0, sellQty: 0 });
      const s = players.get(tx.sellerId);
      s.sellQty += qty;
    }
  }

  const holders = [];
  for (const p of players.values()) {
    const netStock = p.buyQty - p.sellQty;
    if (netStock <= 0 || p.buyQty <= 0) continue;
    const avgBuy = p.buyCost / p.buyQty;
    const pnl = netStock * (spot - avgBuy);
    holders.push({ ...p, netStock, avgBuy, pnl });
  }

  holders.sort((a, b) => b.netStock - a.netStock);
  const top10 = holders.slice(0, 10);
  const usersMap = await resolveUsersMap(top10.map((h) => h.id));

  const lines = top10.map((h, i) => {
    const uname = usersMap.get(h.id)?.username || h.id.slice(0, 8);
    return `**#${i + 1}** **${uname}** — Stok: **${fmtInt(h.netStock)}** | Avg Buy: **$${fmtNum(h.avgBuy, 3)}** | P/L: **${fmtSigned(h.pnl, 2, '$')}**`;
  });

  const embed = new EmbedBuilder()
    .setColor(0x3b82f6)
    .setTitle(`🏦 Top 10 Stockpilers — ${prettyItemName(itemCode)} (${days}d)`)
    .setDescription(
      `Harga Spot: **$${fmtNum(spot, 4)}** • Sampel: **${fmtInt(txs.length)}** transaksi\n\n` +
        (lines.length ? lines.join('\n') : '_Tidak ditemukan akumulasi stok bersih pada periode ini._')
    )
    .setTimestamp();

  return { embeds: [embed] };
}

/**
 * Feature 5: Item Order Book (`orderbook` / `lob item_code`)
 * Matches reference layout + Personal/MU/Country breakdown + Dual PNG Depth Tables (1/2 & 2/2)!
 */
export async function buildOrderBook(itemQuery) {
  const itemCode = await resolveItemCode(itemQuery, { tradableOnly: true });
  const titleName = prettyItemName(itemCode);

  const [ob, prices, lastTxRes] = await Promise.all([
    warera.call('tradingOrder.getTopOrders', { itemCode, limit: 100 }),
    warera.getPrices(),
    warera
      .call('transaction.getPaginatedTransactions', {
        itemCode,
        transactionType: 'trading',
        limit: 1,
      })
      .catch(() => null),
  ]);

  const buyOrders = ob?.buyOrders || [];
  const sellOrders = ob?.sellOrders || [];

  const lastTrade = lastTxRes?.items?.[0];
  const lastPrice =
    lastTrade && lastTrade.quantity > 0
      ? lastTrade.money / lastTrade.quantity
      : prices?.[itemCode] ?? 0;

  // Aggregate price levels with cumulative depth
  const buildLevels = (orders) => {
    const map = new Map();
    for (const o of orders) {
      const pKey = Number(o.price).toFixed(4);
      if (!map.has(pKey)) map.set(pKey, { price: Number(o.price), size: 0, count: 0, depth: 0 });
      const lvl = map.get(pKey);
      lvl.size += Number(o.quantity || 0);
      lvl.count += 1;
    }
    let cum = 0;
    const arr = [...map.values()];
    for (const lvl of arr) {
      cum += lvl.size;
      lvl.depth = cum;
    }
    return arr;
  };

  const bidLevels = buildLevels(buyOrders);
  const askLevels = buildLevels(sellOrders);

  const bestBid = bidLevels[0]?.price ?? null;
  const bestAsk = askLevels[0]?.price ?? null;
  const midPrice =
    bestBid !== null && bestAsk !== null
      ? (bestBid + bestAsk) / 2
      : bestBid ?? bestAsk ?? lastPrice;
  const spread = bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null;
  const spreadPct = spread !== null && midPrice > 0 ? (spread / midPrice) * 100 : null;

  const buyVol = buyOrders.reduce((s, o) => s + Number(o.quantity || 0), 0);
  const sellVol = sellOrders.reduce((s, o) => s + Number(o.quantity || 0), 0);
  const totalVol = buyVol + sellVol;
  const buyShare = totalVol > 0 ? buyVol / totalVol : 0.5;
  const buyPct = Math.round(buyShare * 100);
  const sellPct = 100 - buyPct;
  const bsRatio = sellVol > 0 ? buyVol / sellVol : buyVol > 0 ? 9.99 : 1.0;

  // Breakdown by Personal / MU / Country
  const calcBreakdown = (orders) => {
    const buckets = {
      personal: { users: new Set(), vol: 0 },
      mu: { users: new Set(), vol: 0 },
      country: { users: new Set(), vol: 0 },
    };
    for (const o of orders) {
      const qty = Number(o.quantity || 0);
      if (o.country) {
        buckets.country.users.add(o.country);
        buckets.country.vol += qty;
      } else if (o.mu) {
        buckets.mu.users.add(o.mu);
        buckets.mu.vol += qty;
      } else {
        buckets.personal.users.add(o.user);
        buckets.personal.vol += qty;
      }
    }
    return buckets;
  };

  const bBreak = calcBreakdown(buyOrders);
  const sBreak = calcBreakdown(sellOrders);

  const pressureHeader =
    buyPct > 52
      ? '🟢 **Buy pressure**'
      : sellPct > 52
        ? '🔴 **Sell pressure**'
        : '⚖️ **Balanced pressure**';

  const description = [
    pressureHeader,
    tenBlockPressureBar(buyShare),
    `\`${buyPct}% buy · ${sellPct}% sell\``,
    '',
    `🟢 Bid \`${bestBid !== null ? bestBid.toFixed(4) : '-'}\` · 🔴 Ask \`${bestAsk !== null ? bestAsk.toFixed(4) : '-'}\``,
    `↔️ Spread \`${spread !== null ? spread.toFixed(4) : '-'}\` (\`${spreadPct !== null ? spreadPct.toFixed(2) + '%' : '-'}\`)`,
    `💰 Last \`${Number(lastPrice).toFixed(4)}\` · 🎯 Mid \`${Number(midPrice).toFixed(4)}\``,
    '',
    `🟢 Buy vol \`${fmtInt(buyVol)}\``,
    `🔴 Sell vol \`${fmtInt(sellVol)}\``,
    `⚖️ Buy/Sell \`${bsRatio.toFixed(2)}x\``,
    '',
    '👥 **Market Breakdown (user · volume)**',
    '**Personal**',
    `🟢 ${bBreak.personal.users.size} user · ${fmtObVolShort(bBreak.personal.vol)} │ 🔴 ${sBreak.personal.users.size} user · ${fmtObVolShort(sBreak.personal.vol)}`,
    '**MU**',
    `🟢 ${bBreak.mu.users.size} user · ${fmtObVolShort(bBreak.mu.vol)} │ 🔴 ${sBreak.mu.users.size} user · ${fmtObVolShort(sBreak.mu.vol)}`,
    '**Country**',
    `🟢 ${bBreak.country.users.size} user · ${fmtObVolShort(bBreak.country.vol)} │ 🔴 ${sBreak.country.users.size} user · ${fmtObVolShort(sBreak.country.vol)}`,
  ].join('\n');

  const pngPages = renderOrderBookPages({
    itemTitle: titleName,
    bidLevels,
    askLevels,
    lastPrice,
    rowsPerPage: 30,
  });

  const sharedUrl = 'https://app.warera.io/';
  const files = pngPages.map(
    (buf, idx) => new AttachmentBuilder(buf, { name: `orderbook-${itemCode}-${idx + 1}.png` })
  );

  // Attach images inside embeds sharing the same URL so Discord renders text FIRST
  // and merges the 1-2 PNG pages into a side-by-side gallery BELOW the text!
  const mainEmbed = new EmbedBuilder()
    .setColor(0xf472b6)
    .setTitle(`🌸 📒 Order Book — ${titleName} 🌸`)
    .setURL(sharedUrl)
    .setDescription(description);

  if (files.length > 0) {
    mainEmbed.setImage(`attachment://orderbook-${itemCode}-1.png`);
  }

  const embeds = [mainEmbed];
  for (let i = 1; i < files.length; i++) {
    embeds.push(
      new EmbedBuilder()
        .setURL(sharedUrl)
        .setImage(`attachment://orderbook-${itemCode}-${i + 1}.png`)
    );
  }

  return { embeds, files };
}

function calcOrderQueue(order, bookSideOrders = []) {
  let qtyAhead = 0;
  let ordersAhead = 0;
  const orderTime = new Date(order.offerAt).getTime();

  for (const o of bookSideOrders) {
    if (o._id === order._id) {
      return { position: ordersAhead + 1, qtyAhead, exact: true };
    }
    const betterPrice =
      order.type === 'sell' ? o.price < order.price : o.price > order.price;
    const samePriceEarlier =
      Math.abs(o.price - order.price) < 1e-9 && new Date(o.offerAt).getTime() < orderTime;

    if (betterPrice || samePriceEarlier) {
      ordersAhead += 1;
      qtyAhead += Number(o.quantity || 0);
    }
  }
  return { position: ordersAhead + 1, qtyAhead, exact: bookSideOrders.length < 100 };
}

/**
 * Feature 6: Queue Position of a Player's Order (`position` / `!pos username item [buy/sell]`)
 */
export async function buildOrderQueuePos(usernameQuery, itemQuery, sideFilter = null, page = 1) {
  const [user, itemCode] = await Promise.all([
    resolveUser(usernameQuery),
    resolveItemCode(itemQuery, { tradableOnly: true }),
  ]);

  const [ownerOrders, topBook] = await Promise.all([
    warera.call('tradingOrder.getPublicOrdersByOwner', { userId: user._id }),
    warera.call('tradingOrder.getTopOrders', { itemCode, limit: 100 }),
  ]);

  let matches = (ownerOrders?.allOrders || []).filter((o) => o.itemCode === itemCode);
  const normSide = sideFilter && ['buy', 'sell'].includes(sideFilter.toLowerCase()) ? sideFilter.toLowerCase() : null;
  if (normSide) {
    matches = matches.filter((o) => o.type === normSide);
  }

  const lines = matches.map((ord, idx) => {
    const bookList = ord.type === 'sell' ? topBook?.sellOrders || [] : topBook?.buyOrders || [];
    const q = calcOrderQueue(ord, bookList);
    const posStr = q.exact ? `#${q.position}` : `#${q.position}+`;
    return `**${idx + 1}.** ${ord.type === 'buy' ? '🟢 **BUY**' : '🔴 **SELL**'} • **${fmtInt(ord.quantity)}** × \`$${fmtNum(ord.price, 4)}\` (${fmtMoney(ord.quantity * ord.price)})\n   └ Antrean: **${posStr}** • Di depan Anda: **${fmtInt(q.qtyAhead)}** unit`;
  });

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0x0ea5e9,
    title: `🎯 Posisi Antrean Order — ${user.username} (${itemCode})`,
    blocks: lines,
    separator: '\n\n',
    emptyText: `_Pemain **${user.username}** tidak memiliki open order aktif untuk **${itemCode}**${normSide ? ` (${normSide})` : ''}._`,
    perEmbedMaxChars: 2200,
    maxPageChars: 5100,
  });

  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const components =
    totalPages > 1
      ? [
          buildPaginationRow(
            curPage,
            totalPages,
            (p) => `queue_page:${user._id}:${itemCode}:${normSide || 'all'}:${p}`,
            'queue_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * Feature 15: Player's Open Orders & Queue Positions (`orders` / `!orders username [item]`)
 * Shows ALL open orders (no 18-order cap!) with safe multi-embed stacking + pagination!
 */
export async function buildPlayerOpenOrders(usernameQuery, itemQuery = null, page = 1) {
  const user = await resolveUser(usernameQuery);
  const filterCode =
    itemQuery && itemQuery !== 'all' ? await resolveItemCode(itemQuery, { tradableOnly: true }) : null;

  const ownerOrders = await warera.call('tradingOrder.getPublicOrdersByOwner', { userId: user._id });
  let allOrders = ownerOrders?.allOrders || [];
  if (filterCode) allOrders = allOrders.filter((o) => o.itemCode === filterCode);

  const uniqueCodes = [...new Set(allOrders.map((o) => o.itemCode))];
  const books = await warera.batch(
    uniqueCodes.map((itemCode) => ({
      procedure: 'tradingOrder.getTopOrders',
      input: { itemCode, limit: 100 },
      ttlMs: 15_000,
    }))
  );
  const bookByCode = new Map();
  uniqueCodes.forEach((c, i) => bookByCode.set(c, books[i]));

  const lines = allOrders.map((ord, idx) => {
    const book = bookByCode.get(ord.itemCode);
    const sideArr = ord.type === 'sell' ? book?.sellOrders || [] : book?.buyOrders || [];
    const q = calcOrderQueue(ord, sideArr);
    return `**${idx + 1}.** ${ord.type === 'buy' ? '🟢 BUY' : '🔴 SELL'} ${fmtItem(ord.itemCode)} **${fmtInt(ord.quantity)}** @ \`$${fmtNum(ord.price, 4)}\` (${fmtMoney(ord.quantity * ord.price)}) — Queue **#${q.position}** (${fmtInt(q.qtyAhead)} ahead)`;
  });

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0x8b5cf6,
    title: `📋 Open Orders — ${user.username}${filterCode ? ` (${filterCode})` : ''} (${allOrders.length} order)`,
    blocks: lines,
    separator: '\n',
    emptyText: '_Tidak ada open order aktif._',
    fields: [
      { name: '🟢 Total Buy Terkunci', value: fmtMoney(ownerOrders?.totalBuyMoneyInvested || 0, 2), inline: true },
      { name: '🔴 Total Sell Ekspektasi', value: fmtMoney(ownerOrders?.totalSellMoneyExpected || 0, 2), inline: true },
      { name: '🔢 Jumlah Order', value: `${allOrders.length} order`, inline: true },
    ],
    perEmbedMaxChars: 2200,
    maxPageChars: 5100,
  });

  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const components =
    totalPages > 1
      ? [
          buildPaginationRow(
            curPage,
            totalPages,
            (p) => `orders_page:${user._id}:${filterCode || 'all'}:${p}`,
            'orders_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * Feature 7: Price History Chart & Best Time to Sell (`history` / `lhistory item_code [days]`)
 */
export async function buildPriceHistory(itemQuery, daysInput = 14) {
  const days = Math.max(1, Math.min(30, parseInt(daysInput, 10) || 14));
  const itemCode = await resolveItemCode(itemQuery, { tradableOnly: true });

  const [itemTrading, prices, recentTrades] = await Promise.all([
    warera.call('itemTrading.getItemTrading', { itemCode }, { ttlMs: 60_000 }),
    warera.getPrices(),
    warera.paginateTransactions({ itemCode, transactionType: 'trading' }, { maxPages: 6 }),
  ]);

  const spot = prices?.[itemCode] ?? itemTrading?.currentValue ?? 0;
  const values = (itemTrading?.values || []).slice(-days);

  const hourBuckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, val: 0, qty: 0 }));
  for (const tx of recentTrades) {
    const h = new Date(tx.createdAt).getUTCHours();
    hourBuckets[h].val += Number(tx.money || 0);
    hourBuckets[h].qty += Number(tx.quantity || 0);
  }
  const validHours = hourBuckets
    .filter((b) => b.qty > 0)
    .map((b) => ({ ...b, vwap: b.val / b.qty }))
    .sort((a, b) => b.vwap - a.vwap);

  let bestSellText = 'Data jam belum cukup';
  if (validHours.length > 0) {
    const best = validHours[0];
    const wib = (best.hour + 7) % 24;
    bestSellText = `${String(best.hour).padStart(2, '0')}:00 UTC (${String(wib).padStart(2, '0')}:00 WIB) — Avg $${fmtNum(best.vwap, 4)}`;
  }

  const png = renderPriceHistoryChart({
    itemCode,
    days,
    series: values,
    spotPrice: spot,
    bestSellHourText: bestSellText,
  });

  const file = new AttachmentBuilder(png, { name: `history-${itemCode}.png` });
  const firstVal = values[0]?.avgValue ?? spot;
  const pct = firstVal > 0 ? ((spot - firstVal) / firstVal) * 100 : 0;

  const embed = new EmbedBuilder()
    .setColor(pct >= 0 ? 0x10b981 : 0xef4444)
    .setTitle(`📈 Price History & Best Time to Sell — ${itemCode} (${days}d)`)
    .setDescription(
      `Spot: **$${fmtNum(spot, 4)}** (${fmtPct(pct)}) • 🕒 **Waktu Terbaik Jual:** ${bestSellText}`
    )
    .setImage(`attachment://history-${itemCode}.png`)
    .setTimestamp();

  return { embeds: [embed], files: [file] };
}

/**
 * Feature 8: Top 5 Price Gainers & Losers (`gainers` / `ltopgl [range]`)
 */
export async function buildTopGainersLosers(rangeInput = '1d') {
  const { ms, label, unit, amount } = parseRangeMs(rangeInput);
  const prices = await warera.getPrices();
  const codes = Object.keys(prices || {});

  const movers = [];

  if (unit === 'h') {
    const cutoffMs = Date.now() - ms;
    const txs = await warera.paginateTransactions(
      { transactionType: 'trading' },
      { cutoffMs, maxPages: 12 }
    );
    const oldestPrice = new Map();
    const volByCode = new Map();
    for (let i = txs.length - 1; i >= 0; i--) {
      const tx = txs[i];
      if (!tx.itemCode || !tx.quantity) continue;
      const unitP = tx.money / tx.quantity;
      if (!oldestPrice.has(tx.itemCode)) oldestPrice.set(tx.itemCode, unitP);
      volByCode.set(tx.itemCode, (volByCode.get(tx.itemCode) || 0) + Number(tx.money || 0));
    }
    for (const code of codes) {
      const cur = prices[code];
      const prev = oldestPrice.get(code);
      if (!prev || prev <= 0) continue;
      const pct = ((cur - prev) / prev) * 100;
      movers.push({ code, cur, prev, pct, vol: volByCode.get(code) || 0 });
    }
  } else {
    const daysBack = unit === 'w' ? amount * 7 : amount;
    const histories = await warera.batch(
      codes.map((itemCode) => ({
        procedure: 'itemTrading.getItemTrading',
        input: { itemCode },
        ttlMs: 2 * 60_000,
      }))
    );

    codes.forEach((code, idx) => {
      const h = histories[idx];
      const vals = h?.values || [];
      if (!vals.length) return;
      const cur = prices[code] ?? h.currentValue;
      const refIdx = Math.max(0, vals.length - 1 - daysBack);
      const prev = vals[refIdx]?.avgValue;
      if (!prev || prev <= 0) return;
      const pct = ((cur - prev) / prev) * 100;
      const vol = vals.slice(refIdx).reduce((acc, v) => acc + Number(v.totalValue || 0), 0);
      movers.push({ code, cur, prev, pct, vol });
    });
  }

  const gainers = [...movers].sort((a, b) => b.pct - a.pct).slice(0, 5);
  const losers = [...movers].sort((a, b) => a.pct - b.pct).slice(0, 5);

  const fmtMover = (m, i) =>
    `**#${i + 1}** ${fmtItem(m.code)} • **${fmtPct(m.pct)}** (\`$${fmtNum(m.prev, 3)}\` → \`$${fmtNum(m.cur, 3)}\`) • Vol: ${fmtMoney(m.vol, 0)}`;

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`🚀 Top 5 Gainers & Losers (${label})`)
    .addFields(
      {
        name: '📈 Top 5 Gainers',
        value: gainers.length ? gainers.map(fmtMover).join('\n') : '_Tidak ada data_',
        inline: false,
      },
      {
        name: '📉 Top 5 Losers',
        value: losers.length ? losers.map(fmtMover).join('\n') : '_Tidak ada data_',
        inline: false,
      }
    )
    .setTimestamp();

  return { embeds: [embed] };
}

/**
 * Cached 60s helper for Market Buy/Sell Side Analytics
 */
let _marketSideCache = { expiresAt: 0, data: null };

async function getMarketBuySellAnalytics() {
  if (Date.now() < _marketSideCache.expiresAt && _marketSideCache.data) {
    return _marketSideCache.data;
  }

  const [prices, cfg] = await Promise.all([warera.getPrices(), warera.getGameConfig()]);
  // Commodity items only (exclude cases/weapons/equipment if any)
  const codes = Object.keys(prices || {}).filter((code) => {
    const t = cfg?.items?.[code]?.type;
    return code === 'scraps' || t === 'raw' || t === 'product';
  });

  const oneHourAgo = Date.now() - 3_600_000;
  const [topOrdersMap, txs] = await Promise.all([
    warera.call('tradingOrder.getTopOrdersPerItemCode', { itemCodes: codes }, { ttlMs: 30_000 }),
    warera.paginateTransactions(
      { transactionType: 'trading' },
      { cutoffMs: oneHourAgo, maxPages: 20 }
    ),
  ]);

  // Determine actual time window covered by `txs` (in hours)
  let spanHours = 1.0;
  if (txs.length >= 2) {
    const newestMs = new Date(txs[0].createdAt).getTime();
    const oldestMs = new Date(txs[txs.length - 1].createdAt).getTime();
    // If pagination capped out before reaching full 1h ago, extrapolate hourly rate from actual window
    if (oldestMs > oneHourAgo + 60_000) {
      spanHours = Math.max(0.05, (newestMs - oldestMs) / 3_600_000);
    }
  }

  const statsByCode = new Map();
  for (const code of codes) {
    const ob = topOrdersMap?.[code];
    const bid = ob?.buyOrders?.[0]?.price ?? null;
    const ask = ob?.sellOrders?.[0]?.price ?? null;
    const mid = bid !== null && ask !== null ? (bid + ask) / 2 : prices[code] ?? null;
    statsByCode.set(code, {
      code,
      name: prettyItemName(code),
      bid,
      ask,
      mid,
      buyGold: 0,
      sellGold: 0,
      untrackedGold: 0,
    });
  }

  // Classify trades chronologically (oldest -> newest) using Quote Rule + Tick Rule fallback
  const lastPriceByCode = new Map();
  const lastDirByCode = new Map();

  for (let i = txs.length - 1; i >= 0; i--) {
    const tx = txs[i];
    const code = tx.itemCode;
    const st = statsByCode.get(code);
    if (!st || !tx.quantity || !tx.money) continue;

    const money = Number(tx.money);
    const unitP = money / Number(tx.quantity);
    const prevP = lastPriceByCode.get(code);

    let side = null;
    // 1. Lee-Ready Quote Rule against current Bid / Ask / Mid
    if (st.ask !== null && unitP >= st.ask - 1e-7) {
      side = 'buy';
    } else if (st.bid !== null && unitP <= st.bid + 1e-7) {
      side = 'sell';
    } else if (prevP !== undefined) {
      // 2. Tick Rule against previous trade
      if (unitP > prevP + 1e-7) side = 'buy';
      else if (unitP < prevP - 1e-7) side = 'sell';
      else side = lastDirByCode.get(code) || null;
    } else if (st.mid !== null) {
      if (unitP > st.mid + 1e-7) side = 'buy';
      else if (unitP < st.mid - 1e-7) side = 'sell';
    }

    lastPriceByCode.set(code, unitP);
    if (side) lastDirByCode.set(code, side);

    if (side === 'buy') st.buyGold += money;
    else if (side === 'sell') st.sellGold += money;
    else st.untrackedGold += money;
  }

  let totalBuyHr = 0;
  let totalSellHr = 0;
  let totalUntrackedHr = 0;

  const items = [];
  for (const st of statsByCode.values()) {
    const buyHr = st.buyGold / spanHours;
    const sellHr = st.sellGold / spanHours;
    const untrackedHr = st.untrackedGold / spanHours;
    totalBuyHr += buyHr;
    totalSellHr += sellHr;
    totalUntrackedHr += untrackedHr;

    const ratio = sellHr > 0 ? buyHr / sellHr : buyHr > 0 ? 9.9 : 1.0;
    items.push({
      code: st.code,
      name: st.name,
      buyHr,
      sellHr,
      totalHr: buyHr + sellHr,
      ratio,
    });
  }

  items.sort((a, b) => b.totalHr - a.totalHr);

  const activeItems = items.filter((x) => x.totalHr >= 50);
  const topBuy = [...(activeItems.length ? activeItems : items)].sort((a, b) => b.ratio - a.ratio)[0] || null;
  const topSell = [...(activeItems.length ? activeItems : items)].sort((a, b) => a.ratio - b.ratio)[0] || null;

  const trackedTotal = totalBuyHr + totalSellHr;
  const grandTotal = trackedTotal + totalUntrackedHr;
  const trackedPct = grandTotal > 0 ? Math.round((trackedTotal / grandTotal) * 100) : 100;

  const data = {
    items,
    totalBuyHr,
    totalSellHr,
    trackedPct,
    topBuy,
    topSell,
  };

  _marketSideCache = { expiresAt: Date.now() + 45_000, data };
  return data;
}

/**
 * Feature 10: Market — Buy/Sell Side (`market` / `lmarket`)
 * Matches reference screenshot with Buy/h, Sell/h, B:S ANSI color table & Page 1/2 buttons!
 */
export async function buildMarketOverview(page = 1) {
  const data = await getMarketBuySellAnalytics();
  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(data.items.length / perPage));
  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const pageItems = data.items.slice((curPage - 1) * perPage, curPage * perPage);

  const trackedSum = data.totalBuyHr + data.totalSellHr;
  const buyShare = trackedSum > 0 ? data.totalBuyHr / trackedSum : 0.5;
  const buyPct = Math.round(buyShare * 100);
  const sellPct = 100 - buyPct;
  const netRatio = data.totalSellHr > 0 ? data.totalBuyHr / data.totalSellHr : 1.0;

  const isBuyAgg = data.totalBuyHr > data.totalSellHr * 1.02;
  const isSellAgg = data.totalSellHr > data.totalBuyHr * 1.02;

  const aggHeadline = isBuyAgg
    ? `🟢 **Buy side more aggressive** • \`Page ${curPage}/${totalPages}\``
    : isSellAgg
      ? `🔴 **Sell side more aggressive** • \`Page ${curPage}/${totalPages}\``
      : `⚖️ **Balanced market side** • \`Page ${curPage}/${totalPages}\``;

  // Build ANSI colored table matching screenshot
  const tblHeader = `${padRight('Item', 13)} ${padRight('Buy/h', 7)} ${padRight('Sell/h', 7)} B:S`;
  const tblSep = '─'.repeat(34);
  const tblRows = pageItems.map((it) => {
    const rTxt = `${it.ratio.toFixed(1)}x`;
    let coloredRatio = rTxt;
    if (it.ratio >= 1.2) coloredRatio = `\u001b[32m${rTxt}\u001b[0m`;
    else if (it.ratio <= 0.8) coloredRatio = `\u001b[31m${rTxt}\u001b[0m`;

    return `${padRight(it.name, 13)} ${padRight(fmtMarketGoldRate(it.buyHr), 7)} ${padRight(fmtMarketGoldRate(it.sellHr), 7)} ${coloredRatio}`;
  });

  const topDescription = [
    aggHeadline,
    tenBlockPressureBar(buyShare),
    '',
    data.topBuy ? `🔥 **Top Buy:** ${data.topBuy.name} (\`${data.topBuy.ratio.toFixed(1)}x\`)` : '',
    data.topSell ? `🧊 **Top Sell:** ${data.topSell.name} (\`${data.topSell.ratio.toFixed(1)}x\`)` : '',
  ]
    .filter((x) => x !== undefined)
    .join('\n');

  const embed = new EmbedBuilder()
    .setColor(isBuyAgg ? 0x22c55e : 0xef4444)
    .setTitle('⚖️ Market — Buy/Sell Side')
    .setDescription(topDescription)
    .addFields(
      {
        name: `🟢 Buy (${buyPct}%)`,
        value: `\`${fmtMarketGoldRate(data.totalBuyHr)} g/h\``,
        inline: true,
      },
      {
        name: `🔴 Sell (${sellPct}%)`,
        value: `\`${fmtMarketGoldRate(data.totalSellHr)} g/h\``,
        inline: true,
      },
      {
        name: '⚖️ Net Ratio',
        value: `\`${netRatio.toFixed(1)}x\` *(${data.trackedPct}% tracked)*`,
        inline: true,
      },
      {
        name: '📊 Market Breakdown (Gold/hr & Ratio)',
        value: `\`\`\`ansi\n${tblHeader}\n${tblSep}\n${tblRows.join('\n')}\n\`\`\``,
        inline: false,
      }
    )
    .setFooter({ text: 'WarEra Market Analytics • Data transaksi real-time' });

  const components = [];
  if (totalPages > 1) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`market_page:${curPage - 1}`)
          .setLabel('◀️ Prev')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(curPage <= 1),
        new ButtonBuilder()
          .setCustomId('market_page_noop')
          .setLabel(`Page ${curPage}/${totalPages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`market_page:${curPage + 1}`)
          .setLabel('Next ▶️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(curPage >= totalPages)
      )
    );
  }

  return { embeds: [embed], components };
}

/**
 * Feature 14: List of All Item Codes (`items` / `litems`)
 */
export async function buildAllItemCodes() {
  const [cfg, prices] = await Promise.all([warera.getGameConfig(), warera.getPrices()]);
  const items = cfg?.items || {};

  const groups = {
    raw: [],
    product: [],
    weapon: [],
    equipment: [],
    other: [],
  };

  for (const [code, meta] of Object.entries(items)) {
    const p = prices?.[code] !== undefined ? ` ($${fmtNum(prices[code], 3)})` : '';
    const entry = `${fmtItem(code)}${p}`;
    if (meta.type === 'raw') groups.raw.push(entry);
    else if (meta.type === 'product') groups.product.push(entry);
    else if (meta.type === 'weapon') groups.weapon.push(`\`${code}\``);
    else if (meta.type === 'equipment') groups.equipment.push(`\`${code}\``);
    else groups.other.push(`\`${code}\``);
  }
  if (prices?.scraps !== undefined) {
    groups.other.unshift(`${fmtItem('scraps')} ($${fmtNum(prices.scraps, 3)})`);
  }

  const fields = [
    ...buildSafeFields('⛏️ Raw Materials', groups.raw, ' • ', false),
    ...buildSafeFields('🏭 Manufactured Products', groups.product, ' • ', false),
    ...buildSafeFields('🔫 Weapons', groups.weapon, ', ', false),
    ...buildSafeFields('🛡️ Equipment (Armor)', groups.equipment, ', ', false),
    ...buildSafeFields('🧰 Lainnya & Tools', groups.other, ', ', false),
  ];

  const embed = new EmbedBuilder()
    .setColor(0x14b8a6)
    .setTitle('🗂️ Daftar Semua Kode Item WarEra')
    .addFields(fields.slice(0, 25))
    .setTimestamp();

  return { embeds: [embed] };
}
