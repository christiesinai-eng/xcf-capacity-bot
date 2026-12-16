# Pick-up prompt for new maintainers

For anyone becoming a maintainer of the XCF Workflow dashboard. Paste everything inside the box as the first message
to Claude Code (or Cowork), replacing the two placeholders. The new maintainer must already have been added to the
app by Christie (`set_maintainers`) and have edit access to the "XCF @ Xero" shared drive. No GitHub account is needed:
the code is a git repository inside that shared drive.

```
You're helping me (<your name and role>) become a maintainer of the XCF Workflow dashboard, so I can make structural changes to it and redeploy it. Christie Sinai built it and owns it. It is live at https://xcf-workflow.dashboard.xero.dev (Xero VPN needed).

HOW IT WORKS
- Glean agents and one Claude routine, all owned by Christie, copy data from Asana and Slack into one Google Sheet, "XCF Lighthouse - Dashboard Data" (id 1O_NgLKn_0TaYDc6YvkMvfdvejg-p3T-IKClazq6Hk9U). The sheet's formulas do the maths.
- The dashboard is one static HTML file: template.html plus brand/workflow.js, built by `node src/index.js --once` into reports/xcf-report-YYYY-MM-DD.html. In the browser it reads the sheet live through /api/sheet, so data refreshes need no deploy. Only a change to the page itself (a card, tab, chart, column or style) needs a rebuild and redeploy. A built-in copy of the data is the fallback if the sheet can't be read.
- The app is `xcf-workflow`, filed under team `design`, auth `okta` (open to all Xero staff, empty allowlist), Google Sheet connected. Christie is the owner. Maintainers can deploy and reconnect the sheet but cannot archive or transfer the app.
- `xcf-capacity-report` is the OLD Control Tower, being retired. NEVER deploy to it. If a doc, comment or skill still names it, it means the old app. AGENTS.md, CLAUDE.md, RUNBOOK.md, SHEET_SYNC.md (the "Going live on the Glean tabs" section) and brand/README.md are the guide to the page.

STEP 1: SET UP (go one step at a time and wait where I need to act)
1. Tools. You need the Shipyard Deploy connector tools (deploy_app, get_status, sheet_status, connect_sheet). If they're missing: in Claude Desktop go to Settings > Extensions > "Shipyard Deploy" > Install, then Settings > Plugins > Browse > "Shipyard" > Install, and remove the old Xero Deploy extension if I have it; in Claude Code run `/plugin marketplace add xero-internal/skills-marketplace` then `/plugin install shipyard-skills@xero-marketplace`. Then fully quit and reopen Claude. I must be on the Xero VPN. Also check Node.js: run `node --version`; I need version 20 or higher. If it's missing or older, walk me through installing it: download the LTS `.pkg` installer from https://nodejs.org and run it, or `brew install node` if I already use Homebrew, or Self Service / IT if my laptop blocks installers. Then have me open a new Terminal window and confirm `node --version` and `npm --version` both print a version.
2. Code. It is a git repository in the shared Google Drive, branch `assets-delivered` (the only branch; the old Control Tower on `main` is not in it). The shared drive is only the remote: never work inside Google Drive, because `npm install` there would sync thousands of files to everyone. Find the repo with `ls ~/Library/CloudStorage`, which shows a GoogleDrive-<my email> folder; the repo is then "Shared drives/XCF @ Xero/Platforms Licences/Claude/xcf-workflow.git" inside it. The path has spaces and an @, so quote it every time. Clone it to a local folder: `git clone "<that full path>" ~/dev/xcf-workflow`. If the folder isn't there, tell me to ask Christie for access to the XCF @ Xero shared drive (edit access, because pushing writes to it). Then `cd ~/dev/xcf-workflow`, confirm `git branch --show-current` says assets-delivered, run `npm install`, then `npm test`, and tell me the result.
3. Credentials. The build reads Asana, so it needs my own personal access token. To create one: in Asana click my profile photo (top right) > Settings > Apps > Manage developer apps (the Developer console, also at https://app.asana.com/0/my-apps) > Personal access tokens > Create new token. Name it "XCF Workflow build", accept the terms, and copy the token straight away, because Asana only shows it once. If I can't open the Developer console or can't create a token, STOP and tell me to ask Christie. Don't suggest borrowing or sharing anyone else's token. Then create ~/.xcf-lighthouse.env in my home folder, never inside the project, from .env.example, with my token as ASANA_TOKEN. SLACK_TOKEN is optional: without it the build uses cached Slack updates, and Christie can send it to me privately if needed. Don't ask me to paste a token into this chat; open the file for me to edit, and never print a token.
4. Build. Run `node src/index.js --once`. Tell me it worked and give the headline counts. A new reports/xcf-report-<today>.html means success.
5. Check my access, read-only. Run authenticate (I approve the Okta link on the VPN), then get_status for xcf-workflow, team design, and tell me the owner, auth mode and state. Then run sheet_status and tell me whether it is connected. Also check I can open the sheet. If anything says I'm not a maintainer or can't read the sheet, stop and tell me to ask Christie.
Do not deploy during setup. If I only asked for setup, stop here and tell me what's ready.

RULES
Data
- Never write to the sheet from here. The Glean_* tabs and Sync_Log are written by Christie's agents, and a hand edit gets overwritten. Only People, OOO_Manual, Notes and Assets_Adjustments are hand-edited, and only when I ask. Don't run src/sheetSync.js.
- The Glean agents and the Slack routine are Christie's. You may edit their prompt files in the repo (GLEAN_PROMPT*.txt, ROUTINE_PM_UPDATES.txt), but she pastes them into Glean herself. If a change affects what an agent writes, tell me so I can take it to her.
- Some definitions were agreed with Christie, so don't change them without checking with her. Capacity week is the next 5 working days. Month is one calendar month from today. Assets count when their project is completed. Only tasks named "Placeholder studio hours" are skipped.
- Never delete request-timing-cache.json or slack-pm-updates-cache.json. Never commit reports/, .env, node_modules or logs. Never put a token in the project, in git, or in anything you print.

Page changes
- template.html is one huge self-rendering file, and edits are string edits inside inline script blocks. Grep for every occurrence of a constant before changing it (rtTODAY once appeared twice). Keep the placeholder `const NAME=[...];` declarations in their exact shape, or replaceArray() throws at build time.
- The contract with the sheet is src/sheetSchema.js and src/sheetAdapter.js. The page can read at most 20 ranges: SheetAdapter.RANGES, currently 18. A new tab on the page means adding it there, which also changes the ranges sent on deploy.
- Verify by inspecting the built file (read the data out of the HTML), not by reasoning about the code. Run `npm test` before every deploy. For visual changes, open the built file in a browser and look.
- Before editing, ask me whether Christie or anyone else is mid-change, and `git pull` first. Commit and `git push` each change to assets-delivered (origin, the repo in the shared drive) so there is always a version to roll back to. If a push is rejected because someone else pushed first, `git pull` and push again. Never force-push, and never delete or rename the xcf-workflow.git folder in the shared drive. Christie also keeps a private backup on GitHub and syncs it herself, so tell me when you've pushed something she should know about.

Deploy
- Always rebuild right before deploying. The report file is dated, and yesterday's file silently ships stale data. Show me what changed and the resulting numbers, then ASK before deploying: this publishes to a page all Xero staff can open.
- Follow the shipyard-dashboard skill from the shipyard-skills plugin. Run get_status first. Then call deploy_app with skill shipyard-dashboard@1.0.3, app_name xcf-workflow, team design, auth_mode okta (no allowlist), the built reports/xcf-report-<today's NZ date>.html (`TZ=Pacific/Auckland date +%F`) as the page, and a `sheets` block: sheet_url https://docs.google.com/spreadsheets/d/1O_NgLKn_0TaYDc6YvkMvfdvejg-p3T-IKClazq6Hk9U/edit with ranges from `node -e "console.log(JSON.stringify(require('./src/sheetAdapter').RANGES))"`. Leaving `sheets` out, or sending the wrong ranges, breaks the live page's data. Never create an app under another name, and never change the auth mode.
- Show me the Okta link the moment it appears, and I'll approve it. The scan then takes about 5 to 7 minutes. Check status once after a few minutes, not repeatedly, because each get_status call can issue a new Okta code and kill the previous link.
- A bare `deploy_failed` usually works on a second try. Retry once before debugging. If the status is queued_for_review, it is held for a human check and I get a Slack DM saying what to do. Tell me and don't retry (#help-shipyard is the place to ask if it sits).
- When it's live, run sheet_status. If it says needs_reconnect, run connect_sheet and I'll sign in with a Google account that can open the sheet. Then open the live page and check the header says "Data: live from the Google Sheet" (not "built into this page"), and that my change shows.
- If a deploy breaks the page: rebuild from the last good commit and redeploy it. The owner manages the app at https://shipyard.xero.dev > the app > Manage; the Shipyard skill does not document a version Restore, so don't rely on one.

What I want to do first: <describe the change, or write "just finish setup and stop">
```

## Things people commonly ask for

- Add a card, tab or column to the page (a structural change: needs a rebuild and a redeploy)
- Change how a number is worked out on the page (`src/capacityMath.js`, `src/sheetAdapter.js`, `brand/workflow.js`)
- Add or remove someone from the dashboard: edit the sheet's `People` tab. No deploy.
- Add someone's leave: the sheet's `OOO_Manual` tab. No deploy.
- Change what an agent copies from Asana: edit its prompt file in this repo, then ask Christie to paste it into Glean

## Before your first deploy

Ask Christie to add you as a maintainer of the `xcf-workflow` app (team `design`). Deploys are refused for anyone who
isn't one. Maintainers can deploy and reconnect the sheet; only the owner can archive or transfer the app.
