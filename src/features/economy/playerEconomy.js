import { EmbedBuilder } from 'discord.js';
import { warera } from '../../api/wareraClient.js';
import { resolveUser, getCountriesMap } from '../../api/resolvers.js';
import {
  fmtNum,
  fmtInt,
  fmtCompact,
  fmtMoney,
  fmtSigned,
  fmtSignedCompact,
  fmtPct,
  discordRelTime,
  plainAgo,
  countryFlag,
  fmtItem,
} from '../../utils/format.js';
import {
  buildChunkedEmbedPages,
  buildPaginationRow,
} from '../../utils/discordSafe.js';

const CRAFT_SCRAPS_BY_TIER = {
  1: 6,    // common
  2: 18,   // uncommon
  3: 54,   // rare
  4: 162,  // epic
  5: 486,  // legendary
  6: 1458, // mythic
};

const WEAPON_TIER = {
  knife: 1,
  gun: 2,
  rifle: 3,
  sniper: 4,
  tank: 5,
  jet: 6,
};

function getEquipTierAndSlot(code = '') {
  if (WEAPON_TIER[code]) return { tier: WEAPON_TIER[code], slot: 'weapon' };
  const m = String(code).match(/^(helmet|chest|pants|gloves|boots)(\d)$/);
  if (m) return { slot: m[1], tier: parseInt(m[2], 10) };
  return { slot: 'other', tier: 1 };
}

/**
 * Feature 1: Spy Check (`spy` / `lsc username [days]`)
 * Includes clean top summary:
 * Username, Weekly Dmg, Total Dmg (+X since yesterday/Nd ago), Total Wealth G (+X since yesterday/Nd ago), Last Worked, Last Online.
 */
export async function buildSpyCheck(usernameQuery, daysInput = 1) {
  const days = Math.max(1, Math.min(30, parseInt(daysInput, 10) || 1));
  const [user, countriesMap] = await Promise.all([resolveUser(usernameQuery), getCountriesMap()]);

  const [wealthHist, dmgHist] = await warera.batch([
    {
      procedure: 'rankingSnapshot.getHistory',
      input: { entityId: user._id, range: '30d', rankingType: 'userWealth' },
      ttlMs: 5 * 60_000,
    },
    {
      procedure: 'rankingSnapshot.getHistory',
      input: { entityId: user._id, range: '30d', rankingType: 'userDamages' },
      ttlMs: 5 * 60_000,
    },
  ]);

  // Live values from user.stats (matches in-game profile exact figures) with fallback to user.rankings
  const curWealth = user.stats?.wealth?.total ?? user.rankings?.userWealth?.value ?? 0;
  const curWealthRank = user.rankings?.userWealth?.rank ?? null;
  const curDmg = user.stats?.damagesCount ?? user.rankings?.userDamages?.value ?? 0;
  const curDmgRank = user.rankings?.userDamages?.rank ?? null;
  const weeklyDmg = user.rankings?.weeklyUserDamages?.value ?? null;
  const weeklyDmgRank = user.rankings?.weeklyUserDamages?.rank ?? null;

  const pickRef = (arr) => {
    if (!Array.isArray(arr) || !arr.length) return null;
    const idx = Math.max(0, arr.length - days);
    return arr[idx];
  };

  const wRef = pickRef(wealthHist);
  const dRef = pickRef(dmgHist);

  const wDiff = wRef ? curWealth - wRef.value : null;
  const wPct = wRef && wRef.value > 0 ? (wDiff / wRef.value) * 100 : null;
  const wRankDiff = wRef && curWealthRank ? wRef.rank - curWealthRank : null;

  const dDiff = dRef ? curDmg - dRef.value : null;
  const dPct = dRef && dRef.value > 0 ? (dDiff / dRef.value) * 100 : null;
  const dRankDiff = dRef && curDmgRank ? dRef.rank - curDmgRank : null;

  const country = countriesMap.get(user.country);
  const flag = countryFlag(country?.code);
  const lastOnline = user.dates?.lastConnectionAt;
  const lastWorked = user.dates?.lastWorkAt;

  const sinceLabel = days === 1 ? 'since yesterday' : `since ${days}d ago`;

  const dmgDeltaTxt =
    dDiff !== null ? ` (${fmtSigned(Math.round(dDiff), 0)} ${sinceLabel})` : '';
  const wealthDeltaTxt =
    wDiff !== null ? ` (${fmtSigned(wDiff, 2)} ${sinceLabel})` : '';

  const summaryBlock = [
    `**Username:** ${user.username}`,
    `**Weekly Dmg:** ${weeklyDmg !== null ? `${fmtInt(weeklyDmg)}${weeklyDmgRank ? ` (#${fmtInt(weeklyDmgRank)})` : ''}` : '0 _(belum ada hit minggu ini)_'}`,
    `**Total Dmg:** ${fmtInt(curDmg)}${dmgDeltaTxt}`,
    `**Total Wealth:** ${fmtNum(curWealth, 2)} G${wealthDeltaTxt}`,
    `**Last Worked:** ${plainAgo(lastWorked)} (${discordRelTime(lastWorked)})`,
    `**Last Online:** ${plainAgo(lastOnline)} (${discordRelTime(lastOnline)})`,
  ].join('\n');

  const recentDays = [];
  const wArr = Array.isArray(wealthHist) ? wealthHist : [];
  const dArr = Array.isArray(dmgHist) ? dmgHist : [];
  const dByDay = new Map(dArr.map((x) => [x.day, x]));
  for (const w of wArr.slice(-5)) {
    const d = dByDay.get(w.day);
    recentDays.push(
      `\`${w.day}\` • 💰 **${fmtNum(w.value, 2)} G** (#${w.rank}) | ⚔️ **${fmtInt(d?.value ?? 0)}** (#${d?.rank ?? '-'})`
    );
  }

  const embed = new EmbedBuilder()
    .setColor(0x0ea5e9)
    .setTitle(`🕵️ Spy Check — ${flag} ${user.username} (Lv.${user.leveling?.level ?? '?'})`)
    .setDescription(summaryBlock)
    .addFields(
      {
        name: '💰 Detail Wealth',
        value: [
          `Rank: **#${curWealthRank ? fmtInt(curWealthRank) : '-'}** ${wRankDiff ? `(${wRankDiff > 0 ? `🔼 +${wRankDiff}` : `🔽 ${wRankDiff}`})` : ''}`,
          wPct !== null ? `Perubahan: **${fmtPct(wPct)}**` : '_Snapshot belum tersedia_',
          user.stats?.wealth
            ? `Cash: \`${fmtCompact(user.stats.wealth.money)} G\` · Co: \`${fmtCompact(user.stats.wealth.companies)} G\` · Items: \`${fmtCompact(user.stats.wealth.items)} G\``
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        inline: true,
      },
      {
        name: '⚔️ Detail Damage',
        value: [
          `Rank: **#${curDmgRank ? fmtInt(curDmgRank) : '-'}** ${dRankDiff ? `(${dRankDiff > 0 ? `🔼 +${dRankDiff}` : `🔽 ${dRankDiff}`})` : ''}`,
          dPct !== null ? `Perubahan: **${fmtPct(dPct)}**` : '_Snapshot belum tersedia_',
          `HP: \`${fmtNum(user.skills?.health?.currentBarValue, 0)}/${user.skills?.health?.total ?? 0}\` · Energy: \`${fmtNum(user.skills?.energy?.currentBarValue, 0)}/${user.skills?.energy?.total ?? 0}\``,
        ].join('\n'),
        inline: true,
      }
    )
    .setFooter({ text: `User ID: ${user._id} • Komparasi: ${days} hari (${wRef?.day || dRef?.day || 'N/A'})` })
    .setTimestamp();

  if (user.avatarUrl) embed.setThumbnail(user.avatarUrl);
  if (recentDays.length) {
    embed.addFields({
      name: '📅 Riwayat Snapshot 5 Hari Terakhir',
      value: recentDays.join('\n'),
      inline: false,
    });
  }

  return { embeds: [embed] };
}

/**
 * Feature 2: Player Trade Summary (`trade` / `lst username [days/alltime]`)
 * Strictly Commodity Items ONLY (excludes weapons & equipment).
 */
export async function buildTradeSummary(usernameQuery, periodInput = '1') {
  const rawPeriod = String(periodInput || '1').trim().toLowerCase();
  const isAllTime = rawPeriod === 'alltime' || rawPeriod === 'all';
  const days = isAllTime ? null : Math.max(1, Math.min(90, parseInt(rawPeriod, 10) || 1));
  const cutoffMs = isAllTime ? null : Date.now() - days * 86_400_000;

  const [user, prices, cfg] = await Promise.all([
    resolveUser(usernameQuery),
    warera.getPrices(),
    warera.getGameConfig(),
  ]);

  // Fetch ONLY `trading` (commodity items), excluding `itemMarket` (weapons/equipment)
  const txs = await warera.paginateTransactions(
    {
      userId: user._id,
      transactionType: 'trading',
    },
    {
      cutoffMs,
      maxPages: isAllTime ? 40 : Math.min(35, Math.max(8, (days || 1) * 4)),
    }
  );

  let totalBoughtQty = 0;
  let totalBoughtMoney = 0;
  let totalSoldQty = 0;
  let totalSoldMoney = 0;
  let buyTxCount = 0;
  let sellTxCount = 0;

  const byItem = new Map();

  for (const tx of txs) {
    const code = tx.itemCode || tx.item?.code || '';
    if (!code) continue;

    // Explicitly exclude any weapon, equipment, or tool if ever present
    const itemType = cfg?.items?.[code]?.type;
    if (itemType === 'weapon' || itemType === 'equipment' || itemType === 'tool' || WEAPON_TIER[code] || /^(helmet|chest|pants|gloves|boots)\d$/.test(code)) {
      continue;
    }

    const qty = Number(tx.quantity || 1);
    const money = Number(tx.money || 0);
    const isBuy = tx.buyerId === user._id && tx.sellerId !== user._id;
    const isSell = tx.sellerId === user._id && tx.buyerId !== user._id;
    if (!isBuy && !isSell) continue;

    if (!byItem.has(code)) {
      byItem.set(code, {
        code,
        buyQty: 0,
        buyMoney: 0,
        sellQty: 0,
        sellMoney: 0,
      });
    }
    const st = byItem.get(code);

    if (isBuy) {
      st.buyQty += qty;
      st.buyMoney += money;
      totalBoughtQty += qty;
      totalBoughtMoney += money;
      buyTxCount++;
    } else if (isSell) {
      st.sellQty += qty;
      st.sellMoney += money;
      totalSoldQty += qty;
      totalSoldMoney += money;
      sellTxCount++;
    }
  }

  const itemResults = [];
  let totalTradingPnl = 0;

  for (const st of byItem.values()) {
    const spot = prices?.[st.code] ?? null;
    const avgBuy = st.buyQty > 0 ? st.buyMoney / st.buyQty : null;
    const avgSell = st.sellQty > 0 ? st.sellMoney / st.sellQty : null;

    let itemPnl = 0;
    const matched = Math.min(st.buyQty, st.sellQty);
    if (matched > 0 && avgBuy !== null && avgSell !== null) {
      itemPnl += matched * (avgSell - avgBuy);
    }

    const netRemainingBuy = st.buyQty - matched;
    const netExcessSell = st.sellQty - matched;
    if (netRemainingBuy > 0 && spot !== null && avgBuy !== null) {
      itemPnl += netRemainingBuy * (spot - avgBuy);
    } else if (netExcessSell > 0 && spot !== null && avgSell !== null) {
      itemPnl += netExcessSell * (avgSell - spot);
    }

    totalTradingPnl += itemPnl;
    itemResults.push({
      ...st,
      avgBuy,
      avgSell,
      spot,
      netCash: st.sellMoney - st.buyMoney,
      pnl: itemPnl,
    });
  }

  const netCashflow = totalSoldMoney - totalBoughtMoney;
  const topGainers = itemResults
    .filter((x) => x.pnl > 0.0001)
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 3);

  const topLosers = itemResults
    .filter((x) => x.pnl < -0.0001)
    .sort((a, b) => a.pnl - b.pnl)
    .slice(0, 3);

  const periodLabel = isAllTime ? 'All-Time (hingga 4.000 tx terakhir)' : `${days} Hari Terakhir`;

  const fmtItemLine = (it, idx) => {
    const details = [];
    if (it.buyQty > 0) details.push(`Beli ${fmtCompact(it.buyQty)} @ ${fmtNum(it.avgBuy, 3)} G`);
    if (it.sellQty > 0) details.push(`Jual ${fmtCompact(it.sellQty)} @ ${fmtNum(it.avgSell, 3)} G`);
    return `**${idx + 1}.** ${fmtItem(it.code)} — **${fmtSigned(it.pnl, 2)} G**\n   └ ${details.join(' · ')}`;
  };

  const embed = new EmbedBuilder()
    .setColor(totalTradingPnl >= 0 ? 0x10b981 : 0xef4444)
    .setTitle(`📊 Commodity Trade Summary — ${user.username}`)
    .setDescription(`Periode: **${periodLabel}** • Khusus Item Komoditas (**${fmtInt(buyTxCount + sellTxCount)}** tx, tanpa Weapon/Equipment)`)
    .addFields(
      {
        name: '📤 Total Jual (Items)',
        value: `**${fmtInt(totalSoldQty)}** items (${sellTxCount} tx)\nNilai: **${fmtNum(totalSoldMoney, 2)} G**`,
        inline: true,
      },
      {
        name: '📥 Total Beli (Items)',
        value: `**${fmtInt(totalBoughtQty)}** items (${buyTxCount} tx)\nNilai: **${fmtNum(totalBoughtMoney, 2)} G**`,
        inline: true,
      },
      {
        name: '💹 Untung / Rugi',
        value: [
          `Trading P/L: **${fmtSigned(totalTradingPnl, 2)} G**`,
          `Net Cashflow: **${fmtSigned(netCashflow, 2)} G**`,
        ].join('\n'),
        inline: true,
      },
      {
        name: '🏆 Top 3 Item Paling Untung',
        value: topGainers.length
          ? topGainers.map(fmtItemLine).join('\n')
          : '_Tidak ada item untung pada periode ini_',
        inline: false,
      },
      {
        name: '📉 Top 3 Item Paling Rugi',
        value: topLosers.length
          ? topLosers.map(fmtItemLine).join('\n')
          : '_Tidak ada item rugi pada periode ini_',
        inline: false,
      }
    )
    .setFooter({ text: `Hanya menghitung transaksi item komoditas (tanpa weapon & equipment)` })
    .setTimestamp();

  return { embeds: [embed] };
}

/**
 * Feature 3: Average Buy Price of Unsold Stock (`inventory` / `!stock username [days]`)
 * Shows ALL unsold stock items cleanly across safe embeds + pagination if needed!
 */
export async function buildUnsoldInventory(usernameQuery, daysInput = 1, page = 1) {
  const days = Math.max(1, Math.min(7, parseInt(daysInput, 10) || 1));
  const cutoffMs = Date.now() - days * 86_400_000;

  const [user, prices] = await Promise.all([resolveUser(usernameQuery), warera.getPrices()]);
  const txs = await warera.paginateTransactions(
    { userId: user._id, transactionType: 'trading' },
    { cutoffMs, maxPages: 25 }
  );

  const map = new Map();
  for (const tx of txs) {
    const code = tx.itemCode;
    if (!code) continue;
    if (!map.has(code)) map.set(code, { code, buyQty: 0, buyCost: 0, sellQty: 0 });
    const rec = map.get(code);
    const qty = Number(tx.quantity || 0);
    const money = Number(tx.money || 0);
    if (tx.buyerId === user._id) {
      rec.buyQty += qty;
      rec.buyCost += money;
    }
    if (tx.sellerId === user._id) {
      rec.sellQty += qty;
    }
  }

  const unsold = [];
  let totalCostBasis = 0;
  let totalMktValue = 0;

  for (const r of map.values()) {
    const netQty = r.buyQty - r.sellQty;
    if (netQty <= 0 || r.buyQty <= 0) continue;
    const avgBuy = r.buyCost / r.buyQty;
    const spot = prices?.[r.code] ?? avgBuy;
    const costBasis = netQty * avgBuy;
    const mktVal = netQty * spot;
    const pnl = mktVal - costBasis;
    const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : 0;
    totalCostBasis += costBasis;
    totalMktValue += mktVal;
    unsold.push({ code: r.code, netQty, avgBuy, spot, pnl, pnlPct, mktVal });
  }

  unsold.sort((a, b) => b.mktVal - a.mktVal);
  const totalPnl = totalMktValue - totalCostBasis;

  const lines = unsold.map(
    (u, idx) =>
      `**${idx + 1}.** ${fmtItem(u.code)} • Stok: **${fmtInt(u.netQty)}** | Avg Buy: **${fmtNum(u.avgBuy, 3)} G** | Spot: **${fmtNum(u.spot, 3)} G** | P/L: **${fmtSigned(u.pnl, 2)} G** (${fmtPct(u.pnlPct)})`
  );

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: totalPnl >= 0 ? 0x10b981 : 0xf59e0b,
    title: `📦 Unsold Stock & Avg Buy — ${user.username} (${days}d · ${unsold.length} item)`,
    blocks: lines,
    separator: '\n',
    emptyText: '_Tidak ada stok beli bersih (unsold stock) dalam rentang hari ini._',
    fields: [
      { name: '💵 Total Cost Basis', value: fmtMoney(totalCostBasis, 2), inline: true },
      { name: '🏷️ Nilai Pasar Saat Ini', value: fmtMoney(totalMktValue, 2), inline: true },
      { name: '📈 Unrealized P/L', value: fmtSigned(totalPnl, 2, '$'), inline: true },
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
            (p) => `stock_page:${user._id}:${days}:${p}`,
            'stock_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * Feature 9: Daily Item Market P&L by Equipment Type (`pnl` / `lpnl username [days] [choose]`)
 */
export async function buildEquipmentPnl(usernameQuery, daysInput = 1, isChoose = false) {
  const days = Math.max(1, Math.min(7, parseInt(daysInput, 10) || 1));
  const cutoffMs = Date.now() - days * 86_400_000;

  const [user, prices] = await Promise.all([resolveUser(usernameQuery), warera.getPrices()]);
  const scrapsPrice = prices?.scraps || 0.25;

  const txs = await warera.paginateTransactions(
    {
      userId: user._id,
      transactionType: ['itemMarket', 'craftItem', 'dismantleItem'],
    },
    { cutoffMs, maxPages: 30 }
  );

  const slots = new Map();
  const ensureSlot = (slot) => {
    if (!slots.has(slot)) {
      slots.set(slot, {
        slot,
        crafted: 0,
        craftScraps: 0,
        dismantled: 0,
        dismantleScraps: 0,
        soldCount: 0,
        salesMoney: 0,
        soldCraftEquivScraps: 0,
      });
    }
    return slots.get(slot);
  };

  for (const tx of txs) {
    const itemCode = tx.item?.code || tx.itemCode || '';
    const { slot, tier } = getEquipTierAndSlot(itemCode);
    const st = ensureSlot(slot);

    if (tx.transactionType === 'craftItem') {
      st.crafted += 1;
      const baseScraps = Number(tx.quantity || CRAFT_SCRAPS_BY_TIER[tier] || 6);
      st.craftScraps += isChoose ? baseScraps * 2 : baseScraps;
    } else if (tx.transactionType === 'dismantleItem') {
      st.dismantled += 1;
      st.dismantleScraps += Number(tx.quantity || 0);
    } else if (tx.transactionType === 'itemMarket' && tx.sellerId === user._id) {
      st.soldCount += 1;
      st.salesMoney += Number(tx.money || 0);
      const baseScraps = CRAFT_SCRAPS_BY_TIER[tier] || 6;
      st.soldCraftEquivScraps += isChoose ? baseScraps * 2 : baseScraps;
    }
  }

  let totalSales = 0;
  let totalCost = 0;
  const rows = [];

  for (const st of slots.values()) {
    if (st.soldCount === 0 && st.crafted === 0) continue;
    const effectiveScraps =
      st.crafted > 0
        ? Math.max(0, st.craftScraps - st.dismantleScraps)
        : st.soldCraftEquivScraps;
    const costMoney = effectiveScraps * scrapsPrice;
    const pnl = st.salesMoney - costMoney;
    totalSales += st.salesMoney;
    totalCost += costMoney;

    rows.push(
      `**${st.slot.toUpperCase()}** • Sold: \`${st.soldCount}\` (**${fmtMoney(st.salesMoney)}**) | Craft: \`${st.crafted}\` / Dismantle: \`${st.dismantled}\` | Cost: **${fmtMoney(costMoney)}** | P/L: **${fmtSigned(pnl, 2, '$')}**`
    );
  }

  const netPnl = totalSales - totalCost;
  const embed = new EmbedBuilder()
    .setColor(netPnl >= 0 ? 0x10b981 : 0xef4444)
    .setTitle(`🛠️ Equipment Market P&L — ${user.username} (${days}d)`)
    .setDescription(
      `Mode Craft Cost: **${isChoose ? 'Choose Slot (2x Scraps)' : 'Random Craft (1x Scraps)'}** • Harga Scraps: **$${fmtNum(scrapsPrice, 3)}**\n\n` +
        (rows.length ? rows.join('\n') : '_Tidak ada aktivitas craft atau penjualan equipment pada periode ini._')
    )
    .addFields(
      { name: '💰 Total Market Sales', value: fmtMoney(totalSales, 2), inline: true },
      { name: '♻️ Est. Craft Cost', value: fmtMoney(totalCost, 2), inline: true },
      { name: '📊 Net Equipment P/L', value: fmtSigned(netPnl, 2, '$'), inline: true }
    )
    .setTimestamp();

  return { embeds: [embed] };
}
