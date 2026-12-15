'use strict';
// Run with: node --test test/
// The platform spend sync: the month table, and the YunoJuno open purchase order block under it.

const test = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('../scripts/platform-spend-from-sheet');
const { buildOpenPOs } = require('../src/platformSpend');

const HEAD = ['Month', 'Scope', 'Tool name', 'Category', 'Seats', 'Annual cost (NZD)', 'Usage', 'In total', 'Notes'];
const PO_BLOCK = [
  ['November 2026', "YunoJuno Open PO's", 'Contractors 3 months', 'Currency', 'Amount remaining'],
  ['', '', 'PO1', 'AUD', '$30,755.78'],
  ['', '', 'PO2', 'ZAR', 'R 101,392,61'],
  ['', '', "Regional blanket PO's", 'Currency', 'Amount remaining'],
  ['', '', 'PO3', 'GBP', '£18,536.00'],
  ['', '', 'PO4', 'AUD', '$100,000'],
  [],
  ['', '', '', 'TOTAL', '$149,291.78'],
];
function raw(platformsTail) {
  return {
    platforms: { values: [HEAD, ['Nov 2026', 'Shared', 'Canva', 'Design', '10 x full seats', '$1,000.00', 'High', 'Yes'], [], ...platformsTail] },
    summary: { values: [['Month', 'Shared', 'XCF', 'Total'], ['Nov 2026', '$1,000.00', '$0.00', '$1,000.00']] },
    howto: { values: [['Tool name', 'How to view usage']] },
  };
}

test('the PO block is read separately and does not break the month table', () => {
  const { problems, data } = build(raw(PO_BLOCK));
  assert.deepEqual(problems, []);
  assert.equal(data.months.length, 1);
  assert.equal(data.months[0].rows.length, 1);
  assert.equal(data.openPOs.count, 4);
  assert.equal(data.openPOs.tool, 'YunoJuno');
  assert.deepEqual(data.openPOs.asAt, { key: '2026-11', label: 'Nov 2026' });
});

test('amounts are kept per group and per currency, without PO numbers', () => {
  const { data } = build(raw(PO_BLOCK));
  const [contractors, blanket] = data.openPOs.groups;
  assert.equal(contractors.kind, 'contractors');
  assert.equal(blanket.kind, 'blanket');
  assert.deepEqual(contractors.currencies.map((c) => [c.currency, c.count, c.remaining]), [['AUD', 1, 30755.78], ['ZAR', 1, 101392.61]]);
  assert.deepEqual(blanket.currencies.map((c) => [c.currency, c.count, c.remaining]), [['GBP', 1, 18536], ['AUD', 1, 100000]]);
  assert.ok(!JSON.stringify(data.openPOs).includes('PO1'), 'PO numbers are not stored');
});

test('a comma typed as the decimal point is read as a decimal and flagged', () => {
  const { warnings } = build(raw(PO_BLOCK));
  assert.ok(warnings.some((w) => /101,392,61/.test(w) && /101392\.61/.test(w)));
});

test('a sheet TOTAL that leaves an amount out is flagged, not hidden', () => {
  const { warnings } = build(raw(PO_BLOCK));
  assert.ok(warnings.some((w) => /TOTAL/.test(w) && /149291\.78/.test(w) && /250684\.39/.test(w)), warnings.join('\n'));
});

test('a bad currency code or amount stops the sync', () => {
  const bad = PO_BLOCK.map((r) => r.slice());
  bad[1][3] = 'AU';
  bad[2][4] = 'lots';
  const { problems } = build(raw(bad));
  assert.ok(problems.some((p) => /currency "AU"/.test(p)));
  assert.ok(problems.some((p) => /"lots" is not an amount/.test(p)));
});

test('no PO block means no open POs (and the month table still works)', () => {
  const { problems, data } = build(raw([]));
  assert.deepEqual(problems, []);
  assert.equal(data.openPOs, null);
});

test('the page gets the same figures added across groups for each currency, never converted', () => {
  const { data } = build(raw(PO_BLOCK));
  const o = buildOpenPOs(data);
  const aud = o.byCurrency.find((c) => c.currency === 'AUD');
  assert.equal(aud.count, 2);
  assert.equal(aud.remaining, 130755.78);
  assert.equal(aud.parts.length, 2);
  assert.deepEqual(o.byCurrency.map((c) => c.currency), ['AUD', 'GBP', 'ZAR'], 'most POs first, then by code');
  assert.equal(buildOpenPOs({}), null);
});
