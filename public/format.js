// Pure display formatters shared by the app and the test suite.
// Keeping them dependency- and DOM-free makes them behaviorally testable in Node.

const fmtUSD = (n) =>
  n == null
    ? '–'
    : `${n < 0 ? '−' : ''}$${Math.abs(n) >= 1e9 ? (Math.abs(n) / 1e9).toFixed(1) + 'B' : Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(1) + 'M' : Math.round(Math.abs(n)).toLocaleString('en-US')}`;

/**
 * Paper P&L table cell. A missing (null/undefined) P&L is UNKNOWN — rendered as
 * an em dash with no sign and no color, never as "+$0". Missing cost basis is
 * never interpreted as zero-cost or zero-profit.
 */
export function pnlCellHtml(c) {
  if (c == null || c.pnlUsd == null) return '<td class="num">—</td>';
  const cls = c.pnlUsd >= 0 ? 'up' : 'down';
  const sign = c.pnlUsd >= 0 ? '+' : '−';
  const pct =
    c.pnlPct == null
      ? ''
      : `<br><span style="font-size:11px">${c.pnlPct >= 0 ? '+' : '−'}${Math.abs(c.pnlPct).toFixed(1)}%</span>`;
  return `<td class="num ${cls}">${sign}${fmtUSD(Math.abs(c.pnlUsd))}${pct}</td>`;
}

/**
 * Risk chip classification. Order matters: `partial` is checked BEFORE the
 * null-headroom fallback, because partial positions always have null headroom
 * and would otherwise be mislabeled.
 */
export function riskChip(c) {
  if (c?.costBasis === 'partial') return { cls: 'unrated', label: 'PARTIAL BASIS' };
  if (c?.costBasis === 'unreported' || c?.costBasis === 'n/a' || c?.headroomPct == null) {
    return { cls: 'unrated', label: 'NO COST BASIS' };
  }
  const h = c.headroomPct;
  if (h < -20) return { cls: 'crit', label: 'SEVERE' };
  if (h < 0) return { cls: 'high', label: 'UNDERWATER' };
  if (h < 15) return { cls: 'med', label: 'THIN CUSHION' };
  return { cls: 'low', label: 'HEALTHY' };
}