/**
 * snapshot.mjs — pulls public-company treasury holdings + prices from CoinGecko
 * and appends a normalized point to public/data/snapshots.json.
 *
 * Run: npm run snapshot   (needs CG_API_KEY in .env)
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cgGet, getStooqPrices } from './lib/coingecko.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'public', 'data');
mkdirSync(dataDir, { recursive: true });

// SOL first — this is a Solana hackathon. BTC/ETH provide comparison depth.
const ASSETS = [
  { id: 'solana', label: 'SOL', cgId: 'solana' },
  { id: 'bitcoin', label: 'BTC', cgId: 'bitcoin' },
  { id: 'ethereum', label: 'ETH', cgId: 'ethereum' },
];

function readJson(p, fallback) {
  if (!existsSync(p)) return fallback;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function round(n, d = 2) {
  if (!Number.isFinite(n)) return null;
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Normalize one treasury payload + price context into company rows. */
function normalize(treasury, priceUsd, mktCaps) {
  const companies = (treasury.companies || []).map((c) => {
    const holdings = Number(c.total_holdings) || 0;
    const entryValue = Number(c.total_entry_value_usd) || 0;
    const currentValue = Number(c.total_current_value_usd) || 0;
    const breakeven = holdings > 0 ? entryValue / holdings : null;
    const pnl = currentValue - entryValue;
    const pnlPct = entryValue > 0 ? (pnl / entryValue) * 100 : null;
    // Cushion = the price decline the position can absorb before underwater (negative = already underwater)
    const headroom = breakeven && priceUsd ? (1 - breakeven / priceUsd) * 100 : null;
    const eqPrice = mktCaps[(c.symbol || '').toLowerCase()] ?? null;
    const pctOfCompany = eqPrice && c.symbol ? null : null; // filled by caller when shares out unknown
    const sharesHeldValue = currentValue;
    return {
      name: c.name,
      symbol: c.symbol || null,
      country: c.country || null,
      holdings: round(holdings, 4),
      pctSupply: Number.isFinite(c.percentage_of_total_supply) ? round(c.percentage_of_total_supply, 4) : null,
      entryValueUsd: round(entryValue, 0),
      currentValueUsd: round(currentValue, 0),
      pnlUsd: round(pnl, 0),
      pnlPct: round(pnlPct, 2),
      breakevenPrice: breakeven ? round(breakeven, Number(breakeven < 1 ? 6 : 2)) : null,
      headroomPct: headroom === null ? null : round(headroom, 2),
      equityPriceUsd: eqPrice,
      heldValueVsEquity: null,
    };
  });

  const totals = {
    holdings: round(Number(treasury.total_holdings) || 0, 4),
    valueUsd: round(Number(treasury.total_value_usd) || 0, 0),
    entryValueUsd: round(companies.reduce((s, c) => s + (c.entryValueUsd || 0), 0), 0),
    supplyDominancePct: Number.isFinite(treasury.market_cap_dominance)
      ? round(treasury.market_cap_dominance, 3)
      : null,
    companyCount: companies.length,
  };
  return { companies, totals };
}

async function main() {
  const prices = await cgGet(
    '/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_market_cap=true'
  );

  // Collect symbols first so one stooq call covers all companies.
  const treasuries = {};
  const allSymbols = [];
  for (const a of ASSETS) {
    const t = await cgGet(`/companies/public_treasury/${a.id}`);
    treasuries[a.id] = t;
    for (const c of t.companies || []) if (c.symbol) allSymbols.push(c.symbol);
  }
  const mktCaps = await getStooqPrices(allSymbols);

  const point = { t: new Date().toISOString(), assets: {} };
  for (const a of ASSETS) {
    const priceUsd = prices[a.cgId]?.usd ?? null;
    const { companies, totals } = normalize(treasuries[a.id], priceUsd, mktCaps);
    point.assets[a.id] = {
      label: a.label,
      priceUsd,
      companies: companies
        .slice()
        .sort((x, y) => (y.currentValueUsd || 0) - (x.currentValueUsd || 0)),
      totals,
    };
  }

  const snapPath = path.join(dataDir, 'snapshots.json');
  const store = readJson(snapPath, { points: [] });
  store.points.push(point);

  writeFileSync(snapPath, JSON.stringify(store));
  writeFileSync(path.join(dataDir, 'latest.json'), JSON.stringify(point));

  const counts = ASSETS.map((a) => `${a.label}:${point.assets[a.id]?.companies.length ?? 0}`).join(' ');
  const mcapNote = Object.keys(mktCaps).length ? `equity prices: ${Object.keys(mktCaps).join(',')}` : 'equity prices: unavailable';
  console.log(`snapshot ok @ ${point.t} | ${counts} | ${mcapNote}`);
}

main().catch((e) => {
  console.error('snapshot failed:', e.message);
  process.exit(1);
});