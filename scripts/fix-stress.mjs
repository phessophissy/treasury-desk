import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('../public/stress.js', import.meta.url);
const lines = readFileSync(p, 'utf8').split('\n');

const firstRated = lines.findIndex((l) => l.includes('const rated = a.companies.filter'));
const lastAgg = lines.reduce((acc, l, i) => (l.includes('const aggSim = rows.reduce') ? i : acc), -1);
if (firstRated < 0 || lastAgg < 0 || lastAgg <= firstRated) {
  console.error('markers not found', firstRated, lastAgg);
  process.exit(1);
}
const replacement = [
  '  const { rows, underwaterSpot, underwaterSim, flips, simTotal, curTotal, aggSpot, aggSim, ratedCount } =',
  '    computeStress(a.companies, spot, simPrice, a.label);',
];
lines.splice(firstRated, lastAgg - firstRated + 1, ...replacement);
writeFileSync(p, lines.join('\n'));
console.log('replaced lines', firstRated, 'to', lastAgg);