# CLAUDE.md

Read [AGENTS.md](AGENTS.md) first — it covers what this app is, how it's built, the
configuration constants, and the gotchas. This file adds the Claude-specific workflow.

This repo builds the **XCF Workflow** dashboard: https://xcf-workflow.dashboard.xero.dev (app `xcf-workflow`,
team `design`). It replaced the XCF Capacity Control Tower (`xcf-capacity-report`), which is being retired.
**Never deploy to `xcf-capacity-report`.** Where an older doc, comment or skill still uses that name, it means the old app.

The page reads its data live from a Google Sheet. The sheet is written by Glean agents and a Slack routine that
Christie owns, **not by the build**; the build's own copy of the data is only the fallback the page shows if the sheet
cannot be read. So a data refresh needs no deploy, and only a change to the page itself does. How that works is in
[SHEET_SYNC.md](SHEET_SYNC.md), section "Going live on the Glean tabs". Read it before touching `template.html`'s data
handling or the sheet. (Its "Daily refresh" and "one-off, with the build as the writer" sections describe a plan that was
not used.)

## The skill

This repo ships a skill at `.claude/skills/xcf-control-tower/SKILL.md` covering the
dashboard end to end. It loads automatically when the work touches the report. Prefer
it over re-deriving how a tab works.

## Redeploy (when the page itself changed)

Data refreshes need nothing from you: the Glean agents update the sheet every morning and the page reads it live.
A redeploy is only for a change to the page (a card, tab, chart, column or style), and it means both steps:

```bash
node src/index.js --once
```

Then deploy the file it just wrote (`reports/xcf-report-YYYY-MM-DD.html`, today's NZT date, passed as an absolute
`index_html_path`) using the `mcp__Shipyard_Deploy__deploy_app` tool, following the `shipyard-dashboard` skill from the
`shipyard-skills` plugin. Deploys now go through Shipyard (moved from the old Xero Deploy connector and AI Accelerator
plugin in Dec 2026). The old connector is not supported. If the `Shipyard Deploy` tools are missing, install the
**Shipyard Deploy** extension and the **Shipyard** plugin, then fully quit and reopen Claude (a new connector does not
load into a running session).

- `skill`: `shipyard-dashboard@1.0.3` (the version string in the skill; pass it on every `deploy_app` call)
- `app_name`: `xcf-workflow` (never `xcf-capacity-report`, and never a new name)
- `team`: `design`
- `auth_mode`: `okta` (open to Xero staff, no allowlist; don't change it)
- `description`: leave it out, so the directory description is kept
- `sheets`: `{ sheet_url: "https://docs.google.com/spreadsheets/d/1O_NgLKn_0TaYDc6YvkMvfdvejg-p3T-IKClazq6Hk9U/edit", ranges: <SheetAdapter.RANGES> }`,
  with the ranges from `node -e "console.log(JSON.stringify(require('./src/sheetAdapter').RANGES))"`. Leave `sheets`
  out, or send the wrong ranges, and the live page loses its data.

Run `get_status` first to confirm the owner, auth mode and state. The user has to approve an Okta prompt at the URL
the tool returns — surface that URL immediately rather than waiting. After approval the scan takes roughly five to
seven minutes; check `get_status` once after a few minutes rather than repeatedly, because each call can issue a new
Okta code and invalidate the previous link. When it is live, run `sheet_status`: it should say `connected`. If it says
`needs_reconnect`, run `connect_sheet` (the user signs in with a Google account that can open the sheet). Then open the
live page: the header should read "Data: live from the Google Sheet", not "built into this page".

The app keeps its `xcf-workflow.dashboard.xero.dev` address (only new Shipyard apps get `*.shipyard.xero.dev`). After a
deploy, `get_status` shows `last_deployed` and `last_updated_by`; it reads `live` once the scan finishes.

If the deploy comes back `queued_for_review`, it is held for a human check and the user gets a Slack DM saying what
to do. Tell the user and don't retry; `#help-shipyard` is the place to ask if it sits. If a deploy breaks the page,
rebuild from the last good commit and redeploy it. The Shipyard Dashboard Directory (https://shipyard.xero.dev, the app,
Manage) is where the owner manages the app; the Shipyard skill does not document a version Restore, so don't rely on one.

Deploys fail intermittently with a bare `deploy_failed`. Retrying once is the right
first move — it usually succeeds. Don't start debugging the HTML until a second
attempt also fails.

## Working conventions

**Rebuild before you deploy, always.** The report file is dated. Deploying yesterday's
file silently ships stale data and nothing will warn you.

**Verify data changes by inspecting the generated file, not by reasoning about the
code.** After a build, grep the output for the thing you changed. Capacity bugs in
this codebase are usually arithmetic, and arithmetic is easier to confirm than to
argue about.

**`template.html` is one enormous self-rendering file.** Edits to it are string edits
inside inline `<script>` blocks. Two things to respect:

- The placeholder `const NAME=[...];` declarations (lines ~719–752) must keep their
  exact shape or `replaceArray()` throws at build time.
- Several constants appear more than once. `rtTODAY` appeared twice, and fixing only
  one occurrence produced a bug that looked fixed locally. Grep for every occurrence
  before editing, and use `replace_all` when the change should be uniform.

## Working copy, sharing and who can deploy

The code is on GitHub: `christiesinai-eng/xcf-capacity-bot`, branch **`assets-delivered`** (the branch the live page
is built from; `main` is the old Control Tower). Clone it to your own machine, for example `~/dev/xcf-workflow`, not
into a shared Drive folder. The shared Drive folder
`Shared drives/XCF @ Xero/Platforms Licences/Claude/xcf-capacity-bot` still holds the old Control Tower copy, so don't
build or deploy this dashboard from it. Then run `npm install` and `npm test`.

- **Credentials stay out of the project.** They live in `~/.xcf-lighthouse.env`. If a build
  says `No ASANA_TOKEN found`, help the user create that file from `.env.example`. `SLACK_TOKEN` is optional
  for a build (without it the Slack part uses its cache).
- **People, leave and summaries live in the sheet.** Who is on which POD, who is a PM, hand-typed leave and written
  summaries are the sheet's `People`, `OOO_Manual` and `Notes` tabs, which the page reads live (see `SHEET_SYNC.md`).
  `config/pod-map.json` only feeds the build's built-in fallback copy.
- **Never write to the sheet from here.** The `Glean_*` tabs and `Sync_Log` belong to Christie's Glean agents and the
  Slack routine, and a hand edit is overwritten. Don't run `src/sheetSync.js`. If a change needs an agent to write
  something different, edit its prompt file in the repo (`GLEAN_PROMPT*.txt`, `ROUTINE_PM_UPDATES.txt`) and tell
  the user: Christie pastes the prompts into Glean herself.
- **Pull first, and ask who else is mid-change.** Christie owns the app; Quincey Brinker and Sha Edalati are
  maintainers (added 3 Dec 2026). `git pull` before you edit, and ask the user whether anyone else is mid-change.
- **Commit and push after each change** to `assets-delivered`, so there is always a version to roll back to.
- **Deploying needs maintainer rights** on `xcf-workflow` and an Okta approval from the user. Maintainers can
  deploy and reconnect the sheet; only the owner can archive or transfer the app.

**Don't commit generated output or secrets.** `reports/`, `.env`, `node_modules/`, and
`logs/` are gitignored and should stay that way. `slack-pm-updates-cache.json` is
*not* ignored and *should* be committed — it carries the hand-written executive
summaries.

**Ask before deploying.** Generating a report is local and reversible. Deploying
publishes to a URL the whole team reads. Treat a request to rebuild as a request to
rebuild, and confirm before pushing it live unless the user asked for both.

## Verifying a change locally

There's no dev server for the dashboard and it doesn't need one — the generated report
is a static file. Open it directly:

```bash
open reports/xcf-report-$(TZ=Pacific/Auckland date +%F).html
```

`.claude/launch.json` defines a `roadmap-timeline` server, but that's for the separate
standalone `roadmap-timeline.html` file, not for the main report.

## Where things live

| Task | File |
|---|---|
| Who appears on which tab | `src/asana.js` — the constants block, lines ~189–232 and ~481–505 |
| Capacity arithmetic | `src/capacityMath.js` — `hoursOnDate`, `sumHoursOverRange`, `windows` (shared with the page) |
| Google Sheet tabs and columns | `src/sheetSchema.js` (write side), `src/sheetAdapter.js` (page side) — see `SHEET_SYNC.md` |
| Which Asana portfolio or field feeds a tab | `src/asana.js` — the `*_GID` constants |
| How data reaches the HTML | `src/report.js` — `replaceArray`, `replaceString` |
| Markdown rendering for exec summaries | `src/report.js` — `mdToHtml` |
| Slack fetching and week grouping | `src/slackUpdates.js` |
| Platform spend and usage tab (data comes from a copy of a Google Sheet; "sync the platform spend data" refreshes it) | `src/platformSpend.js`, `platform-spend-data.json`, `scripts/platform-spend-from-sheet.js` |
| Everything visual | `template.html` |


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
- **One work-in-progress card** (Briefs in review) shows the mockup's sample numbers, labelled "(WIP)" and "Sample numbers": there is
  no data for it yet. Assets delivered is no longer one of these: it reads real data from the sheet (`Glean_Assets_Raw`, `Assets_Adjustments`).
- **Logo:** `brand/assets/xcf-workflow-for-light-bg.png` and `...-for-dark-bg.png`.
- **Font weights:** the embedded Special Gothic maps 500 and up to the bold file, so use 400 for regular text.
- The previous design is kept in `brand/archive/`.
