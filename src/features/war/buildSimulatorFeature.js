import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import { optimizePlayerBuilds } from './buildOptimizer.js';
import { renderBuildSimulatorCard } from '../../utils/buildCardRenderer.js';
import { fmtCompact, fmtNum } from '../../utils/format.js';

const COLOR_DOTS = {
  none: '⬛',
  grey: '⬜',
  green: '🟩',
  blue: '🟦',
  purple: '🟪',
  gold: '🟨',
  red: '🟥',
  knife: '⬜',
  gun: '🟩',
  rifle: '🟦',
  sniper: '🟪',
  tank: '🟨',
  jet: '🟥',
};

export async function buildPlayerBuildSimulation(
  usernameQuery,
  roleInput = 'soldier',
  battleBonusPct = 70
) {
  const sim = await optimizePlayerBuilds(usernameQuery, roleInput, battleBonusPct);
  const { role, player, builds } = sim;
  const isSoldier = role === 'soldier';

  const png = await renderBuildSimulatorCard(sim);
  const safeUser = String(player.user.username || 'player').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `build-${safeUser}-${role}.png`;
  const file = new AttachmentBuilder(png, { name: fileName });

  const summaryLines = builds.map((b, i) => {
    const wpn = b.gearItems[0];
    const wpnTxt = `${COLOR_DOTS[wpn.tierKey] || '⬜'} **${wpn.marketName}**`;
    const armorDots = b.gearItems
      .slice(1)
      .map((g) => COLOR_DOTS[g.tierKey] || '⬛')
      .join('');
    const effPer1M = Number.isFinite(b.costPer1M) ? `${Math.round(b.costPer1M)}/1M` : 'N/A';

    if (isSoldier) {
      return `**#${i + 1}** 💥 **${fmtCompact(b.totalDamage, 2)} DMG/d** · ⚖️ \`${effPer1M}\` · ${wpnTxt} ${armorDots} · Net: \`${b.netCost <= 0 ? `+${fmtNum(Math.abs(b.netCost), 1)}G profit` : `-${fmtNum(b.netCost, 1)}G/d`}\``;
    }
    return `**#${i + 1}** 💰 **${b.dailyProfit >= 0 ? '+' : ''}${fmtNum(b.dailyProfit, 1)} G/d** · 📦 **${fmtNum(b.casesPerDay, 1)} Cases/d** · ${wpnTxt} ${armorDots} · 💥 ${fmtCompact(b.totalDamage, 2)}`;
  });

  const allianceTxt = player.allianceBuffParts?.length
    ? player.allianceBuffParts.join(' · ')
    : 'None';

  const embed = new EmbedBuilder()
    .setColor(isSoldier ? 0xef4444 : 0xa855f7)
    .setTitle(
      `${isSoldier ? '⚔️ Soldier' : '🎁 Looter'} Build Simulator — ${player.user.username} (Lv.${player.level})`
    )
    .setDescription(
      [
        `🎯 **Battle Bonus:** \`+${battleBonusPct}%\` · 🎖️ **Rank Bonus:** \`+${fmtNum(player.rankBonusPct, 1)}%\` · 🧠 **Budget:** \`${player.level * 4} SP\`${player.prestigePoints > 0 ? ` + \`${player.prestigePoints} PP\`` : ''}`,
        `🚩 **Alliance Buff:** \`${allianceTxt}\` · 🏆 **Battle Loot:** \`Single-Battle\``,
        '',
        ...summaryLines,
      ].join('\n')
    )
    .setImage(`attachment://${fileName}`)
    .setFooter({
      text: isSoldier
        ? 'Urutan 3 build optimal naik berdasarkan efisiensi Cost / 1M Damage (Auto Cost)'
        : 'Mode Looter (No Pill) mengoptimalkan perolehan Case & Profit harian',
    })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`build_role:${player.user._id}:soldier:${battleBonusPct}`)
      .setLabel('⚔️ Soldier (Damage & Cost/1M)')
      .setStyle(isSoldier ? ButtonStyle.Danger : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`build_role:${player.user._id}:looter:${battleBonusPct}`)
      .setLabel('🎁 Looter (Cases & Profit)')
      .setStyle(!isSoldier ? ButtonStyle.Primary : ButtonStyle.Secondary)
  );

  return {
    embeds: [embed],
    files: [file],
    components: [row],
  };
}
