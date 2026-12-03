import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';

// Strict Discord API limits (with safety headroom)
export const DISCORD_LIMITS = {
  TITLE: 250,
  DESCRIPTION: 3900,      // Discord hard max: 4096
  FIELD_NAME: 250,        // Discord hard max: 256
  FIELD_VALUE: 1000,      // Discord hard max: 1024
  FOOTER: 2000,           // Discord hard max: 2048
  MAX_FIELDS: 25,
  MAX_EMBEDS_PER_MSG: 10,
  MAX_TOTAL_EMBED_CHARS: 5400, // Discord hard max across all embeds in 1 message: 6000
};

/**
 * Count total characters inside an EmbedBuilder or plain embed JSON object
 * according to Discord's 6,000-character combined embed sum rule.
 */
export function countEmbedChars(embedLike) {
  const data = typeof embedLike?.toJSON === 'function' ? embedLike.toJSON() : embedLike || {};
  let sum = 0;
  if (data.title) sum += data.title.length;
  if (data.description) sum += data.description.length;
  if (data.author?.name) sum += data.author.name.length;
  if (data.footer?.text) sum += data.footer.text.length;
  if (Array.isArray(data.fields)) {
    for (const f of data.fields) {
      if (f?.name) sum += f.name.length;
      if (f?.value) sum += f.value.length;
    }
  }
  return sum;
}

/**
 * Split an array of strings/blocks into chunks where joined string length <= `maxLen`.
 * Never cuts inside a block unless a single block itself exceeds `maxLen`.
 */
export function chunkBlocksByLength(blocks = [], separator = '\n', maxLen = 2200) {
  const chunks = [];
  let current = [];
  let curLen = 0;

  for (const rawBlock of blocks) {
    const block = String(rawBlock ?? '');
    if (!block) continue;

    // Fallback if a single line/block is abnormally huge
    if (block.length > maxLen) {
      if (current.length) {
        chunks.push(current.join(separator));
        current = [];
        curLen = 0;
      }
      for (let i = 0; i < block.length; i += maxLen) {
        chunks.push(block.slice(i, i + maxLen));
      }
      continue;
    }

    const addLen = current.length === 0 ? block.length : separator.length + block.length;
    if (curLen + addLen > maxLen && current.length > 0) {
      chunks.push(current.join(separator));
      current = [block];
      curLen = block.length;
    } else {
      current.push(block);
      curLen += addLen;
    }
  }

  if (current.length > 0) {
    chunks.push(current.join(separator));
  }

  return chunks;
}

/**
 * Split a long field value into multiple Discord embed fields (`<= 1000` chars each).
 */
export function buildSafeFields(name, linesOrText, separator = '\n', inline = false) {
  const blocks = Array.isArray(linesOrText) ? linesOrText : String(linesOrText || '-').split(separator);
  const chunks = chunkBlocksByLength(blocks, separator, DISCORD_LIMITS.FIELD_VALUE);
  if (!chunks.length) {
    return [{ name: String(name).slice(0, DISCORD_LIMITS.FIELD_NAME), value: '-', inline }];
  }
  return chunks.map((val, idx) => ({
    name:
      chunks.length > 1
        ? `${String(name).slice(0, 230)} (${idx + 1}/${chunks.length})`
        : String(name).slice(0, DISCORD_LIMITS.FIELD_NAME),
    value: val || '-',
    inline: chunks.length > 1 ? false : inline,
  }));
}

/**
 * Build a multi-embed + auto-paginated view for any list of text blocks!
 * - Splits blocks across stacked embeds (`perEmbedMaxChars`, default ~2200 chars so embeds stay compact & readable, never hitting 4096).
 * - Packs multiple embeds into a single page up to `maxPageChars` (default 5200 chars < Discord's 6000 combined embed limit!).
 * - So medium/large lists (e.g. all 25 MU members ~3,800 chars, or 25 unsold items, or 25 companies) appear 100% IN FULL on Page 1 across 2 stacked embeds!
 * - And extra-large lists (>5,200 chars, e.g. 50 open orders or 40 active wars) automatically get `◀️ Prev / Page X/Y / Next ▶️` buttons!
 */
export function buildChunkedEmbedPages({
  color = 0x0ea5e9,
  title = '',
  header = '',
  blocks = [],
  separator = '\n',
  emptyText = '_Tidak ada data._',
  fields = [],
  footerText = '',
  thumbnail = null,
  timestamp = true,
  perEmbedMaxChars = 2200,
  maxPageChars = 5100,
}) {
  const safeFields = [];
  for (const f of fields) {
    if (!f) continue;
    safeFields.push(
      ...buildSafeFields(f.name, [f.value], '\n', Boolean(f.inline))
    );
  }

  const fieldsCharCost = safeFields.reduce((s, f) => s + f.name.length + f.value.length, 0);
  const footerCharCost = footerText ? footerText.length : 0;
  const baseOverhead = title.length + footerCharCost + 80;

  if (!blocks.length) {
    const emb = new EmbedBuilder().setColor(color).setTitle(title.slice(0, DISCORD_LIMITS.TITLE));
    emb.setDescription(header ? `${header}\n\n${emptyText}` : emptyText);
    if (safeFields.length) emb.addFields(safeFields.slice(0, DISCORD_LIMITS.MAX_FIELDS));
    if (footerText) emb.setFooter({ text: footerText.slice(0, DISCORD_LIMITS.FOOTER) });
    if (thumbnail) emb.setThumbnail(thumbnail);
    if (timestamp) emb.setTimestamp();
    return { pages: [[emb]], totalPages: 1 };
  }

  // First chunk retains space for `header`
  const firstChunkMax = Math.max(800, perEmbedMaxChars - (header ? header.length + 4 : 0));
  const embedDescriptions = [];

  let idx = 0;
  let firstChunkBlocks = [];
  let firstLen = 0;
  while (idx < blocks.length) {
    const b = String(blocks[idx] ?? '');
    const add = firstChunkBlocks.length === 0 ? b.length : separator.length + b.length;
    if (firstLen + add > firstChunkMax && firstChunkBlocks.length > 0) break;
    firstChunkBlocks.push(b);
    firstLen += add;
    idx++;
  }

  const firstBody = firstChunkBlocks.join(separator);
  embedDescriptions.push({
    hasHeader: true,
    text: header ? `${header}\n\n${firstBody}` : firstBody,
  });

  if (idx < blocks.length) {
    const restChunks = chunkBlocksByLength(blocks.slice(idx), separator, perEmbedMaxChars);
    for (const c of restChunks) {
      embedDescriptions.push({ hasHeader: false, text: c });
    }
  }

  // Group `embedDescriptions` into message pages respecting `maxPageChars` (<= 5,100 chars & <= 4 embeds per page)
  const rawPages = [];
  let curPageDescs = [];
  let curPageChars = baseOverhead;

  for (let i = 0; i < embedDescriptions.length; i++) {
    const item = embedDescriptions[i];
    const isLastOverall = i === embedDescriptions.length - 1;
    const extraForLast = isLastOverall ? fieldsCharCost : 0;
    const itemCost = item.text.length + 80 + extraForLast;

    // Ensure if this is the first embed of a new page and didn't have header, we optionally prepend compact header on page > 1
    const pageHeaderAdd = curPageDescs.length === 0 && !item.hasHeader && header ? header.length + 4 : 0;

    if (
      curPageDescs.length > 0 &&
      (curPageChars + itemCost + pageHeaderAdd > maxPageChars || curPageDescs.length >= 4)
    ) {
      rawPages.push(curPageDescs);
      curPageDescs = [
        header && !item.hasHeader
          ? { hasHeader: true, text: `${header}\n\n${item.text}` }
          : item,
      ];
      curPageChars = baseOverhead + curPageDescs[0].text.length + extraForLast;
    } else {
      curPageDescs.push(item);
      curPageChars += itemCost;
    }
  }
  if (curPageDescs.length > 0) {
    rawPages.push(curPageDescs);
  }

  const totalPages = rawPages.length;
  const pages = rawPages.map((descList, pIdx) => {
    const isLastPage = pIdx === totalPages - 1;
    return descList.map((d, eIdx) => {
      const emb = new EmbedBuilder().setColor(color);
      const isFirstEmbedOnPage = eIdx === 0;
      const isLastEmbedOnPage = eIdx === descList.length - 1;

      if (isFirstEmbedOnPage) {
        const pageSuffix = totalPages > 1 ? ` (Hal. ${pIdx + 1}/${totalPages})` : '';
        emb.setTitle(`${title.slice(0, DISCORD_LIMITS.TITLE - pageSuffix.length)}${pageSuffix}`);
        if (thumbnail) emb.setThumbnail(thumbnail);
      } else {
        emb.setTitle(`${title.slice(0, 220)} — Lanjutan (${eIdx + 1}/${descList.length})`);
      }

      emb.setDescription(d.text.slice(0, DISCORD_LIMITS.DESCRIPTION));

      // Attach summary fields on the last embed of each page (or only if they fit!)
      if (isLastEmbedOnPage && safeFields.length > 0) {
        const curChars = countEmbedChars(emb);
        if (curChars + fieldsCharCost <= DISCORD_LIMITS.MAX_TOTAL_EMBED_CHARS) {
          emb.addFields(safeFields.slice(0, DISCORD_LIMITS.MAX_FIELDS));
        }
      }

      if (isLastEmbedOnPage) {
        if (footerText) {
          emb.setFooter({ text: footerText.slice(0, DISCORD_LIMITS.FOOTER) });
        } else if (!isLastPage && totalPages > 1) {
          emb.setFooter({ text: `Halaman ${pIdx + 1} dari ${totalPages} • Gunakan tombol Next ▶️ untuk melihat kelanjutannya` });
        }
        if (timestamp) emb.setTimestamp();
      }

      return emb;
    });
  });

  return { pages, totalPages };
}

/**
 * Create standard Prev / Page X/Y / Next ActionRowBuilder.
 * `makeCustomId(targetPage)` returns the button customId string.
 */
export function buildPaginationRow(curPage, totalPages, makeCustomId, noopId = 'page_noop') {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(makeCustomId(Math.max(1, curPage - 1)))
      .setLabel('◀️ Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(curPage <= 1),
    new ButtonBuilder()
      .setCustomId(noopId)
      .setLabel(`Hal. ${curPage}/${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(makeCustomId(Math.min(totalPages, curPage + 1)))
      .setLabel('Next ▶️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(curPage >= totalPages)
  );
}

/**
 * Universal last-line-of-defense sanitizer before sending ANY payload to Discord.
 * Ensures no single embed exceeds 4096 desc / 1024 field, and if total embed size > 5700 chars,
 * splits excess embeds into `overflowPayloads` so Discord NEVER rejects a response!
 */
export function splitSafeDiscordPayloads(payload) {
  if (!payload || !Array.isArray(payload.embeds) || payload.embeds.length === 0) {
    return [payload];
  }

  // Note: If embeds share `.url` for multi-image gallery (like `orderbook`), keep them together if within 5800 chars!
  const normalizedEmbeds = [];

  for (const rawEmb of payload.embeds) {
    const json = typeof rawEmb?.toJSON === 'function' ? rawEmb.toJSON() : { ...rawEmb };

    if (json.title && json.title.length > DISCORD_LIMITS.TITLE) {
      json.title = json.title.slice(0, DISCORD_LIMITS.TITLE - 1) + '…';
    }
    if (json.footer?.text && json.footer.text.length > DISCORD_LIMITS.FOOTER) {
      json.footer = { ...json.footer, text: json.footer.text.slice(0, DISCORD_LIMITS.FOOTER - 1) + '…' };
    }

    // Safely split any oversized fields (>1024 chars)
    if (Array.isArray(json.fields) && json.fields.length > 0) {
      const fixedFields = [];
      for (const f of json.fields) {
        const fname = String(f?.name || '-').slice(0, DISCORD_LIMITS.FIELD_NAME);
        const fval = String(f?.value || '-');
        if (fval.length <= 1024) {
          fixedFields.push({ ...f, name: fname, value: fval });
        } else {
          const splitF = buildSafeFields(fname, fval.split('\n'), '\n', false);
          fixedFields.push(...splitF);
        }
      }
      json.fields = fixedFields.slice(0, DISCORD_LIMITS.MAX_FIELDS);
    }

    // Safely split any oversized description (>4096 chars) into continuation embeds
    if (json.description && json.description.length > 4096) {
      const descChunks = chunkBlocksByLength(json.description.split('\n'), '\n', DISCORD_LIMITS.DESCRIPTION);
      descChunks.forEach((chunk, idx) => {
        const part = { ...json, description: chunk };
        if (idx > 0) {
          part.title = json.title ? `${json.title.slice(0, 220)} (Lanjutan ${idx + 1})` : undefined;
          delete part.thumbnail;
        }
        if (idx < descChunks.length - 1) {
          delete part.fields;
          delete part.image;
          delete part.footer;
          delete part.timestamp;
        }
        normalizedEmbeds.push(EmbedBuilder.from(part));
      });
    } else {
      normalizedEmbeds.push(rawEmb instanceof EmbedBuilder ? rawEmb : EmbedBuilder.from(json));
    }
  }

  // Pack normalizedEmbeds into message batches respecting <= 10 embeds & <= 5750 total chars
  const batches = [];
  let curBatch = [];
  let curChars = 0;

  for (const emb of normalizedEmbeds) {
    const c = countEmbedChars(emb);
    if (
      curBatch.length > 0 &&
      (curBatch.length >= DISCORD_LIMITS.MAX_EMBEDS_PER_MSG || curChars + c > 5750)
    ) {
      batches.push(curBatch);
      curBatch = [emb];
      curChars = c;
    } else {
      curBatch.push(emb);
      curChars += c;
    }
  }
  if (curBatch.length > 0) batches.push(curBatch);

  return batches.map((embedBatch, i) => {
    const isFirst = i === 0;
    const isLast = i === batches.length - 1;
    const out = { embeds: embedBatch };
    if (isFirst && payload.content) out.content = String(payload.content).slice(0, 2000);
    if (isFirst && payload.files) out.files = payload.files;
    if (isLast && payload.components) out.components = payload.components.slice(0, 5);
    return out;
  });
}
