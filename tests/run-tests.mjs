/**
 * Treasury Desk test suite — pure-logic, classification, escaping, validation,
 * stress scenarios and generated-artifact integrity.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { classifyCostBasis, breakEven, headroomPct, aggregatePnl } from '../scripts/lib/costbasis.mjs';
import { isValidSolanaAddress } from '../public/solana.js';
import { computeStress } from '../public/stress.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${e.message}`);
  }
}

console.log('\n== HTML escaping ==');

for (const file of ['public/app.js', 'public/intelligence.js', 'public/stress.js', 'public/solana.js']) {
  test(`${file} esc() neutralizes script injection`, () => {
    const src = read(file);
    const m = src.match(/const esc = \(s\) =>[\s\S]*?replaceAll\('\\u0027', '\\u0026#39;'\);/);
    assert.ok(m, 'esc definition found');
    const esc = eval('(' + m[0].replace(/^const esc = /, '').replace(/;$/, '') + ')');
    const out = esc('<img src=x onerror="alert(1)"> & \'single\' "double"');
    assert.ok(!out.includes('<'), 'no raw <');
    assert.ok(!out.includes('>'), 'no raw >');
    assert.ok(out.includes('&lt;'), 'lt escaped to entity');
    assert.ok(out.includes('&gt;'), 'gt escaped to entity');
    assert.ok(out.includes('&amp;'), 'amp escaped to entity');
    assert.ok(out.includes('&#39;'), 'apostrophe escaped to entity');
    assert.ok(out.includes('&quot;'), 'double quote escaped to entity');
  });
}

test('charts.js escapes SVG attribute values', () => {
  const src = read('public/charts.js');
  assert.ok(src.includes("replaceAll('\\u0026', '\\u0026amp;')"), 'ampersand handled');
  assert.ok(src.includes("replaceAll('\\u003c', '\\u0026lt;')"), 'lt handled');
  assert.ok(src.includes("replaceAll('\\u0022', '\\u0026quot;')"), 'quot handled');
});

console.log('\n== Cost-basis classification ==');

test('reported: usable entry value', () => {
  const r = classifyCostBasis({ holdings: 100, entryValue: 9000, currentValue: 12000 });
  assert.equal(r.costBasis, 'reported');
  assert.equal(r.usable, true);
});

test('unreported: missing entry value is never treated as zero-cost', () => {
  const r = classifyCostBasis({ holdings: 100, entryValue: 0, currentValue: 12000 });
  assert.equal(r.costBasis, 'unreported');
  assert.equal(r.usable, false);
});

test('partial: entry value inconsistent with the position (-100% case)', () => {
  const r = classifyCostBasis({ holdings: 1000, entryValue: 5000, currentValue: 0 });
  assert.equal(r.costBasis, 'partial');
  assert.equal(r.usable, false);
});

test('partial: implausible gain (entry far below market)', () => {
  const r = classifyCostBasis({ holdings: 1000, entryValue: 100, currentValue: 500000 });
  assert.equal(r.costBasis, 'partial');
  assert.equal(r.usable, false);
});

test('n/a: no holdings', () => {
  const r = classifyCostBasis({ holdings: 0, entryValue: 100, currentValue: 100 });
  assert.equal(r.costBasis, 'n/a');
});

test('headroom: 1 − break-even ÷ price', () => {
  assert.equal(headroomPct(5000, 100, 100), 50);
  assert.equal(headroomPct(5000, 100, 40), -25);
});

test('headroom/break-even are null without usable data', () => {
  assert.equal(breakEven(0, 100), null);
  assert.equal(headroomPct(0, 100, 100), null);
});

test('aggregate P&L counts only usable positions', () => {
  const total = aggregatePnl([
    { usable: true, entryValueUsd: 100, currentValueUsd: 150 },
    { usable: false, entryValueUsd: 0, currentValueUsd: 9999 },
  ]);
  assert.equal(total, 50);
});

console.log('\n== Stress test math ==');

const fixture = [
  { name: 'Alpha', holdings: 100, entryValueUsd: 5000, currentValueUsd: 10000, pnlUsd: 5000, headroomPct: 50, breakevenPrice: 50, costBasis: 'reported' },
  { name: 'Beta', holdings: 50, entryValueUsd: 6000, currentValueUsd: 5000, pnlUsd: -1000, headroomPct: -20, breakevenPrice: 120, costBasis: 'reported' },
  { name: 'Gamma', holdings: 999, entryValueUsd: 0, currentValueUsd: 999000, pnlUsd: null, headroomPct: null, breakevenPrice: null, costBasis: 'unreported' },
  { name: 'Delta', holdings: 10, entryValueUsd: 100, currentValueUsd: 900000, pnlUsd: null, headroomPct: null, breakevenPrice: null, costBasis: 'partial' },
];

test('excludes partial and unreported positions', () => {
  const s = computeStress(fixture, 100, 100, 'SOL');
  assert.equal(s.ratedCount, 2);
  assert.equal(s.excludedCount, 2);
});

test('P&L at scenario = holdings × simPrice − entry', () => {
  const s = computeStress(fixture, 100, 50, 'SOL');
  const alpha = s.rows.find((r) => r.name === 'Alpha');
  assert.equal(alpha.simPnl, 100 * 50 - 5000);
  assert.equal(alpha.swing, alpha.simPnl - alpha.spotPnl);
});

test('underwater counts and flip boundaries', () => {
  const s = computeStress(fixture, 100, 50, 'SOL');
  assert.equal(s.underwaterSpot, 1); // Beta
  assert.equal(s.underwaterSim, 1); // Alpha is exactly at break-even (0% headroom), not underwater
  const alpha = s.rows.find((r) => r.name === 'Alpha');
  assert.equal(alpha.simHeadroom, 0);
  const beta = s.rows.find((r) => r.name === 'Beta');
  assert.ok(beta.simHeadroom < 0);
  const deeper = computeStress(fixture, 100, 40, 'SOL');
  assert.equal(deeper.underwaterSim, 2); // Alpha crosses below break-even
});

test('scene totals: -40% price on simulated aggregate', () => {
  const s = computeStress(fixture, 100, 60, 'SOL');
  assert.equal(s.simPrice, 60);
  assert.equal(s.simTotal, (100 + 50) * 60);
  assert.equal(s.curTotal, 10000 + 5000);
});

console.log('\n== Solana address validation ==');

test('accepts valid base58 addresses', () => {
  assert.ok(isValidSolanaAddress('So11111111111111111111111111111111111111112')); // wrapped SOL mint
  assert.ok(isValidSolanaAddress('11111111111111111111111111111111'));
});

test('rejects malformed or injected input', () => {
  assert.ok(!isValidSolanaAddress(''));
  assert.ok(!isValidSolanaAddress('0x1234'));
  assert.ok(!isValidSolanaAddress('<script>alert(1)</script>'));
  assert.ok(!isValidSolanaAddress('0OIl' + 'a'.repeat(40)));
  assert.ok(!isValidSolanaAddress('short'));
  assert.ok(!isValidSolanaAddress(null));
});

console.log('\n== Registry integrity ==');

test('registry stays empty and documents required fields', () => {
  const reg = JSON.parse(read('public/data/solana-treasuries.json'));
  assert.deepEqual(reg.entries, [], 'no invented addresses');
  assert.ok(reg.policy.includes('evidence'), 'policy requires independent evidence');
});

console.log('\n== Generated artifacts ==');

test('latest.json carries the new classification schema', () => {
  const d = JSON.parse(read('public/data/latest.json'));
  for (const a of ['solana', 'bitcoin', 'ethereum']) {
    const asset = d.assets[a];
    assert.ok(asset, `${a} present`);
    const c = asset.totals.coverage;
    assert.equal(typeof c.reportedCount, 'number');
    assert.equal(typeof c.partialCount, 'number');
    assert.equal(typeof c.unreportedCount, 'number');
    const sum = c.reportedCount + c.partialCount + c.unreportedCount;
    assert.ok(sum <= c.companyCount, 'classified <= total');
    for (const co of asset.companies) {
      assert.ok(['reported', 'partial', 'unreported', 'n/a'].includes(co.costBasis));
      if (co.costBasis !== 'reported') {
        assert.ok(co.headroomPct == null, 'unrated positions have no headroom');
      }
    }
  }
});

test('latest brief includes provenance, methodology and caveats', () => {
  const idx = JSON.parse(read('public/data/briefs/index.json'));
  const md = read(`public/data/briefs/${idx.latest.replace('.json', '.md')}`);
  assert.ok(md.includes('Provenance'), 'provenance block');
  assert.ok(md.includes('not confirmed on-chain transactions'), 'delta caveat');
  assert.ok(md.includes('never assumed cost-free'), 'cost-basis limitation');
  assert.ok(md.includes('What the data establishes'), 'structured analysis');
});

test('builders parse cleanly', () => {
  execSync('node --check scripts/snapshot.mjs', { cwd: root });
  execSync('node --check scripts/generate-brief.mjs', { cwd: root });
});

console.log(`\n== Result: ${passed} passed, ${failed} failed ==\n`);
if (failed) process.exit(1);
