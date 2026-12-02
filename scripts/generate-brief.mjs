/**
 * generate-brief.mjs — turns the latest treasury snapshot into an editorial
 * "Treasury Brief" (markdown for humans + JSON for the UI + an X-thread).
 * The track rewards insight: we compute what the numbers MEAN.
 *
 * Run: npm run brief
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'public', 'data');
const briefsDir = path.join(dataDir, 'briefs');
mkdirSync(briefsDir, { recursive: true });

function readJson(p, fallback) {
  if (!existsSync(p)) return fallback;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

const usd = (n) =>
  n == null ? 'n/a' : `$${Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const pct = (n) => (n == null ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`);
const units = (n) => (n == null ? 'n/a' : n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 2 : 0 }));

function buildAssetBrief(now, prev, asset) {
  const a = now.assets[asset];
  const pa = prev?.assets?.[asset];
  const findings = [];
  const deltas = {};

  const totalValue = a?.totals.valueUsd ?? 0;
  deltas.valueChangeUsd = pa ? totalValue - (pa.totals.valueUsd ?? 0) : null;
  deltas.dominanceChangePct =
    pa && a?.totals.supplyDominancePct != null && pa.totals.supplyDominancePct != null
      ? a.totals.supplyDominancePct - pa.totals.supplyDominancePct
      : null;

  findings.push({
    kind: 'aggregate',
    text: `Public companies hold ${units(a?.totals.holdings)} ${a?.label} worth ${usd(totalValue)} — ${a?.totals.supplyDominancePct ?? 'n/a'}% of total supply, across ${a?.totals.companyCount} tracked companies.`,
  });

  // Companies that changed their stack vs the previous snapshot.
  const movers = [];
  const prevRows = new Map((pa?.companies || []).map((c) => [c.name, c]));
  for (const c of a?.companies || []) {
    const before = prevRows.get(c.name);
    if (!before) {
      movers.push({ name: c.name, change: c.holdings, kind: 'new' });
      continue;
    }
    const d = (c.holdings ?? 0) - (before.holdings ?? 0);
    if (Math.abs(d) > 1e-8) movers.push({ name: c.name, change: d, kind: d > 0 ? 'bought' : 'sold' });
  }
  deltas.holdingMoves = movers;
  for (const m of movers.slice(0, 5)) {
    findings.push({
      kind: 'move',
      text: `${m.name} ${m.kind === 'sold' ? 'sold' : m.kind === 'bought' ? 'bought' : 'appears holding'} ${units(Math.abs(m.change))} ${a.label}.`,
    });
  }

  // Insight: who is closest to / furthest from break-even.
  const withHead = (a?.companies || []).filter((c) => c.headroomPct != null);
  const underwater = withHead.filter((c) => c.headroomPct < 0).sort((x, y) => x.headroomPct - y.headroomPct);
  const thickest = withHead.slice().sort((x, y) => y.headroomPct - x.headroomPct)[0];

  if (underwater.length) {
    const deepest = underwater[0];
    const rallyNeeded =
      deepest.breakevenPrice != null && a.priceUsd ? (deepest.breakevenPrice / a.priceUsd - 1) * 100 : null;
    findings.push({
      kind: 'risk',
      text: `${underwater.length} company treasur${underwater.length === 1 ? 'y is' : 'ies are'} underwater on cost basis. Deepest: ${deepest.name} (needs ${rallyNeeded != null ? '+' + rallyNeeded.toFixed(0) : '—'}% rally just to break even).`,
    });
  }
  if (thickest && thickest.headroomPct > 0) {
    findings.push({ kind: 'cushion', text: `Thickest cushion: ${thickest.name} — ${a.label} can fall ${thickest.headroomPct.toFixed(1)}% before their stack hits cost basis.` });
  }
  const biggestLoser = (a?.companies || []).slice().sort((x, y) => (x.pnlUsd ?? 0) - (y.pnlUsd ?? 0))[0];
  const biggestWinner = (a?.companies || []).slice().sort((x, y) => (y.pnlUsd ?? 0) - (x.pnlUsd ?? 0))[0];
  if (biggestLoser && (biggestLoser.pnlUsd ?? 0) < 0) {
    findings.push({ kind: 'pnl', text: `Biggest paper loss: ${biggestLoser.name} at ${usd(biggestLoser.pnlUsd)}${biggestLoser.pnlPct != null ? ` (${pct(biggestLoser.pnlPct)})` : ''}.` });
  }
  if (biggestWinner && (biggestWinner.pnlUsd ?? 0) > 0) {
    findings.push({ kind: 'pnl', text: `Biggest paper gain: ${biggestWinner.name} at +${usd(biggestWinner.pnlUsd)}${biggestWinner.pnlPct != null ? ` (${pct(biggestWinner.pnlPct)})` : ''}.` });
  }

  const headline = `Corporate treasuries now hold ${a?.totals.supplyDominancePct ?? 'n/a'}% of ${a?.label} supply — and the break-even map says who blinks first`;

  return { asset, label: a?.label, headline, deltas, findings };
}

function toMarkdown(briefs, dateIso) {
  const lines = [
    `# Treasury Brief — ${dateIso.slice(0, 10)}`,
    ``,
    `> Auto-generated from CoinGecko public-treasury + price data. Insight layer by Treasury Desk.`,
    ``,
  ];
  for (const b of briefs) {
    lines.push(`## ${b.label}`, ``, `**${b.headline}**`, ``);
    for (const f of b.findings) lines.push(`- ${f.text}`);
    lines.push('');
  }
  lines.push(
    `*Methodology: break-even headroom = current price ÷ (entry value ÷ holdings) − 1. "Underwater" = entry value above market value. Market caps via public reference quotes; unavailable values are shown as n/a.*`
  );
  return lines.join('\n');
}

function toThread(briefs) {
  const tweets = [];
  for (const b of briefs) {
    tweets.push(`🏦 Treasury Brief (${b.label})\n\n${b.headline}`);
    for (const f of b.findings.slice(1, 4)) tweets.push(`• ${f.text}`);
  }
  tweets.push('Live dashboard: corporate cost-basis, break-even headroom and the daily brief → Treasury Desk. Data: CoinGecko API.');
  return tweets;
}

function main() {
  const latest = readJson(path.join(dataDir, 'latest.json'), null);
  if (!latest) {
    console.error('no latest.json — run `npm run snapshot` first');
    process.exit(1);
  }
  const store = readJson(path.join(dataDir, 'snapshots.json'), { points: [] });
  const points = store.points || [];
  const prev = points.length > 1 ? points[points.length - 2] : null;

  const briefs = ['solana', 'bitcoin', 'ethereum'].map((a) => buildAssetBrief(latest, prev, a));
  const payload = { date: latest.t, generatedAt: new Date().toISOString(), briefs, thread: toThread(briefs) };

  const dateKey = latest.t.slice(0, 10);
  writeFileSync(path.join(briefsDir, `${dateKey}.json`), JSON.stringify(payload, null, 2));
  writeFileSync(path.join(briefsDir, `${dateKey}.md`), toMarkdown(briefs, latest.t));
  const idx = readJson(path.join(briefsDir, 'index.json'), { dates: [] });
  writeFileSync(
    path.join(briefsDir, 'index.json'),
    JSON.stringify({ latest: `${dateKey}.json`, dates: [...new Set([dateKey, ...(idx.dates || [])])].slice(0, 30) }, null, 2)
  );
  console.log(`brief written: briefs/${dateKey}.md (+ thread)`);
}

main();