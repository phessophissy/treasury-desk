// Cost-basis classification and derived-metric helpers — pure functions,
// shared by the snapshot builder and the test suite.

/**
 * Classify a treasury position by the quality of its cost-basis data.
 *  reported  : entry value present and internally consistent
 *  partial   : entry value present but internally INCONSISTENT with the
 *              position (near-total loss with a non-zero entry, or a stub
 *              entry value below 0.1% of current value) — direction only,
 *              magnitude unreliable
 *  unreported: no usable entry value reported
 *  n/a       : no holdings
 *
 * Defensibility note: extreme *genuine* returns are NOT treated as bad data.
 * A reported +500% or −95% position stays 'reported'. 'partial' is reserved
 * for configurations that are almost certainly data errors: an entry value
 * that is a vanishing fraction (<0.1%) of the position's reported current
 * value, or a reported entry that implies a ≥99% total loss.
 */
export function classifyCostBasis({ holdings, entryValue, currentValue }) {
  const h = Number(holdings) || 0;
  const entry = Number(entryValue) || 0;
  const current = Number(currentValue) || 0;
  if (h <= 0) return { costBasis: 'n/a', usable: false };
  if (entry <= 0) return { costBasis: 'unreported', usable: false };
  const pnlPct = ((current - entry) / entry) * 100;
  const nearlyWiped = pnlPct <= -99; // non-zero entry, position essentially zero
  const stubEntry = current > 0 && entry < current * 0.001; // entry < 0.1% of position
  if (nearlyWiped || stubEntry) return { costBasis: 'partial', usable: false };
  return { costBasis: 'reported', usable: true };
}

/** Break-even price: entry value ÷ holdings. Null unless the data supports it. */
export function breakEven(holdings, entryValue) {
  const h = Number(holdings) || 0;
  const e = Number(entryValue) || 0;
  return h > 0 && e > 0 ? e / h : null;
}

/**
 * Headroom: the price decline a position can absorb before underwater.
 * Negative = already below reported cost basis. Range: (−100, +100) for sane data.
 */
export function headroomPct(entryValue, holdings, priceUsd) {
  const be = breakEven(holdings, entryValue);
  const p = Number(priceUsd) || 0;
  if (!be || p <= 0) return null;
  return (1 - be / p) * 100;
}

/** Aggregate P&L over positions with a usable (reported) cost basis only. */
export function aggregatePnl(companies) {
  return companies
    .filter((c) => c.usable)
    .reduce((s, c) => s + (c.currentValueUsd - c.entryValueUsd), 0);
}