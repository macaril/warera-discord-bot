import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ASSETS_DIR = path.resolve(__dirname, '../../assets');

// Optional sharp loader for .webp -> .png conversion so resvg-js renders .webp seamlessly
let _sharp = undefined;
async function getSharp() {
  if (_sharp !== undefined) return _sharp;
  try {
    const mod = await import('sharp');
    _sharp = mod.default || mod;
  } catch {
    _sharp = null;
  }
  return _sharp;
}

const ALIAS_CANDIDATES = {
  // Armor slots (1 image per slot, background changes by rarity)
  helmet: ['helmet', 'helm', 'helmet1', 'helmet2', 'helmet3', 'helmet4', 'helmet5', 'helmet6'],
  gloves: ['gloves', 'glove', 'gloves1', 'gloves2', 'gloves3', 'gloves4', 'gloves5', 'gloves6'],
  chest: ['chest', 'bodyarmor', 'body_armor', 'armor', 'vest', 'chest1', 'chest2', 'chest3', 'chest4', 'chest5', 'chest6'],
  pants: ['pants', 'trousers', 'leggings', 'pants1', 'pants2', 'pants3', 'pants4', 'pants5', 'pants6'],
  boots: ['boots', 'boot', 'shoes', 'boots1', 'boots2', 'boots3', 'boots4', 'boots5', 'boots6'],

  // Weapons (market names + API codes)
  knife: ['knife', 'combatknife', 'combat_knife', 'piso', 'pisau'],
  gun: ['pistol', 'gun', 'handgun'],
  pistol: ['pistol', 'gun', 'handgun'],
  rifle: ['rifle', 'assaultrifle', 'assault_rifle'],
  sniper: ['sniper', 'sniperrifle', 'sniper_rifle'],
  tank: ['tank', 'heavytank', 'heavy_tank'],
  jet: ['jet', 'fighterjet', 'fighter_jet'],

  // Consumables
  lightAmmo: ['lightammo', 'light_ammo', 'lightbullet'],
  ammo: ['ammo', 'mediumammo', 'medium_ammo', 'standardammo'],
  heavyAmmo: ['heavyammo', 'heavy_ammo'],
  bread: ['bread'],
  steak: ['steak'],
  cookedFish: ['cookedfish', 'cooked_fish', 'fish_cooked'],
  cocain: ['pill', 'cocain', 'cocaine', 'combatpill'],
  scraps: ['scraps', 'scrap'],
  case1: ['case1', 'case', 'lootcase'],
  case2: ['case2', 'elitecase', 'elite_case'],
};

const EXT_PRIORITY = ['.png', '.webp', '.jpg', '.jpeg', '.svg'];
const _dataUriCache = new Map();

function normalizeBase(name) {
  return name.toLowerCase().replace(/[\s_-]+/g, '');
}

/**
 * Find matching asset file inside `assets/` and return a `data:image/png;base64,...` URI
 * ready to embed in SVG `<image href="..."/>`. Hot-reloads automatically if file changes!
 */
export async function resolveAssetDataUri(key) {
  if (!key || !fs.existsSync(ASSETS_DIR)) return null;

  const candidates = ALIAS_CANDIDATES[key] || [key];
  const normSet = new Set(candidates.map(normalizeBase));

  let files;
  try {
    files = fs.readdirSync(ASSETS_DIR);
  } catch {
    return null;
  }

  let matchedFile = null;
  let bestExtRank = 999;

  for (const f of files) {
    const ext = path.extname(f).toLowerCase();
    const extRank = EXT_PRIORITY.indexOf(ext);
    if (extRank === -1) continue;
    const base = normalizeBase(path.basename(f, ext));
    if (normSet.has(base) && extRank < bestExtRank) {
      matchedFile = path.join(ASSETS_DIR, f);
      bestExtRank = extRank;
    }
  }

  if (!matchedFile) return null;

  try {
    const stat = fs.statSync(matchedFile);
    const cacheKey = `${matchedFile}:${stat.mtimeMs}`;
    if (_dataUriCache.has(cacheKey)) return _dataUriCache.get(cacheKey);

    const rawBuf = fs.readFileSync(matchedFile);
    const ext = path.extname(matchedFile).toLowerCase();
    let uri = null;

    if (ext === '.png') {
      uri = `data:image/png;base64,${rawBuf.toString('base64')}`;
    } else if (ext === '.jpg' || ext === '.jpeg') {
      uri = `data:image/jpeg;base64,${rawBuf.toString('base64')}`;
    } else if (ext === '.svg') {
      uri = `data:image/svg+xml;base64,${rawBuf.toString('base64')}`;
    } else if (ext === '.webp') {
      const sharp = await getSharp();
      if (sharp) {
        const pngBuf = await sharp(rawBuf).png().toBuffer();
        uri = `data:image/png;base64,${pngBuf.toString('base64')}`;
      }
    }

    if (uri) _dataUriCache.set(cacheKey, uri);
    return uri;
  } catch {
    return null;
  }
}

/**
 * Exact Rarity Background & Border Palette matching the WarEra Builder & User Spec:
 * Abu (grey), Hijau (green), Biru (blue), Ungu (purple), Kuning/Gold (gold), Merah (red)
 */
export const RARITY_COLORS = {
  none: { bg: '#1e2430', border: '#334155', glow: '#475569', label: 'None' },
  grey: { bg: '#3a4753', border: '#94a3b8', glow: '#cbd5e1', label: 'Common' },
  green: { bg: '#215835', border: '#4ade80', glow: '#86efac', label: 'Uncommon' },
  blue: { bg: '#1b3672', border: '#60a5fa', glow: '#93c5fd', label: 'Rare' },
  purple: { bg: '#442e66', border: '#c084fc', glow: '#d8b4fe', label: 'Epic' },
  gold: { bg: '#565328', border: '#facc15', glow: '#fef08a', label: 'Legendary' },
  red: { bg: '#671f1f', border: '#f87171', glow: '#fca5a5', label: 'Mythic' },

  // Weapon code -> tier color mapping
  knife: { bg: '#3a4753', border: '#94a3b8', glow: '#cbd5e1', label: 'Knife' },
  gun: { bg: '#215835', border: '#4ade80', glow: '#86efac', label: 'Pistol' },
  pistol: { bg: '#215835', border: '#4ade80', glow: '#86efac', label: 'Pistol' },
  rifle: { bg: '#1b3672', border: '#60a5fa', glow: '#93c5fd', label: 'Rifle' },
  sniper: { bg: '#442e66', border: '#c084fc', glow: '#d8b4fe', label: 'Sniper' },
  tank: { bg: '#565328', border: '#facc15', glow: '#fef08a', label: 'Tank' },
  jet: { bg: '#671f1f', border: '#f87171', glow: '#fca5a5', label: 'Jet' },

  // Consumable tier colors
  lightAmmo: { bg: '#215835', border: '#4ade80', glow: '#86efac', label: 'Light Ammo' },
  ammo: { bg: '#1b3672', border: '#60a5fa', glow: '#93c5fd', label: 'Ammo' },
  heavyAmmo: { bg: '#442e66', border: '#c084fc', glow: '#d8b4fe', label: 'Heavy Ammo' },
  bread: { bg: '#215835', border: '#4ade80', glow: '#86efac', label: 'Bread' },
  steak: { bg: '#1b3672', border: '#60a5fa', glow: '#93c5fd', label: 'Steak' },
  cookedFish: { bg: '#442e66', border: '#c084fc', glow: '#d8b4fe', label: 'Cooked Fish' },
  cocain: { bg: '#442e66', border: '#c084fc', glow: '#d8b4fe', label: 'Pill' },
};

/**
 * Clean vector SVG silhouettes (24x24 viewBox) used as crisp fallback icons
 * before user places custom PNG/WebP files into `assets/`.
 */
export const FALLBACK_VECTOR_PATHS = {
  knife: 'M19.8 4.2c-.8-.8-2.1-.8-2.8 0L9.5 11.7l2.8 2.8 7.5-7.5c.8-.7.8-2 0-2.8zM8.1 13.1l-4.3 4.3 1.4 1.4 1.4-1.4 1.4 1.4 2.9-2.9-2.8-2.8z',
  gun: 'M3 7h14l3 3v3h-4l-2 2v4H9l1-5H5L3 11V7zm11 2v2h3V9h-3z',
  rifle: 'M2 11h6l3-3h9v3h-5l-2 3h-3l-1 4H6l1-4H2v-3zm15-1v1h2v-1h-2z',
  sniper: 'M1 12h7l2-2h12v2h-6l-2 3h-3l-1 4H7l1-4H1v-3zm9-4h5v1.5h-5V8z',
  tank: 'M4 13h16l2 3-2 3H4l-2-3 2-3zm3-5h8l2 4H5l2-4zm8 1.5h7v1.5h-7V9.5z',
  jet: 'M12 2l2.5 7L21 13v2l-6.5-1.5L13.5 19l2.5 2v1l-4-1-4 1v-1l2.5-2-1-5.5L3 15v-2l6.5-4L12 2z',
  helmet: 'M12 3a8 8 0 0 0-8 8v5l3 3h2v-5H7v-2a5 5 0 0 1 10 0v2h-2v5h2l3-3v-5a8 8 0 0 0-8-8z',
  gloves: 'M7 5a1.5 1.5 0 0 1 3 0v5h1V4a1.5 1.5 0 0 1 3 0v6h1V5.5a1.5 1.5 0 0 1 3 0V14l-2 6H8l-3-5v-4a1.5 1.5 0 0 1 3 0v2h.5V5z',
  chest: 'M6 3l3 2h6l3-2 3 4-2.5 3L17 8.5V20H7V8.5L5.5 10 3 7l3-4z',
  pants: 'M6 3h12l1.5 18h-4.5L12 10 9 21H4.5L6 3z',
  boots: 'M7 3h5v10l6 3a2 2 0 0 1 1 1.7V20H5v-3l2-2V3z',
  lightAmmo: 'M10 3l2-1 2 1v5l1 2v10H9V10l1-2V3z',
  ammo: 'M7 4l2-1.5L11 4v4l.8 2V20H6.2V10L7 8V4zm6 0l2-1.5L17 4v4l.8 2V20h-5.6V10L13 8V4z',
  heavyAmmo: 'M12 2l3 4v5l1.5 2.5V21h-9v-7.5L9 11V6l3-4z',
  bread: 'M12 5C7 5 3 7.5 3 11c0 1.6.8 2.8 2 3.5V19h14v-4.5c1.2-.7 2-1.9 2-3.5 0-3.5-4-6-9-6z',
  steak: 'M16.5 4C12 4 5 7 5 12.5 5 17 8.5 20 13 20c5 0 7-3.5 7-8.5 0-4.5-1.5-7.5-3.5-7.5zm-2 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  cookedFish: 'M21 12c-3-4-7.5-5.5-12-4L4 5v5l-2 2 2 2v5l5-3c4.5 1.5 9 0 12-4zm-4.5-.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
  cocain: 'M16.2 3.8a4.5 4.5 0 0 0-6.4 0l-6 6a4.5 4.5 0 0 0 6.4 6.4l6-6a4.5 4.5 0 0 0 0-6.4zm-5 2.1l4.9 4.9-2.8 2.8-4.9-4.9 2.8-2.8z',
};
