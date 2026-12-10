// Dependency-free SVG chart helpers. Each returns an SVG string.

const PALETTE = ['#4ade80', '#38bdf8', '#a78bfa', '#fbbf24', '#f87171', '#2dd4bf', '#f472b6', '#94a3b8'];

function el(tag, attrs, text) {
  const a = Object.entries(attrs || {})
    .map(([k, v]) => `${k}="${String(v).replaceAll('\u0026', '\u0026amp;').replaceAll('\u003c', '\u0026lt;').replaceAll('\u003e', '\u0026gt;').replaceAll('\u0022', '\u0026quot;')}"`)
    .join(' ');
  return `<${tag} ${a}>${text ?? ''}</${tag}>`;
}

function svgWrap(inner, w, h) {
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
}

export const fmtUSD = (n) =>
  n == null ? '–' : `$${Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n).toLocaleString('en-US')}`;
export const fmtNum = (n) => (n == null ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 2 : 0 }));

function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

/** Line chart of the corporate balance-sheet value over snapshots. */
export function lineChart(points, color = '#4ade80') {
  const pts = (points || []).filter((p) => Number.isFinite(p.y));
  const w = 640, h = 220, pl = 56, pr = 12, pt = 14, pb = 30;
  if (pts.length < 2) {
    return svgWrap(el('text', { x: w / 2, y: h / 2, 'text-anchor': 'middle', fill: '#7d8ea8', 'font-size': 13 }, 'History building — snapshots appear as they accumulate'), w, h);
  }
  const xs = pts.map((_, i) => i);
  const ys = pts.map((p) => p.y);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const pad = (yMax - yMin) * 0.15 || yMax * 0.05 || 1;
  const X = (i) => pl + ((i - xMin) / (xMax - xMin)) * (w - pl - pr);
  const Y = (v) => h - pb - ((v - (yMin - pad)) / (yMax + pad - (yMin - pad))) * (h - pt - pb);

  let grid = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const v = yMin - pad + ((yMax + pad - (yMin - pad)) * i) / ticks;
    grid += el('line', { x1: pl, x2: w - pr, y1: Y(v), y2: Y(v), stroke: '#1e2a3f', 'stroke-width': 1 });
    grid += el('text', { x: pl - 8, y: Y(v) + 4, 'text-anchor': 'end', fill: '#7d8ea8', 'font-size': 10, 'font-family': 'monospace' }, fmtUSD(v));
  }

  const line = pts.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ');
  const area = `M${X(0)},${h - pb} L${line.replace(/ /g, ' L')} L${X(pts.length - 1)},${h - pb} Z`;
  const last = pts[pts.length - 1];
  const first = pts[0];
  const changePct = first.y > 0 ? ((last.y - first.y) / first.y) * 100 : 0;
  const changeColor = changePct >= 0 ? '#34d399' : '#f87171';

  return svgWrap(
    grid +
      el('defs', {}, `<linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="0.35"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient>`) +
      el('path', { d: area, fill: 'url(#lg)' }) +
      el('polyline', { points: line, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }) +
      el('circle', { cx: X(pts.length - 1), cy: Y(last.y), r: 4, fill: color, stroke: '#0a0e14', 'stroke-width': 2 }) +
      el('text', { x: pl, y: h - 8, fill: '#7d8ea8', 'font-size': 10, 'font-family': 'monospace' }, fmtDate(first.t)) +
      el('text', { x: w - pr, y: h - 8, 'text-anchor': 'end', fill: '#7d8ea8', 'font-size': 10, 'font-family': 'monospace' }, fmtDate(last.t)) +
      el('text', { x: w - pr, y: pt + 8, 'text-anchor': 'end', fill: changeColor, 'font-size': 12, 'font-weight': 700, 'font-family': 'monospace' }, `${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}% since first snapshot`),
    w,
    h
  );
}

/** Donut: share of tracked corporate holdings. */
export function donut(items) {
  const data = (items || []).filter((i) => i.value > 0);
  const w = 300, h = 220, cx = 110, cy = 110, r = 82, ir = 52;
  if (!data.length) {
    return svgWrap(el('text', { x: 150, y: 112, 'text-anchor': 'middle', fill: '#7d8ea8', 'font-size': 13 }, 'No data'), w, h);
  }
  const total = data.reduce((s, i) => s + i.value, 0);
  let angle = -Math.PI / 2;
  let paths = '';
  data.forEach((item, i) => {
    const frac = item.value / total;
    const a2 = angle + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const xi1 = cx + ir * Math.cos(a2), yi1 = cy + ir * Math.sin(a2);
    const xi2 = cx + ir * Math.cos(angle), yi2 = cy + ir * Math.sin(angle);
    paths += el('path', {
      d: `M${x1},${y1} A${r},${r} 0 ${large} 1 ${x2},${y2} L${xi1},${yi1} A${ir},${ir} 0 ${large} 0 ${xi2},${yi2} Z`,
      fill: PALETTE[i % PALETTE.length],
      stroke: '#0a0e14',
      'stroke-width': 1.5,
    }, el('title', {}, `${item.label}: ${(frac * 100).toFixed(1)}%`));
    angle = a2;
  });
  return svgWrap(
    paths +
      el('text', { x: cx, y: cy - 4, 'text-anchor': 'middle', fill: '#dbe4f0', 'font-size': 20, 'font-weight': 700, 'font-family': 'monospace' }, fmtUSD(total)) +
      el('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', fill: '#7d8ea8', 'font-size': 10, 'font-family': 'monospace' }, 'under management'),
    w,
    h
  );
}

/** Horizontal bars: break-even headroom per company (signed). */
export function headroomChart(rows) {
  const data = (rows || []).filter((r) => r.headroomPct != null).slice(0, 8);
  const w = 560, rowH = 34, labelW = 150;
  const h = Math.max(data.length * rowH + 16, 40);
  if (!data.length) {
    return svgWrap(el('text', { x: w / 2, y: 24, 'text-anchor': 'middle', fill: '#7d8ea8', 'font-size': 13 }, 'No headroom data'), w, 40);
  }
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.headroomPct)), 1);
  const usable = w - labelW - 60;
  let out = '';
  data.forEach((d, i) => {
    const y = i * rowH + 8;
    const len = (Math.abs(d.headroomPct) / maxAbs) * usable;
    const color = d.headroomPct >= 0 ? '#34d399' : '#f87171';
    out += el('text', { x: 0, y: y + 15, fill: '#dbe4f0', 'font-size': 12 }, d.name.length > 18 ? d.name.slice(0, 17) + '…' : d.name);
    const barX = d.headroomPct >= 0 ? labelW : labelW - len;
    out += el('rect', { x: barX, y: y + 2, width: Math.max(len, 2), height: 20, rx: 4, fill: color, opacity: 0.85 });
    const tx = d.headroomPct >= 0 ? labelW + len + 6 : labelW - len - 6;
    out += el('text', { x: tx, y: y + 17, 'text-anchor': d.headroomPct >= 0 ? 'start' : 'end', fill: color, 'font-size': 11.5, 'font-weight': 700, 'font-family': 'monospace' }, `${d.headroomPct > 0 ? '+' : ''}${d.headroomPct.toFixed(1)}%`);
  });
  return svgWrap(out, w, h);
}

export { PALETTE };