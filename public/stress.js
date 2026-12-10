// stress.js — Treasury stress-test simulator. Recomputes every rated
// company's position at a simulated price. Client-side only.

const esc = (s) => String(s ?? '').replaceAll(/&/g, '&').replaceAll(/</g, '<').replaceAll(/>/g, '>').replaceAll(/"/g, '"');
const fmtUSD = (n) =>
  n == null ? '–' : `${n < 0 ? '−' : ''}$${Math.abs(n) >= 1e9 ? (Math.abs(n) / 1e9).toFixed(1) + 'B' : Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(1) + 'M' : Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const fmtNum = (n) => (n == null ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 2 : 0 }));

const RPC_CACHE = { latest: null, asset: null };

function flagFor(country) {
  if (!country || country.length !== 2) return '';
  return String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) + ' ';
}

export function initStress() {
  const slider = document.querySelector('#stress-slider');
  slider.addEventListener('input', () => updateStress());
  document.querySelectorAll('.stress-scenarios .btn').forEach((b) =>
    b.addEventListener('click', () => {
      const s = Number(b.dataset.scen);
      slider.value = String(100 + s);
      updateStress();
    })
  );
}

export function updateStress(latest, snapshots) {
  const asset = window.__tdAsset;
  RPC_CACHE.latest = latest;
  RPC_CACHE.asset = asset;
  const a = latest?.assets?.[asset];
  if (!a) return;
  const spot = a.priceUsd;
  if (!spot) return;
  const slider = document.querySelector('#stress-slider');
  const pct = Number(slider.value) / 100;
  const simPrice = spot * pct;

  document.querySelector('#stress .panel-sub').textContent = `Simulate a price move and see which treasuries cross their break-even line. Spot at snapshot: $${fmtNum(spot)} · Scenario: $${fmtNum(simPrice)}`;

  const rated = a.companies.filter((c) => c.costBasis === 'verified');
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
  const simTotal = rated.reduce((s, c) => s + (c.holdings ?? 0), 0) * simPrice;
  const curTotal = rated.reduce((s, c) => s + (c.currentValueUsd ?? 0), 0);
  const aggSpot = rows.reduce((s, r) => s + r.spotPnl, 0);
  const aggSim = rows.reduce((s, r) => s + r.simPnl, 0);

  document.querySelector('#stress-kpis').innerHTML = [
    { label: `Simulated ${a.label} price`, value: `$${fmtNum(simPrice)}`, sub: `${pct >= 1 ? '+' : '−'}${Math.abs((pct - 1) * 100).toFixed(0)}% vs spot`, cls: pct >= 1 ? 'up' : 'down' },
    { label: 'Rated treasuries underwater', value: `${underwaterSpot} → ${underwaterSim}`, sub: `of ${rows.length} rated · ${flips.length} cross the line in this scenario` },
    { label: 'Aggregate paper P&L (rated)', value: `${aggSim >= 0 ? '+' : '−'}${fmtUSD(Math.abs(aggSim))}`, sub: `from ${aggSpot >= 0 ? '+' : '−'}${fmtUSD(Math.abs(aggSpot))} at spot`, cls: aggSim >= 0 ? 'up' : 'down' },
    { label: 'Holdings value (rated)', value: fmtUSD(simTotal), sub: `from ${fmtUSD(curTotal)} at spot` },
  ]
    .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value ${k.cls || ''}">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
    .join('');

  document.querySelector('#stress-movers tbody').innerHTML = rows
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
  document.querySelector('#stress-summary').innerHTML =
    `<ul style="margin:0;padding-left:18px;font-size:13.5px">
      <li>${newlyUnder.length} rated treasur${newlyUnder.length === 1 ? 'y crosses' : 'ies cross'} into underwater at this price${newlyUnder.length ? `: ${newlyUnder.slice(0, 3).map((r) => r.name).join(', ')}${newlyUnder.length > 3 ? '…' : ''}` : ''}.</li>
      <li>${rescued.length} rated treasur${rescued.length === 1 ? 'y climbs' : 'ies climb'} back above break-even${rescued.length ? `: ${rescued.slice(0, 3).map((r) => r.name).join(', ')}${rescued.length > 3 ? '…' : ''}` : ''}.</li>
      <li>Concentration is unchanged in this model — holdings are treated as fixed; only price moves.</li>
    </ul>`;

  document.querySelector('#fn-stress').textContent = `Model: simulated value = reported holdings × simulated price; P&L uses CoinGecko-reported entry value. Only companies with a verified cost basis are rated — the other ${a.companies.length - rows.length} of ${a.companies.length} companies are excluded, never assumed cost-free. Simulation is illustrative, not a prediction.`;
}