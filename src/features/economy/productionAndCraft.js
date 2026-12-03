import {
  ActionRowBuilder,
  AttachmentBuilder,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from 'discord.js';
import { warera } from '../../api/wareraClient.js';
import {
  resolveCountry,
  resolveItemCode,
  resolveUser,
  resolveUsersMap,
} from '../../api/resolvers.js';
import {
  fmtNum,
  fmtInt,
  fmtMoney,
  fmtSigned,
  fmtItem,
  countryFlag,
} from '../../utils/format.js';
import {
  renderDonationImage,
  renderEmployeeMovesImage,
} from '../../utils/charts.js';
import {
  buildChunkedEmbedPages,
  buildPaginationRow,
} from '../../utils/discordSafe.js';

/**
 * Helper: calculate net value ($ per 1 Production Point) for every producible item.
 * For manufactured products with `productionNeeds`, deducts raw material market cost!
 */
export function computeItemValuePerPP(cfg, prices) {
  const result = new Map();
  const items = cfg?.items || {};

  for (const [code, meta] of Object.entries(items)) {
    if (!meta.productionPoints || !meta.isTradable) continue;
    const outPrice = prices?.[code];
    if (outPrice === undefined) continue;

    let inputCostPerUnit = 0;
    if (meta.productionNeeds) {
      for (const [rawCode, rawQty] of Object.entries(meta.productionNeeds)) {
        inputCostPerUnit += (prices?.[rawCode] || 0) * Number(rawQty);
      }
    }

    const netPerUnit = outPrice - inputCostPerUnit;
    const netPerPP = netPerUnit / Number(meta.productionPoints);
    result.set(code, {
      code,
      type: meta.type,
      ppPerUnit: Number(meta.productionPoints),
      outPrice,
      inputCostPerUnit,
      netPerUnit,
      netPerPP,
    });
  }
  return result;
}

/**
 * Feature 11: Most Profitable Items for Automated Engine (`ae` / `!ae [level]`, AE 1-7)
 * Shows ALL producible items (no 12-item cap!) safely split across embeds!
 */
export async function buildAeProfitability(aeInput = 7, page = 1) {
  const aeLevel = Math.max(1, Math.min(7, parseInt(aeInput, 10) || 7));
  const [cfg, prices] = await Promise.all([warera.getGameConfig(), warera.getPrices()]);

  const aeCfg = cfg?.upgradesConfig?.automatedEngine?.levels?.[String(aeLevel)];
  const dailyPP = aeCfg?.stats?.dailyProd || aeLevel * 24;
  const ppMap = computeItemValuePerPP(cfg, prices);

  const ranked = [...ppMap.values()]
    .map((it) => {
      const unitsPerDay = dailyPP / it.ppPerUnit;
      const dailyNet = dailyPP * it.netPerPP;
      const dailyGross = unitsPerDay * it.outPrice;
      const dailyRawCost = unitsPerDay * it.inputCostPerUnit;
      return { ...it, unitsPerDay, dailyNet, dailyGross, dailyRawCost };
    })
    .sort((a, b) => b.dailyNet - a.dailyNet);

  const lines = ranked.map(
    (r, idx) =>
      `**#${idx + 1}** ${fmtItem(r.code)} — **${fmtMoney(r.dailyNet, 2)}/day** (\`$${fmtNum(r.netPerPP, 4)}/PP\`)\n   └ Output: \`${fmtNum(r.unitsPerDay, 2)} unit\` (${fmtMoney(r.dailyGross)}) | Bahan: ${fmtMoney(r.dailyRawCost)}`
  );

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0x10b981,
    title: `⚙️ Automated Engine Profitability — AE Level ${aeLevel} (${dailyPP} PP/day · ${ranked.length} item)`,
    blocks: lines,
    separator: '\n',
    footerText: 'Profit bersih harian sudah dikurangi biaya bahan baku (productionNeeds) harga pasar',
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
            (p) => `ae_page:${aeLevel}:${p}`,
            'ae_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * Feature 12: Daily Factory Income (`factory` / `!factory username [item]`)
 * Combines AE + NPC Employees (minus wages & manager) + Self-Work, showing ALL companies safely!
 */
export async function buildFactoryIncome(usernameQuery, itemQuery = null, page = 1) {
  const [user, cfg, prices] = await Promise.all([
    resolveUser(usernameQuery),
    warera.getGameConfig(),
    warera.getPrices(),
  ]);

  const ppMap = computeItemValuePerPP(cfg, prices);
  const sortedItems = [...ppMap.values()].sort((a, b) => b.netPerPP - a.netPerPP);
  const chosenCode =
    itemQuery && itemQuery !== 'auto'
      ? await resolveItemCode(itemQuery, { tradableOnly: true })
      : null;
  const selfWorkItem = (chosenCode && ppMap.get(chosenCode)) || sortedItems[0];

  // Fetch player's companies
  const compRes = await warera.call('company.getCompanies', { userId: user._id, perPage: 50 });
  const companyIds = compRes?.items || [];

  const [companies, rosters] = await Promise.all([
    warera.batch(companyIds.map((companyId) => ({ procedure: 'company.getById', input: { companyId }, ttlMs: 30_000 }))),
    warera.batch(
      companyIds.map((companyId) => ({
        procedure: 'employee.getCompanyRoster',
        input: { companyId },
        ttlMs: 30_000,
      }))
    ),
  ]);

  let totalAeDaily = 0;
  let totalEmpNetDaily = 0;
  let totalWagesDaily = 0;
  const compLines = [];

  companyIds.forEach((cid, i) => {
    const comp = companies[i];
    const roster = rosters[i];
    if (!comp) return;

    const isDisabled = Boolean(comp.disabledAt);
    const itemMeta = ppMap.get(comp.itemCode);
    const netPerPP = itemMeta?.netPerPP || 0;

    const aeLvl = comp.activeUpgradeLevels?.automatedEngine || 1;
    const aeDailyPP = isDisabled
      ? 0
      : cfg?.upgradesConfig?.automatedEngine?.levels?.[String(aeLvl)]?.stats?.dailyProd || aeLvl * 24;
    const aeDailyMoney = aeDailyPP * netPerPP;

    const hourlyEmpPP = isDisabled ? 0 : roster?.hourly?.production || 0;
    const hourlyWage = isDisabled ? 0 : (roster?.hourly?.wageCost || 0) + (roster?.hourly?.managerCost || 0);
    const empDailyMoney = hourlyEmpPP * 24 * netPerPP - hourlyWage * 24;

    totalAeDaily += aeDailyMoney;
    totalEmpNetDaily += empDailyMoney;
    totalWagesDaily += hourlyWage * 24;

    const disabledTag = isDisabled ? ' _(Nonaktif)_' : '';
    compLines.push(
      `**${compLines.length + 1}.** 🏭 **${comp.name}** (${fmtItem(comp.itemCode)})${disabledTag} • AE Lv.${aeLvl}: **${fmtMoney(aeDailyMoney)}** | NPC (${roster?.employees?.length || 0}): **${fmtSigned(empDailyMoney, 2, '$')}**/d`
    );
  });

  // Self-work: energy regen per hour * 24 / energyCostPerAction (10) * production skill total
  const hourlyEnergy = user.skills?.energy?.hourlyBarRegen || 10;
  const energyPerWork = cfg?.user?.energyCostPerAction || 10;
  const prodPerWork = user.skills?.production?.total || 30;
  const dailyWorkActions = (hourlyEnergy * 24) / energyPerWork;
  const dailySelfPP = dailyWorkActions * prodPerWork;
  const dailySelfMoney = dailySelfPP * (selfWorkItem?.netPerPP || 0);

  const grandTotal = totalAeDaily + totalEmpNetDaily + dailySelfMoney;

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0x0ea5e9,
    title: `🏭 Daily Factory Income — ${user.username} (${compLines.length} perusahaan)`,
    blocks: compLines,
    separator: '\n',
    emptyText: '_Pemain belum memiliki perusahaan._',
    fields: [
      { name: '⚙️ Automated Engine (24h)', value: fmtMoney(totalAeDaily, 2), inline: true },
      {
        name: '👷 NPC Employees Net (24h)',
        value: `${fmtSigned(totalEmpNetDaily, 2, '$')}\n_(Wages: ${fmtMoney(totalWagesDaily, 2)})_`,
        inline: true,
      },
      {
        name: `🔨 Self-Work (${selfWorkItem?.code || '-'})`,
        value: `${fmtMoney(dailySelfMoney, 2)}\n_(${fmtInt(dailySelfPP)} PP/day)_`,
        inline: true,
      },
      {
        name: '💰 Estimasi Total Net Income Harian',
        value: `**${fmtMoney(grandTotal, 2)} / hari**`,
        inline: false,
      },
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
            (p) => `factory_page:${user._id}:${chosenCode || 'auto'}:${p}`,
            'factory_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * Feature 13: Suggestions to Move/Swap Employees Between Companies (`moves` / `lmoves username`)
 * Sent with an auto-generated PNG image!
 */
export async function buildEmployeeMoves(usernameQuery) {
  const [user, cfg, prices] = await Promise.all([
    resolveUser(usernameQuery),
    warera.getGameConfig(),
    warera.getPrices(),
  ]);
  const ppMap = computeItemValuePerPP(cfg, prices);

  const compRes = await warera.call('company.getCompanies', { userId: user._id, perPage: 50 });
  const companyIds = compRes?.items || [];

  const [companies, rosters] = await Promise.all([
    warera.batch(companyIds.map((companyId) => ({ procedure: 'company.getById', input: { companyId }, ttlMs: 25_000 }))),
    warera.batch(
      companyIds.map((companyId) => ({
        procedure: 'employee.getCompanyRoster',
        input: { companyId },
        ttlMs: 25_000,
      }))
    ),
  ]);

  const compList = [];
  const allEmployees = [];

  companyIds.forEach((cid, i) => {
    const c = companies[i];
    const r = rosters[i];
    if (!c || !r) return;
    const netPerPP = ppMap.get(c.itemCode)?.netPerPP || 0;
    const aeLvl = c.activeUpgradeLevels?.automatedEngine || 1;
    const engineMult = r.hourly?.engineMultiplier || 1;
    const cap = r.hourly?.cap || 0;
    const emps = r.employees || [];
    const hourlyNet = (r.hourly?.production || 0) * netPerPP - (r.hourly?.wageCost || 0) - (r.hourly?.managerCost || 0);

    const compEntry = {
      id: cid,
      name: c.name,
      itemCode: c.itemCode,
      aeLevel: aeLvl,
      engineMult,
      netPerPP,
      cap,
      workerCount: emps.length,
      hourlyProd: r.hourly?.production || 0,
      dailyNet: hourlyNet * 24,
    };
    compList.push(compEntry);

    for (const emp of emps) {
      allEmployees.push({ emp, comp: compEntry });
    }
  });

  // Estimate hourly $ contribution of placing `emp` in `targetComp`
  const evalEmpInComp = (emp, targetComp) => {
    const baseProd = emp.breakdown?.production?.total || emp.base?.production || emp.estimate?.production || 1;
    const curItemSpec = emp.specializations?.[emp.estimate?.itemCode] || 0;
    const targetItemSpec = emp.specializations?.[targetComp.itemCode] || 0;
    // Trait item match bonus (+10% when trait arg matches target itemCode)
    const hasTargetTrait = (emp.traits || []).some((t) => t.arg === targetComp.itemCode);
    const hasCurTrait = (emp.traits || []).some((t) => t.arg === emp.estimate?.itemCode);
    const specMultiplier = 1 + (targetItemSpec - curItemSpec) * 0.02 + (hasTargetTrait ? 0.08 : 0) - (hasCurTrait ? 0.08 : 0);

    const baseHourlyPP =
      (emp.estimate?.production || baseProd) *
      (targetComp.engineMult / Math.max(0.1, allEmployees.find((x) => x.emp._id === emp._id)?.comp.engineMult || 1)) *
      Math.max(0.7, specMultiplier);

    return baseHourlyPP * targetComp.netPerPP - (emp.wage || 0);
  };

  const currentDailyNet = compList.reduce((s, c) => s + c.dailyNet, 0);
  const suggestions = [];
  const usedEmpIds = new Set();

  // 1. Check direct MOVES into companies with open capacity (`workerCount < cap`)
  for (const item of allEmployees) {
    if (usedEmpIds.has(item.emp._id)) continue;
    const curVal = evalEmpInComp(item.emp, item.comp);
    let bestTarget = null;
    let bestGainHr = 0;

    for (const target of compList) {
      if (target.id === item.comp.id || target.workerCount >= target.cap) continue;
      const gainHr = evalEmpInComp(item.emp, target) - curVal;
      if (gainHr > bestGainHr + 0.01) {
        bestGainHr = gainHr;
        bestTarget = target;
      }
    }

    if (bestTarget && bestGainHr * 24 >= 0.25) {
      usedEmpIds.add(item.emp._id);
      bestTarget.workerCount += 1;
      item.comp.workerCount -= 1;
      suggestions.push({
        kind: 'MOVE',
        title: `${item.emp.name}: ${item.comp.name} (${item.comp.itemCode}) -> ${bestTarget.name} (${bestTarget.itemCode})`,
        reason: `Slot kosong di ${bestTarget.name} ($${fmtNum(bestTarget.netPerPP, 3)}/PP, AE x${fmtNum(bestTarget.engineMult, 2)})`,
        dailyGain: bestGainHr * 24,
      });
    }
  }

  // 2. Check pairwise SWAPS between different companies
  for (let i = 0; i < allEmployees.length; i++) {
    const a = allEmployees[i];
    if (usedEmpIds.has(a.emp._id)) continue;
    let bestSwap = null;
    let bestSwapGainHr = 0;

    for (let j = i + 1; j < allEmployees.length; j++) {
      const b = allEmployees[j];
      if (usedEmpIds.has(b.emp._id) || a.comp.id === b.comp.id) continue;

      const beforeHr = evalEmpInComp(a.emp, a.comp) + evalEmpInComp(b.emp, b.comp);
      const afterHr = evalEmpInComp(a.emp, b.comp) + evalEmpInComp(b.emp, a.comp);
      const deltaHr = afterHr - beforeHr;

      if (deltaHr > bestSwapGainHr + 0.01) {
        bestSwapGainHr = deltaHr;
        bestSwap = b;
      }
    }

    if (bestSwap && bestSwapGainHr * 24 >= 0.25) {
      usedEmpIds.add(a.emp._id);
      usedEmpIds.add(bestSwap.emp._id);
      suggestions.push({
        kind: 'SWAP',
        title: `${a.emp.name} (${a.comp.name}) <-> ${bestSwap.emp.name} (${bestSwap.comp.name})`,
        reason: `Menempatkan prod lebih tinggi / spesialisasi cocok ke ${a.comp.netPerPP >= bestSwap.comp.netPerPP ? a.comp.itemCode : bestSwap.comp.itemCode}`,
        dailyGain: bestSwapGainHr * 24,
      });
    }
  }

  suggestions.sort((a, b) => b.dailyGain - a.dailyGain);
  const totalGain = suggestions.reduce((s, x) => s + x.dailyGain, 0);
  const projectedDailyNet = currentDailyNet + totalGain;

  const png = renderEmployeeMovesImage({
    username: user.username,
    currentDailyNet,
    projectedDailyNet,
    suggestions,
    companies: compList,
  });

  const safeName = String(user.username || 'user').replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = new AttachmentBuilder(png, { name: `moves-${safeName}.png` });
  const embed = new EmbedBuilder()
    .setColor(suggestions.length ? 0x8b5cf6 : 0x10b981)
    .setTitle(`🔄 Employee Move & Swap Suggestions — ${user.username}`)
    .setDescription(
      suggestions.length
        ? `Ditemukan **${suggestions.length}** rekomendasi rotasi karyawan dengan potensi tambahan **+${fmtMoney(totalGain, 2)}/hari**!`
        : `Susunan **${allEmployees.length}** karyawan di **${compList.length}** perusahaan sudah optimal!`
    )
    .setImage(`attachment://moves-${safeName}.png`)
    .setTimestamp();

  return { embeds: [embed], files: [file] };
}

/**
 * Feature 16: Country Donation Ranking & Daily Breakdown Image (`donation` / `ldonation country [weeks]`)
 */
export async function buildCountryDonations(countryQuery, weeksInput = 1) {
  const weeks = Math.max(1, Math.min(4, parseInt(weeksInput, 10) || 1));
  const country = await resolveCountry(countryQuery);
  const daysSpan = weeks * 7;
  const cutoffMs = Date.now() - daysSpan * 86_400_000;

  const txs = await warera.paginateTransactions(
    { countryId: country._id, transactionType: 'donation' },
    { cutoffMs, maxPages: 30 }
  );

  const byDonor = new Map();
  const byDay = new Map();

  // Pre-seed days so bar chart is continuous
  for (let d = daysSpan - 1; d >= 0; d--) {
    const dayStr = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    byDay.set(dayStr, 0);
  }

  let totalDonated = 0;
  for (const tx of txs) {
    const amt = Number(tx.money || 0);
    if (amt <= 0) continue;
    totalDonated += amt;
    const donorId = tx.buyerId;
    if (donorId) {
      byDonor.set(donorId, (byDonor.get(donorId) || 0) + amt);
    }
    const dayStr = String(tx.createdAt || '').slice(0, 10);
    if (dayStr) {
      byDay.set(dayStr, (byDay.get(dayStr) || 0) + amt);
    }
  }

  const sortedDonors = [...byDonor.entries()]
    .map(([userId, amount]) => ({ userId, amount }))
    .sort((a, b) => b.amount - a.amount);

  const top10Ids = sortedDonors.slice(0, 10).map((d) => d.userId);
  const usersMap = await resolveUsersMap(top10Ids);

  const topDonors = sortedDonors.slice(0, 10).map((d) => ({
    userId: d.userId,
    username: usersMap.get(d.userId)?.username || d.userId.slice(0, 8),
    amount: d.amount,
  }));

  const dailySeries = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, amount]) => ({ day, amount }));

  const png = renderDonationImage({
    countryName: country.name,
    countryCode: country.code,
    weeksLabel: `${weeks} Minggu (${daysSpan} Hari Terakhir)`,
    totalDonated,
    donorCount: sortedDonors.length,
    topDonors,
    dailySeries,
  });

  const file = new AttachmentBuilder(png, { name: `donations-${country.code || 'country'}.png` });
  const embed = new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle(`${countryFlag(country.code)} Country Donation Ranking — ${country.name}`)
    .setDescription(
      `Total Donasi (${weeks} minggu): **${fmtMoney(totalDonated, 2)}** dari **${sortedDonors.length}** donatur.`
    )
    .setImage(`attachment://donations-${country.code || 'country'}.png`)
    .setTimestamp();

  return { embeds: [embed], files: [file] };
}

/**
 * Feature 17: Crafting & Dismantle Calculator (`craft` / `leq [rarity] [choose]`)
 */
const RARITY_TIERS = [
  { key: 'common', tier: 1, label: 'Common (T1)', scraps: 6, emoji: '⚪' },
  { key: 'uncommon', tier: 2, label: 'Uncommon (T2)', scraps: 18, emoji: '🟢' },
  { key: 'rare', tier: 3, label: 'Rare (T3)', scraps: 54, emoji: '🔵' },
  { key: 'epic', tier: 4, label: 'Epic (T4)', scraps: 162, emoji: '🟣' },
  { key: 'legendary', tier: 5, label: 'Legendary (T5)', scraps: 486, emoji: '🟠' },
  { key: 'mythic', tier: 6, label: 'Mythic (T6)', scraps: 1458, emoji: '🔴' },
];

export async function buildCraftingCalculator(selectedRarity = 'all', isChoose = false) {
  const [prices, recentSales] = await Promise.all([
    warera.getPrices(),
    warera.paginateTransactions({ transactionType: 'itemMarket' }, { maxPages: 4 }),
  ]);

  const scrapsPrice = prices?.scraps || 0.25;

  // Average observed market price per tier from recent itemMarket transactions
  const tierMarketPrices = new Map();
  for (const tx of recentSales) {
    const code = tx.item?.code || tx.itemCode || '';
    let tier = null;
    if (code === 'knife') tier = 1;
    else if (code === 'gun') tier = 2;
    else if (code === 'rifle') tier = 3;
    else if (code === 'sniper') tier = 4;
    else if (code === 'tank') tier = 5;
    else if (code === 'jet') tier = 6;
    else {
      const m = code.match(/(\d)$/);
      if (m) tier = parseInt(m[1], 10);
    }
    if (!tier) continue;
    const p = tx.marketAvgPrice || tx.money;
    if (!p) continue;
    if (!tierMarketPrices.has(tier)) tierMarketPrices.set(tier, []);
    tierMarketPrices.get(tier).push(Number(p));
  }

  const filterKey = String(selectedRarity || 'all').toLowerCase();
  const tiers =
    filterKey === 'all'
      ? RARITY_TIERS
      : RARITY_TIERS.filter((t) => t.key === filterKey || `t${t.tier}` === filterKey);

  const lines = (tiers.length ? tiers : RARITY_TIERS).map((t) => {
    const craftScraps = isChoose ? t.scraps * 2 : t.scraps;
    const craftCost = craftScraps * scrapsPrice;
    const dismantleIntact = t.scraps; // 100% of base scraps when state > 0
    const dismantleBroken = Math.floor(t.scraps / 3); // 1/3 when state === 0
    const samples = tierMarketPrices.get(t.tier) || [];
    const avgMkt = samples.length
      ? samples.reduce((a, b) => a + b, 0) / samples.length
      : null;
    const estPnl = avgMkt !== null ? avgMkt - craftCost : null;

    return [
      `${t.emoji} **${t.label}**`,
      `   • Craft: **${fmtInt(craftScraps)}** scraps (**${fmtMoney(craftCost, 2)}**) ${avgMkt !== null ? `| Avg Market: **${fmtMoney(avgMkt, 2)}** (${fmtSigned(estPnl, 2, '$')})` : ''}`,
      `   • Dismantle: Utuh \`+${dismantleIntact}\` scraps (${fmtMoney(dismantleIntact * scrapsPrice)}) | Rusak (0%) \`+${dismantleBroken}\` scraps (${fmtMoney(dismantleBroken * scrapsPrice)})`,
    ].join('\n');
  });

  const select = new StringSelectMenuBuilder()
    .setCustomId(`craft_mode`)
    .setPlaceholder('Pilih Mode Craft (Random 1x vs Choose Slot 2x)')
    .addOptions([
      { label: 'Random Slot Craft (1x Scraps)', value: 'random', default: !isChoose },
      { label: 'Choose Slot Craft (2x Scraps)', value: 'choose', default: isChoose },
    ]);

  const embed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`⚒️ Crafting & Dismantle Calculator (${isChoose ? 'Choose Slot 2x' : 'Random 1x'})`)
    .setDescription(
      `Harga Spot **Scraps**: **$${fmtNum(scrapsPrice, 4)}**\n\n` + lines.join('\n\n')
    )
    .setFooter({ text: 'Pilih menu di bawah untuk mengganti mode Random Craft vs Choose Slot' })
    .setTimestamp();

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
  };
}
