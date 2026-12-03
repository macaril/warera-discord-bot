import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import {
  buildEquipmentPnl,
  buildSpyCheck,
  buildTradeSummary,
  buildUnsoldInventory,
} from '../features/economy/playerEconomy.js';
import {
  buildAllItemCodes,
  buildMarketOverview,
  buildOrderBook,
  buildOrderQueuePos,
  buildPlayerOpenOrders,
  buildPriceHistory,
  buildTopGainersLosers,
  buildTopHolders,
} from '../features/economy/marketIntel.js';
import {
  buildAeProfitability,
  buildCountryDonations,
  buildCraftingCalculator,
  buildEmployeeMoves,
  buildFactoryIncome,
} from '../features/economy/productionAndCraft.js';
import {
  buildMuGrowth,
  buildMuLeague,
  buildPlayerIdCard,
  buildSpyMu,
} from '../features/war/playerAndMuWar.js';
import { buildPlayerBuildSimulation } from '../features/war/buildSimulatorFeature.js';
import {
  buildActiveWarsList,
  buildMercContracts,
  buildMercDamage,
  buildWarByCountry,
} from '../features/war/battlesAndContracts.js';

function parseVsCountries(args = []) {
  const joined = args.join(' ').trim();
  if (!joined) return { c1: null, c2: null };
  const parts = joined.split(/\s+vs\s+/i);
  if (parts.length >= 2) {
    return { c1: parts[0].trim(), c2: parts[1].trim() };
  }
  return { c1: joined, c2: null };
}

export function buildHelpPayload(category = 'economy') {
  const prefix = process.env.BOT_PREFIX || '!';
  const isEco = category !== 'war';

  const ecoLines = [
    `• \`/spy <username> [days]\` atau \`${prefix}spy <user> [1-30]\` — Cek wealth, damage, last online & perbandingan hari sebelumnya`,
    `• \`/trade <username> [period]\` atau \`${prefix}trade <user> [days/alltime]\` — Ringkasan jual/beli, P/L, & Top 3 untung/rugi`,
    `• \`/stock <username> [days]\` atau \`${prefix}stock <user> [1-7]\` — Rata-rata harga beli stok belum terjual`,
    `• \`/holders <item> [days]\` atau \`${prefix}holders <item> [1-14]\` — Top 10 penimbun item + avg buy & P/L`,
    `• \`/orderbook <item>\` atau \`${prefix}ob <item>\` — Order book buy/sell item`,
    `• \`/queue <username> <item> [side]\` atau \`${prefix}pos <user> <item> [buy/sell]\` — Posisi antrean order pemain`,
    `• \`/orders <username> [item]\` atau \`${prefix}orders <user> [item]\` — Semua open order pemain & posisi antrean`,
    `• \`/history <item> [days]\` atau \`${prefix}history <item> [1-30]\` — Grafik harga PNG & jam terbaik jual`,
    `• \`/movers [range]\` atau \`${prefix}movers [6h/1d/7d]\` — Top 5 item naik & turun tertinggi`,
    `• \`/pnl <username> [days] [choose]\` atau \`${prefix}pnl <user> [1-7] [choose]\` — P&L harian jual/craft equipment`,
    `• \`/market\` atau \`${prefix}market\` — Spread, volume 24j & best buy/sell semua item`,
    `• \`/ae [level]\` atau \`${prefix}ae [1-7]\` — Item paling profit untuk Automated Engine`,
    `• \`/factory <username> [item]\` atau \`${prefix}factory <user> [item]\` — Pendapatan harian pabrik (AE + NPC + Selfwork)`,
    `• \`/moves <username>\` atau \`${prefix}moves <user>\` — Rekomendasi pindah/tukar karyawan (gambar PNG)`,
    `• \`/items\` atau \`${prefix}items\` — Daftar seluruh kode item & harga pasar`,
    `• \`/donation <country> [weeks]\` atau \`${prefix}donation <negara> [1-4]\` — Ranking donasi negara & grafik harian (PNG)`,
    `• \`/craft [rarity] [choose]\` atau \`${prefix}craft\` — Kalkulator crafting & dismantle equipment`,
  ];

  const warLines = [
    `• \`/build <username> <soldier/looter>\` atau \`${prefix}build <username> <soldier/looter>\` — Simulasi 3 Build Optimal (contoh: \`${prefix}build macaril soldier\`)`,
    `• \`/idcard <username>\` atau \`${prefix}idcard <user>\` — Kartu identitas tempur: vitals, gear, stats & potensi damage`,
    `• \`/mu <mu_name>\` atau \`${prefix}mu <nama_mu>\` — Spy MU: aktivitas, HP, hunger, build & tombol simulasi bonus`,
    `• \`/mugrowth <mu_name>\` atau \`${prefix}mugrowth <nama_mu>\` — Pertumbuhan damage & wealth harian tiap anggota MU`,
    `• \`/league [mu_name]\` atau \`${prefix}league [nama_mu]\` — Klasemen liga mingguan MU, promosi/degradasi & jatah hadiah`,
    `• \`/war <country> [opponent]\` atau \`${prefix}war <negara> [vs <negara2>]\` — Live War Card interaktif (Refresh, Switch, Delete)`,
    `• \`/wars\` atau \`${prefix}wars\` — Daftar semua perang aktif saat ini + menu buka Live War Card`,
    `• \`/contracts [mu_name]\` atau \`${prefix}contracts [nama_mu]\` — Lelang kontrak mercenary terbuka & status kelayakan bid`,
    `• \`/mercdmg <country> [opponent]\` atau \`${prefix}mercdmg <negara> [vs <negara2>]\` — Estimasi sisa damage kontrak mercenary & proyeksi ronde`,
  ];

  const embed = new EmbedBuilder()
    .setColor(isEco ? 0x10b981 : 0xef4444)
    .setTitle(isEco ? '💰 WarEra Bot — Economy Guide' : '⚔️ WarEra Bot — War Guide')
    .setDescription((isEco ? ecoLines : warLines).join('\n'))
    .setFooter({ text: `Mendukung Slash Command (/) maupun Prefix Command (${prefix})` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('help_tab:economy')
      .setLabel('💰 Economy Guide')
      .setStyle(isEco ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('help_tab:war')
      .setLabel('⚔️ War Guide')
      .setStyle(!isEco ? ButtonStyle.Danger : ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

export const COMMANDS = [
  // ================= HELP =================
  {
    name: 'help',
    aliases: ['commands', 'guide', 'menu', 'spylist'],
    slash: new SlashCommandBuilder()
      .setName('help')
      .setDescription('Tampilkan panduan lengkap fitur Economy & War Bot')
      .addStringOption((o) =>
        o
          .setName('category')
          .setDescription('Pilih kategori panduan')
          .addChoices(
            { name: 'Economy Guide', value: 'economy' },
            { name: 'War Guide', value: 'war' }
          )
      ),
    runSlash: async (i) => buildHelpPayload(i.options.getString('category') || 'economy'),
    runPrefix: async (args) => buildHelpPayload(args[0]?.toLowerCase() === 'war' ? 'war' : 'economy'),
  },

  // ================= ECONOMY GUIDE =================
  {
    name: 'spy',
    aliases: ['sc', 'check'],
    slash: new SlashCommandBuilder()
      .setName('spy')
      .setDescription('Cek total wealth, damage, last online & perbandingan hari sebelumnya (1-30 hari)')
      .addStringOption((o) => o.setName('username').setDescription('Username atau User ID pemain').setRequired(true))
      .addIntegerOption((o) => o.setName('days').setDescription('Rentang hari perbandingan (default 1, maks 30)').setMinValue(1).setMaxValue(30)),
    runSlash: (i) => buildSpyCheck(i.options.getString('username', true), i.options.getInteger('days') ?? 1),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `spy <username> [days]`');
      const maybeDays = /^\d+$/.test(args[args.length - 1]) && args.length > 1 ? parseInt(args.pop(), 10) : 1;
      return buildSpyCheck(args.join(' '), maybeDays);
    },
  },
  {
    name: 'trade',
    aliases: ['st', 'trades', 'tradesummary'],
    slash: new SlashCommandBuilder()
      .setName('trade')
      .setDescription('Ringkasan trading pemain: jual, beli, untung/rugi & Top 3 item untung/rugi')
      .addStringOption((o) => o.setName('username').setDescription('Username atau User ID pemain').setRequired(true))
      .addStringOption((o) => o.setName('period').setDescription('Jumlah hari (misal 1, 7, 30) atau ketik alltime')),
    runSlash: (i) => buildTradeSummary(i.options.getString('username', true), i.options.getString('period') || '1'),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `trade <username> [days/alltime]`');
      const last = args[args.length - 1]?.toLowerCase();
      const hasPeriod = args.length > 1 && (/^\d+$/.test(last) || last === 'alltime' || last === 'all');
      const period = hasPeriod ? args.pop() : '1';
      return buildTradeSummary(args.join(' '), period);
    },
  },
  {
    name: 'stock',
    aliases: ['inv', 'unsold'],
    slash: new SlashCommandBuilder()
      .setName('stock')
      .setDescription('Rata-rata harga beli stok item yang belum terjual (1-7 hari)')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true))
      .addIntegerOption((o) => o.setName('days').setDescription('Rentang hari (default 1, maks 7)').setMinValue(1).setMaxValue(7)),
    runSlash: (i) => buildUnsoldInventory(i.options.getString('username', true), i.options.getInteger('days') ?? 1),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `stock <username> [days]`');
      const days = args.length > 1 && /^\d+$/.test(args[args.length - 1]) ? parseInt(args.pop(), 10) : 1;
      return buildUnsoldInventory(args.join(' '), days);
    },
  },
  {
    name: 'holders',
    aliases: ['holder', 'whales'],
    slash: new SlashCommandBuilder()
      .setName('holders')
      .setDescription('Top 10 penimbun (stockpilers) per item + avg buy price & P/L (1-14 hari)')
      .addStringOption((o) => o.setName('item').setDescription('Kode item (misal bread, steel, scraps)').setRequired(true))
      .addIntegerOption((o) => o.setName('days').setDescription('Rentang hari (default 3, maks 14)').setMinValue(1).setMaxValue(14)),
    runSlash: (i) => buildTopHolders(i.options.getString('item', true), i.options.getInteger('days') ?? 3),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `holders <item_code> [days]`');
      return buildTopHolders(args[0], args[1] || 3);
    },
  },
  {
    name: 'orderbook',
    aliases: ['ob', 'book'],
    slash: new SlashCommandBuilder()
      .setName('orderbook')
      .setDescription('Lihat order book Buy & Sell untuk sebuah item')
      .addStringOption((o) => o.setName('item').setDescription('Kode item').setRequired(true)),
    runSlash: (i) => buildOrderBook(i.options.getString('item', true)),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `orderbook <item_code>`');
      return buildOrderBook(args[0]);
    },
  },
  {
    name: 'queue',
    aliases: ['pos', 'position'],
    slash: new SlashCommandBuilder()
      .setName('queue')
      .setDescription('Lihat posisi antrean order pemain di order book item')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true))
      .addStringOption((o) => o.setName('item').setDescription('Kode item').setRequired(true))
      .addStringOption((o) =>
        o
          .setName('side')
          .setDescription('Filter sisi order')
          .addChoices({ name: 'Buy', value: 'buy' }, { name: 'Sell', value: 'sell' })
      ),
    runSlash: (i) =>
      buildOrderQueuePos(
        i.options.getString('username', true),
        i.options.getString('item', true),
        i.options.getString('side')
      ),
    runPrefix: (args) => {
      if (args.length < 2) throw new Error('Format: `queue <username> <item> [buy/sell]`');
      const last = args[args.length - 1]?.toLowerCase();
      const side = last === 'buy' || last === 'sell' ? args.pop() : null;
      const item = args.pop();
      return buildOrderQueuePos(args.join(' '), item, side);
    },
  },
  {
    name: 'orders',
    aliases: ['od', 'openorders'],
    slash: new SlashCommandBuilder()
      .setName('orders')
      .setDescription('Lihat seluruh open order pemain beserta posisi antreannya')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true))
      .addStringOption((o) => o.setName('item').setDescription('Opsional: filter kode item tertentu')),
    runSlash: (i) => buildPlayerOpenOrders(i.options.getString('username', true), i.options.getString('item')),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `orders <username> [item]`');
      if (args.length === 1) return buildPlayerOpenOrders(args[0], null);
      return buildPlayerOpenOrders(args[0], args[1]);
    },
  },
  {
    name: 'history',
    aliases: ['chart', 'pricehistory'],
    slash: new SlashCommandBuilder()
      .setName('history')
      .setDescription('Grafik riwayat harga item & rekomendasi waktu terbaik menjual (1-30 hari)')
      .addStringOption((o) => o.setName('item').setDescription('Kode item').setRequired(true))
      .addIntegerOption((o) => o.setName('days').setDescription('Rentang hari (1-30, default 14)').setMinValue(1).setMaxValue(30)),
    runSlash: (i) => buildPriceHistory(i.options.getString('item', true), i.options.getInteger('days') ?? 14),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `history <item_code> [days]`');
      return buildPriceHistory(args[0], args[1] || 14);
    },
  },
  {
    name: 'movers',
    aliases: ['topgl', 'tgl', 'gainers'],
    slash: new SlashCommandBuilder()
      .setName('movers')
      .setDescription('Top 5 item kenaikan tertinggi (Gainers) & penurunan terdalam (Losers)')
      .addStringOption((o) => o.setName('range').setDescription('Rentang waktu seperti 6h, 1d (default), 7d, 30d')),
    runSlash: (i) => buildTopGainersLosers(i.options.getString('range') || '1d'),
    runPrefix: (args) => buildTopGainersLosers(args[0] || '1d'),
  },
  {
    name: 'pnl',
    aliases: ['profit', 'eqpnl'],
    slash: new SlashCommandBuilder()
      .setName('pnl')
      .setDescription('Profit & Loss harian Item Market per tipe equipment (biaya craft vs penjualan)')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true))
      .addIntegerOption((o) => o.setName('days').setDescription('Rentang hari (1-7, default 1)').setMinValue(1).setMaxValue(7))
      .addBooleanOption((o) => o.setName('choose').setDescription('Gunakan perhitungan biaya Choose Slot (2x scraps)')),
    runSlash: (i) =>
      buildEquipmentPnl(
        i.options.getString('username', true),
        i.options.getInteger('days') ?? 1,
        i.options.getBoolean('choose') ?? false
      ),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `pnl <username> [days] [choose]`');
      let isChoose = false;
      if (args[args.length - 1]?.toLowerCase() === 'choose') {
        isChoose = true;
        args.pop();
      }
      const days = args.length > 1 && /^\d+$/.test(args[args.length - 1]) ? parseInt(args.pop(), 10) : 1;
      return buildEquipmentPnl(args.join(' '), days, isChoose);
    },
  },
  {
    name: 'market',
    aliases: ['mkt', 'prices'],
    slash: new SlashCommandBuilder()
      .setName('market')
      .setDescription('Tabel ringkasan pasar semua item: Best Buy, Best Sell, Spread % & Volume 24j'),
    runSlash: () => buildMarketOverview(),
    runPrefix: () => buildMarketOverview(),
  },
  {
    name: 'ae',
    aliases: ['prod', 'engine'],
    slash: new SlashCommandBuilder()
      .setName('ae')
      .setDescription('Daftar item paling menguntungkan untuk Automated Engine (AE Level 1-7)')
      .addIntegerOption((o) => o.setName('level').setDescription('Level AE (1-7, default 7)').setMinValue(1).setMaxValue(7)),
    runSlash: (i) => buildAeProfitability(i.options.getInteger('level') ?? 7),
    runPrefix: (args) => buildAeProfitability(args[0] || 7),
  },
  {
    name: 'factory',
    aliases: ['income', 'companies'],
    slash: new SlashCommandBuilder()
      .setName('factory')
      .setDescription('Estimasi pendapatan pabrik harian pemain: AE + NPC Karyawan + Selfwork')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true))
      .addStringOption((o) => o.setName('item').setDescription('Opsional: item target untuk perhitungan Selfwork')),
    runSlash: (i) => buildFactoryIncome(i.options.getString('username', true), i.options.getString('item')),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `factory <username> [item]`');
      return buildFactoryIncome(args[0], args[1] || null);
    },
  },
  {
    name: 'moves',
    aliases: ['swap', 'workforce'],
    slash: new SlashCommandBuilder()
      .setName('moves')
      .setDescription('Saran rotasi/tukar karyawan antar perusahaan pemain (dikirim sebagai gambar PNG)')
      .addStringOption((o) => o.setName('username').setDescription('Username pemain').setRequired(true)),
    runSlash: (i) => buildEmployeeMoves(i.options.getString('username', true)),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `moves <username>`');
      return buildEmployeeMoves(args.join(' '));
    },
  },
  {
    name: 'items',
    aliases: ['itemcodes', 'codes'],
    slash: new SlashCommandBuilder()
      .setName('items')
      .setDescription('Daftar lengkap semua kode item WarEra beserta harga pasar'),
    runSlash: () => buildAllItemCodes(),
    runPrefix: () => buildAllItemCodes(),
  },
  {
    name: 'donation',
    aliases: ['donations', 'donasi'],
    slash: new SlashCommandBuilder()
      .setName('donation')
      .setDescription('Ranking donasi kas negara & rincian harian dalam gambar PNG (1-4 minggu)')
      .addStringOption((o) => o.setName('country').setDescription('Nama negara atau kode ISO 2 huruf (misal indonesia / id)').setRequired(true))
      .addIntegerOption((o) => o.setName('weeks').setDescription('Jumlah minggu (1-4, default 1)').setMinValue(1).setMaxValue(4)),
    runSlash: (i) => buildCountryDonations(i.options.getString('country', true), i.options.getInteger('weeks') ?? 1),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `donation <country> [weeks]`');
      const weeks = args.length > 1 && /^\d+$/.test(args[args.length - 1]) ? parseInt(args.pop(), 10) : 1;
      return buildCountryDonations(args.join(' '), weeks);
    },
  },
  {
    name: 'craft',
    aliases: ['eq', 'dismantle'],
    slash: new SlashCommandBuilder()
      .setName('craft')
      .setDescription('Kalkulator biaya crafting & hasil dismantle equipment')
      .addStringOption((o) =>
        o
          .setName('rarity')
          .setDescription('Filter rarity tertentu')
          .addChoices(
            { name: 'Semua Rarity', value: 'all' },
            { name: 'Common (T1)', value: 'common' },
            { name: 'Uncommon (T2)', value: 'uncommon' },
            { name: 'Rare (T3)', value: 'rare' },
            { name: 'Epic (T4)', value: 'epic' },
            { name: 'Legendary (T5)', value: 'legendary' },
            { name: 'Mythic (T6)', value: 'mythic' }
          )
      )
      .addBooleanOption((o) => o.setName('choose').setDescription('Mode Choose Slot (2x scraps)')),
    runSlash: (i) =>
      buildCraftingCalculator(i.options.getString('rarity') || 'all', i.options.getBoolean('choose') ?? false),
    runPrefix: (args) => {
      const isChoose = args.some((a) => a.toLowerCase() === 'choose');
      const rarity = args.find((a) => a.toLowerCase() !== 'choose') || 'all';
      return buildCraftingCalculator(rarity, isChoose);
    },
  },

  // ================= WAR GUIDE =================
  {
    name: 'build',
    aliases: [],
    slash: new SlashCommandBuilder()
      .setName('build')
      .setDescription('Simulasi 3 Build Optimal pemain (Soldier Cost/1M atau Looter Cases, Battle Bonus 70%)')
      .addStringOption((o) => o.setName('username').setDescription('Username atau User ID pemain').setRequired(true))
      .addStringOption((o) =>
        o
          .setName('mode')
          .setDescription('Pilih tipe build: soldier atau looter')
          .setRequired(true)
          .addChoices(
            { name: '⚔️ soldier (Optimal Cost/1M & Damage)', value: 'soldier' },
            { name: '🎁 looter (Case Farming & Profit)', value: 'looter' }
          )
      ),
    runSlash: (i) =>
      buildPlayerBuildSimulation(
        i.options.getString('username', true),
        i.options.getString('mode', true),
        70
      ),
    runPrefix: (args) => {
      if (args.length < 2) {
        throw new Error('Format: `!build <username> <soldier/looter>` (contoh: `!build macaril soldier`)');
      }
      const modeArg = args[args.length - 1]?.toLowerCase();
      if (modeArg !== 'soldier' && modeArg !== 'looter') {
        throw new Error('Mode harus `soldier` atau `looter` (contoh: `!build macaril soldier` atau `!build macaril looter`)');
      }
      const username = args.slice(0, -1).join(' ');
      return buildPlayerBuildSimulation(username, modeArg, 70);
    },
  },
  {
    name: 'idcard',
    aliases: ['profile', 'vitals', 'card'],
    slash: new SlashCommandBuilder()
      .setName('idcard')
      .setDescription('Kartu identitas tempur pemain: vitals, equipment, stats & potensi damage')
      .addStringOption((o) => o.setName('username').setDescription('Username atau User ID pemain').setRequired(true)),
    runSlash: (i) => buildPlayerIdCard(i.options.getString('username', true)),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `idcard <username>`');
      return buildPlayerIdCard(args.join(' '));
    },
  },
  {
    name: 'mu',
    aliases: ['spymu'],
    slash: new SlashCommandBuilder()
      .setName('mu')
      .setDescription('Spy Military Unit: aktivitas anggota, HP, hunger, build & potensi damage')
      .addStringOption((o) => o.setName('mu_name').setDescription('Nama atau ID Military Unit').setRequired(true)),
    runSlash: (i) => buildSpyMu(i.options.getString('mu_name', true), 0),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `mu <mu_name>` (atau `mu growth <mu_name>`)');
      if (args[0].toLowerCase() === 'growth' && args.length > 1) {
        return buildMuGrowth(args.slice(1).join(' '));
      }
      return buildSpyMu(args.join(' '), 0);
    },
  },
  {
    name: 'mugrowth',
    aliases: ['mg'],
    slash: new SlashCommandBuilder()
      .setName('mugrowth')
      .setDescription('Pertumbuhan harian MU: total damage & wealth tiap anggota + kenaikan hari ini')
      .addStringOption((o) => o.setName('mu_name').setDescription('Nama atau ID Military Unit').setRequired(true)),
    runSlash: (i) => buildMuGrowth(i.options.getString('mu_name', true)),
    runPrefix: (args) => {
      if (!args.length) throw new Error('Format: `mugrowth <mu_name>`');
      return buildMuGrowth(args.join(' '));
    },
  },
  {
    name: 'league',
    aliases: ['liga', 'muleague'],
    slash: new SlashCommandBuilder()
      .setName('league')
      .setDescription('Liga mingguan MU: ranking, promosi/degradasi, hadiah & pembagian tiap anggota')
      .addStringOption((o) => o.setName('mu_name').setDescription('Nama MU (opsional jika MU_ID diset di .env)')),
    runSlash: (i) => buildMuLeague(i.options.getString('mu_name')),
    runPrefix: (args) => buildMuLeague(args.length ? args.join(' ') : null),
  },
  {
    name: 'war',
    aliases: ['battle'],
    slash: new SlashCommandBuilder()
      .setName('war')
      .setDescription('Buka Live War Card negara tertentu (dengan tombol Refresh, Switch & Delete)')
      .addStringOption((o) => o.setName('country').setDescription('Nama atau kode negara').setRequired(true))
      .addStringOption((o) => o.setName('opponent').setDescription('Opsional: negara lawan')),
    runSlash: (i) => buildWarByCountry(i.options.getString('country', true), i.options.getString('opponent')),
    runPrefix: (args) => {
      const { c1, c2 } = parseVsCountries(args);
      if (!c1) throw new Error('Format: `war <country>` atau `war <country1> vs <country2>`');
      return buildWarByCountry(c1, c2);
    },
  },
  {
    name: 'wars',
    aliases: ['activewars', 'battles'],
    slash: new SlashCommandBuilder()
      .setName('wars')
      .setDescription('Daftar seluruh perang/battle aktif saat ini + menu buka Live War Card'),
    runSlash: () => buildActiveWarsList(),
    runPrefix: () => buildActiveWarsList(),
  },
  {
    name: 'contracts',
    aliases: ['contract', 'ct', 'merc'],
    slash: new SlashCommandBuilder()
      .setName('contracts')
      .setDescription('Daftar lelang kontrak mercenary terbuka & cek kelayakan bid MU')
      .addStringOption((o) => o.setName('mu_name').setDescription('Opsional: nama MU untuk cek kelayakan bid')),
    runSlash: (i) => buildMercContracts(i.options.getString('mu_name')),
    runPrefix: (args) => buildMercContracts(args.length ? args.join(' ') : null),
  },
  {
    name: 'mercdmg',
    aliases: ['cdmg', 'contractdmg'],
    slash: new SlashCommandBuilder()
      .setName('mercdmg')
      .setDescription('Estimasi sisa damage kontrak mercenary pada battle berjalan & proyeksi pemenang ronde')
      .addStringOption((o) => o.setName('country').setDescription('Nama atau kode negara').setRequired(true))
      .addStringOption((o) => o.setName('opponent').setDescription('Opsional: negara lawan')),
    runSlash: (i) => buildMercDamage(i.options.getString('country', true), i.options.getString('opponent')),
    runPrefix: (args) => {
      const { c1, c2 } = parseVsCountries(args);
      if (!c1) throw new Error('Format: `mercdmg <country>` atau `mercdmg <country1> vs <country2>`');
      return buildMercDamage(c1, c2);
    },
  },
];

export const COMMAND_MAP = new Map();
for (const cmd of COMMANDS) {
  COMMAND_MAP.set(cmd.name, cmd);
  for (const al of cmd.aliases || []) {
    COMMAND_MAP.set(al, cmd);
  }
}
