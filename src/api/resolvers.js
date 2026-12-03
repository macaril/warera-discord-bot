import { warera } from './wareraClient.js';

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

const ITEM_ALIASES = {
  cookedfish: 'cookedFish',
  cooked_fish: 'cookedFish',
  lightammo: 'lightAmmo',
  light_ammo: 'lightAmmo',
  heavyammo: 'heavyAmmo',
  heavy_ammo: 'heavyAmmo',
  cocaine: 'cocain',
  coke: 'cocain',
  scrap: 'scraps',
  petrol: 'petroleum',
  crude: 'petroleum',
  ammo2: 'ammo',
  ammo1: 'lightAmmo',
  ammo3: 'heavyAmmo',
};

export function isObjectId(str) {
  return typeof str === 'string' && OBJECT_ID_RE.test(str.trim());
}

/**
 * Resolve a username or 24-char userId into a full User object (`user.getUserById`).
 */
export async function resolveUser(query) {
  if (!query) throw new Error('Username atau User ID wajib diisi.');
  const clean = String(query).trim();

  if (isObjectId(clean)) {
    const user = await warera.call('user.getUserById', { userId: clean }, { ttlMs: 30_000 });
    if (!user) throw new Error(`User dengan ID \`${clean}\` tidak ditemukan.`);
    return user;
  }

  const searchRes = await warera.call('search.searchAnything', { searchText: clean }, { ttlMs: 60_000 });
  const userIds = searchRes?.userIds || [];
  if (!userIds.length) {
    throw new Error(`Pemain **${clean}** tidak ditemukan.`);
  }

  // Batch fetch lite profiles for top candidates to match exact username first
  const candidates = userIds.slice(0, 10);
  const lites = await warera.batch(
    candidates.map((userId) => ({
      procedure: 'user.getUserLite',
      input: { userId },
      ttlMs: 5 * 60_000,
    }))
  );

  const lower = clean.toLowerCase();
  let chosenId = candidates[0];
  const exact = lites.find((u) => u && u.username?.toLowerCase() === lower);
  if (exact) {
    chosenId = exact._id;
  } else {
    const starts = lites.find((u) => u && u.username?.toLowerCase().startsWith(lower));
    if (starts) chosenId = starts._id;
  }

  const fullUser = await warera.call('user.getUserById', { userId: chosenId }, { ttlMs: 25_000 });
  if (!fullUser) throw new Error(`Gagal memuat profil pemain **${clean}**.`);
  return fullUser;
}

/**
 * Bulk resolve userIds -> Map<userId, userLite> using tRPC batching.
 */
export async function resolveUsersMap(userIds = []) {
  const unique = [...new Set(userIds.filter((id) => isObjectId(id)))];
  const map = new Map();
  if (!unique.length) return map;

  const lites = await warera.batch(
    unique.map((userId) => ({
      procedure: 'user.getUserLite',
      input: { userId },
      ttlMs: 5 * 60_000,
    }))
  );

  unique.forEach((id, idx) => {
    if (lites[idx]) map.set(id, lites[idx]);
  });
  return map;
}

/**
 * Resolve country name, 2-letter ISO code, or countryId into a Country object.
 */
export async function resolveCountry(query) {
  if (!query) throw new Error('Nama negara atau kode negara wajib diisi.');
  const clean = String(query).trim();
  const countries = await warera.getAllCountries();
  if (!Array.isArray(countries)) throw new Error('Gagal memuat daftar negara.');

  if (isObjectId(clean)) {
    const byId = countries.find((c) => c._id === clean);
    if (byId) return byId;
  }

  const lower = clean.toLowerCase();
  const exactCode = countries.find((c) => c.code?.toLowerCase() === lower);
  if (exactCode) return exactCode;

  const exactName = countries.find((c) => c.name?.toLowerCase() === lower);
  if (exactName) return exactName;

  const partial = countries.find((c) => c.name?.toLowerCase().includes(lower));
  if (partial) return partial;

  throw new Error(`Negara **${clean}** tidak ditemukan.`);
}

/**
 * Return Map<countryId, countryObj> for fast lookups.
 */
export async function getCountriesMap() {
  const countries = await warera.getAllCountries();
  const map = new Map();
  for (const c of countries || []) {
    map.set(c._id, c);
  }
  return map;
}

/**
 * Resolve Military Unit name or muId into full MU object (`mu.getById`).
 */
export async function resolveMu(query) {
  const fallbackId = !query ? process.env.MU_ID?.trim() : '';
  const clean = String(query || fallbackId || '').trim();
  if (!clean) {
    throw new Error('Nama Military Unit (MU) wajib diisi (atau set `MU_ID` di `.env`).');
  }

  if (isObjectId(clean)) {
    const mu = await warera.call('mu.getById', { muId: clean }, { ttlMs: 45_000 });
    if (!mu) throw new Error(`Military Unit dengan ID \`${clean}\` tidak ditemukan.`);
    return mu;
  }

  const listRes = await warera.call('mu.getManyPaginated', { search: clean, limit: 15 }, { ttlMs: 60_000 });
  const items = listRes?.items || [];

  let muId = null;
  const lower = clean.toLowerCase();
  const exact = items.find((m) => m.name?.toLowerCase() === lower);
  if (exact) {
    muId = exact._id;
  } else if (items.length > 0) {
    const starts = items.find((m) => m.name?.toLowerCase().startsWith(lower));
    muId = (starts || items[0])._id;
  } else {
    const searchRes = await warera.call('search.searchAnything', { searchText: clean }, { ttlMs: 60_000 });
    if (searchRes?.muIds?.length) {
      muId = searchRes.muIds[0];
    }
  }

  if (!muId) {
    throw new Error(`Military Unit **${clean}** tidak ditemukan.`);
  }

  const fullMu = await warera.call('mu.getById', { muId }, { ttlMs: 45_000 });
  if (!fullMu) throw new Error(`Gagal memuat detail MU **${clean}**.`);
  return fullMu;
}

/**
 * Resolve an item code (case-insensitive + aliases) against `gameConfig.items` + prices.
 */
export async function resolveItemCode(inputCode, { tradableOnly = false } = {}) {
  if (!inputCode) throw new Error('Kode item wajib diisi (cek daftar item dengan `/items` atau `!items`).');
  const raw = String(inputCode).trim();
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, '');

  const [cfg, prices] = await Promise.all([warera.getGameConfig(), warera.getPrices()]);
  const allCodes = new Set([...Object.keys(cfg?.items || {}), ...Object.keys(prices || {}), 'scraps']);

  if (ITEM_ALIASES[raw.toLowerCase()] && allCodes.has(ITEM_ALIASES[raw.toLowerCase()])) {
    return ITEM_ALIASES[raw.toLowerCase()];
  }
  if (ITEM_ALIASES[normalized] && allCodes.has(ITEM_ALIASES[normalized])) {
    return ITEM_ALIASES[normalized];
  }

  for (const code of allCodes) {
    if (code.toLowerCase() === raw.toLowerCase() || code.toLowerCase() === normalized) {
      if (tradableOnly && prices && !(code in prices)) {
        throw new Error(`Item \`${code}\` tidak diperdagangkan di Commodity Market.`);
      }
      return code;
    }
  }

  for (const code of allCodes) {
    if (code.toLowerCase().includes(normalized)) {
      if (!tradableOnly || (prices && code in prices)) {
        return code;
      }
    }
  }

  throw new Error(`Item **${raw}** tidak dikenal. Gunakan command \`items\` untuk melihat semua kode item.`);
}
