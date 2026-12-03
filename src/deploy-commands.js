import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
import { REST, Routes } from 'discord.js';
import { COMMANDS } from './commands/registry.js';

const token = process.env.DISCORD_TOKEN?.trim();
const clientId = process.env.DISCORD_CLIENT_ID?.trim();
const guildId = process.env.DISCORD_GUILD_ID?.trim();

if (!token || token.startsWith('ISI_') || !clientId || clientId.startsWith('ISI_')) {
  console.error('❌ Harap isi DISCORD_TOKEN dan DISCORD_CLIENT_ID yang valid di file .env terlebih dahulu.');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);
const body = COMMANDS.map((c) => c.slash.toJSON());

try {
  console.log(`🔄 Mendaftarkan ${body.length} Slash Commands ke Discord...`);
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`✅ Berhasil mendaftarkan ${body.length} Guild Slash Commands ke server ${guildId} (instan)!`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log(`✅ Berhasil mendaftarkan ${body.length} Global Slash Commands!`);
  }
} catch (err) {
  console.error('❌ Gagal mendaftarkan Slash Commands:', err);
  process.exit(1);
}
