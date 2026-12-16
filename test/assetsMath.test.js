'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/assetsMath');

const row = (o) => Object.assign({ gid: String(Math.random()), name: 'R', type: 'Micro (BAU)', completedAt: '2026-08-10T01:00:00.000Z', assets: 1, regMicro: [], regRoadmap: [], status: 'Complete', update: 'complete', owner: 'Pat' }, o);
const view = (rows, key, adj) => A.summarise(rows, adj).views[key || 'overall'];
const g = (v, name) => (v.groups.find((x) => x.group === name) || { assets: 0, projects: 0 });

test('only Micro (BAU), Roadmap and XCF initiative count; projects with no Project type are left out', () => {
  const v = view([row({ type: 'Micro (BAU)', assets: 2 }), row({ type: 'Roadmap', assets: 3 }), row({ type: 'XCF initiative', assets: 4 }),
    row({ type: '', assets: 100 }), row({ type: undefined, assets: 100 }), row({ type: 'Something else', assets: 100 })]);
  assert.equal(v.assets, 9);
  assert.equal(v.projects, 3);
  assert.deepEqual(v.types.map((t) => [t.type, t.assets]), [['Micro (BAU)', 2], ['Roadmap', 3], ['XCF initiative', 4]]);
});

test('the quarter is the Auckland day the project was completed; outside FY27 Q2 and Q3 is ignored', () => {
  const rows = [
    row({ completedAt: '2026-06-30T10:00:00Z', assets: 100 }),   // 30 Jun in Auckland: FY27 Q1, not shown
    row({ completedAt: '2026-06-30T12:00:00Z', assets: 1 }),     // 1 Jul 00:00 NZST: first moment of Q2
    row({ completedAt: '2026-09-30T10:59:59Z', assets: 2 }),     // 23:59:59 on 30 Sep NZDT: still Q2
    row({ completedAt: '2026-09-30T11:00:00Z', assets: 4 }),     // 00:00 on 1 Oct NZDT: Q3
    row({ completedAt: '2026-12-31T10:59:59Z', assets: 8 }),     // 23:59:59 on 31 Dec NZDT: last moment of Q3
    row({ completedAt: '2026-12-31T11:00:00Z', assets: 100 }),   // 1 Jan: FY27 Q4, not shown
    row({ completedAt: '', assets: 100 }), row({ completedAt: 'not a date', assets: 100 }),
  ];
  const s = A.summarise(rows);
  assert.deepEqual(s.order, ['overall', 'FY27 Q2', 'FY27 Q3']);
  assert.equal(s.views['FY27 Q2'].assets, 3);
  assert.equal(s.views['FY27 Q3'].assets, 12);
  assert.equal(s.views.overall.assets, 15, 'Overall is Q2 plus Q3');
});

test('assets are the Asset count; a completed project with no count adds nothing but is reported', () => {
  const v = view([row({ assets: 5 }), row({ assets: null }), row({ assets: 0 }), row({ assets: undefined }), row({ assets: 'x' })]);
  assert.equal(v.assets, 5);
  assert.equal(v.projects, 5);
  assert.equal(v.withCount, 2, 'a count of 0 is a count: the project made no assets');
  assert.equal(v.noCount, 3, 'only a blank (or a non-number) is missing');
});

test('a count of 0 is not listed as missing, adds no assets and is not a biggest delivery (30 Nov 2026)', () => {
  const s = A.summarise([
    row({ gid: 'z', name: 'Zero count', assets: 0, completedAt: '2026-10-07T03:00:00Z' }),
    row({ gid: 'b', name: 'Blank count', assets: null, completedAt: '2026-10-08T03:00:00Z' }),
    row({ gid: 'n', name: 'Counted', assets: 3, completedAt: '2026-10-09T03:00:00Z' }),
  ]);
  assert.deepEqual(A.withoutCount(s, 'overall').map((r) => r.name), ['Blank count']);
  assert.equal(s.views.overall.noCount, 1);
  assert.equal(s.views.overall.projects, 3, 'the zero-count project is still a completed project');
  assert.equal(s.views.overall.assets, 3);
  assert.deepEqual(A.biggest(s, 'overall', 5).map((r) => r.name), ['Counted']);
});

test('the region comes from Regions (XCF) for Micro, Applicable Regions for Roadmap, and from the other field when that is empty', () => {
  const v = view([
    row({ type: 'Micro (BAU)', assets: 1, regMicro: ['US'], regRoadmap: ['UK'] }),           // Micro prefers Regions (XCF)
    row({ type: 'Roadmap', assets: 10, regMicro: ['US'], regRoadmap: ['UK'] }),              // Roadmap prefers Applicable Regions
    row({ type: 'XCF initiative', assets: 100, regMicro: ['AU'], regRoadmap: ['UK'] }),      // initiative: Regions (XCF) first
    row({ type: 'XCF initiative', assets: 1000, regMicro: [], regRoadmap: ['UK'] }),         // ... else Applicable Regions
  ]);
  assert.equal(g(v, 'US').assets, 1);
  assert.equal(g(v, 'UK').assets, 1010);
  assert.equal(g(v, 'AU').assets, 100);
});

test('a Micro project with only Applicable Regions filled in (and a Roadmap one with only Regions (XCF)) is not left under No region', () => {
  const v = view([
    row({ type: 'Micro (BAU)', assets: 9, regMicro: [], regRoadmap: ['AU', 'NZ'] }),
    row({ type: 'Roadmap', assets: 4, regMicro: ['US'], regRoadmap: [] }),
    row({ type: 'Micro (BAU)', assets: 2, regMicro: [], regRoadmap: [] }),
  ]);
  assert.equal(g(v, 'Multiple').assets, 9, 'AU and NZ both tagged: two groups');
  assert.equal(g(v, 'US').assets, 4);
  assert.equal(g(v, 'No region').assets, 2);
  assert.equal(v.noRegion, 1);
});

test('ignore_region marks a sprint: it is left out of every number and counted aside, so it is never chased for a region', () => {
  const rows = [row({ gid: 's', name: 'XCF-14516 Sprint | 9th - 13th Nov', type: 'XCF initiative', assets: 5 }), row({ gid: 'x', name: 'XCFP-1 | Real work', assets: 2 })];
  const s = A.summarise(rows, [{ match: 'Sprint |', action: 'ignore_region', reason: 'sprints have no region' }]);
  assert.equal(s.views.overall.noRegion, 1, 'only the one still expected to have a region');
  assert.deepEqual(A.withoutRegion(s, 'overall').map((r) => r.name), ['XCFP-1 | Real work']);
  assert.equal(g(s.views.overall, 'No region').projects, 1);
  assert.equal(s.views.overall.projects, 1, 'the sprint is not a project that counts');
  assert.equal(s.views.overall.assets, 2, 'and its assets are not in the total');
  assert.deepEqual([s.meta.sprints, s.meta.sprintAssets], [1, 5], 'it is counted aside so the page can say so');
});

test('regions are grouped US, UK, AU, NZ, IM (every other named region), Global; none is its own group', () => {
  const G = (tag) => A.regionGroup(tag);
  assert.deepEqual(['US', 'UK', 'AU', 'NZ', 'CA', 'SG', 'ZA', 'UAE', 'IR', 'EMEA', 'RoAsia (ID, PH, HK)', 'IE', 'Other'].map(G),
    ['US', 'UK', 'AU', 'NZ', 'IM', 'IM', 'IM', 'IM', 'IM', 'IM', 'IM', 'IM', 'IM']);
  assert.deepEqual(A.regionGroups('ANZ'), ['AU', 'NZ'], 'a tag called ANZ stands for both');
  assert.deepEqual(A.regionGroups('SG'), ['IM']);
  assert.deepEqual(A.regionGroups(' '), []);
  assert.equal(G('Global'), 'Global');
  assert.equal(G('Global (All Markets) '), 'Global', 'Asana has a trailing space on this one');
  assert.equal(G(' '), null);
  const v = view([row({ assets: 7, regMicro: [] }), row({ assets: 3, regMicro: [' '] })]);
  assert.equal(g(v, 'No region').assets, 10);
});

test('a project tagged to more than one region group counts once, under Multiple regions, so the regions add up to the total', () => {
  const v = view([
    row({ assets: 10, regMicro: ['AU'] }),                     // AU on its own: AU
    row({ assets: 6, regMicro: ['US', 'UK', 'SG', 'ZA'] }),    // US, UK and IM: Multiple regions
    row({ assets: 4, regMicro: ['UK'] }),
    row({ assets: 3, regMicro: ['Global', 'US'] }),            // Global and US: Multiple regions
  ]);
  assert.equal(v.assets, 23, 'the total counts each project once');
  assert.equal(g(v, 'AU').assets, 10);
  assert.equal(g(v, 'UK').assets, 4);
  assert.equal(g(v, 'Multiple').assets, 9);
  assert.equal(g(v, 'Multiple').projects, 2);
  assert.equal(g(v, 'US').assets, 0, 'a multi-region project is not also under US');
  const sum = v.groups.reduce((a, x) => a + x.assets, 0);
  assert.equal(sum, v.assets, 'the regions add up to the total');
  assert.equal(v.groups.find((x) => x.group === 'Multiple').label, 'Multiple regions');
  assert.equal(v.top.group, 'AU', 'Multiple regions is never the headline region');
});

test('multiRegion lists the projects behind the Multiple regions tile with the regions they cover, biggest first', () => {
  const s = A.summarise([
    row({ gid: 'a', name: 'Two regions', assets: 6, regMicro: ['US', 'UK'], completedAt: '2026-10-07T03:00:00Z', owner: 'Pat' }),
    row({ gid: 'b', name: 'Bigger', assets: 20, regMicro: ['AU', 'Global'], completedAt: '2026-08-09T03:00:00Z' }),
    row({ gid: 'c', name: 'Single', assets: 50, regMicro: ['NZ'] }),
    row({ gid: 'd', name: 'AU and NZ', assets: 5, regMicro: ['AU', 'NZ'] }),
  ]);
  const all = A.multiRegion(s, 'overall');
  assert.deepEqual(all.map((r) => [r.name, r.assets, r.combo]), [['Bigger', 20, 'AU + Global-tagged'], ['AU and NZ', 5, 'AU + NZ'], ['Two regions', 6, 'US + UK']].sort((a, b) => b[1] - a[1]));
  assert.equal(all[2].owner, 'Pat');
  assert.deepEqual(A.multiRegion(s, 'FY27 Q3').map((r) => r.name), ['Two regions']);
  assert.deepEqual(A.multiRegion(s, 'nope'), []);
});

test('the real FY27 Q3 so far: a 120-asset UK project and a 2-asset AU one', () => {
  const v = view([
    row({ completedAt: '2026-10-28T03:00:00Z', assets: 120, regMicro: ['UK'] }),
    row({ completedAt: '2026-10-07T03:00:00Z', assets: 2, regMicro: ['AU'] }),
    row({ completedAt: '2026-10-08T03:00:00Z', assets: null, regMicro: ['Global'] }),
  ], 'FY27 Q3');
  assert.equal(v.assets, 122);
  assert.equal(v.projects, 3);
  assert.equal(v.noCount, 1);
  assert.deepEqual(v.top, { group: 'UK', label: 'UK', share: 98.4 });
  assert.equal(g(v, 'AU').share, 1.6);
  assert.equal(g(v, 'Global').projects, 1, 'a Global-tagged project with no count still shows as a project');
  assert.equal(g(v, 'Global').assets, 0);
});

test('groups come out in display order, only those with something in them; an empty view has no top', () => {
  const v = view([row({ assets: 1, regMicro: ['SG'] }), row({ assets: 2, regMicro: ['US'] })]);
  assert.deepEqual(v.groups.map((x) => x.group), ['US', 'IM']);
  const empty = view([]);
  assert.equal(empty.assets, 0);
  assert.equal(empty.projects, 0);
  assert.equal(empty.top, null);
  assert.deepEqual(empty.groups, []);
});

test('the same project twice is counted once', () => {
  const v = view([row({ gid: '1', assets: 5 }), row({ gid: '1', assets: 5 })]);
  assert.equal(v.assets, 5);
  assert.equal(v.projects, 1);
});

test('the biggest deliveries list the projects that make up the quarter, largest first', () => {
  const s = A.summarise([
    row({ gid: 'a', name: 'Small', assets: 2, regMicro: ['AU'], completedAt: '2026-10-07T03:00:00Z' }),
    row({ gid: 'b', name: 'Huge', assets: 120, regMicro: ['UK'], completedAt: '2026-10-28T03:00:00Z' }),
    row({ gid: 'c', name: 'No count', assets: null, completedAt: '2026-10-09T03:00:00Z' }),
    row({ gid: 'd', name: 'Q2 one', assets: 50, completedAt: '2026-08-09T03:00:00Z' }),
  ]);
  assert.deepEqual(A.biggest(s, 'FY27 Q3', 5).map((r) => [r.name, r.assets]), [['Huge', 120], ['Small', 2]]);
  assert.deepEqual(A.biggest(s, 'overall', 2).map((r) => r.name), ['Huge', 'Q2 one']);
  assert.deepEqual(A.biggest(s, 'nope'), []);
});

test('the build keeps a project completed on a UTC day just outside a quarter, and the page decides by the Auckland day', () => {
  const { rowFromItem } = require('../src/assetsProjects');
  const item = (completedAt) => ({ gid: '1', name: 'XCF-1 | Thing', completed: true, completed_at: completedAt, owner: { name: 'Pat' },
    current_status_update: { status_type: 'complete' }, custom_fields: [
    { gid: '1211986892220398', enum_value: { name: 'Complete' } }, { gid: '1217575429570978', enum_value: { name: 'Micro (BAU)' } },
    { gid: '1221273579090923', number_value: 4 }, { gid: '1213486033990545', multi_enum_values: [{ name: 'UK' }] }] });
  const r = rowFromItem(item('2026-06-30T12:30:00.000Z'));          // 1 Jul 00:30 in Auckland: a Q2 delivery
  assert.equal(r.name, 'XCF-1 | Thing');
  assert.deepEqual([r.type, r.assets, r.regMicro, r.regRoadmap, r.status, r.update, r.owner], ['Micro (BAU)', 4, ['UK'], [], 'Complete', 'complete', 'Pat']);
  assert.equal(A.summarise([r]).views['FY27 Q2'].assets, 4);
  assert.equal(rowFromItem(item('2026-06-29T23:59:00.000Z')), null, 'two days before is out');
  assert.equal(rowFromItem(item('2027-01-01T00:00:00.000Z')), null);
  const noType = item('2026-08-01T00:00:00.000Z'); noType.custom_fields = noType.custom_fields.filter((f) => f.gid !== '1217575429570978');
  assert.equal(rowFromItem(noType), null, 'no Project type: not counted');
  const open = item('2026-08-01T00:00:00.000Z'); open.completed = false;
  assert.equal(rowFromItem(open), null, 'only a completed (closed) project counts, whatever its Status (XCF) says');
  const flagOnly = item('2026-08-01T00:00:00.000Z'); flagOnly.custom_fields[0].enum_value.name = 'In Progress';
  assert.notEqual(rowFromItem(flagOnly), null, 'closed counts even when Status (XCF) was left on In Progress');
  const noCount = item('2026-08-01T00:00:00.000Z'); noCount.custom_fields = noCount.custom_fields.filter((f) => f.gid !== '1221273579090923');
  assert.equal(rowFromItem(noCount).assets, null, 'a missing count stays empty, never 0');
  const bare = { gid: '2', name: 'X', completed: true, completed_at: '2026-08-01T00:00:00.000Z', custom_fields: item('x').custom_fields };
  assert.deepEqual([rowFromItem(bare).update, rowFromItem(bare).owner], ['', ''], 'no status update or owner is empty');
});

test('a cancelled project (Status Cancelled, or a Dropped status update) is left out of everything and counted aside', () => {
  const s = A.summarise([
    row({ gid: 'a', assets: 5 }),
    row({ gid: 'b', assets: 7, status: 'Cancelled' }),
    row({ gid: 'c', assets: 9, status: 'Complete', update: 'dropped' }),
    row({ gid: 'd', assets: null, status: ' cancelled ' }),
  ]);
  assert.equal(s.views.overall.assets, 5);
  assert.equal(s.views.overall.projects, 1);
  assert.equal(s.meta.cancelled, 3);
  assert.equal(A.isCancelled({ status: 'In Progress', update: 'on_track' }), false);
  assert.equal(A.isCancelled({}), false);
});

test('adjustments: exclude drops a project, ignore_missing stops it being chased, set_count replaces its count', () => {
  const rows = [
    row({ gid: 'a', name: 'XCFP-386 | Multi-Product Strategy', assets: null, type: 'Roadmap' }),
    row({ gid: 'b', name: 'XCF-9725 | Miro brand centre', assets: null }),
    row({ gid: 'c', name: 'XCFP-887 | Rebrand', assets: null }),
    row({ gid: 'd', name: 'XCF-50 | Not the one', assets: null }),
    row({ gid: 'e', name: 'XCFP-390 | Has a count but is old', assets: 6 }),
    row({ gid: 'f', name: 'XCFP-804 | 2026 | UK Next Gen Payroll: Mid-tier beta', assets: null, type: 'Roadmap' }),
  ];
  const adj = [
    { match: 'XCFP-386', action: 'ignore_missing', reason: 'old' },
    { match: 'XCF-9725', action: 'exclude', reason: 'no assets were made' },
    { match: 'XCFP-887', action: 'set_count', asset_count: '10', reason: 'delivery sheet' },
    { match: 'XCF-5', action: 'exclude', reason: 'must not match XCF-50' },
    { match: 'XCFP-390', action: 'ignore_missing', reason: 'old, but its count still counts' },
    { match: 'mid-tier BETA', action: 'ignore_missing', reason: 'matched by words' },
    { match: 'XCF-1', action: 'delete_everything', reason: 'not an action: ignored' },
  ];
  const s = A.summarise(rows, adj);
  const v = s.views.overall;
  assert.equal(v.projects, 5, 'XCF-9725 is gone');
  assert.equal(s.meta.excluded, 1);
  assert.equal(v.assets, 16, '10 from set_count and 6 kept on the ignored one');
  assert.equal(v.withCount, 2);
  assert.equal(v.ignored, 2, 'XCFP-386 and the payroll beta are not chased');
  assert.deepEqual(A.withoutCount(s, 'overall').map((r) => r.name), ['XCF-50 | Not the one']);
  assert.equal(v.noCount, 1, 'the card and the list agree');
  assert.equal(A.summarise(rows).views.overall.noCount, 5, 'with no adjustments nothing is left out or ignored');
  assert.equal(A.summarise(rows).views.overall.projects, 6);
});

test('adjustments read from the sheet (strings) and from the config file (numbers) are the same', () => {
  const clean = A.cleanAdjustments([{ match: ' XCFP-887 ', action: 'Set count', asset_count: '1,0', reason: ' r ' }, { match: 'x', action: 'bogus' }, { match: '', action: 'exclude' }, null]);
  assert.deepEqual(clean, [{ match: 'XCFP-887', action: 'set_count', assets: 10, reason: 'r' }], 'text from the sheet is tidied; unknown actions and blank matches are dropped');
  assert.equal(A.cleanAdjustments([{ match: 'a', action: 'set_count', asset_count: 10 }])[0].assets, 10);
  assert.equal(A.cleanAdjustments([{ match: 'a', action: 'exclude', asset_count: '' }])[0].assets, null);
});

test('withoutCount lists the completed projects that have no asset count, newest first, with their quarter and owner', () => {
  const s = A.summarise([
    row({ gid: 'a', name: 'Counted', assets: 5, completedAt: '2026-10-07T03:00:00Z' }),
    row({ gid: 'b', name: 'No count Q3', assets: null, regMicro: ['US', 'SG'], completedAt: '2026-10-09T03:00:00Z', owner: 'Quincey' }),
    row({ gid: 'c', name: 'Zero is a count, not a gap', assets: 0, completedAt: '2026-08-09T03:00:00Z' }),
    row({ gid: 'd', name: 'No count Q2', assets: undefined, completedAt: '2026-07-20T03:00:00Z' }),
    row({ gid: 'e', name: 'Untyped', type: '', assets: null, completedAt: '2026-10-09T03:00:00Z' }),
  ]);
  const all = A.withoutCount(s, 'overall');
  assert.deepEqual(all.map((r) => [r.name, r.quarter]), [['No count Q3', 'FY27 Q3'], ['No count Q2', 'FY27 Q2']]);
  assert.deepEqual(all[0].groups, ['US', 'IM']);
  assert.equal(all[0].owner, 'Quincey');
  assert.deepEqual(A.withoutCount(s, 'FY27 Q3').map((r) => r.name), ['No count Q3']);
  assert.equal(all.length, s.views.overall.noCount, 'the list is exactly the number the card reports');
  assert.deepEqual(A.withoutCount(s, 'nope'), []);
});

test('withoutRegion lists the completed projects with no region tag, with the field to fill in, and the view counts them', () => {
  const s = A.summarise([
    row({ gid: 'a', name: 'Has region', regMicro: ['UK'], completedAt: '2026-10-07T03:00:00Z' }),
    row({ gid: 'b', name: 'Micro none', regMicro: [], assets: 3, completedAt: '2026-10-09T03:00:00Z', owner: 'Quincey' }),
    row({ gid: 'c', name: 'Blank tag', regMicro: [' '], assets: null, completedAt: '2026-08-09T03:00:00Z' }),
    row({ gid: 'd', name: 'Roadmap none', type: 'Roadmap', regMicro: [], regRoadmap: [], assets: 5, completedAt: '2026-07-20T03:00:00Z' }),
    row({ gid: 'e', name: 'Roadmap with its own region', type: 'Roadmap', regMicro: [], regRoadmap: ['AU'], completedAt: '2026-10-09T03:00:00Z' }),
  ]);
  const all = A.withoutRegion(s, 'overall');
  assert.deepEqual(all.map((r) => [r.name, r.quarter, r.assets, r.field]), [
    ['Micro none', 'FY27 Q3', 3, 'Regions (XCF)'], ['Blank tag', 'FY27 Q2', 0, 'Regions (XCF)'], ['Roadmap none', 'FY27 Q2', 5, 'Applicable Regions']]);
  assert.equal(all[0].owner, 'Quincey');
  assert.equal(s.views.overall.noRegion, 3, 'the card and the list agree');
  assert.equal(s.views['FY27 Q3'].noRegion, 1);
  assert.deepEqual(A.withoutRegion(s, 'FY27 Q3').map((r) => r.name), ['Micro none']);
  assert.deepEqual(A.withoutRegion(s, 'nope'), []);
});

// ---- places, combination buttons and project lists (Assets delivered: Project regions / Asset counts) ----
const sprintAdj = [{ match: 'Sprint |', action: 'ignore_region', reason: 'sprints have no region' }];
const mixed = () => [
  row({ gid: 'us1', name: 'US one', assets: 4, regMicro: ['US'] }),
  row({ gid: 'us2', name: 'US two', assets: 0, regMicro: ['US'] }),
  row({ gid: 'an1', name: 'ANZ one', assets: 3, regMicro: ['AU', 'NZ'] }),
  row({ gid: 'an2', name: 'ANZ two', assets: 5, regMicro: ['ANZ'] }),                        // a tag called ANZ is AU + NZ
  row({ gid: 'an3', name: 'ANZ three', assets: 1, regMicro: ['NZ', 'AU'], completedAt: '2026-10-07T03:00:00Z' }),
  row({ gid: 'ul1', name: 'US UK AU', assets: 6, regMicro: ['US', 'UK', 'AU'] }),
  row({ gid: 'ug1', name: 'US Global', assets: 9, regMicro: ['US', 'Global'] }),
  row({ gid: 'sp1', name: 'XCF-1 Sprint | 1st - 5th', assets: 7, regMicro: [] }),
  row({ gid: 'sp2', name: 'XCF-2 Sprint | 8th - 12th', assets: null, regMicro: [] }),
  row({ gid: 'nr1', name: 'No region yet', assets: 2, regMicro: [] }),
];

test('placeSummary: every project is in one place, so the places add up to the total in assets and in projects', () => {
  const s = A.summarise(mixed(), sprintAdj);
  ['overall', 'FY27 Q2', 'FY27 Q3'].forEach((k) => {
    const p = A.placeSummary(s, k), v = s.views[k];
    assert.equal(p.reduce((a, x) => a + x.assets, 0), v.assets, k + ': assets add up');
    assert.equal(p.reduce((a, x) => a + x.projects, 0), v.projects, k + ': projects add up');
  });
  const p = A.placeSummary(s, 'overall');
  const at = (n) => p.find((x) => x.group === n) || { assets: 0, projects: 0 };
  assert.equal(p.some((x) => x.group === 'Sprints'), false, 'sprints are left out, not shown as a place');
  assert.equal(at('No region').projects, 1, 'only the project still expected to have a region sits under No region');
  assert.equal(at('Multiple').projects, 5);
  assert.equal(at('US').projects, 2, 'a project with a count of 0 is still a project');
  assert.deepEqual(p.map((x) => x.group), ['US', 'Multiple', 'No region'], 'only places with something in them, in the usual order');
  assert.equal(Math.round(p.reduce((a, x) => a + x.share, 0)), 100);
});

test('sprints are left out of the totals and counted aside', () => {
  const s = A.summarise(mixed(), sprintAdj);
  const v = s.views.overall;
  assert.equal(v.assets, 30, 'the total no longer counts the sprints (37 with their 7 assets)');
  assert.equal(v.projects, 8);
  assert.deepEqual([s.meta.sprints, s.meta.sprintAssets], [2, 7]);
});

test('comboSummary: a combination shared by COMBO_MIN projects or more gets a button; the rest are Other combinations; the buttons do not change with the period', () => {
  const s = A.summarise(mixed(), sprintAdj);
  const all = A.comboSummary(s, 'overall');
  assert.equal(A.COMBO_MIN, 2);
  assert.deepEqual(all.often.map((c) => [c.label, c.projects, c.assets]), [['AU + NZ', 3, 9]]);
  assert.deepEqual(all.other.combos.map((c) => c.label).sort(), ['US + Global', 'US + UK + AU']);
  assert.equal(all.other.projects, 2);
  assert.equal(all.other.assets, 15);
  const q3 = A.comboSummary(s, 'FY27 Q3');
  assert.deepEqual(q3.often.map((c) => c.key), ['AU+NZ'], 'the same buttons in every period');
  assert.deepEqual(q3.often.map((c) => c.projects), [1], 'with that period\'s count');
  assert.equal(A.comboSummary(s, 'FY27 Q2').often[0].projects, 2);
  assert.deepEqual(A.comboSummary(s, 'nope').often.map((c) => c.projects), [0]);
  const sum = all.often.concat([all.other]).reduce((a, c) => a + c.projects, 0);
  assert.equal(sum, A.placeSummary(s, 'overall').find((x) => x.group === 'Multiple').projects, 'the buttons and Other combinations add up to Multiple regions');
});

test('projectsIn lists every completed project behind a tile, biggest first, with its Asana gid, regions covered and quarter', () => {
  const s = A.summarise(mixed(), sprintAdj);
  assert.deepEqual(A.projectsIn(s, 'overall', 'US').map((r) => [r.name, r.assets]), [['US one', 4], ['US two', 0]]);
  const anz = A.projectsIn(s, 'overall', 'Multiple', 'AU+NZ');
  assert.deepEqual(anz.map((r) => r.name), ['ANZ two', 'ANZ one', 'ANZ three']);
  assert.deepEqual(anz.map((r) => r.combo), ['AU + NZ', 'AU + NZ', 'AU + NZ']);
  assert.equal(anz[0].gid, 'an2');
  assert.equal(anz[2].quarter, 'FY27 Q3');
  assert.equal(anz[0].quarter, 'FY27 Q2');
  assert.deepEqual(A.projectsIn(s, 'overall', 'Multiple', 'other').map((r) => r.name), ['US Global', 'US UK AU']);
  assert.equal(A.projectsIn(s, 'overall', 'Multiple').length, 5);
  assert.deepEqual(A.projectsIn(s, 'FY27 Q3', 'Multiple', 'AU+NZ').map((r) => r.name), ['ANZ three']);
  assert.deepEqual(A.projectsIn(s, 'overall', 'Sprints'), [], 'sprints are not a place');
  assert.deepEqual(A.projectsIn(s, 'nope', 'US'), []);
  assert.deepEqual(A.projectsIn(s, 'overall', 'Global'), []);
});

test('tagsOf gives the region tags as typed in Asana, trimmed and without repeats', () => {
  assert.deepEqual(A.tagsOf(row({ regMicro: ['Global (All Markets) ', 'Global (All Markets) ', ' '] })), ['Global (All Markets)']);
  assert.deepEqual(A.tagsOf(row({ type: 'Roadmap', regRoadmap: ['RoAsia (ID, PH, HK)'], regMicro: ['US'] })), ['RoAsia (ID, PH, HK)']);
});
