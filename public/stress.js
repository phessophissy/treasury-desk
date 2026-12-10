// stress.js — Treasury stress-test simulator. Recomputed client-side.
// Scoped per asset: the SOL view and the combined BTC & ETH view each get
// their own controls via stressShellHtml / updateStress.

let latestRef = null;
const esc = (s) =>
  String(s ?? '')
    .replaceAll('\u0026', '\u0026amp;')
    .replaceAll('\u003c', '\u0026lt;')
    .replaceAll('\u003e', '\u0026gt;')
    .replaceAll('\u0022', '\u0026quot;')
    .replaceAll('\u0027', '\u0026#39;');
const fmtUSD = (n) =>
  n == null ? '–' : `${n < 0 ? '−' : ''}$${Math.abs(n) >= 1e9 ? (Math.abs(n) / 1e9).toFixed(1) + 'B' : Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(1) + 'M' : Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const fmtNum = (n) => (n == null ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 2 : 0 }));

function flagFor(country) {
  if (!country || country.length !== 2) return '';
  return String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) + ' ';
}

export function initStress(latest) {
  latestRef = latest;
  // Event delegation — works for the SOL view and every combined-view block.
  document.addEventListener('input', (e) => {
    const slider = e.target.closest?.('.stress-slider');
    if (!slider) return;
    const root = slider.closest('[data-stress-root]');
    if (root) updateStress(root.dataset.stressRoot, root);
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('.stress-scenarios .btn');
    if (!btn) return;
    const root = btn.closest('[data-stress-root]');
    if (!root) return;
    root.querySelector('.stress-slider').value = String(100 + Number(btn.dataset.scen));
    updateStress(root.dataset.stressRoot, root);
  });
}

export function stressShellHtml(assetId, a) {
  const spot = a.priceUsd;
  return `
      <p class="panel-sub">Simulate a price move and see which treasuries cross their break-even line (${assetId.toUpperCase()}). Spot at snapshot: $${fmtNum(spot)}.</p>
      <div class="stress-controls">
        <input type="range" class="stress-slider" min="10" max="300" value="100" step="1" aria-label="Simulated price as % of spot" />
        <div class="stress-scenarios">
          <button class="btn btn-ghost" data-scen="-40">-40%</button>
          <button class="btn btn-ghost" data-scen="-20">-20%</button>
          <button class="btn btn-ghost" data-scen="0">Spot</button>
          <button class="btn btn-ghost" data-scen="20">+20%</button>
          <button class="btn btn-ghost" data-scen="50">+50%</button>
        </div>
      </div>
      <div class="kpis" data-stress-kpis></div>
      <div class="panel-grid">
        <div class="panel">
          <div class="panel-head"><h2>Biggest P&L swings</h2><p class="panel-sub">Reported cost basis only — partial/unreported positions excluded</p></div>
          <div class="table-wrap"><table><thead><tr><th>Company</th><th>P&L at spot</th><th>P&L at scenario</th><th>Swing</th></tr></thead><tbody data-stress-movers></tbody></table></div>
        </div>
        <div class="panel"><div class="panel-head"><h2>Scenario summary</h2></div><div data-stress-summary></div></div>
      </div>
      <p class="fn-note" data-stress-fn></p>`;
}

/**
 * Pure stress computation — shared by the UI and the test suite.
 * Only positions with a reported (usable) cost basis are rated.
 */
export function computeStress(companies, spot, simPrice, label) {
  const rated = companies.filter((c) => c.costBasis === 'reported');
  const rows = rated.map((c) => {
    const simValue = (c.holdings ?? 0) * simPrice;
    const simPnl = simValue - (c.entryValueUsd ?? 0);
    const spotPnl = c.pnlUsd ?? 0;
    const simHeadroom = c.breakevenPrice ? (1 - c.breakevenPrice / simPrice) * 100 : null;
    return { ...c, simValue, simPnl, spotPnl, swing: simPnl - spotPnl, simHeadroom };
  });
  const underwaterSpot = rows.filter((r) => r.headroomPct < 0).length;
  const underwaterSim = rows.filter((r) => r.simHeadroom < 0).length;
  const flips = rows.filter((r) => Math.sign(r.headroomPct) !== Math.sign(r.simHeadroom));
  const holdingsSum = rated.reduce((s, c) => s + (c.holdings ?? 0), 0);
  return {
    label,
    spot,
    simPrice,
    rows,
    ratedCount: rows.length,
    excludedCount: companies.length - rows.length,
    underwaterSpot,
    underwaterSim,
    flips,
    simTotal: holdingsSum * simPrice,
    curTotal: rated.reduce((s, c) => s + (c.currentValueUsd ?? 0), 0),
    aggSpot: rows.reduce((s, r) => s + r.spotPnl, 0),
    aggSim: rows.reduce((s, r) => s + r.simPnl, 0),
  };
}

export function updateStress(assetId, root) {
  const a = latestRef?.assets?.[assetId];
  if (!a || !root || !a.priceUsd) return;
  const spot = a.priceUsd;
  const slider = root.querySelector('.stress-slider');
  if (!slider) return;
  const pct = Number(slider.value) / 100;
  const simPrice = spot * pct;
  const { rows, underwaterSpot, underwaterSim, flips, simTotal, curTotal, aggSpot, aggSim, ratedCount } =
    computeStress(a.companies, spot, simPrice, a.label);


  const kpis = root.querySelector('[data-stress-kpis]');
  if (kpis)
    kpis.innerHTML = [
      { label: `Simulated ${a.label} price`, value: `$${fmtNum(simPrice)}`, sub: `${pct >= 1 ? '+' : '−'}${Math.abs((pct - 1) * 100).toFixed(0)}% vs spot`, cls: pct >= 1 ? 'up' : 'down' },
      { label: 'Rated treasuries underwater', value: `${underwaterSpot} → ${underwaterSim}`, sub: `of ${rows.length} rated · ${flips.length} cross the line in this scenario` },
      { label: 'Aggregate paper P&L (rated)', value: `${aggSim >= 0 ? '+' : '−'}${fmtUSD(Math.abs(aggSim))}`, sub: `from ${aggSpot >= 0 ? '+' : '−'}${fmtUSD(Math.abs(aggSpot))} at spot`, cls: aggSim >= 0 ? 'up' : 'down' },
      { label: 'Holdings value (rated)', value: fmtUSD(simTotal), sub: `from ${fmtUSD(curTotal)} at spot` },
    ]
      .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value ${k.cls || ''}">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
      .join('');

  const movers = root.querySelector('[data-stress-movers]');
  if (movers)
    movers.innerHTML = rows
      .slice()
      .sort((x, y) => Math.abs(y.swing) - Math.abs(x.swing))
      .slice(0, 6)
      .map(
        (c) => `<tr>
        <td><span class="company-name">${flagFor(c.country)}${esc(c.name)}</span></td>
        <td class="num ${c.spotPnl >= 0 ? 'up' : 'down'}">${c.spotPnl >= 0 ? '+' : '−'}${fmtUSD(Math.abs(c.spotPnl))}</td>
        <td class="num ${c.simPnl >= 0 ? 'up' : 'down'}">${c.simPnl >= 0 ? '+' : '−'}${fmtUSD(Math.abs(c.simPnl))}</td>
        <td class="num ${c.swing >= 0 ? 'up' : 'down'}">${c.swing >= 0 ? '+' : '−'}${fmtUSD(Math.abs(c.swing))}</td>
      </tr>`
      )
      .join('');

  const newlyUnder = flips.filter((r) => r.headroomPct >= 0 && r.simHeadroom < 0);
  const rescued = flips.filter((r) => r.headroomPct < 0 && r.simHeadroom >= 0);
  const summary = root.querySelector('[data-stress-summary]');
  if (summary)
    summary.innerHTML =
      `<ul style="margin:0;padding-left:18px;font-size:13.5px">
        <li>${newlyUnder.length} rated treasur${newlyUnder.length === 1 ? 'y crosses' : 'ies cross'} into underwater at this price${newlyUnder.length ? `: ${newlyUnder.slice(0, 3).map((r) => r.name).join(', ')}${newlyUnder.length > 3 ? '…' : ''}` : ''}.</li>
        <li>${rescued.length} rated treasur${rescued.length === 1 ? 'y climbs' : 'ies climb'} back above break-even${rescued.length ? `: ${rescued.slice(0, 3).map((r) => r.name).join(', ')}${rescued.length > 3 ? '…' : ''}` : ''}.</li>
        <li>Concentration is unchanged in this model — holdings are treated as fixed; only price moves.</li>
      </ul>`;

  const fn = root.querySelector('[data-stress-fn]');
  if (fn)
    fn.textContent = `Model: simulated value = reported holdings × simulated price; P&L uses CoinGecko-reported entry value. Only ${rows.length} of ${a.companies.length} companies are rated — the rest are excluded, never assumed cost-free. Simulation is illustrative, not a prediction.`;
}
