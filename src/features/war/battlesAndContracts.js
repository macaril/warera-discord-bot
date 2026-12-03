import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from 'discord.js';
import { warera } from '../../api/wareraClient.js';
import {
  getCountriesMap,
  resolveCountry,
  resolveMu,
  resolveUsersMap,
} from '../../api/resolvers.js';
import {
  countryFlag,
  discordRelTime,
  fmtCompact,
  fmtMoney,
  fmtNum,
  progressBar,
} from '../../utils/format.js';
import {
  buildChunkedEmbedPages,
  buildPaginationRow,
} from '../../utils/discordSafe.js';

/**
 * Helper to fetch all currently active battles (paginating up to 100 active battles) enriched with country & region metadata.
 */
async function fetchActiveBattlesEnriched() {
  const [firstRes, countriesMap, regionsObj] = await Promise.all([
    warera.call('battle.getBattles', { isActive: true, limit: 50 }, { ttlMs: 10_000 }),
    getCountriesMap(),
    warera.getRegionsObject(),
  ]);

  const items = [...(firstRes?.items || [])];
  if (firstRes?.nextCursor) {
    const secondRes = await warera
      .call('battle.getBattles', { isActive: true, limit: 50, cursor: firstRes.nextCursor }, { ttlMs: 10_000 })
      .catch(() => null);
    if (secondRes?.items?.length) {
      items.push(...secondRes.items);
    }
  }

  return items.map((b) => {
    const atkCountry = countriesMap.get(b.attacker?.country);
    const defCountry = countriesMap.get(b.defender?.country);
    const defRegion = regionsObj?.[b.defender?.region];
    return {
      battle: b,
      atkCountry,
      defCountry,
      defRegion,
      label: `${atkCountry?.name || 'Attacker'} vs ${defCountry?.name || 'Defender'} (${defRegion?.code || 'Region'})`,
    };
  });
}

/**
 * Build interactive Live War Card payload for a specific `battleId` (plus optional list of sibling battles for menu).
 */
export async function buildWarCardByBattleId(battleId, siblingBattles = null) {
  const [battle, live, countriesMap, regionsObj, cfg, topAtk, topDef] = await Promise.all([
    warera.call('battle.getById', { battleId }),
    warera.call('battle.getLiveBattleData', { battleId }),
    getCountriesMap(),
    warera.getRegionsObject(),
    warera.getGameConfig(),
    warera
      .call('battleRanking.getRanking', {
        battleId,
        dataType: 'damage',
        type: 'user',
        side: 'attacker',
        limit: 3,
      })
      .catch(() => null),
    warera
      .call('battleRanking.getRanking', {
        battleId,
        dataType: 'damage',
        type: 'user',
        side: 'defender',
        limit: 3,
      })
      .catch(() => null),
  ]);

  if (!battle) throw new Error(`Battle \`${battleId}\` tidak ditemukan.`);

  const allActive = siblingBattles || (await fetchActiveBattlesEnriched());
  const atkC = countriesMap.get(battle.attacker?.country);
  const defC = countriesMap.get(battle.defender?.country);
  const reg = regionsObj?.[battle.defender?.region];

  const atkFlag = countryFlag(atkC?.code);
  const defFlag = countryFlag(defC?.code);

  const ptsToWin = cfg?.battle?.pointsToWinRound || 600;
  const atkPts = live?.round?.attackerPoints ?? battle.currentRound?.attacker?.points ?? 0;
  const defPts = live?.round?.defenderPoints ?? battle.currentRound?.defender?.points ?? 0;
  const atkDmg = live?.round?.attackerDamages ?? battle.currentRound?.attacker?.damages ?? 0;
  const defDmg = live?.round?.defenderDamages ?? battle.currentRound?.defender?.damages ?? 0;
  const roundNum = battle.currentRound?.number || (battle.rounds?.length ?? 1);
  const nextTick = live?.round?.nextTickAt;

  // Resolve top hitter usernames
  const hitterIds = [
    ...(topAtk?.items || []).map((x) => x.user || x.entityId),
    ...(topDef?.items || []).map((x) => x.user || x.entityId),
  ].filter(Boolean);
  const usersMap = await resolveUsersMap(hitterIds);

  const fmtTop = (arr) =>
    (arr || [])
      .slice(0, 3)
      .map((x, idx) => {
        const uid = x.user || x.entityId;
        const uname = usersMap.get(uid)?.username || String(uid || '').slice(0, 8);
        return `\`#${idx + 1}\` **${uname}** — ${fmtCompact(x.value || x.damage || 0, 1)}`;
      })
      .join('\n') || '_Belum ada hit_';

  const embed = new EmbedBuilder()
    .setColor(battle.isActive ? 0xef4444 : 0x64748b)
    .setTitle(`⚔️ ${atkFlag} ${atkC?.name || 'Attacker'}  vs  ${defFlag} ${defC?.name || 'Defender'}`)
    .setDescription(
      [
        `📍 **Target Region:** \`${reg?.code || battle.defender?.region}\` • **Ronde:** \`#${roundNum}\` • **Status:** ${battle.isActive ? '🟢 LIVE' : '⏹️ Selesai'}`,
        `🏆 **Skor Ronde (Butuh ${battle.roundsToWin || 2}):** ${atkFlag} **${battle.attacker?.wonRoundsCount || 0}** — **${battle.defender?.wonRoundsCount || 0}** ${defFlag}`,
        nextTick ? `⏱️ **Tick Berikutnya:** ${discordRelTime(nextTick)} (+${live?.round?.actualTickPoints || 1} pt)` : '',
      ]
        .filter(Boolean)
        .join('\n')
    )
    .addFields(
      {
        name: `🗡️ Attacker — ${atkFlag} ${atkC?.name || 'Attacker'}`,
        value: [
          `Ground: \`${progressBar(atkPts, ptsToWin, 8)}\` **${atkPts}/${ptsToWin}**`,
          `Round Dmg: **${fmtCompact(atkDmg, 2)}**`,
          `**Top Hitters:**\n${fmtTop(topAtk?.items)}`,
        ].join('\n'),
        inline: true,
      },
      {
        name: `🛡️ Defender — ${defFlag} ${defC?.name || 'Defender'}`,
        value: [
          `Ground: \`${progressBar(defPts, ptsToWin, 8)}\` **${defPts}/${ptsToWin}**`,
          `Round Dmg: **${fmtCompact(defDmg, 2)}**`,
          `**Top Hitters:**\n${fmtTop(topDef?.items)}`,
        ].join('\n'),
        inline: true,
      }
    )
    .setFooter({ text: `Battle ID: ${battle._id}` })
    .setTimestamp();

  const components = [];

  if (allActive.length > 0) {
    // Ensure currently viewed battle is included in the <=25 select menu window
    let menuItems = allActive.slice(0, 25);
    if (!menuItems.some((x) => x.battle._id === battle._id)) {
      const curItem = allActive.find((x) => x.battle._id === battle._id);
      if (curItem) menuItems = [curItem, ...allActive.slice(0, 24)];
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('war_switch')
      .setPlaceholder('🔀 Ganti ke Battle Aktif Lainnya...')
      .addOptions(
        menuItems.map((item) => ({
          label: item.label.slice(0, 100),
          description: `Ronde #${item.battle.currentRound?.number || 1} | Skor ${item.battle.attacker?.wonRoundsCount || 0}-${item.battle.defender?.wonRoundsCount || 0}`.slice(0, 100),
          value: item.battle._id,
          default: item.battle._id === battle._id,
        }))
      );
    components.push(new ActionRowBuilder().addComponents(menu));
  }

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`war_refresh:${battle._id}`)
      .setLabel('🔄 Refresh')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`war_mercdmg:${battle._id}`)
      .setLabel('💰 Cek Merc Dmg')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('war_delete')
      .setLabel('🗑️ Delete')
      .setStyle(ButtonStyle.Danger)
  );
  components.push(btnRow);

  return { embeds: [embed], components };
}

/**
 * War Feature 5: War Card by Country (`war` / `!war country [vs country2]`)
 */
export async function buildWarByCountry(country1Query, country2Query = null) {
  const [c1, c2, allActive] = await Promise.all([
    resolveCountry(country1Query),
    country2Query ? resolveCountry(country2Query) : Promise.resolve(null),
    fetchActiveBattlesEnriched(),
  ]);

  let filtered = allActive.filter(
    (x) => x.battle.attacker?.country === c1._id || x.battle.defender?.country === c1._id
  );
  if (c2) {
    filtered = filtered.filter(
      (x) => x.battle.attacker?.country === c2._id || x.battle.defender?.country === c2._id
    );
  }

  if (!filtered.length) {
    const embed = new EmbedBuilder()
      .setColor(0x64748b)
      .setTitle(`🕊️ Tidak Ada Battle Aktif — ${countryFlag(c1.code)} ${c1.name}${c2 ? ` vs ${countryFlag(c2.code)} ${c2.name}` : ''}`)
      .setDescription('Saat ini tidak ada pertempuran aktif untuk negara tersebut. Gunakan command `wars` untuk melihat seluruh perang aktif di dunia.');
    return { embeds: [embed] };
  }

  return buildWarCardByBattleId(filtered[0].battle._id, filtered.length > 1 ? filtered : allActive);
}

/**
 * War Feature 6: List of Every Active War Right Now (`wars` / `!wars`)
 * Supports unlimited active wars via 20-per-page pagination + synced Select Menu (Discord max 25 options) + multi-embed stacking!
 */
export async function buildActiveWarsList(page = 1) {
  const allActive = await fetchActiveBattlesEnriched();

  if (!allActive.length) {
    const embed = new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle('🕊️ Dunia Sedang Damai')
      .setDescription('Tidak ada pertempuran aktif saat ini.');
    return { embeds: [embed] };
  }

  const perPage = 20; // Keeps Select Menu <= 20 options (Discord limit 25) & splits cleanly across embeds
  const totalPages = Math.max(1, Math.ceil(allActive.length / perPage));
  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const startIdx = (curPage - 1) * perPage;
  const pageBattles = allActive.slice(startIdx, startIdx + perPage);

  const blocks = pageBattles.map((item, i) => {
    const globalIdx = startIdx + i + 1;
    const b = item.battle;
    const af = countryFlag(item.atkCountry?.code);
    const df = countryFlag(item.defCountry?.code);
    const atkD = b.currentRound?.attacker?.damages || 0;
    const defD = b.currentRound?.defender?.damages || 0;
    return `**${globalIdx}.** ${af} **${item.atkCountry?.name || '?'}** \`[${b.attacker?.wonRoundsCount || 0}]\` vs \`[${b.defender?.wonRoundsCount || 0}]\` ${df} **${item.defCountry?.name || '?'}** (\`${item.defRegion?.code || '-'}\`)\n   └ Ronde #${b.currentRound?.number || 1}: 🗡️ ${fmtCompact(atkD, 1)} vs 🛡️ ${fmtCompact(defD, 1)}`;
  });

  const { pages: embedGroups } = buildChunkedEmbedPages({
    color: 0xef4444,
    title: `🌍 Daftar Perang & Battle Aktif (${allActive.length})${totalPages > 1 ? ` — Hal. ${curPage}/${totalPages}` : ''}`,
    blocks,
    separator: '\n',
    footerText: 'Pilih salah satu battle pada menu di bawah untuk membuka Live War Card interaktif',
    perEmbedMaxChars: 2100,
    maxPageChars: 5200,
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('war_switch')
    .setPlaceholder(`📋 Pilih Battle (${startIdx + 1}–${startIdx + pageBattles.length}) untuk Live War Card...`)
    .addOptions(
      pageBattles.map((item, i) => ({
        label: `#${startIdx + i + 1} ${item.label}`.slice(0, 100),
        description: `Skor ${item.battle.attacker?.wonRoundsCount || 0}-${item.battle.defender?.wonRoundsCount || 0} | Region ${item.defRegion?.code || '-'}`.slice(0, 100),
        value: item.battle._id,
      }))
    );

  const components = [new ActionRowBuilder().addComponents(menu)];
  if (totalPages > 1) {
    components.push(
      buildPaginationRow(
        curPage,
        totalPages,
        (p) => `wars_page:${p}`,
        'wars_noop'
      )
    );
  }

  return {
    embeds: embedGroups[0],
    components,
  };
}

/**
 * War Feature 7: Open Mercenary Contract Auctions (`contracts` / `!contracts [mu_name]`)
 * Shows ALL open mercenary contracts (up to 50+) with multi-embed chunking + pagination!
 */
export async function buildMercContracts(muQuery = null, page = 1) {
  const [auctionsRes, countriesMap] = await Promise.all([
    warera.call('mercenaryContractAuction.getActiveAuctions', { limit: 50 }),
    getCountriesMap(),
  ]);

  const items = auctionsRes?.items || [];
  let mu = null;
  let eligibilityMap = null;

  const effectiveMuQuery = muQuery && muQuery !== 'none' ? muQuery : null;
  if (effectiveMuQuery || (!muQuery && process.env.MU_ID?.trim())) {
    mu = await resolveMu(effectiveMuQuery).catch(() => null);
    if (mu && items.length > 0) {
      eligibilityMap = await warera
        .call('mercenaryContractAuction.getBidEligibility', {
          muId: mu._id,
          auctionIds: items.map((a) => a._id),
        })
        .catch(() => null);
    }
  }

  const lines = items.map((a, idx) => {
    const c = countriesMap.get(a.forCountry || a.country);
    const flag = countryFlag(c?.code);
    const elig = eligibilityMap?.[a._id];
    const eligBadge = mu
      ? elig?.blockedReason === null
        ? ' • ✅ **BISA BID**'
        : ` • ❌ _Blocked (${elig?.blockedReason || 'N/A'})_`
      : '';

    return [
      `**#${idx + 1}** ${flag} **${c?.name || 'Unknown'}** (\`${a.forCountrySide}\`) — Budget: **${fmtMoney(a.budget, 1)}**`,
      `   └ Rate: **$${fmtNum(a.currentPerK, 3)}/1k dmg** | Min Dmg: **${fmtCompact(a.minimumDamage, 1)}** | Bids: \`${a.bids?.length || 0}\` | Exp: ${discordRelTime(a.expiresAt)}${eligBadge}`,
    ].join('\n');
  });

  const footerText = mu
    ? `Menampilkan seluruh ${items.length} kontrak & status kelayakan bid untuk MU ${mu.name}`
    : 'Tips: ketik nama MU (atau isi MU_ID di .env) untuk melihat kontrak mana yang bisa di-bid!';

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0xf59e0b,
    title: `📜 Open Mercenary Contract Auctions (${items.length})${mu ? ` — Cek MU: ${mu.name}` : ''}`,
    blocks: lines,
    separator: '\n\n',
    emptyText: '_Saat ini tidak ada lelang kontrak mercenary yang sedang terbuka._',
    footerText,
    perEmbedMaxChars: 2100,
    maxPageChars: 5000,
  });

  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const components =
    totalPages > 1
      ? [
          buildPaginationRow(
            curPage,
            totalPages,
            (p) => `contracts_page:${mu?._id || 'none'}:${p}`,
            'contracts_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * War Feature 8: Estimated Mercenary-Contract Damage Still to Come (`mercdmg` / `!mercdmg`)
 */
export async function buildMercDamageByBattleId(battleId) {
  const [battle, live, wonRes, activeRes, atkMuRank, defMuRank, countriesMap] = await Promise.all([
    warera.call('battle.getById', { battleId }),
    warera.call('battle.getLiveBattleData', { battleId }),
    warera.call('mercenaryContractAuction.getPaginatedAuctions', { battleId, status: 'won', limit: 50 }),
    warera.call('mercenaryContractAuction.getPaginatedAuctions', { battleId, status: 'active', limit: 50 }),
    warera
      .call('battleRanking.getRanking', { battleId, dataType: 'damage', type: 'mu', side: 'attacker', limit: 50 })
      .catch(() => null),
    warera
      .call('battleRanking.getRanking', { battleId, dataType: 'damage', type: 'mu', side: 'defender', limit: 50 })
      .catch(() => null),
    getCountriesMap(),
  ]);

  if (!battle) throw new Error('Battle tidak ditemukan.');

  const muDealtAtk = new Map((atkMuRank?.items || []).map((x) => [x.mu || x.entityId, Number(x.value || x.damage || 0)]));
  const muDealtDef = new Map((defMuRank?.items || []).map((x) => [x.mu || x.entityId, Number(x.value || x.damage || 0)]));

  const calcSide = (side, dealtMap) => {
    const won = (wonRes?.items || []).filter((a) => a.forCountrySide === side);
    const open = (activeRes?.items || []).filter((a) => a.forCountrySide === side);

    let contractedTarget = 0;
    let remainingWonDmg = 0;
    const usedMuOffset = new Map();

    for (const c of won) {
      const targetDmg =
        c.currentPerK > 0
          ? Math.max(c.minimumDamage || 0, ((c.currentPayout || c.budget || 0) / c.currentPerK) * 1000)
          : c.minimumDamage || 0;
      contractedTarget += targetDmg;

      const winningBid = c.bids?.[c.bids.length - 1];
      const winnerMu = c.winnerMu || winningBid?.mu;
      const totalMuDmg = winnerMu ? dealtMap.get(winnerMu) || 0 : 0;
      const alreadyCounted = winnerMu ? usedMuOffset.get(winnerMu) || 0 : 0;
      const availDealt = Math.max(0, totalMuDmg - alreadyCounted);
      const consumed = Math.min(targetDmg, availDealt);
      if (winnerMu) usedMuOffset.set(winnerMu, alreadyCounted + consumed);

      remainingWonDmg += Math.max(0, targetDmg - consumed);
    }

    let openPipelineDmg = 0;
    for (const o of open) {
      const est = o.currentPerK > 0 ? (o.budget / o.currentPerK) * 1000 : o.minimumDamage || 0;
      openPipelineDmg += est;
    }

    return {
      wonCount: won.length,
      openCount: open.length,
      contractedTarget,
      remainingWonDmg,
      openPipelineDmg,
    };
  };

  const atkEst = calcSide('attacker', muDealtAtk);
  const defEst = calcSide('defender', muDealtDef);

  const curAtk = live?.round?.attackerDamages ?? battle.currentRound?.attacker?.damages ?? 0;
  const curDef = live?.round?.defenderDamages ?? battle.currentRound?.defender?.damages ?? 0;

  const projAtk = curAtk + atkEst.remainingWonDmg + atkEst.openPipelineDmg * 0.5;
  const projDef = curDef + defEst.remainingWonDmg + defEst.openPipelineDmg * 0.5;

  const atkC = countriesMap.get(battle.attacker?.country);
  const defC = countriesMap.get(battle.defender?.country);
  const af = countryFlag(atkC?.code);
  const df = countryFlag(defC?.code);

  const projectedLeader =
    projAtk > projDef * 1.03
      ? `${af} **${atkC?.name}** unggul **+${fmtCompact(projAtk - projDef, 2)}** dmg`
      : projDef > projAtk * 1.03
        ? `${df} **${defC?.name}** unggul **+${fmtCompact(projDef - projAtk, 2)}** dmg`
        : '⚖️ **Sangat Ketat (Swing Round)** — Keputusan Mod Krusial!';

  const embed = new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle(`🎯 Proyeksi Mercenary Damage — ${af} ${atkC?.name} vs ${df} ${defC?.name}`)
    .setDescription(`Estimasi sisa damage kontrak mercenary yang belum masuk pada ronde berjalan:\n🔮 **Proyeksi Ronde:** ${projectedLeader}`)
    .addFields(
      {
        name: `🗡️ Attacker (${af} ${atkC?.name})`,
        value: [
          `• Round Dmg Saat Ini: **${fmtCompact(curAtk, 2)}**`,
          `• Kontrak Aktif (${atkEst.wonCount}): Sisa **+${fmtCompact(atkEst.remainingWonDmg, 2)}**`,
          `• Lelang Terbuka (${atkEst.openCount}): Pipeline **+${fmtCompact(atkEst.openPipelineDmg, 2)}**`,
          `• **Proyeksi Akhir:** **~${fmtCompact(projAtk, 2)}**`,
        ].join('\n'),
        inline: true,
      },
      {
        name: `🛡️ Defender (${df} ${defC?.name})`,
        value: [
          `• Round Dmg Saat Ini: **${fmtCompact(curDef, 2)}**`,
          `• Kontrak Aktif (${defEst.wonCount}): Sisa **+${fmtCompact(defEst.remainingWonDmg, 2)}**`,
          `• Lelang Terbuka (${defEst.openCount}): Pipeline **+${fmtCompact(defEst.openPipelineDmg, 2)}**`,
          `• **Proyeksi Akhir:** **~${fmtCompact(projDef, 2)}**`,
        ].join('\n'),
        inline: true,
      }
    )
    .setFooter({ text: `Battle ID: ${battle._id} • Proyeksi menghitung 100% sisa kontrak won + 50% lelang aktif` })
    .setTimestamp();

  return { embeds: [embed] };
}

export async function buildMercDamage(country1Query, country2Query = null) {
  const [c1, c2, allActive] = await Promise.all([
    resolveCountry(country1Query),
    country2Query ? resolveCountry(country2Query) : Promise.resolve(null),
    fetchActiveBattlesEnriched(),
  ]);

  let filtered = allActive.filter(
    (x) => x.battle.attacker?.country === c1._id || x.battle.defender?.country === c1._id
  );
  if (c2) {
    filtered = filtered.filter(
      (x) => x.battle.attacker?.country === c2._id || x.battle.defender?.country === c2._id
    );
  }

  if (!filtered.length) {
    throw new Error(`Tidak ada battle aktif yang melibatkan **${c1.name}**${c2 ? ` vs **${c2.name}**` : ''}.`);
  }

  return buildMercDamageByBattleId(filtered[0].battle._id);
}
