import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_BASE = 'https://api2.warera.io/trpc';

export class WarEraClient {
  constructor({
    baseUrl = process.env.WARERA_API_BASE || DEFAULT_BASE,
    apiToken = process.env.WARERA_API_TOKEN || '',
  } = {}) {
    // Enforce api2.warera.io when an API token is used (api4 rejects API tokens with 403)
    this.baseUrl = baseUrl.replace(/\/+$/, '').replace('://api4.warera.io', '://api2.warera.io');
    this.apiToken = apiToken.trim();
    this.cache = new Map();
  }

  _headers() {
    const h = {
      Accept: 'application/json',
      'User-Agent': 'WarEra-Intel-DiscordBot/1.0',
    };
    if (this.apiToken) {
      h['X-API-Key'] = this.apiToken;
    }
    return h;
  }

  _getCached(key) {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value;
  }

  _setCached(key, value, ttlMs) {
    if (ttlMs > 0) {
      this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    }
  }

  async _fetchWithRetry(url, retries = 3) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: this._headers(),
          signal: AbortSignal.timeout(15_000),
        });
        if (res.status === 429 || res.status >= 500) {
          const retryAfter = Number(res.headers.get('retry-after')) || 0;
          const waitMs = retryAfter > 0 ? retryAfter * 1000 : 400 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        const json = await res.json();
        if (!res.ok) {
          const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
          const err = new Error(`WarEra API Error (${res.status}): ${msg}`);
          err.status = res.status;
          err.payload = json;
          throw err;
        }
        return json;
      } catch (err) {
        lastErr = err;
        if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
          throw err;
        }
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350 * Math.pow(2, attempt)));
        }
      }
    }
    throw lastErr;
  }

  /**
   * Call a single tRPC GET procedure.
   */
  async call(procedure, input = undefined, { ttlMs = 0 } = {}) {
    const cacheKey = `${procedure}:${input !== undefined ? JSON.stringify(input) : ''}`;
    if (ttlMs > 0) {
      const hit = this._getCached(cacheKey);
      if (hit !== undefined) return hit;
    }

    const qs = input !== undefined ? `?input=${encodeURIComponent(JSON.stringify(input))}` : '';
    const url = `${this.baseUrl}/${procedure}${qs}`;
    const json = await this._fetchWithRetry(url);
    const data = json?.result?.data;
    this._setCached(cacheKey, data, ttlMs);
    return data;
  }

  /**
   * Execute multiple tRPC calls efficiently in batched HTTP GET chunks (?batch=1).
   * @param {Array<{procedure: string, input?: object, ttlMs?: number}>} calls
   */
  async batch(calls, { chunkSize = 20 } = {}) {
    if (!calls.length) return [];
    const results = new Array(calls.length);
    const uncachedIndices = [];

    for (let i = 0; i < calls.length; i++) {
      const { procedure, input, ttlMs = 0 } = calls[i];
      if (ttlMs > 0) {
        const key = `${procedure}:${input !== undefined ? JSON.stringify(input) : ''}`;
        const hit = this._getCached(key);
        if (hit !== undefined) {
          results[i] = hit;
          continue;
        }
      }
      uncachedIndices.push(i);
    }

    for (let start = 0; start < uncachedIndices.length; start += chunkSize) {
      const slice = uncachedIndices.slice(start, start + chunkSize);
      const procList = slice.map((idx) => calls[idx].procedure).join(',');
      const inputMap = {};
      slice.forEach((origIdx, batchPos) => {
        inputMap[batchPos] = calls[origIdx].input ?? {};
      });

      const url = `${this.baseUrl}/${procList}?batch=1&input=${encodeURIComponent(JSON.stringify(inputMap))}`;
      const jsonArr = await this._fetchWithRetry(url);

      if (Array.isArray(jsonArr)) {
        slice.forEach((origIdx, batchPos) => {
          const item = jsonArr[batchPos];
          const val = item?.result?.data ?? null;
          results[origIdx] = val;
          const ttl = calls[origIdx].ttlMs || 0;
          if (ttl > 0 && val !== null) {
            const key = `${calls[origIdx].procedure}:${calls[origIdx].input !== undefined ? JSON.stringify(calls[origIdx].input) : ''}`;
            this._setCached(key, val, ttl);
          }
        });
      }
    }

    return results;
  }

  /**
   * Paginate `transaction.getPaginatedTransactions` until `cutoffMs` or `maxPages`.
   */
  async paginateTransactions(filter = {}, { cutoffMs = null, maxPages = 25, limit = 100 } = {}) {
    const all = [];
    let cursor = undefined;

    for (let page = 0; page < maxPages; page++) {
      const input = { ...filter, limit };
      if (cursor) input.cursor = cursor;

      const res = await this.call('transaction.getPaginatedTransactions', input);
      const items = res?.items || [];
      if (!items.length) break;

      let reachedCutoff = false;
      for (const tx of items) {
        const ts = new Date(tx.createdAt).getTime();
        if (cutoffMs !== null && ts < cutoffMs) {
          reachedCutoff = true;
          break;
        }
        all.push(tx);
      }

      if (reachedCutoff || !res.nextCursor) break;
      cursor = res.nextCursor;
    }

    return all;
  }

  /**
   * Cached game configuration (`gameConfig.getGameConfig`).
   */
  async getGameConfig() {
    return this.call('gameConfig.getGameConfig', undefined, { ttlMs: 30 * 60_000 });
  }

  /**
   * Cached list of all countries (`country.getAllCountries`).
   */
  async getAllCountries() {
    return this.call('country.getAllCountries', undefined, { ttlMs: 15 * 60_000 });
  }

  /**
   * Cached map of all regions (`region.getRegionsObject`).
   */
  async getRegionsObject() {
    return this.call('region.getRegionsObject', undefined, { ttlMs: 15 * 60_000 });
  }

  /**
   * Cached item market spot prices (`itemTrading.getPrices`).
   */
  async getPrices() {
    return this.call('itemTrading.getPrices', undefined, { ttlMs: 25_000 });
  }
}

export const warera = new WarEraClient();
