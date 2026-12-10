// intelligence.js — Treasury Intelligence Engine: derived insights from the
// latest snapshot + our own ledger (concentration, reported changes, exposure).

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

const cbLabel = (cb) => cb === 'reported' ? '<span class="cb cb-reported" title="Reported cost basis (CoinGecko-reported, not independently verified)"></span>reported' : cb === 'partial' ? '<span class="cb cb-partial" title="Partial cost basis: inconsistent entry data — excluded from risk metrics"></span>partial' : '<span class="cb cb-unreported" title="No usable entry value reported"></span>unrated';

export function renderIntelligence(latest, snapshots) {
  const a = latest?.assets?.[window.__tdAsset];
  const intel = document.querySelector('#intelligence');
  if (!a || !a.companies) return;
  intel.querySelector('.panel-sub').textContent = `Derived from the latest snapshot and our own ledger — the questions a price chart can't answer (${a.label})`;

  const cov = a.totals.coverage || {};
  const top3 = [...a.companies].sort((x, y) => (y.concentrationPct ?? 0) - (x.concentrationPct ?? 0)).slice(0, 3);
  const top3Share = top3.reduce((s, c) => s + (c.concentrationPct ?? 0), 0);
  const rated = a.companies.filter((c) => c.headroomPct != null);
  const deepest = rated.slice().sort((x, y) => x.headroomPct - y.headroomPct)[0];
  const mostExposed = a.companies[0];

  const prev = snapshots?.points?.length > 1 ? snapshots.points[snapshots.points.length - 2]?.assets?.[window.__tdAsset] : null;
  const prevMap = new Map((prev?.companies || []).map((c) => [c.name, c]));
  const changes = [];
  for (const c of a.companies) {
    const before = prevMap.get(c.name);
    if (!before || before.holdings == null || c.holdings == null) continue;
    const d = (c.holdings ?? 0) - (before.holdings ?? 0);
    if (Math.abs(d) < 1e-8) continue;
    changes.push({ name: c.name, country: c.country, prev: before.holdings, now: c.holdings, delta: d, deltaPct: before.holdings ? (d / before.holdings) * 100 : null });
  }
  changes.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));

  document.querySelector('#intel-kpis').innerHTML = [
    { label: 'Top-3 concentration', value: `${top3Share.toFixed(1)}%`, sub: `${a.label} held by ${top3.map((c) => c.name.split(' ')[0]).join(', ')}` },
    { label: 'Most exposed company', value: mostExposed?.name?.split(' ')[0] || '–', sub: `${mostExposed?.concentrationPct?.toFixed(1)}% of tracked universe · ${fmtUSD(mostExposed?.currentValueUsd)}` },
    { label: 'Deepest underwater', value: deepest ? `${deepest.headroomPct.toFixed(0)}%` : '–', sub: deepest ? `${deepest.name} (rated companies only)` : 'no rated companies' },
    { label: 'Cost-basis coverage', value: `${cov.reportedCount ?? 0}/${cov.companyCount ?? 0}`, sub: `${cov.valueCoveragePct ?? '–'}% of tracked value has a usable entry value` },
  ]
    .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
    .join('');

  document.querySelector('#intel-concentration tbody').innerHTML = top3
    .concat([...a.companies].sort((x, y) => (y.concentrationPct ?? 0) - (x.concentrationPct ?? 0)).slice(3, 8))
    .map(
      (c, i) => `<tr>
        <td class="num">${i + 1}</td>
        <td><span class="company-name">${flagFor(c.country)}${esc(c.name)}</span></td>
        <td class="num">${fmtNum(c.holdings)}</td>
        <td class="num">${(c.concentrationPct ?? 0).toFixed(2)}%</td>
        <td class="num">${c.pctSupply != null ? c.pctSupply.toFixed(3) + '%' : '–'}</td>
        <td>${cbLabel(c.costBasis)}</td>
      </tr>`
    )
    .join('');

  const chT = document.querySelector('#intel-changes tbody');
  if (!changes.length) {
    document.querySelector('#intel-changes').style.display = 'none';
    document.querySelector('#intel-changes-empty').style.display = 'block';
  } else {
    document.querySelector('#intel-changes-empty').style.display = 'none';
    chT.innerHTML = changes
      .slice(0, 8)
      .map(
        (c) => `<tr>
        <td><span class="company-name">${flagFor(c.country)}${esc(c.name)}</span></td>
        <td class="num">${fmtNum(c.prev)}</td>
        <td class="num">${fmtNum(c.now)}</td>
        <td class="num ${c.delta > 0 ? 'up' : 'down'}">${c.delta > 0 ? '+' : '−'}${fmtNum(Math.abs(c.delta))}</td>
        <td class="num ${c.delta > 0 ? 'up' : 'down'}">${c.deltaPct == null ? '–' : (c.delta > 0 ? '+' : '−') + Math.abs(c.deltaPct).toFixed(1) + '%'}</td>
      </tr>`
      )
      .join('');
  }

  document.querySelector('#fn-intel').textContent =
    `Concentration (Cᵢ) = company holdings ÷ total tracked corporate ${a.label} holdings × 100 — share of the universe our ledger covers, not of total supply (see "% Supply"). Reported changes are differences in CoinGecko-reported holdings between snapshots, not confirmed transactions. ${changes.length} of ${a.companies.length} companies changed reported holdings since the previous snapshot.`;
}