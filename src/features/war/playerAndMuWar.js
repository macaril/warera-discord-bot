import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import { warera } from '../../api/wareraClient.js';
import {
  getCountriesMap,
  resolveMu,
  resolveUser,
  resolveUsersMap,
} from '../../api/resolvers.js';
import {
  countryFlag,
  discordRelTime,
  fmtCompact,
  fmtInt,
  fmtMoney,
  fmtNum,
  fmtPct,
  fmtSignedCompact,
  plainAgo,
  progressBar,
} from '../../utils/format.js';
import {
  buildChunkedEmbedPages,
  buildPaginationRow,
  buildSafeFields,
} from '../../utils/discordSafe.js';

function fmtRemainingTime(isoDate, nowMs = Date.now()) {
  if (!isoDate) return '';
  const diffSec = Math.max(0, Math.floor((new Date(isoDate).getTime() - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtHitDmg(val) {
  if (val >= 1000) return `${(val / 1000).toFixed(2)}K`;
  return `${Math.round(val)}`;
}

function fmtBurstDmg(val) {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(2)}K`;
  return `${Math.round(val)}`;
}

/**
 * Exact WarEra Combat Damage & Hits Potential Calculator
 */
export function computeCombatPotential(user, bonusPct = 0, healthCostPerHit = 10, foodHealRatio = 0.20) {
  const atk = user?.skills?.attack?.total || 50;
  const critChance = Math.min(100, user?.skills?.criticalChance?.total || 0) / 100;
  const critBonus = (user?.skills?.criticalDamages?.total || 100) / 100;
  const precision = Math.min(100, user?.skills?.precision?.total || 75) / 100;

  const bonusMult = 1 + bonusPct / 100;
  const expectedHit =
    atk * bonusMult * (precision * (1 + critChance * critBonus) + (1 - precision) * 0.5);

  const armorEff = user?.skills?.armor?.totalAfterSoftCap ?? user?.skills?.armor?.total ?? 0;
  const dodgeEff = user?.skills?.dodge?.totalAfterSoftCap ?? user?.skills?.dodge?.total ?? 0;
  const effectiveHpPerHit = Math.max(
    0.4,
    healthCostPerHit * (1 - Math.min(95, armorEff) / 100) * (1 - Math.min(95, dodgeEff) / 100)
  );

  const curHp = user?.skills?.health?.currentBarValue || 0;
  const maxHp = user?.skills?.health?.total || 100;
  const curHunger = user?.skills?.hunger?.currentBarValue || 0;

  const immediateHits = Math.floor(curHp / effectiveHpPerHit);
  const foodUnits = Math.round(curHunger);
  const totalHpPool = curHp + foodUnits * (maxHp * foodHealRatio);
  const totalBurstHits = Math.floor(totalHpPool / effectiveHpPerHit);

  return {
    atk,
    critChancePct: critChance * 100,
    critDmgPct: user?.skills?.criticalDamages?.total || 0,
    precisionPct: precision * 100,
    armor: armorEff,
    dodge: dodgeEff,
    expectedHit,
    immediateHits,
    immediateDmg: immediateHits * expectedHit,
    totalBurstHits,
    totalBurstDmg: totalBurstHits * expectedHit,
  };
}

function classifyMuBuild(user) {
  const warLevels =
    (user?.skills?.attack?.level || 0) +
    (user?.skills?.criticalChance?.level || 0) +
    (user?.skills?.criticalDamages?.level || 0) +
    (user?.skills?.armor?.level || 0) +
    (user?.skills?.dodge?.level || 0) +
    (user?.skills?.precision?.level || 0);

  const ecoLevels =
    (user?.skills?.production?.level || 0) +
    (user?.skills?.companies?.level || 0) +
    (user?.skills?.management?.level || 0);

  if (ecoLevels >= 4 && warLevels <= 3) return { key: 'eco', label: '🏭 Eco' };
  if (ecoLevels >= 4 && warLevels >= 4) return { key: 'hybrid', label: '🔀 Hybrid' };
  return { key: 'war', label: '⚔️ War' };
}

/**
 * War Feature 1: Player Spy / ID Card (`idcard` / `lspy username`)
 */
export async function buildPlayerIdCard(usernameQuery) {
  const [user, countriesMap, cfg] = await Promise.all([
    resolveUser(usernameQuery),
    getCountriesMap(),
    warera.getGameConfig(),
  ]);

  const [equip, muObj] = await Promise.all([
    warera.call('inventory.fetchCurrentEquipment', { userId: user._id }, { ttlMs: 20_000 }).catch(() => null),
    user.mu ? warera.call('mu.getById', { muId: user.mu }, { ttlMs: 60_000 }).catch(() => null) : Promise.resolve(null),
  ]);

  const country = countriesMap.get(user.country);
  const flag = countryFlag(country?.code);
  const hpCost = cfg?.battle?.healthCost || 10;
  const combat = computeCombatPotential(user, 0, hpCost);
  const buildInfo = classifyMuBuild(user);

  const hpCur = user.skills?.health?.currentBarValue || 0;
  const hpMax = user.skills?.health?.total || 100;
  const enCur = user.skills?.energy?.currentBarValue || 0;
  const enMax = user.skills?.energy?.total || 100;
  const hgCur = user.skills?.hunger?.currentBarValue || 0;
  const hgMax = user.skills?.hunger?.total || 6;

  const eqSlots = ['weapon', 'helmet', 'chest', 'pants', 'gloves', 'boots', 'ammo'];
  const eqSummary = eqSlots
    .map((s) => {
      const item = equip?.[s];
      if (!item) return null;
      const dur = item.maxState ? ` (${item.state}/${item.maxState})` : item.quantity ? ` ×${item.quantity}` : '';
      return `• **${s}:** \`${item.code}\`${dur}`;
    })
    .filter(Boolean)
    .join('\n');

  const embed = new EmbedBuilder()
    .setColor(0xef4444)
    .setTitle(`🪪 Player ID Card — ${flag} ${user.username}`)
    .setDescription(
      [
        `**Level:** \`${user.leveling?.level ?? '?'}\` (XP: ${fmtInt(user.leveling?.xp)}) • **Build:** ${buildInfo.label}`,
        `**Negara:** ${flag} ${country?.name || 'Unknown'} • **MU:** ${muObj ? `**${muObj.name}**` : '_None_'}`,
        `**Last Online:** ${discordRelTime(user.dates?.lastConnectionAt)} • **Last Work:** ${discordRelTime(user.dates?.lastWorkAt)}`,
      ].join('\n')
    )
    .addFields(
      {
        name: '❤️ Vitals & Bars',
        value: [
          `HP: \`${progressBar(hpCur, hpMax, 5)}\` **${Math.round(hpCur)}/${hpMax}**`,
          `Hunger: \`${progressBar(hgCur, hgMax, 5)}\` **${Math.round(hgCur)}/${hgMax}**`,
          `Energy: \`${progressBar(enCur, enMax, 5)}\` **${Math.round(enCur)}/${enMax}**`,
        ].join('\n'),
        inline: false,
      },
      {
        name: '⚔️ Battle Stats',
        value: [
          `• **Attack:** \`${combat.atk}\``,
          `• **Crit:** \`${fmtNum(combat.critChancePct, 0)}%\` (\`+${combat.critDmgPct}%\` dmg)`,
          `• **Precision:** \`${fmtNum(combat.precisionPct, 0)}%\``,
          `• **Armor / Dodge (Cap):** \`${combat.armor}%\` / \`${combat.dodge}%\``,
        ].join('\n'),
        inline: true,
      },
      {
        name: '💥 Damage Potential (🐟 Cooked Fish)',
        value: [
          `• **Dmg / Hit:** **${fmtHitDmg(combat.expectedHit)}/hit**`,
          `• **Current HP (${combat.immediateHits} hits):** **${fmtBurstDmg(combat.immediateDmg)}**`,
          `• **Full Burst (${combat.totalBurstHits} hits):** **${fmtBurstDmg(combat.totalBurstDmg)}**`,
          `• **Lifetime Dmg:** **${fmtCompact(user.stats?.damagesCount ?? user.rankings?.userDamages?.value ?? 0)}**`,
        ].join('\n'),
        inline: true,
      },
      {
        name: '🎒 Equipped Gear',
        value: eqSummary || '_Tidak ada equipment terpasang_',
        inline: false,
      }
    )
    .setFooter({ text: `User ID: ${user._id} • Wealth: ${fmtCompact(user.stats?.wealth?.total ?? user.rankings?.userWealth?.value ?? 0)} G` })
    .setTimestamp();

  if (user.avatarUrl) embed.setThumbnail(user.avatarUrl);
  return { embeds: [embed] };
}

/**
 * War Feature 2: Spy Military Unit (`mu` / `!mu mu_name`)
 * Splits long member lists across clean stacked embeds (~12 members per embed)
 * so ALL 25/25 members render 100% IN FULL without Discord collapse or 4096-char errors,
 * plus automatic pagination if total content ever exceeds Discord's multi-embed limit!
 */
export async function buildSpyMu(muQuery, bonusPct = 0, page = 1) {
  const [mu, cfg] = await Promise.all([resolveMu(muQuery), warera.getGameConfig()]);
  const memberIds = mu.members || [];
  const hpCost = cfg?.battle?.healthCost || 10;

  const commanderSet = new Set([
    ...(mu.roles?.commanders || []),
    ...(mu.roles?.managers || []),
    mu.user,
  ].filter(Boolean));
  const commanderCount = (mu.roles?.commanders || []).length;

  const users = await warera.batch(
    memberIds.map((userId) => ({
      procedure: 'user.getUserById',
      input: { userId },
      ttlMs: 30_000,
    }))
  );

  const now = Date.now();
  let warCount = 0;
  let ecoCount = 0;
  let hybridCount = 0;
  let totalWealth = 0;
  let active1h = 0;
  let active7d = 0;
  let totalEstDmg = 0;

  const enriched = users.filter(Boolean).map((u) => {
    const pot = computeCombatPotential(u, bonusPct, hpCost, 0.20);
    const build = classifyMuBuild(u);
    if (build.key === 'war') warCount++;
    else if (build.key === 'eco') ecoCount++;
    else hybridCount++;

    const wealth = u.stats?.wealth?.total ?? u.rankings?.userWealth?.value ?? 0;
    totalWealth += wealth;
    totalEstDmg += pot.totalBurstDmg;

    const lastMs = new Date(u.dates?.lastConnectionAt || 0).getTime();
    if (now - lastMs <= 3_600_000) active1h++;
    if (now - lastMs <= 7 * 86_400_000) active7d++;

    const buffEndMs = u.buffs?.buffEndAt ? new Date(u.buffs.buffEndAt).getTime() : 0;
    const debuffEndMs = u.buffs?.debuffEndAt ? new Date(u.buffs.debuffEndAt).getTime() : 0;

    let buffGroup = 'none';
    let buffStatusText = '➖ No buff';
    if (buffEndMs > now) {
      buffGroup = 'pill';
      buffStatusText = `💊 Buff · ${fmtRemainingTime(u.buffs.buffEndAt, now)}`;
    } else if (debuffEndMs > now) {
      buffGroup = 'debuff';
      buffStatusText = `🤢 Debuff · ${fmtRemainingTime(u.buffs.debuffEndAt, now)}`;
    }

    const hpCur = Math.round(u.skills?.health?.currentBarValue || 0);
    const hpMax = u.skills?.health?.total || 100;
    const hgCur = Math.round(u.skills?.hunger?.currentBarValue || 0);
    const hgMax = u.skills?.hunger?.total || 6;
    const roleIcon = commanderSet.has(u._id) ? '👑' : '🔹';

    const textBlock = [
      `${roleIcon} **${u.username}** · Lv ${u.leveling?.level ?? 1} · ${build.label}`,
      `❤️ ${progressBar(hpCur, hpMax, 5)} ${hpCur}/${hpMax} · 🍗 ${progressBar(hgCur, hgMax, 5)} ${hgCur}/${hgMax}`,
      `💥 ${fmtHitDmg(pot.expectedHit)}/hit · 🎯 ${pot.totalBurstHits} hits → **${fmtBurstDmg(pot.totalBurstDmg)}**`,
      `🕒 ${plainAgo(lastMs, now)} · ${buffStatusText}`,
    ].join('\n');

    return {
      user: u,
      lastMs,
      burstDmg: pot.totalBurstDmg,
      buffGroup,
      textBlock,
    };
  });

  // Sort within each group by burst damage descending
  const pillMembers = enriched.filter((m) => m.buffGroup === 'pill').sort((a, b) => b.burstDmg - a.burstDmg);
  const noPillMembers = enriched.filter((m) => m.buffGroup === 'none').sort((a, b) => b.burstDmg - a.burstDmg);
  const debuffMembers = enriched.filter((m) => m.buffGroup === 'debuff').sort((a, b) => b.burstDmg - a.burstDmg);

  const sectionTitle = {
    pill: `**━━━━━━ 💊 Pill (${pillMembers.length}) ━━━━━━**`,
    none: `**━━━━━━ ➖ No pill (${noPillMembers.length}) ━━━━━━**`,
    debuff: `**━━━━━━ 🤢 Debuff (${debuffMembers.length}) ━━━━━━**`,
  };

  // Attach section header directly to the first member of each section so headers are never orphaned across embeds
  const formattedBlocks = [];
  for (const [secKey, arr] of [
    ['pill', pillMembers],
    ['none', noPillMembers],
    ['debuff', debuffMembers],
  ]) {
    arr.forEach((m, i) => {
      if (i === 0) {
        formattedBlocks.push(`${sectionTitle[secKey]}\n\n${m.textBlock}`);
      } else {
        formattedBlocks.push(m.textBlock);
      }
    });
  }

  const bonusLabel = bonusPct > 0 ? `+${bonusPct}%` : 'none';
  const headerSummary = [
    `👥 **${enriched.length}** members · 👑 **${commanderCount}** commanders`,
    `🟢 **${active1h}** active ≤1h · **${active7d}** active (7d)`,
    `⚔️ War **${warCount}** · 🏭 Eco **${ecoCount}** · 🔀 Hybrid **${hybridCount}** · 💰 **${fmtCompact(totalWealth, 1)}**`,
    `🎯 Battle bonus **${bonusLabel}** · 🐟 Cooked Fish · Est. total dmg **${fmtBurstDmg(totalEstDmg)}**`,
  ].join('\n');

  // Split into ~2,150-char embeds so 25 members (~3,800 chars) render in FULL across 2 clean stacked embeds!
  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0xdc2626,
    title: `🎖️ ${mu.name}`,
    header: headerSummary,
    blocks: formattedBlocks,
    separator: '\n\n',
    emptyText: '_MU ini belum memiliki anggota._',
    footerText: `Menampilkan seluruh ${enriched.length}/${memberIds.length} anggota MU ${mu.name}`,
    thumbnail: mu.avatarUrl || null,
    perEmbedMaxChars: 2150,
    maxPageChars: 5200,
  });

  const curPage = Math.max(1, Math.min(totalPages, parseInt(page, 10) || 1));
  const embeds = pages[curPage - 1];

  const bonusChoices = [
    { label: 'Bonus: None', val: 0 },
    { label: '+80%', val: 80 },
    { label: '+90%', val: 90 },
    { label: '+95%', val: 95 },
  ];

  const components = [
    new ActionRowBuilder().addComponents(
      bonusChoices.map((b) =>
        new ButtonBuilder()
          .setCustomId(`mu_bonus:${mu._id}:${b.val}:${curPage}`)
          .setLabel(b.label)
          .setStyle(bonusPct === b.val ? ButtonStyle.Primary : ButtonStyle.Secondary)
      )
    ),
  ];

  if (totalPages > 1) {
    components.push(
      buildPaginationRow(
        curPage,
        totalPages,
        (targetPage) => `mu_page:${mu._id}:${bonusPct}:${targetPage}`,
        'mu_page_noop'
      )
    );
  }

  return { embeds, components };
}

/**
 * War Feature 3: MU Growth (`mugrowth` / `!mugrowth mu_name`)
 * Displays ALL MU members (removed hard 22-member slice!) with safe multi-embed chunking + pagination.
 */
export async function buildMuGrowth(muQuery, page = 1) {
  const mu = await resolveMu(muQuery);
  const memberIds = mu.members || [];

  const users = await warera.batch(
    memberIds.map((userId) => ({
      procedure: 'user.getUserById',
      input: { userId },
      ttlMs: 30_000,
    }))
  );

  const validUsers = users.filter(Boolean);
  const [dmgHists, wealthHists] = await Promise.all([
    warera.batch(
      validUsers.map((u) => ({
        procedure: 'rankingSnapshot.getHistory',
        input: { entityId: u._id, range: '7d', rankingType: 'userDamages' },
        ttlMs: 5 * 60_000,
      }))
    ),
    warera.batch(
      validUsers.map((u) => ({
        procedure: 'rankingSnapshot.getHistory',
        input: { entityId: u._id, range: '7d', rankingType: 'userWealth' },
        ttlMs: 5 * 60_000,
      }))
    ),
  ]);

  let totalMuDmg = 0;
  let totalMuDmgGain = 0;
  let totalMuWealth = 0;
  let totalMuWealthGain = 0;

  const rows = validUsers.map((u, idx) => {
    const curDmg = u.stats?.damagesCount ?? u.rankings?.userDamages?.value ?? 0;
    const curWealth = u.stats?.wealth?.total ?? u.rankings?.userWealth?.value ?? 0;

    const dArr = Array.isArray(dmgHists[idx]) ? dmgHists[idx] : [];
    const wArr = Array.isArray(wealthHists[idx]) ? wealthHists[idx] : [];

    const yestDmg = dArr.length ? dArr[dArr.length - 1].value : curDmg;
    const yestWealth = wArr.length ? wArr[wArr.length - 1].value : curWealth;

    const dmgGain = curDmg - yestDmg;
    const wealthGain = curWealth - yestWealth;

    totalMuDmg += curDmg;
    totalMuDmgGain += dmgGain;
    totalMuWealth += curWealth;
    totalMuWealthGain += wealthGain;

    return {
      username: u.username,
      curDmg,
      dmgGain,
      curWealth,
      wealthGain,
    };
  });

  rows.sort((a, b) => b.dmgGain - a.dmgGain);

  const lines = rows.map(
    (r, idx) =>
      `**${idx + 1}. ${r.username}** • ⚔️ ${fmtCompact(r.curDmg, 1)} (**${fmtSignedCompact(r.dmgGain, 1)}**) | 💰 ${fmtCompact(r.curWealth, 1)} G (**${fmtSignedCompact(r.wealthGain, 1)} G**)`
  );

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0x10b981,
    title: `📈 MU Daily Growth — ${mu.name} (${rows.length} anggota)`,
    blocks: lines,
    separator: '\n',
    emptyText: '_Tidak ada data anggota_',
    fields: [
      {
        name: '⚔️ Total MU Damage (Today Gain)',
        value: `**${fmtCompact(totalMuDmg, 2)}** (**${fmtSignedCompact(totalMuDmgGain, 2)}**)`,
        inline: true,
      },
      {
        name: '💰 Total MU Wealth (Today Gain)',
        value: `**${fmtCompact(totalMuWealth, 2)} G** (**${fmtSignedCompact(totalMuWealthGain, 2)} G**)`,
        inline: true,
      },
    ],
    thumbnail: mu.avatarUrl || null,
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
            (p) => `mugrowth_page:${mu._id}:${p}`,
            'mugrowth_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}

/**
 * War Feature 4: Weekly MU League (`league` / `!league [mu_name]`)
 * Displays ALL group standings AND ALL MU member shares without hitting 1024-char field limits!
 */
export async function buildMuLeague(muQuery = null, page = 1) {
  let mu = null;
  if (muQuery || process.env.MU_ID?.trim()) {
    mu = await resolveMu(muQuery);
  } else {
    const topRank = await warera.call('ranking.getRanking', { rankingType: 'muWeeklyDamages' }, { ttlMs: 60_000 });
    const firstMuId = topRank?.items?.[0]?.mu;
    if (!firstMuId) throw new Error('Sebutkan nama MU (contoh: `league IDNS`) atau isi `MU_ID` di `.env`.');
    mu = await warera.call('mu.getById', { muId: firstMuId }, { ttlMs: 60_000 });
  }

  const leagueData = await warera.call('muLeague.getMuLeague', { muId: mu._id }, { ttlMs: 30_000 });
  if (!leagueData || !leagueData.rows?.length) {
    const embed = new EmbedBuilder()
      .setColor(0x64748b)
      .setTitle(`🏆 Weekly MU League — ${mu.name}`)
      .setDescription(`MU **${mu.name}** belum terdaftar dalam grup liga minggu ini.`);
    return { embeds: [embed] };
  }

  const rows = leagueData.rows || [];
  const shares = [...(leagueData.shares || [])].sort((a, b) => b.points - a.points);

  const [rivalMus, memberMap] = await Promise.all([
    warera.batch(
      rows.map((r) => ({
        procedure: 'mu.getById',
        input: { muId: r.mu },
        ttlMs: 5 * 60_000,
      }))
    ),
    resolveUsersMap(shares.map((s) => s.user)),
  ]);

  const moveIcon = (mv) => (mv === 'up' ? '🔼' : mv === 'down' ? '🔽' : '➖');

  const groupLines = rows.map((r, i) => {
    const name = rivalMus[i]?.name || r.mu.slice(0, 8);
    const isMe = r.mu === mu._id;
    const potTxt = r.pot ? ` • 🎁 ${fmtMoney(r.pot.money, 0)}${r.pot.case1 ? ` +${r.pot.case1}📦` : ''}` : '';
    const line = `${moveIcon(r.move)} \`#${r.rank}\` **${name}** — **${fmtCompact(r.points, 2)}** pts${potTxt}`;
    return isMe ? `👉 ${line}` : line;
  });

  const shareLines = shares.map((s, idx) => {
    const uname = memberMap.get(s.user)?.username || s.user.slice(0, 8);
    const rewardTxt = s.reward ? ` → **${fmtMoney(s.reward.money, 1)}**` : '';
    return `**#${idx + 1}** **${uname}** — \`${fmtPct(s.share * 100, 1, false)}\` (${fmtCompact(s.points, 1)} pts)${rewardTxt}`;
  });

  const me = leagueData.me;
  const topHeader = [
    `Divisi: **${me?.division ?? '-'}** (x${me?.multiplier ?? 1}) • Posisi Saat Ini: **#${me?.rank ?? '-'}** (${moveIcon(me?.move)} **${String(me?.move || '').toUpperCase()}**) • Berakhir ${discordRelTime(leagueData.weekEndsAt)}`,
    '',
    `📊 **Klasemen Grup & Hadiah (${rows.length} MU)**`,
    ...(groupLines.length ? groupLines : ['-']),
  ].join('\n');

  const shareSectionBlocks = shareLines.length
    ? shareLines.map((line, i) =>
        i === 0 ? `👥 **Kontribusi & Jatah Seluruh Anggota (${shareLines.length})**\n${line}` : line
      )
    : ['👥 **Kontribusi & Jatah Anggota**\n_Belum ada poin minggu ini_'];

  const { pages, totalPages } = buildChunkedEmbedPages({
    color: 0xf59e0b,
    title: `🏆 Weekly MU League — ${mu.name} (${leagueData.yearWeek})`,
    header: topHeader,
    blocks: shareSectionBlocks,
    separator: '\n',
    thumbnail: mu.avatarUrl || null,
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
            (p) => `league_page:${mu._id}:${p}`,
            'league_noop'
          ),
        ]
      : [];

  return { embeds: pages[curPage - 1], components };
}
