import { lineChart, donut, headroomChart, fmtUSD, fmtNum, PALETTE } from './charts.js';
import { drawShareCard, downloadCanvas } from './cards.js';
import { renderIntelligence } from './intelligence.js';
import { initStress, updateStress } from './stress.js';
import { initSolana } from './solana.js';

const ASSETS = [
  { id: 'solana', label: 'SOL', flag: '◎' },
  { id: 'bitcoin', label: 'BTC', flag: '₿' },
  { id: 'ethereum', label: 'ETH', flag: 'Ξ' },
];
const state = { asset: 'solana', latest: null, snapshots: null, brief: null, cardIdx: 0 };
window.__tdAsset = 'solana';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replaceAll(/&/g, '&').replaceAll(/</g, '<').replaceAll(/>/g, '>').replaceAll(/"/g, '"');

async function load() {
const CAVEAT_TEXT = 'Snapshot deltas reflect changes in CoinGecko-reported holdings between snapshots — not confirmed on-chain transactions. Companies without a reported entry value are unrated on cost basis.';
  const [latest, snaps, briefIdx] = await Promise.all([
    fetch('data/latest.json').then((r) => (r.ok ? r.json() : null)),
    fetch('data/snapshots.json').then((r) => (r.ok ? r.json() : null)),
    fetch('data/briefs/index.json').then((r) => (r.ok ? r.json() : null)),
  ]);
  if (!latest) throw new Error('No data yet — run `npm run update` to pull the first snapshot from the CoinGecko API.');
  state.latest = latest;
  state.snapshots = snaps;
  if (briefIdx?.latest) {
    state.brief = await fetch(`data/briefs/${briefIdx.latest}`).then((r) => (r.ok ? r.json() : null));
    state.briefsIndex = briefIdx;
  }
}

function flagFor(country) {
  if (!country || country.length !== 2) return '';
  return String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) + ' ';
}

function riskChip(c) {
  // Never treat a missing cost basis as a zero-cost position.
  if (c.costBasis !== 'verified' || c.headroomPct == null) return { cls: 'unrated', label: 'NO COST BASIS' };
  const h = c.headroomPct;
  if (h < -20) return { cls: 'crit', label: 'SEVERE' };
  if (h < 0) return { cls: 'high', label: 'UNDERWATER' };
  if (h < 15) return { cls: 'med', label: 'THIN CUSHION' };
  return { cls: 'low', label: 'HEALTHY' };
}

function renderTabs() {
  $('#asset-tabs').innerHTML = ASSETS.map(
    (a) => `<button class="tab ${a.id === state.asset ? 'active' : ''}" data-asset="${a.id}">${a.flag} ${a.label} treasuries</button>`
  ).join('');
  document.querySelectorAll('.tab').forEach((b) =>
    b.addEventListener('click', () => {
      state.asset = b.dataset.asset;
      render();
    })
  );
}

function renderKpis(a) {
  const t = a.totals;
  const aggPnl = a.companies.reduce((s, c) => s + (c.pnlUsd ?? 0), 0);
  const aggEntry = a.companies.reduce((s, c) => s + (c.entryValueUsd ?? 0), 0);
  const aggPnlPct = aggEntry > 0 ? (aggPnl / aggEntry) * 100 : null;
  const underwater = a.companies.filter((c) => (c.headroomPct ?? 0) < 0).length;
  const cov = t.coverage || {};
  const price = a.priceUsd;
  const cards = [
    { label: `${a.label} held`, value: fmtNum(t.holdings), sub: `${t.companyCount} public companies` },
    { label: 'Treasury value', value: fmtUSD(t.valueUsd), sub: `${t.supplyDominancePct ?? '–'}% of total ${a.label} supply` },
    { label: 'Spot price', value: price ? `$${fmtNum(price)}` : '–', sub: 'CoinGecko simple price' },
    { label: 'Cost-basis coverage', value: `${cov.verifiedCount ?? 0}/${cov.companyCount ?? 0}`, sub: `${cov.valueCoveragePct ?? '–'}% of tracked value has verified entry data` },
    { label: 'Aggregate paper P&L', value: `${aggPnl >= 0 ? '+' : '−'}${fmtUSD(Math.abs(aggPnl))}`, sub: aggPnlPct == null ? '' : `${aggPnlPct >= 0 ? '+' : '−'}${Math.abs(aggPnlPct).toFixed(1)}% vs cost basis`, cls: aggPnl >= 0 ? 'up' : 'down' },
    { label: 'Underwater treasuries', value: String(underwater), sub: `of ${a.companies.length} tracked (rated only)` },
  ];
  $('#kpis').innerHTML = cards
    .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value ${k.cls || ''}">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
    .join('');
}

function renderTable(a) {
  const tb = document.querySelector('#companies-table tbody');
  if (!a.companies.length) {
    tb.innerHTML = `<tr><td colspan="9" class="empty">No treasury data for this asset.</td></tr>`;
    return;
  }
  tb.innerHTML = a.companies
    .map(
      (c, i) => `<tr>
        <td class="num">${i + 1}</td>
        <td><span class="company-name">${flagFor(c.country)}${esc(c.name)}</span><span class="company-sym">${esc(c.symbol || '')}</span><span class="cb cb-${c.costBasis}" title="${c.costBasis === 'verified' ? 'Verified cost basis: entry value reported by CoinGecko' : 'Unreported cost basis: no usable entry value — unrated'}"></span></td>
        <td class="num">${fmtNum(c.holdings)}</td>
        <td class="num">${c.pctSupply != null ? c.pctSupply.toFixed(3) + '%' : '–'}</td>
        <td class="num">${c.breakevenPrice != null ? '$' + fmtNum(c.breakevenPrice) : '–'}</td>
        <td class="num">${fmtUSD(c.currentValueUsd)}</td>
        <td class="num ${c.pnlUsd >= 0 ? 'up' : 'down'}">${c.pnlUsd >= 0 ? '+' : ''}${fmtUSD(c.pnlUsd)}<br><span style="font-size:11px">${c.pnlPct != null ? (c.pnlPct >= 0 ? '+' : '') + c.pnlPct.toFixed(1) + '%' : ''}</span></td>
        <td class="num ${c.headroomPct >= 0 ? 'up' : 'down'}">${c.headroomPct != null ? (c.headroomPct >= 0 ? '+' : '') + c.headroomPct.toFixed(1) + '%' : '–'}</td>
        <td><span class="chip ${riskChip(c).cls}">${riskChip(c).label}</span></td>
      </tr>`
    )
    .join('');
}

function renderDonut(a) {
  const top = a.companies.slice(0, 6);
  const rest = a.companies.slice(6).reduce((s, c) => s + (c.holdings ?? 0), 0);
  const items = [...top.map((c) => ({ label: c.name, value: c.holdings ?? 0 }))];
  if (rest > 0) items.push({ label: `Others (${a.companies.length - 6})`, value: rest });
  $('#donut').innerHTML = donut(items);
  $('#donut-legend').innerHTML = items
    .map((it, i) => {
      const pct = ((it.value / items.reduce((s, x) => s + x.value, 0)) * 100).toFixed(1);
      return `<li><span class="dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${esc(it.label)}<span class="lv">${pct}%</span></li>`;
    })
    .join('');
}

function renderHistory() {
  const pts = state.snapshots?.points || [];
  const values = pts.map((p) => ({ t: p.t, y: p.assets?.[state.asset]?.totals?.valueUsd ?? null }));
  const units = pts.map((p) => ({ t: p.t, y: p.assets?.[state.asset]?.totals?.holdings ?? null }));
  $('#history-chart').innerHTML = lineChart(values);
  $('#history-holdings').innerHTML = lineChart(units, '#38bdf8');
}

function renderHeadroom(a) {
  const rows = a.companies.filter((c) => c.headroomPct != null).slice(0, 8);
  $('#headroom-chart').innerHTML = headroomChart(rows);
}

function renderBrief() {
  const b = state.brief;
  const box = $('#brief-body');
  if (!b) {
    box.innerHTML = '<p class="empty">No brief yet — generated automatically with every snapshot.</p>';
    return;
  }
  box.innerHTML =
    `<h3 style="margin:0 0 4px">${new Date(b.date).toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' })}</h3>` +
    `<p class="fn-note" style="margin:0 0 10px">${esc(b.caveat || CAVEAT_TEXT)}</p>` +
    b.briefs
      .map(
        (ab) => `<div class="b-asset"><h3>${ab.label}</h3><p style="margin:2px 0 4px;font-weight:600">${esc(ab.headline)}</p><ul>${ab.findings
          .map((f) => `<li>${esc(f.text)}</li>`)
          .join('')}</ul></div>`
      )
      .join('') +
    '<p class="fn-note" style="margin-top:16px">Methodology: paper P&L = current value − total entry value (as reported by CoinGecko’s public-treasury endpoint). Break-even price = entry value ÷ holdings. Headroom = 1 − break-even ÷ price — the price decline a treasury can absorb before going underwater; negative = below cost basis.</p>';

  const idx = state.briefsIndex || { latest: '', dates: [] };
  $('#brief-md').href = `data/briefs/${b.date.slice(0, 10)}.md`;
  $('#brief-archive').innerHTML = idx.dates
    .map((d) => `<li><a href="data/briefs/${d}.md" target="_blank" rel="noopener">${d}</a></li>`)
    .join('');

  $('#copy-thread').onclick = async () => {
    try {
      await navigator.clipboard.writeText(b.thread.join('\\n\\n———\\n\\n'));
      $('#copy-thread').textContent = 'Copied ✓';
      $('#copy-thread').classList.add('copied');
      setTimeout(() => {
        $('#copy-thread').textContent = 'Copy X thread';
        $('#copy-thread').classList.remove('copied');
      }, 2000);
    } catch {
      $('#copy-thread').textContent = ' Clipboard blocked';
    }
  };
}

function cardStats() {
  const a = state.latest.assets[state.asset];
  const opts = [
    { label: `% of ${a.label} supply held by public companies`, stat: `${a.totals.supplyDominancePct ?? '–'}%`, caption: `${a.totals.companyCount} companies on balance sheets — tracked live on Treasury Desk.` },
    { label: `Corporate treasuries now hold`, stat: fmtNum(a.totals.holdings) + ' ' + a.label, caption: `Worth ${fmtUSD(a.totals.valueUsd)} at $${fmtNum(a.priceUsd)} spot.` },
    {
      label: 'Thickest break-even cushion',
      stat: (() => {
        const best = a.companies.filter((c) => c.headroomPct != null).sort((x, y) => y.headroomPct - x.headroomPct)[0];
        return best ? `${best.headroomPct.toFixed(0)}%` : '–';
      })(),
      caption: (() => {
        const best = a.companies.filter((c) => c.headroomPct != null).sort((x, y) => y.headroomPct - x.headroomPct)[0];
        return best ? `${best.name} can absorb a ${best.headroomPct.toFixed(0)}% price drop before underwater.` : '';
      })(),
    },
    {
      label: 'Underwater treasuries right now',
      stat: String(a.companies.filter((c) => (c.headroomPct ?? 0) < 0).length),
      caption: `Public companies holding ${a.label} below their average cost basis.`,
    },
  ];
  return opts;
}

function renderCard() {
  const opts = cardStats();
  const s = opts[state.cardIdx % opts.length];
  drawShareCard($('#share-canvas'), s);
}

function wireShareButtons() {
  $('#regen-card').addEventListener('click', () => {
    state.cardIdx += 1;
    renderCard();
  });
  $('#download-card').addEventListener('click', () => {
    downloadCanvas($('#share-canvas'), `treasury-desk-${state.asset}-card.png`);
  });
}

function renderFootnotes(a) {
  const t = new Date(state.latest.t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  const pts = state.snapshots?.points || [];
  const cov = a.totals.coverage || {};
  const set = (sel, text) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = text;
  };
  set('#fn-table', `Source: CoinGecko API — public-company treasury holdings, snapshot of ${t}. Dot markers: green = verified cost basis, grey = unreported (unrated). Snapshot deltas reflect reported holdings, not confirmed transactions.`);
  set('#fn-donut', `Share of ${fmtNum(a.totals.holdings)} ${a.label} across ${a.companies.length} public-company treasuries (CoinGecko public-treasury endpoint). Concentration = share of the tracked corporate ${a.label} universe.`);
  set(
    '#fn-history',
    `Top: total USD value of holdings. Bottom: total tokens held — the two diverge whenever price moves without a holdings change. Source: Treasury Desk snapshot ledger — ${pts.length} snapshot${pts.length === 1 ? '' : 's'}${pts.length ? `, first from ${new Date(pts[0].t).toLocaleDateString('en-US')}, refreshed every 30 minutes via GitHub Actions` : ''}.`
  );
  set('#fn-headroom', `Headroom = 1 − break-even ÷ spot price. Negative = below cost basis. Spot at snapshot: $${fmtNum(a.priceUsd)}. Companies with unreported entry values are excluded, not zero-rated.`);
  set('#fn-coverage', `Cost-basis coverage: ${cov.verifiedCount ?? 0} of ${cov.companyCount ?? 0} companies report a usable entry value — ${cov.verifiedHoldingsPct ?? '–'}% of tracked holdings, ${cov.valueCoveragePct ?? '–'}% of tracked value. The remainder are unrated, never assumed cost-free.`);
}

function render() {
  renderTabs();
  if (!state.latest) return;
  const a = state.latest.assets[state.asset];
  if (!a || !a.companies) {
    $('#alert').classList.remove('hidden');
    $('#alert').textContent = `No ${state.asset} treasury data in the latest snapshot.`;
    return;
  }
  $('#alert').classList.add('hidden');
  $('#updated').textContent = `snapshot ${new Date(state.latest.t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`;
  renderKpis(a);
  renderTable(a);
  renderDonut(a);
  renderHistory();
  renderHeadroom(a);
  renderFootnotes(a);
  renderBrief();
  renderCard();
  window.__tdAsset = state.asset;
  renderIntelligence(state.latest, state.snapshots);
  updateStress(state.latest, state.snapshots);
}

load()
  .then(() => {
    render();
    wireShareButtons();
    initStress();
    updateStress(state.latest, state.snapshots);
    initSolana(state.latest);
  })
  .catch((e) => {
    $('#alert').classList.remove('hidden');
    $('#alert').innerHTML = `Data not loaded — ${esc(e.message)}<br><br>Local fix: <code>npm run update</code> (needs <code>CG_API_KEY</code> in <code>.env</code>).`;
    renderTabs();
  });