'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SheetAdapter = require('../src/sheetAdapter');
const { toValues } = require('./helpers/sheetFixture');

const TODAY = '2026-10-29'; // a Thursday: the week is Thu 29 Oct to Wed 4 Nov, the month to Sat 28 Nov (22 working days)

// Build a sheet reply from simple { Tab: [headers, ...rows] } input, in declared order.
function reply(tabs) {
  return {
    ranges: SheetAdapter.TABS.map((name) => {
      const t = tabs[name] || [[]];
      return { range: `${name}!A1:Z${t.length}`, values: toValues(t[0], t.slice(1)) };
    }),
  };
}
const datasets = (tabs) => SheetAdapter.buildDatasets(SheetAdapter.parseSheetResponse(reply(tabs)), TODAY);

const PEOPLE = ['name', 'pod', 'on_capacity_tab', 'is_pm', 'hidden_from_missing_tab', 'hidden_from_ooo_tab', 'asana_user_gid', 'note'];
const TASKS = ['assignee', 'pod', 'task', 'project', 'start_date', 'due_date', 'est_hours', 'overdue'];
const OOO = ['name', 'pod', 'start_date', 'end_date', 'source', 'no_leave_booked'];

test('reading the reply: ragged rows, quoted tab names and empty rows', () => {
  const tabs = SheetAdapter.parseSheetResponse({
    ranges: [
      { range: "'People'!A1:H3", values: [['name', 'pod', 'on_capacity_tab'], ['Ada', 'Design'], ['', '', ''], ['Bo', 'Campaign', 'Y']] },
      { range: 'Tasks', values: [['assignee', 'task']] },
    ],
  }, ['People', 'Tasks']);
  assert.deepEqual(tabs.People, [{ name: 'Ada', pod: 'Design', on_capacity_tab: '' }, { name: 'Bo', pod: 'Campaign', on_capacity_tab: 'Y' }]);
  assert.deepEqual(tabs.Tasks, []);
  assert.equal(SheetAdapter.tabNameOf("'Q4 Data'!A:C"), 'Q4 Data');
  assert.equal(SheetAdapter.tabNameOf("'Owner''s tab'!A1"), "Owner's tab");
  assert.equal(SheetAdapter.tabNameOf('Tasks!A1:H5'), 'Tasks');
  assert.equal(SheetAdapter.tabNameOf('Tasks'), 'Tasks');
});

test('no more than twenty tabs, the most the platform allows; the four Regional tabs are gone and Assets and its adjustments are in', () => {
  assert.ok(SheetAdapter.TABS.length <= 20, 'the platform allows at most 20');
  assert.equal(new Set(SheetAdapter.TABS).size, SheetAdapter.TABS.length);
  assert.ok(SheetAdapter.TABS.includes('Assets'));
  assert.ok(SheetAdapter.TABS.includes('Assets_Adjustments'));
  ['Regional', 'Regional_Panels', 'Regional_Unrecognised', 'Regional_Meta'].forEach((t) => assert.ok(!SheetAdapter.TABS.includes(t), t + ' is not read any more'));
});

test('hours are worked out from the dates and estimate, for today, the next 5 working days and the month', () => {
  const d = datasets({
    People: [PEOPLE, ['Ada', 'Design', 'Y', 'N', 'N', 'N', '', '']],
    Tasks: [TASKS,
      ['Ada', 'Design', 'Even spread', 'XCF-1', '2026-10-26', '2026-10-30', 10, false], // 5 working days, 2h a day
      ['Ada', 'Design', 'All on the due date', 'XCF-2', '', '2026-11-03', 6, false],
      ['Ada', 'Design', 'Late', 'XCF-3', '', '2026-10-01', 4, true]],
    Missing_Tasks: [['task', 'task_gid', 'project', 'assignee', 'created_by', 'pod', 'missing_reason'], ['No estimate', '1', 'XCF-4', 'Ada', 'Bo', 'Design', 'No estimate']],
  });
  const ada = d.MEMBERS[0];
  assert.equal(ada.today, 2);
  assert.equal(ada.week, 10); // 2 days of the first task (4h) + all 6h of the second, which falls inside the week
  assert.equal(ada.month, 10);
  assert.equal(ada.qualifying, 2);
  assert.equal(ada.overdue, 1);
  assert.equal(ada.missing, 1);
  assert.deepEqual(ada.tasks[2], { name: 'Late', due: '2026-10-01', est: 4, proj: 'XCF-3', th: 0, wh: 0, overdue: true });
  assert.deepEqual(d.windows, { today: TODAY, weekFrom: TODAY, weekTo: '2026-11-04', weekWorkdays: 5, monthFrom: TODAY, monthTo: '2026-11-28', monthWorkdays: 22 });
});

test('someone on leave today shows no hours; leave typed in OOO_Manual counts and replaces the same person\'s Asana leave', () => {
  const d = datasets({
    People: [PEOPLE, ['Ada', 'Design', 'Y', 'N', 'N', 'N', '', ''], ['Bo', 'Campaign', 'Y', 'N', 'N', 'N', '', ''], ['Cy', 'Design', 'Y', 'N', 'N', 'N', '', '']],
    Tasks: [TASKS, ['Ada', 'Design', 'T', 'P', '', '2026-10-29', 5, false], ['Bo', 'Campaign', 'T', 'P', '', '2026-10-29', 5, false], ['Cy', 'Design', 'T', 'P', '', '2026-10-29', 5, false]],
    OOO: [OOO,
      ['Ada', 'Design', '2026-10-28', '2026-10-30', 'asana', false],
      ['Bo', 'Campaign', '2026-12-01', '2026-12-05', 'asana', false],   // replaced by the manual entry below
      ['Bo', 'Campaign', '', '', '', true],
      ['Cy', 'Design', '', '', '', true]],
    OOO_Manual: [['name', 'start_date', 'end_date', 'note'], ['Bo', '2026-10-20', '2026-11-20', 'long leave']],
  });
  const by = Object.fromEntries(d.MEMBERS.map((m) => [m.name, m]));
  assert.equal(by.Ada.ooo, true);
  assert.equal(by.Ada.today, 0);
  assert.equal(by.Bo.ooo, true, 'manual leave covers today');
  assert.equal(by.Cy.ooo, false);
  assert.equal(by.Cy.today, 5);
  const bo = d.OOO_DATA.filter((o) => o.name === 'Bo');
  assert.deepEqual(bo, [{ name: 'Bo', pod: 'Campaign', start: '2026-10-20', end: '2026-11-20', source: 'manual' }]);
  assert.deepEqual(d.OOO_DATA.find((o) => o.name === 'Cy'), { name: 'Cy', pod: 'Design', stub: true });
});

test('a manual leave name that is the start of a full name finds the person', () => {
  const d = datasets({
    People: [PEOPLE, ['Aniqah Mitha', 'Performance', 'Y', 'N', 'N', 'N', '', '']],
    OOO_Manual: [['name', 'start_date', 'end_date', 'note'], ['Aniqah', '2026-07-01', '2027-07-31', '']],
    OOO: [OOO, ['Aniqah Mitha', 'Performance', '', '', '', true]],
  });
  assert.deepEqual(d.OOO_DATA, [{ name: 'Aniqah Mitha', pod: 'Performance', start: '2026-07-01', end: '2027-07-31', source: 'manual' }]);
});

test('a manual name that is the start of a full name also hides that person\'s leave-project and Asana rows (Aniqah showed twice)', () => {
  // What the real Glean_OOO holds for her: a leave-project row under her full name, with different dates from the manual entry.
  const d = datasets({
    People: [PEOPLE, ['Aniqah Mitha', 'Performance', 'Y', 'N', 'N', 'N', '', ''], ['Ciaran Carroll', 'Design Studio', 'Y', 'N', 'N', 'N', '', '']],
    OOO_Manual: [['name', 'start_date', 'end_date', 'note'], ['Aniqah', '2026-07-01', '2027-07-31', 'Name is matched as a prefix of the Asana name.']],
    OOO: [OOO,
      ['Aniqah Mitha', 'Performance', '2026-07-13', '2027-07-01', 'project', false],
      ['Aniqah Mitha', 'Performance', '2026-07-13', '2027-07-01', 'asana', false],
      ['Ciaran Carroll', 'Design Studio', '2026-11-16', '2027-05-16', 'project', false]],
  });
  assert.deepEqual(d.OOO_DATA.filter((o) => o.name === 'Aniqah Mitha'),
    [{ name: 'Aniqah Mitha', pod: 'Performance', start: '2026-07-01', end: '2027-07-31', source: 'manual' }]);
  // someone with no manual entry keeps their leave-project row
  assert.deepEqual(d.OOO_DATA.filter((o) => o.name === 'Ciaran Carroll'),
    [{ name: 'Ciaran Carroll', pod: 'Design Studio', start: '2026-11-16', end: '2027-05-16', source: 'project' }]);
});

test('People controls who is on the capacity tab; a joiner with tasks still shows, as Unknown', () => {
  const d = datasets({
    People: [PEOPLE, ['Ada', 'Design', 'Y', 'N', 'N', 'N', '', ''], ['Gone', 'Design', 'N', 'N', 'N', 'N', '', '']],
    Tasks: [TASKS, ['Ada', 'Design', 'T', 'P', '', '2026-10-29', 1, false], ['New Joiner', 'Unknown', 'T', 'P', '', '2026-10-29', 3, false]],
  });
  assert.deepEqual(d.MEMBERS.map((m) => [m.name, m.pod]), [['Ada', 'Design'], ['New Joiner', 'Unknown']]);
});

test('a PM card shows the same hours as the capacity tab; the time bookings stay on the projects', () => {
  const d = datasets({
    People: [PEOPLE, ['Pat', 'Campaign Ops', 'Y', 'Y', 'N', 'N', '999', '']],
    Tasks: [TASKS, ['Pat', 'Campaign Ops', 'Real work', 'P', '', '2026-10-29', 3, false]],
    PM_Projects: [['pm_name', 'pm_gid', 'project_gid', 'project', 'url', 'start_date', 'due_date', 'completed_tasks', 'total_tasks', 'pct_complete', 'project_type'],
      ['Pat', '999', '10', 'XCFP-1 | Launch', 'https://app.asana.com/p/10', '', '2026-12-04', 3, 12, 25, 'Roadmap']],
    PM_Tasks: [['pm_name', 'project_gid', 'task', 'start_date', 'due_date', 'est_hours'], ['Pat', '10', '1. Project Management', '2026-10-26', '2026-10-30', 10]],
  });
  const pat = d.PM_DATA[0];
  const member = d.MEMBERS.find((m) => m.name === 'Pat');
  assert.equal(pat.gid, '999');
  assert.equal(pat.projects[0].pmTasks[0].th, 2, 'the time booking on the project is unchanged');
  assert.equal(pat.projects[0].pmTasks[0].wh, 4);
  assert.deepEqual(pat.tasks, [{ th: 2, wh: 4, mh: 4 }]);
  assert.deepEqual([member.today, member.week, member.month], [3, 3, 3]);
  assert.deepEqual([pat.today, pat.week, pat.month], [member.today, member.week, member.month], 'the card and the capacity tab are the same numbers');
  assert.equal(pat.projects[0].start, null);
});

test('requests: comments and the hand-written note are joined on the request id, and the summary is rendered', () => {
  const d = datasets({
    People: [PEOPLE],
    Requests: [['gid', 'code', 'name', 'url', 'pod', 'requester', 'assignee', 'request_status', 'quarter', 'project_type', 'regions', 'matched', 'project_name', 'project_url', 'project_status', 'submitted_at', 'on_track_at', 'started_by', 'is_real_start', 'duration_hours', 'comment_count'],
      ['1219962096154488', 'XCF-1', 'XCF-1 | A', 'u', 'Design', 'R', 'A', 'New Request', 'FY27 Q3', 'Micro (BAU)', 'MY; RoAsia (ID, PH, HK)', true, 'XCF-1 | A', 'pu', 'In Progress', '2026-10-27T23:07:48.435Z', '', 'On Track', true, 7.7, 1]],
    Request_Comments: [['request_gid', 'code', 'author', 'posted_at', 'text'], ['1219962096154488', 'XCF-1', 'Kim', '2026-10-28T00:00:00.000Z', 'Looks good\nthanks']],
    Notes: [['kind', 'key', 'label', 'summary_markdown', 'cause', 'cause_date'], ['request', '1219962096154488', 'XCF-1', '**Waited** on feedback.', 'Awaiting feedback', '2026-10-28']],
  });
  const r = d.REQUESTS_DATA[0];
  assert.equal(r.gid, '1219962096154488', 'ids stay whole');
  assert.deepEqual(r.regions, ['MY', 'RoAsia (ID, PH, HK)']);
  assert.equal(r.durationHours, 7.7);
  assert.equal(r.matched, true);
  assert.deepEqual(r.comments, [{ author: 'Kim', at: '2026-10-28T00:00:00.000Z', text: 'Looks good\nthanks' }]);
  assert.equal(r.cause, 'Awaiting feedback');
  assert.equal(r.causedAt, '2026-10-28');
  assert.equal(r.summaryHtml, '<p class="exec-p"><strong>Waited</strong> on feedback.</p>');
});

test('PM updates: weeks newest first, with the executive summary rendered when one exists', () => {
  const d = datasets({
    People: [PEOPLE],
    PM_Updates: [['week_start', 'week_label', 'pm_name', 'posted_at', 'text'], ['2026-10-19', '23 Oct', 'Pat', '2026-10-23T03:00:00.000Z', 'hello'], ['2026-10-12', '16 Oct', 'Pat', '2026-10-16T03:00:00.000Z', 'earlier']],
    Notes: [['kind', 'key', 'label', 'summary_markdown', 'cause', 'cause_date'], ['week', '2026-10-12', '16 Oct', '## Week summary', '', ''], ['week', '2026-10-19', '23 Oct', '', '', '']],
  });
  assert.deepEqual(d.PM_UPDATES_DATA.map((w) => w.weekStart), ['2026-10-19', '2026-10-12']);
  assert.equal(d.PM_UPDATES_DATA[0].executiveSummaryHtml, null);
  assert.equal(d.PM_UPDATES_DATA[1].executiveSummaryHtml, '<h2 class="exec-h2">Week summary</h2>');
  assert.equal(d.PM_UPDATES_DATA[1].messages[0].text, 'earlier');
});

test('assets: the completed-projects tab becomes rows the page can count; empty cells are null, lists split', () => {
  const d = datasets({
    People: [PEOPLE],
    Assets: [['gid', 'name', 'project_type', 'completed_at', 'asset_count', 'regions_micro', 'regions_roadmap', 'status_xcf', 'status_update', 'owner'],
      ['1', 'XCF-1 | Asset resizing for third parties', 'Micro (BAU)', '2026-10-28T03:00:00.000Z', '120', 'UK', '', 'Complete', 'complete', 'Pat'],
      ['2', 'XCFP-2 | Roadmap thing', 'Roadmap', '2026-11-06T03:00:00.000Z', '', '', 'NZ; UK', 'Cancelled', 'dropped', ''],
      ['', 'a row with no gid is dropped', 'Roadmap', '2026-11-06T03:00:00.000Z', '5', '', '', '', '', '']],
  });
  assert.deepEqual(d.ASSETS_DATA, [
    { gid: '1', name: 'XCF-1 | Asset resizing for third parties', type: 'Micro (BAU)', completedAt: '2026-10-28T03:00:00.000Z', assets: 120, regMicro: ['UK'], regRoadmap: [], status: 'Complete', update: 'complete', owner: 'Pat' },
    { gid: '2', name: 'XCFP-2 | Roadmap thing', type: 'Roadmap', completedAt: '2026-11-06T03:00:00.000Z', assets: null, regMicro: [], regRoadmap: ['NZ', 'UK'], status: 'Cancelled', update: 'dropped', owner: '' },
  ]);
  assert.deepEqual(datasets({ People: [PEOPLE] }).ASSETS_DATA, [], 'no Assets tab: an empty list, not an error');
});

test('assets: the adjustments tab becomes lines the maths can apply; a line with no match is dropped', () => {
  const d = datasets({
    People: [PEOPLE],
    Assets_Adjustments: [['match', 'action', 'asset_count', 'reason'],
      ['XCFP-386', 'ignore_missing', '', 'Finished before asset counts began'],
      ['XCFP-887', 'set_count', '10', 'Delivery sheet'],
      ['', 'exclude', '', 'no match: dropped']],
  });
  assert.deepEqual(d.ASSETS_ADJUSTMENTS, [
    { match: 'XCFP-386', action: 'ignore_missing', asset_count: null, reason: 'Finished before asset counts began' },
    { match: 'XCFP-887', action: 'set_count', asset_count: '10', reason: 'Delivery sheet' },
  ]);
  const AM = require('../src/assetsMath');
  const s = AM.summarise([{ gid: '9', name: 'XCFP-887 | x', type: 'Roadmap', completedAt: '2026-11-06T03:00:00.000Z', assets: null, regMicro: [], regRoadmap: [] }], d.ASSETS_ADJUSTMENTS);
  assert.equal(s.views.overall.assets, 10, 'the sheet text "10" is read as the number 10');
  assert.deepEqual(datasets({ People: [PEOPLE] }).ASSETS_ADJUSTMENTS, [], 'no tab: no adjustments');
});

test('the sync log says how fresh the sheet is', () => {
  const d = datasets({
    People: [PEOPLE],
    Sync_Log: [['key', 'value'], ['status', 'partial'], ['synced_at', '2026-10-29T00:00:00.000Z'], ['generated_at', '29 Oct 2026, 08:32 am NZT'], ['skipped', 'Requests, Request_Comments']],
  });
  assert.equal(d.GENERATED_AT, '29 Oct 2026, 08:32 am NZT');
  assert.deepEqual(d.sync, { status: 'partial', syncedAt: '2026-10-29T00:00:00.000Z', generatedAt: '29 Oct 2026, 08:32 am NZT', skipped: 'Requests, Request_Comments' });
});

test('the page reads the Glean_ copies of the agent tabs and still calls them by their page names', () => {
  assert.ok(SheetAdapter.RANGES.length <= 20);                        // the platform allows at most 20
  assert.equal(new Set(SheetAdapter.RANGES).size, SheetAdapter.RANGES.length);
  assert.equal(SheetAdapter.RANGES[SheetAdapter.TABS.indexOf('Tasks')], 'Glean_Tasks');
  assert.equal(SheetAdapter.RANGES[SheetAdapter.TABS.indexOf('Assets')], 'Glean_Assets_Raw');
  ['People', 'OOO_Manual', 'Notes', 'Assets_Adjustments', 'Sync_Log'].forEach((t) => assert.equal(SheetAdapter.RANGES[SheetAdapter.TABS.indexOf(t)], t));
  const tabs = SheetAdapter.parseSheetResponse({
    ranges: SheetAdapter.RANGES.map((name, i) => ({ range: `'${name}'!A1:B2`, values: [['k'], [name]] })),
  });
  assert.deepEqual(Object.keys(tabs).sort(), SheetAdapter.TABS.slice().sort());
  assert.equal(tabs.Tasks[0].k, 'Glean_Tasks');
  assert.equal(tabs.People[0].k, 'People');
});

test('agent stamps in the sync log: the oldest one is shown, and a missing or old one is named', () => {
  const NOW = Date.parse('2026-11-23T01:00:00Z');
  const stamps = (over) => [['key', 'value'], ['tasks_at', '2026-11-22T20:05:00Z'], ['pm_at', '2026-11-22T20:20:00Z'], ['roadmap_at', '2026-11-22T20:35:00Z'],
    ['regional_at', '2026-11-22T20:50:00Z'], ['requests_at', '2026-11-22T21:20:00Z'], ['comments_at', '2026-11-22T22:05:00Z'], ['pm_updates_at', '2026-11-22T19:31:00Z']]
    .map((r) => (over && over[r[0]] !== undefined ? [r[0], over[r[0]]] : r));
  const run = (log) => SheetAdapter.buildDatasets(SheetAdapter.parseSheetResponse(reply({ People: [PEOPLE], Sync_Log: log })), TODAY, { nowMs: NOW });
  const ok = run(stamps());
  assert.deepEqual(ok.sync, { status: 'ok', syncedAt: '2026-11-22T19:31:00.000Z', generatedAt: '23 Nov 2026, 08:31 am NZT', skipped: '' });
  assert.equal(ok.GENERATED_AT, '23 Nov 2026, 08:31 am NZT');
  const old = run(stamps({ roadmap_at: '2026-11-20T20:35:00Z' }));
  assert.equal(old.sync.status, 'partial');
  assert.equal(old.sync.skipped, 'Roadmap');
  assert.equal(old.sync.syncedAt, '2026-11-20T20:35:00.000Z');
  const missing = run(stamps({ regional_at: '', comments_at: 'not a date' }));
  assert.equal(missing.sync.skipped, 'Regional, Comments');
  // with no agent stamp at all the old build-sync fields are used, as before
  const old2 = run([['key', 'value'], ['status', 'ok'], ['synced_at', '2026-10-29T00:00:00.000Z'], ['generated_at', '29 Oct 2026, 08:32 am NZT']]);
  assert.equal(old2.sync.syncedAt, '2026-10-29T00:00:00.000Z');
});

test('a reply missing a tab the page needs is not used', () => {
  const full = SheetAdapter.parseSheetResponse(reply({ People: [PEOPLE] }));
  assert.equal(SheetAdapter.isUsable(full), true);
  const partial = SheetAdapter.parseSheetResponse({ ranges: [{ range: 'People!A1:B2', values: [['name'], ['Ada']] }] }, ['People']);
  assert.equal(SheetAdapter.isUsable(partial), false);
});

test('assets: a copy with project_type and completed_at the wrong way round is read the right way round', () => {
  const head = ['gid', 'name', 'project_type', 'completed_at', 'asset_count', 'regions_micro', 'regions_roadmap', 'status_xcf', 'status_update', 'owner'];
  const d = datasets({
    People: [PEOPLE],
    Assets: [head,
      ['1', 'XCF-1 | Right way', 'Micro (BAU)', '2026-10-28T03:00:00.000Z', '4', 'UK', '', 'Complete', 'complete', 'Pat'],
      ['2', 'XCF-2 | Swapped', '2026-10-29T03:00:00.000Z', 'Roadmap', '5', '', 'US', 'Complete', 'complete', 'Pat']],
  });
  assert.deepEqual(d.ASSETS_DATA.map((r) => [r.gid, r.type, r.completedAt]), [['1', 'Micro (BAU)', '2026-10-28T03:00:00.000Z'], ['2', 'Roadmap', '2026-10-29T03:00:00.000Z']]);
  const s = require('../src/assetsMath').summarise(d.ASSETS_DATA, []);
  assert.equal(s.views.overall.assets, 9, 'both rows count');
});

test('tasks: task_gid and project_gid, when the sheet has them, ride along so the capacity list can link to Asana; without them nothing changes', () => {
  const head = ['assignee', 'pod', 'task', 'project', 'start_date', 'due_date', 'est_hours', 'overdue', 'task_gid', 'project_gid'];
  const d = datasets({
    People: [PEOPLE],
    Tasks: [head, ['Ada', 'Design', 'Banner', 'XCF-1 | Thing', '2026-10-28', '2026-11-05', '6', 'FALSE', '123', '456'],
      ['Ada', 'Design', 'No ids', 'XCF-2', '2026-10-28', '2026-11-05', '6', 'FALSE', '', '']],
  });
  const ada = d.MEMBERS.find((m) => m.name === 'Ada');
  assert.deepEqual([ada.tasks[0].gid, ada.tasks[0].projGid], ['123', '456']);
  assert.equal('gid' in ada.tasks[1], false, 'a row with no ids has no gid key');
});
