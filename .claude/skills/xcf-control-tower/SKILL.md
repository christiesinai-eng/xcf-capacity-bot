---
name: xcf-control-tower
description: >
  Guides Claude through building, maintaining, and extending the XCF Capacity Control Tower — 
  the XCF team's HTML dashboard, now called XCF Workflow, at https://xcf-workflow.dashboard.xero.dev (app `xcf-workflow`; the old Control Tower, xcf-capacity-report, is being retired).
  Use this skill whenever someone asks to: rebuild the capacity report, add a new tab, 
  change which Asana portfolio or custom field is used, update who appears on a tab, 
  fix data discrepancies, update OOO dates, refresh and redeploy, or understand how 
  any part of the control tower works. This is the single source of truth for the entire 
  dashboard — its architecture, config values, prompts, and maintenance workflows.
---

# XCF Capacity Control Tower

The XCF Capacity Control Tower is a daily HTML dashboard for The Creative Foundry (XCF) team
at Xero. It pulls live data from Asana and Slack, injects it into a self-rendering HTML template,
and deploys to an internal Xero dashboard URL via the Shipyard Deploy MCP tool.

> **Read this first (updated 3 Dec 2026).** This skill was written for the old XCF Capacity Control Tower
> (`xcf-capacity-report`). The same code now builds **XCF Workflow**, which replaced it. Differences that matter:
> the live app is `xcf-workflow` (team `design`), **never deploy to `xcf-capacity-report`**; the sheet is written by
> Glean agents and a Slack routine, **not by the build**, so a data refresh needs no deploy; the code lives on GitHub
> branch `assets-delivered`, not in the shared Drive folder. Anything below about the 8am deploy tasks, "refresh and
> redeploy" with today's data, or the build writing the sheet describes the old flow. `CLAUDE.md` has the current
> deploy settings and `SHEET_SYNC.md` ("Going live on the Glean tabs") explains the data flow.

**Live URL:** https://xcf-workflow.dashboard.xero.dev (Xero VPN required; open to Xero staff on Okta)
**Working copy:** clone GitHub `christiesinai-eng/xcf-capacity-bot`, branch `assets-delivered` (private, internal), to your own
machine. The shared Drive folder still holds the old Control Tower copy: don't build or deploy from it.
A kick-off prompt for new maintainers is in `PICKUP_PROMPT.md`.
**Deploy command:**
```
node src/index.js --once
```
Then deploy the generated file via `mcp__Shipyard_Deploy__deploy_app` to `xcf-workflow` (settings under "How to Deploy").

---

## Architecture Overview

```
src/index.js           — orchestrator: runs all data builders in parallel, calls saveReport
src/asana.js           — all Asana API calls (7 data builders)
src/slackUpdates.js    — Slack PM updates fetcher + cache
src/requestTiming.js   — Request Cycle Time builder + timing/summary cache
src/regionalRequests.js— Regional Requests builder
src/platformSpend.js   — Platform spend and usage builder (reads platform-spend-data.json, no network)
platform-spend-data.json — copy of the "XCF Platform spend and usage tracker" Google Sheet. COMMIT THIS.
src/report.js          — injects data arrays into template.html, writes reports/xcf-report-YYYY-MM-DD.html
src/capacityMath.js    — hours today / week / month (shared with the page; time-zone proof)
src/sheetSchema.js     — the Google Sheet's tabs and columns (what the build writes)
src/sheetSync.js       — plans the smallest change that makes the sheet match the build; verifies it
src/sheetAdapter.js    — in the page: sheet rows -> the datasets the page draws from
src/sheetLoader.js     — in the page: reads /api/sheet first, falls back to the built-in data
SHEET_SYNC.md          — how the Google Sheet layer works: read it before touching the sheet or the refresh
template.html          — self-rendering single-file dashboard (all JS/CSS inline)
slack-pm-updates-cache.json — persists Slack data + manually-added executive summaries
request-timing-cache.json   — project start dates + hand-written summaries and causes
                              COMMIT THIS. The summaries are not reproducible.
reports/               — generated daily HTML files
```

**The Google Sheet layer.** The page reads its data from the sheet "XCF Lighthouse - Dashboard Data" through
`/api/sheet` and falls back to the data built into it. The sheet is written by Christie's Glean agents and a Slack
routine; the build-writes-the-sheet flow described in the next sentence was not used (don't run `sheetSync`). The build also saves its datasets to
`reports/xcf-data-DATE.json`, and `node src/sheetSync.js plan` turns that into a small set of
`update_spreadsheet` requests (applied with the Sheets connector, then proven with the `Checks` tab). People,
leave typed by hand and written summaries live in the `People`, `OOO_Manual` and `Notes` tabs and are never
overwritten. Everything about it, including the daily procedure, is in `SHEET_SYNC.md`.

**Capacity windows (agreed 29 Oct 2026):** today; week = the next 5 working days from today; month = today up
to the day before the same date next month, compared with that span's working days. All in
`src/capacityMath.js`, which the page uses as well, and `npm test` covers it.

**Data flow:** `src/index.js` calls 7 async builders in parallel → `src/report.js` injects
them into `template.html` as named JS arrays (`MEMBERS`, `PM_DATA`, `OOO_DATA`, etc.) →
writes `reports/xcf-report-YYYY-MM-DD.html` → deploy that file.

**Key env vars (in `~/.xcf-lighthouse.env` — private, NEVER in the shared folder):**
- `ASANA_WORKSPACE_GID=41261904390129`
- `ASANA_TEAM_GID=1211868948534506` — "The Creative Foundry" (34 members)
- `ASANA_FIELD_GID_ESTIMATED_TIME=1203387567618671` — stored in **minutes**, divide by 60
- `SLACK_TOKEN=xoxb-...` — needs `groups:history` + `users:read` scopes
- POD membership is **not** an env var any more: it is `config/pod-map.json` in the shared folder (name → POD). A new joiner needs an entry there.

---

## Key Asana GIDs (as of Sep 2026)

| Purpose | GID |
|---|---|
| PM portfolio (XCF \| Projects) | `1217210785824637` |
| Project type (XCF) custom field | `1217575429570978` |
| Estimated time field | `1203387567618671` |
| Design BAU board | `1212644837995359` |
| Performance BAU board | `1212446476552313` |
| Leave project | `LEAVE_PROJECT_GID` (in .env) |
| Slack PM updates channel | `C0B3YCKT0JV` |
| Status (XCF) → In Progress | `1211986892220400` |
| Status (XCF) → SR - Stakeholder Review | `1213322493108394` |
| Status (XCF) → Complete | `1211986892220404` |
| Applicable Regions (Roadmap) | `1212086752729219` |
| Regions (XCF) (Micro BAU) | `1213486033990545` |
| Business Group (XCF) | `1211914438576356` |
| SH Cost centre (XCF) | `1213093222630048` |
| XCF \| Requests project | `1215906401561993` |
| Status (XCF) field | `1211986892220398` (In Progress = `1211986892220400`) |
| XCF code text field | `1213726159416934` |
| PODS (XCF) field | `1211165589636938` |
| Requester (XCF) field | `1218344624492289` |

**Project type values:** `Roadmap` / `Micro (BAU)` / `XCF initiative`

**Fiscal quarters:** Xero's FY starts 1 April, so FY27 Q1 = Apr–Jun 2026. Matches the
`FY27 Q2` labels on the Quarter (Mkt Planning) field.

---

## Dashboard Tabs

### 1. Capacity Tab
**Data builder:** `buildMemberData()` in `src/asana.js`
**Source:** All tasks assigned to each team member across the workspace (by user GID)
**Shows:** Hours today / 7-day / 21-day per person, POD grouping
**Key decisions:**
- Estimated time field is in minutes → divide by 60 for hours
- `EXCLUDED_MEMBERS` list keeps admin/non-creative people off the tab
- `CAPACITY_GAP_MEMBERS` set (in template.html) marks members whose Asana hours are known to gap
- Only "Placeholder studio hours" is excluded by name (`/placeholder\W*studio\W*hours/i`); **every other placeholder is counted** ("[Placeholder] Copy Feedback", "[Placeholder] AIM - XCF-17305 | ...") — it is booked against an XCF project and Asana's workload includes it. Changed 30 Nov 2026 after Carly Brand (1.6h vs Asana 4.6h) and Hannah Boekhorst (2.3h vs 7.7h); earlier Nicole Wu showed 3.4h against Asana's 6.1h

### 2. POD Summary Tab
**Data:** Derived from the same `MEMBERS` array as Capacity
**Shows:** Rollup by POD with total hours

### 3. Missing Fields Tab
**Data:** `missingTasks` from `buildMemberData()`
**Shows:** Tasks with no estimated time or no due date
**Excluded:** Members in `MISSING_EXCLUDED_MEMBERS` (PMs and some seniors)

### 4. Scope Creep Tab
**Data builder:** `buildScopeCreepData()` in `src/asana.js`
**Source:** Tasks where actual hours significantly exceed estimated

### 5. OOO Tab
**Data builder:** `buildOOOData()` in `src/asana.js`
**Sources (in priority order):**
1. `MANUAL_OOO` entries (highest priority — overrides both other sources)
2. Asana `vacation_dates` on user profiles
3. Leave backup project tasks
**Key:** Members in `MANUAL_OOO` are skipped in both source 2 and source 3 (prevents duplicate entries)

### 6. Project Forecaster Tab
**Data builder:** `buildRoadmapData()` in `src/asana.js`
**Source:** XCF | Projects portfolio, filtered to `projectType === 'Roadmap'`
**Shows:** Gantt-style timeline with Production / In Market / Project Brief Due bars
**Key bug (fixed Sep 2026):** `rtTODAY` must be `new Date()` — never hardcode a date here

### 7. PM Team Tab
**Data builder:** `buildPMData()` in `src/asana.js`
**Source:** XCF | Projects portfolio
**Shows only:** Quincey Brinker, Sherry Choe, Deepak Aujla, Logen Stent, Naomi Lawson, Becky Sharp, Tom Gregson
**Sections:** Roadmap (blue #6C8EF5) / Micros BAU (teal #4CAF8A) / XCF Initiative (amber #F5A623)
**Each section:** Collapsible with chevron toggle; counts shown as header badges

### 8. PM Project Updates Tab
**Data builder:** `buildPMUpdatesData()` in `src/slackUpdates.js`
**Source:** `#xcf-pm-weekly-updates` Slack channel, last 12 weeks
**AI summaries:** Stored manually in `slack-pm-updates-cache.json` under `executiveSummary` key per week
**Format:** Week grouped by Monday, labelled by Friday of that week

### 9. Request Cycle Time Tab
**Data builder:** `buildRequestsData()` in `src/requestTiming.js`
**Source:** XCF | Requests (`1215906401561993`) + XCF | Projects portfolio
**Window:** fixed start of **1 Jul 2026** (top of FY27 Q2), not a rolling window. A rolling
window made coverage incomparable week to week — older requests fell off the back, so the
number could drop while adoption improved. Set by `WINDOW_START`.

**Measures:** Request `created_at` → the earliest of four signals on the linked project,
in descending order of how well each approximates "work started":

| Signal | Where | Label shown |
|---|---|---|
| `Status (XCF)` → In Progress | project stories | `In Progress` |
| First **On Track** status update (`color: green`) | `project_statuses` | `On Track` |
| `Status (XCF)` → SR - Stakeholder Review | project stories | `Stakeholder Review` |
| `Status (XCF)` → Complete | project stories / `color: complete` | `Skipped In Progress` |

The last two date work *later* than it began, so they are labelled distinctly rather than
passed off as clean starts. `isRealStart` is true only for the first two.

**Shows:** a four-state coverage panel, a **distribution** of wait lengths, breakdowns by
quarter / project type / delay cause, a filterable sortable table with a written
explanation per row, and a worklist of projects with no start date.

**There is no median on this tab, deliberately.** The spread is almost flat — roughly 28
same-day, 10, 21, 25, 34, 23 over a month — with the two largest groups at opposite ends.
A median implied a typical request that does not exist and hid the shape of the data. The
breakdown panels say "mid-point wait" rather than "median" for the same reason: they are
for comparing groups against each other, not for describing a typical case.

**Coverage is four states, not one percentage.** Reporting a single figure made a normal
pipeline look like a tracking failure:

| State | Meaning |
|---|---|
| **Measured** | A start date was captured |
| **Awaiting In Progress** | Live project not yet marked — measures itself once the status flips. Statuses: New Request, Additional Information, On Hold, Backlog |
| **Missed** | Moved past In Progress without it being set; no truthful date recoverable |
| **Cancelled** | Excluded from the denominator entirely |

**The denominator is projects, not requests.** Of ~507 requests, ~315 never became projects —
BAU finished straight off the request, where cycle time does not apply. Counting them made
coverage read 23% when it was 61% of trackable work. The funnel is shown on the tab so the
315 stay visible rather than looking trimmed away.

**Projects DO have an activity log — don't repeat this mistake.** An earlier version of
this skill claimed a project's custom-field history was unobtainable, reasoning from
`/workspaces/{gid}/audit_log_events` returning `403 — Auth token must belong to service
account`. That inference was wrong and the endpoint was never tested. **`/projects/{gid}/stories`
exists** and records `enum_custom_field_changed` with timestamps, exactly like tasks:

```
/projects/1213702136901618/stories
  → 2026-09-06T11:14  enum_custom_field_changed  Status (XCF)  →  In Progress
```

Adding that signal took coverage from 48 to 94. In Progress is the **strongest** signal,
dating ~77 requests against On Track's ~35. When reaching for project history, test
`/projects/{gid}/stories` before concluding anything is unavailable.

**Match story enum values on `gid`, never on `name`.** The stories fetch requests
`new_enum_value.gid` in its `opt_fields`, so `s.new_enum_value?.name === 'Complete'`
silently never matches and loses every completed project. This cost 9 projects before it
was spotted. If a signal mysteriously finds nothing, check the opt_fields first.

**`Status (XCF) = In Progress` is a PROJECT value, not a request one.** On request tasks it
is never used — 0 of 100 sampled. Requests only ever move New Request → Hero Awareness /
Additional Information / Cancelled / Complete. Read it off the project.

**Request → project linking is name-based and lossy.** Asana keeps no relationship once a
task is converted to a project. The join is the `XCF-####` code appearing in both names.
Of 428 projects: 254 use `XCF-####` (matchable), 94 use `XCFP-###`, 49 use `XCFT-###`,
31 have no code. Roughly 40% can never be matched.

**CACHING — the rule that matters.** Cache a project only once it **has** a start date;
that value never changes. A project with no start yet must be re-checked on **every**
build.

An earlier version cached the *absence* of a start (`startedAt === undefined`), which froze
coverage permanently — once a project was recorded as unstarted it was never looked at
again, so projects the team had since marked In Progress stayed invisible and the number
could never climb. That defeats the entire purpose of the tab. Thirteen projects were
hidden this way; measured went 117 → 130 the moment it was fixed. The check is now:

```js
.filter(p => !cache.projects[p.gid]?.startedAt)
```

If you add or change a start signal, also clear `cache.projects` so every project is
re-evaluated — but keep `cache.requests`, which holds the hand-written summaries.

**Internal projects** are excluded via `EXCLUDED_CODES` in `src/requestTiming.js`
(currently `XCF-11710`, Canva XCF approvals). They are not business requests and distort
both coverage and the distribution.

**Sprint buckets are excluded too**, by name, via `EXCLUDED_NAME_PATTERNS` — anything shaped
like `Sprint | 7th - 11th Sep`. They are weekly planning containers, not requests; they were
created and set to In Progress immediately, so they counted as measured and made the XCF
initiative figures meaningless (9 of its 10 measured rows). The `Sprint |` pattern needs a
date after it, so a real request that merely mentions the word is not caught. The
`Studio BAU - Sprints and project management` hours buckets (hyphen or en dash) are excluded
by a second pattern, at Christie's request. The tab carries a visible disclaimer saying
sprint projects have been removed — keep it in step if the exclusions change. Excluding more
items changes the headline numbers, so ask Christie first.

**Region columns.** Both tables show a Region. Which Asana field supplies it depends on the
project type: **Roadmap → `Applicable Regions`** (`1212086752729219`); **Micro (BAU) and XCF
initiative → `Regions (XCF)`** (`1213486033990545`). A request with no project type yet takes
whichever field is filled. The project type itself comes from the request, falling back to the
linked project. This is deliberately strict: a Micro request with its region typed into the
Roadmap field shows no region, which is how a wrongly-filled field gets noticed.

**Filters.** The measured table filters by quarter, project type, region, POD, assignee and
delay cause (plus a sort, the over-24-hours toggle, and a search box that also matches region
and assignee), and has an Assignee column. The bottom lists (awaiting / missed / cancelled)
have their own bar — Region, Project type, Assignee and Quarter — plus Type, Region and
Assignee columns. Every selected filter must hold, so they narrow together; each dropdown only
offers values that exist in the rows it filters, and a "No X set" / "Unassigned" entry appears
only when some row really lacks the value. The bottom bar is built once so a chosen filter
survives the tab being redrawn; only the lists underneath are rebuilt on change.

**Comment summaries and delay causes** live in `request-timing-cache.json` under
`requests[gid].summary`, `.cause` and `.causedAt`. Hand-written — see "Regenerate the
request cycle-time summaries" below. The builder preserves them across rebuilds, and a
scheduled task tops up new ones weekly.

**The cause taxonomy** is fixed — do not invent new values:
`Access & permissions`, `Brief & scoping`, `Capacity queue`, `Approval cycle`,
`Requester-side`, `Creative iteration`, `Misrouted`, `Dropped`, `No blocker`, `Unexplained`.

Keep *Creative iteration* separate from the delay causes — those days are active design
rounds, not waiting, and lumping them in overstates the problem. Tags carry a `causedAt`
date shown on the tab, because they are a point-in-time read and go stale.

**What the causes show** (92 classified, as of 20 Oct 2026): clean briefs resolve in
~2.4 days against ~26.9 for *Brief & scoping* — an eleven-fold gap, and the largest
actionable category. *Capacity queue* is only 7 of 92, which is useful evidence that the
bottleneck sits upstream of the team rather than within it.

### 10. Regional Requests Tab
**Data builder:** `buildRegionalData()` in `src/regionalRequests.js`
**Source:** XCF | Requests, FY27 Q2 + Q3, **cancelled requests excluded**
**Shows:** six sections — Region / Business Group / Cost Centre, each split Roadmap vs
Micro (BAU), with FY27 Q2 and Q3 side by side.

**Fields differ by project type:** Roadmap region comes from `Applicable Regions`
(`1212086752729219`), Micro BAU from `Regions (XCF)` (`1213486033990545`). Both are
multi-enum, so a request tagged with several regions counts once per region and region
totals exceed the request count.

**Horizontal bars, not pie charts.** The original ask was pies. The palette validator
fails all-pairs colour separation past **three** slices — worst pair ΔE 10.6 for normal
vision (below the 15 floor) and 1.6 under deuteranopia — so six regions encoded by colour
alone would be indistinguishable, including for full-colour readers. Bars label each row
directly, need no legend, and read identically at 6 or 20 categories. Run
`scripts/validate_palette.js` from the `dataviz` skill before reaching for colour-coded
categories anywhere.

**Two breakdowns have no data and say so.** Business Group and Cost Centre are set on
**1 of 59** Roadmap requests. Those sections render an explicit "not captured" panel naming
the gap and pointing at intake, rather than a one-slice chart or a silent omission. The
`notCaptured` flag fires when every panel has `withValue <= 1`.

**Cost centre is free text.** Values are collapsed on their leading numeric code, since the
same centre appears as `3071` and `3071 Digital Customer Engagement`. Anything without a
code is listed with Asana links so it can be corrected at source. That list went from 79 to
0 in a day once it was clickable — the same pattern works for any data-quality gap.

### 11. Platform spend and usage Tab
**Data builder:** `buildPlatformData()` in `src/platformSpend.js`
**Source:** the Google Sheet "XCF Platform spend and usage tracker"
(`17Nvu94HFXskwKG97-ZYbHlKp7ZBAtS2J7tcMxkNhAmA`): tabs `Platforms` (one row per tool per month), `Summary`
(the sheet's own totals) and `How to view usage`.
**Shows:** a month switcher, totals cards (total, Shared, XCF only, count, low-usage spend), cost by month, cost by
how much each tool is used, a sortable table with a Shared / XCF only filter, what changed since the previous month, and
how to check usage tool by tool.

**The figures are ANNUAL cost in NZD as recorded for each month, not what was paid that month.** Say so on the page
(it does). Totals count only rows with `In total` = Yes; a tool marked No (Magnific, not yet live) is listed underneath.

**The build has no Google login**, so it cannot read the sheet. The tab is built from `platform-spend-data.json`, a
copy of the sheet, refreshed by Claude:
1. Read the three ranges with the Google Sheets connector (`Platforms!A1:Z200`, `Summary!A1:Z100`,
   `'How to view usage'!A1:Z100`) and save them as `{ "spreadsheetId", "title", "platforms": {"values"}, "summary": {"values"}, "howto": {"values"} }`.
2. `node scripts/platform-spend-from-sheet.js raw.json` writes `platform-spend-data.json`. It **refuses** (exit 1,
   nothing written) if a header changed, a cost is not a number, a scope or usage word is unknown, a tool is listed
   twice in a month, or the totals it works out from the rows differ from the sheet's `Summary` tab to the cent.
3. Rebuild. The build warns, and the tab shows a banner, when the snapshot is over 35 days old.
Ask the user for a re-sync when a new month is added to the sheet.

**Renamed tools:** `TOOL_ALIASES` in `src/platformSpend.js` treats "Chat GPT" (Sep 2026) and "Open AI" (Oct 2026) as one
tool, so the month view shows a cost change rather than one tool dropped and one added. The page footnotes it. Add a
line there when the sheet renames another tool.

**Deploy scan:** any external link in the page sends a deploy to manual review, so the tab shows no URLs and strips
email addresses from the sheet's text (the snapshot file keeps the sheet's words exactly).

**Do not use the `ps-` prefix** for new CSS: the POD summary tab already owns it. This tab uses `plt-` / `plt`.

### 12. BAU Tab (Design + Performance) — orphaned
**Data builder:** `buildBAUData()` in `src/asana.js`
**Source:** Design BAU board + Performance BAU board
**Note:** `buildBAUData()` still runs and `BAU_DATA` is still injected, but the nav button
was removed, so `renderBAU()` is unreachable. Harmless; safe to delete.

---

## Scheduled tasks (old Control Tower only)

These belong to the old `xcf-capacity-report` app and run on Christie's Mac until it is retired. They do **not**
refresh XCF Workflow: its data comes from the Glean agents and the Slack routine, and it is redeployed by hand only when
the page changes. Don't copy their "build and deploy" pattern for the new app.

Two live tasks in `~/.claude/scheduled-tasks/`:

| Task | When | Does |
|---|---|---|
| `xcf-capacity-report-daily` | 8am NZT daily | Build, sanity-check, deploy |
| `xcf-summarise-request-waits` | 8am NZT Mondays | Summarise anything unsummarised, rebuild, deploy |

`xcf-capacity-report-friday` is **paused** — it duplicated the daily and ran at 11pm when
nobody could approve Okta.

**8am is deliberate.** Deploys need an interactive Okta device-code approval, so an
unattended 2am run could only ever build. Both tasks now report the `verification_uri` and
`user_code` and stop cleanly if Okta is needed, rather than failing.

**Both prompts were rewritten in Oct 2026.** The originals still described the pre-August
manual Slack workflow — reading the channel via MCP, grouping into weeks, injecting with
Python — and looked for a `PM_UPDATES_DATA = []` placeholder the build had already filled,
so they errored. Runs took 35–95 minutes for what is a 3–5 minute job. If you ever see a
scheduled task doing manual Slack work, it is stale: `node src/index.js --once` does all
of it.

## How to Deploy

Only when the page itself changed. Data refreshes need no deploy.

1. Run the build:
   ```
   node src/index.js --once
   ```
2. `get_status` for `xcf-workflow` (team `design`) to confirm the owner, auth mode and state.
3. Deploy via the Shipyard Deploy MCP (follow the `shipyard-dashboard` skill from the `shipyard-skills` plugin):
   - `skill: shipyard-dashboard@1.0.3` (pass it on every `deploy_app` call)
   - `app_name: xcf-workflow` (never `xcf-capacity-report`, never a new name)
   - `team: design`
   - the built `reports/xcf-report-YYYY-MM-DD.html` (today's NZT date) as the page
   - `auth_mode: okta` (no allowlist; don't change it)
   - leave `description` out, so the directory description is kept
   - `sheets: { sheet_url: <the data sheet>, ranges: <SheetAdapter.RANGES> }`, with the ranges from
     `node -e "console.log(JSON.stringify(require('./src/sheetAdapter').RANGES))"`. Without it the live page loses its data.
4. Approve the Okta prompt at the URL shown
5. Wait ~5-7 minutes for the scan, then check `get_status` once (each call can issue a new Okta code). If it is held as
   `queued_for_review`, tell the user and don't retry: they get a Slack DM saying what to do (`#help-shipyard` if it sits).
6. `sheet_status` should say `connected`; if `needs_reconnect`, run `connect_sheet`. The page header should read
   "Data: live from the Google Sheet".

---

## Common Maintenance Tasks

### Refresh and redeploy (XCF Workflow)
Data refreshes need no deploy: the Glean agents update the sheet and the page reads it live. Redeploy only when the
page itself changed:
```
node src/index.js --once
```
Then deploy the new `reports/xcf-report-YYYY-MM-DD.html` to `xcf-workflow` (see "How to Deploy"). For the old Control
Tower this used to mean rebuilding and deploying daily with today's data; that no longer applies.

### Add/remove a person from the Capacity tab
(On the live XCF Workflow page, people come from the sheet's `People` tab and need no deploy. The steps below change the build's built-in copy.)
- To **exclude** someone: add their exact Asana name to `EXCLUDED_MEMBERS` in `src/asana.js`
- To **re-include** someone: remove from `EXCLUDED_MEMBERS`

### Update who appears on the PM Team tab
Edit `PM_ALLOWED_MEMBERS` array in `src/asana.js`.

### Add or correct an OOO entry
Add to `MANUAL_OOO` in `src/asana.js`:
```js
{ name: 'First Last', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' }
```
This takes priority over Asana vacation_dates and leave project tasks for that person.

### Regenerate the request cycle-time summaries
The "Why" column on the Request Cycle Time tab is hand-written, not generated at build time.
1. Build, then read the rows that have a cycle time and at least one comment:
   `node -e "...REQUESTS_DATA..."` — or read `request-timing-cache.json` directly.
2. Read each request's `comments[]` and write a one-or-two sentence explanation of why that
   request waited as long as it did. Lead with the cause in bold: **Waiting on access**,
   **Requester-side delay**, **Not an XCF delay**, and so on.
3. Write them into `request-timing-cache.json` at `requests[<gid>].summary` (markdown — bold,
   italics and links all render via `mdToHtml`).
4. Rebuild. The builder preserves existing summaries, so this is additive.

Be honest in these: several requests have only automated duplicate-detection comments and no
human discussion. Say that, rather than inventing a narrative.

**Never commit `.env`, but always commit `request-timing-cache.json`** — the summaries are
hand-written and unrecoverable if lost.

### Add an AI summary for a PM updates week
1. Open `slack-pm-updates-cache.json`
2. Find the week entry by `weekStart` (Monday date, YYYY-MM-DD format)
3. Add an `executiveSummary` field with markdown content (see existing entries for format)
4. Rebuild and redeploy

### Change which Asana portfolio feeds a tab
Update the relevant `*_GID` constant in `src/asana.js`:
- PM portfolio / Project Forecaster: `PM_PORTFOLIO_GID`
- BAU boards: `BAU_BOARDS` array

### Change project type filtering on PM Team or Forecaster
The `PROJECT_TYPE_FIELD_GID` (`1217575429570978`) reads the "Project type (XCF)" custom field.
Values: `Roadmap`, `Micro (BAU)`, `XCF initiative`

---

## The Prompts That Built This

These are the exact prompts used to build and evolve each part of the dashboard.
You can use these as a starting point when making similar changes.

**Asana restructuring (point data to new portfolios):**
> "I've made some big changes in Asana. Check [tab list], refresh and deploy the report."

**Fix capacity discrepancies:**
> "Steph is showing 9.9 in the report but 3.9 in Asana. Ciaran is 8.6 vs 2.6. Can you investigate?"
> *(Root cause was placeholder tasks — fixed by filtering `/placeholder/i` task names)*

**Split PM Team tab into sections:**
> "Split the PMs work with a rollup: Roadmap Projects (heading) / Micros BAU (heading) / XCF Initiative (heading) — based on the Project type (XCF) custom field"

**Make section headings collapsible with colour:**
> "Make the headings bigger and add a colour so they stand out. Make them a dropdown so they can be rolled up. In the top squares next to today etc. add Micro, roadmap etc and how many jobs there are for that particular PM."

**Filter Project Forecaster to Roadmap only:**
> "Please update the Project Forecaster tab ONLY. Only pull projects from XCF | Projects and only include any project with Roadmap selected as the Project type."

**Fix stat box counts (hardcoded date bug):**
> "The boxes at the top say there are 0 In Market which is not true. Can you check and fix?"
> *(Fix: change `const rtTODAY=new Date('hardcoded-date')` → `const rtTODAY=(()=>{const d=new Date();d.setHours(0,0,0,0);return d;})();`)*

**Update OOO dates:**
> "Christie's out of office is now starting on the 16th [September] to the 4th October. Update the OOO tab."

**Remove a departed team member:**
> "[Name] has left the business. Please remove their name from all tabs in the report."

**Add an executive summary for a weekly update:**
> "On the PM Project updates tab please pull in the latest updates from [date]."
> *(Read the messages from the cache, generate a summary in the existing format, write it to the cache, rebuild)*

---

## Troubleshooting

**Report shows wrong hours / discrepancies with Asana:**
- Check for placeholder tasks. "Placeholder studio hours" must stay excluded; every other placeholder ("[Placeholder] Copy Feedback", "[Placeholder] ... XCF-####") must be counted. If the report is *lower* than Asana, look for a task in a project not starting with X/8/9; if *higher*, look for "Placeholder studio hours" slipping through.
- To reconcile one person: list their open tasks from Asana, apply the report's rules by hand (qualifying project, placeholder rule, estimate÷working days between start and due), and the gap is almost always one task.
- Check `EXCLUDED_MEMBERS` — someone may have been removed who shouldn't be
- Verify `ASANA_FIELD_GID_ESTIMATED_TIME` is correct and values are in minutes

**OOO tab shows duplicate entries for someone:**
- Add them to `MANUAL_OOO` — this suppresses both the Asana vacation_dates AND leave project sources

**Project Forecaster "In Market" count shows 0:**
- Check that `rtTODAY` in `template.html` is `new Date()` not a hardcoded date string

**Deploy fails (status: failed):**
- Usually transient — try deploying again
- Check file size: `ls -lh reports/xcf-report-YYYY-MM-DD.html` (should be under 1MB)

**Build hangs (ECONNRESET on Asana calls):**
- This is a known intermittent issue in `getTasksForUser` — retry the build
- If it fails 3 times in a row, wait and try again later (VPN/proxy timeout issue)

**Request Cycle Time coverage never moves, even though statuses are being set:**
- The caching bug. Only projects *with* a start date may be cached; see the caching
  section above. If the staleness check caches the absence of a start, coverage freezes.

**A start signal finds nothing / a whole status disappears:**
- Check the `opt_fields` on the stories fetch. Matching `new_enum_value.name` when only
  `.gid` was requested fails silently and returns nothing. Match on gid.

**Deploy refused with `load_skill_first`:**
- Pass `skill: "shipyard-dashboard@1.0.3"` (or the version the shipyard-skills plugin gives you) on `deploy_app`. Required on every deploy.

**Deploy returns `needs_external_confirmation`:**
- Something in the page references an external domain. Request comments are the usual
  culprit — people paste Canva, Figma, Miro and Frame.io links. `stripCommentUrls()` in
  `src/report.js` removes them. Do **not** pass `allow_external_review` to get past it.

**Scheduled task runs for 35+ minutes or reports "nothing was deployed":**
- Its prompt is stale and still doing the pre-August manual Slack injection. Rewrite it to
  build → sanity-check → deploy. See the Scheduled tasks section.

## Lessons worth not relearning

Things that cost real time in this codebase:

- **Test the endpoint before declaring data unavailable.** Project custom-field history was
  recorded here as unobtainable, inferred from an audit-log 403. `/projects/{gid}/stories`
  had it all along. That wrong note sat in this skill and shaped a whole design.
- **Check the premise against the data before building.** "Measure to Status (XCF) = In
  Progress" was specified against request tasks, where 0 of 100 ever used it. It is a
  *project* value. Sampling first would have caught it in minutes.
- **Silent failure counters hide the cause.** A `catch { fails++ }` reported 171 failures
  that looked like rate limiting; logging the actual error showed `IN_PROGRESS_GID is not
  defined` in one run.
- **Check the denominator before redesigning the presentation.** A coverage figure of 23%
  looked alarming and was really 61% — the denominator included 315 requests the metric
  does not apply to.
- **A statistic can be the wrong shape entirely.** The median described a typical request
  that does not exist; the distribution is almost flat. Look at the spread before choosing
  a summary statistic.
- **Clickable fix lists get fixed.** 79 bad cost centres went to zero in a day once they
  were a list with links. Prefer a worklist over a statistic whenever the gap is
  actionable.
- **Dates in local time are a trap.** The capacity sums used `new Date()` and `toISOString()` on local
  midnights. On a machine ahead of UTC that moves every date back a day, so Mondays counted as zero and the week
  total was about 30% low, and it gave different answers on different machines. Nothing looked wrong until the
  same code was run under another `TZ`. Do date sums on whole day numbers (`src/capacityMath.js`) and test them
  under several time zones.
- **A fetch that fails must not become an empty dataset.** A network error in the request builder returned `[]`
  and the report would have shipped an empty Request Cycle Time tab. Throw, record it, and keep the last good
  data.
- **Sheets parses what you write.** `update_values` turns an ISO date into a date and a 16-digit id into a
  rounded number. Write typed cells through `update_spreadsheet`.


## The look: one-page overview (since 17 Nov 2026)

`template.html` is the "XCF Workflow" design: a left sidebar, then one scrolling page of summary cards (copied from the
"XCF Lighthouse - dashboard mockup"). It is still ONE self-contained file; the build inlines fonts, logos, CSS and script
(`src/brandAssets.js`, called from `src/report.js` before the data is poured in).

- **Where things are:** `brand/README.md` explains every file. The summary cards and the "See more" windows are drawn by
  `brand/workflow.js` from the same data blocks the tabs use (`MEMBERS`, `PM_DATA`, `REQUESTS_DATA` ...); it changes no data.
  The report's original detailed tabs (`#view-capacity` ... `#view-regional`) are kept whole, hidden in `#ct-store`, and open from
  the "open the original view" link at the foot of each window. Keep their ids and the `const NAME = [...]` placeholders as they are.
- **Generated CSS (commit it):** after editing the CSS inside `template.html` run `node scripts/make-light-theme.js`; after editing
  `brand/source/mockup.css` run `node scripts/scope-mockup-css.js`. The build does NOT run them, it reads their output.
- **Quick look without a full build:** `node scripts/brand-preview.js` pours the newest report's data into the template in seconds.
- **Two work-in-progress cards** (Briefs in review, Assets delivered) show the mockup's sample numbers, labelled "(WIP)" and "Sample
  numbers": the report has no data for them yet.
- **Logo:** `brand/assets/xcf-workflow-for-light-bg.png` and `...-for-dark-bg.png`.
- **Font weights:** the embedded Special Gothic maps 500 and up to the bold file, so use 400 for regular text.
- The previous design is kept in `brand/archive/`.
