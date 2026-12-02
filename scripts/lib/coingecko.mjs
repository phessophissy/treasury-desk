import { requireKey } from './env.mjs';

const cache = new Map(); // url -> { at, body }
const MIN_INTERVAL_MS = 1500;
let lastCallAt = 0;

export class ApiError extends Error {
  constructor(status, url, body) {
    super(`CoinGecko API ${status} for ${url}: ${String(body).slice(0, 300)}`);
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

export async function cgGet(pathname, { ttlMs = 10 * 60 * 1000 } = {}) {
  const { apiKey, base, header } = requireKey();
  const url = pathname.startsWith('http') ? pathname : base + pathname;

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.body;

  const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastCallAt));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastCallAt = Date.now();

  const res = await fetch(url, { headers: { accept: 'application/json', [header]: apiKey } });
  const text = await res.text();
  if (!res.ok) throw new ApiError(res.status, url, text);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(res.status, url, 'non-JSON response');
  }
  cache.set(url, { at: Date.now(), body });
  return body;
}

export async function getStooqPrices(symbols) {
  // Public reference for company market caps (no key). Optional; fails soft.
  const uniq = [...new Set(symbols.filter(Boolean).map((s) => s.toLowerCase()))];
  if (!uniq.length) return {};
  const url = `https://stooq.com/q/l/?s=${encodeURIComponent(uniq.join(','))}&f=sd2t2ohlcv&h&e=csv`;
  const res = await fetch(url);
  if (!res.ok) return {};
  const out = {};
  const lines = (await res.text()).trim().split(/\r?\n/);
  for (const line of lines.slice(1)) {
    const c = line.split(',');
    const sym = (c[0] || '').toLowerCase();
    const close = parseFloat(c[4]);
    if (sym && Number.isFinite(close) && close > 0) out[sym] = close;
  }
  return out;
}