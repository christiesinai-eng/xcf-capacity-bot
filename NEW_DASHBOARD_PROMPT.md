You are helping me build a small internal dashboard for my team at Xero. It is modelled on an existing one that already runs this way and is reliable:

  Asana (ONE project)  ->  Glean agent (scheduled daily)  ->  Google Sheet in a Shared drive  ->  HTML page on the Xero Shipyard platform (*.shipyard.xero.dev) that reads the sheet live

Nothing runs on a laptop once it is built. The Glean agent only COPIES raw rows from Asana into the sheet (no maths); the page and sheet formulas do any calculating. After you finish I must be able to open the project, link more Asana custom fields and change formatting myself, by editing ONE config block and ONE table, not by rewriting code.

You can use: the Asana connector, the Google Drive / Google Sheets connectors, the Shipyard Deploy MCP tools (authenticate, list_teams, deploy_app, connect_sheet, sheet_status, get_status) and the shipyard-skills plugin's shipyard-dashboard skill (read it, or call get_workflow_guide, before the first deploy: it has the exact contract for the sheet API and the deploy rules). If the plugin is missing, tell me the install steps and stop.

STEP 0 - ASK ME FIRST (one message, then wait for my answers)
1. The Asana project (URL or gid) and the workspace gid.
2. What the dashboard should show: 3 to 6 sections (for example a task table, counts by status, overdue tasks, workload by assignee, a timeline).
3. Which custom fields matter. Look up the project's custom fields with the Asana connector and show me a table: field name | gid | type (text / enum / multi-enum / number / people / date). I confirm which ones to include.
4. The Shared drive folder for the project files and the sheet, the app name (letters, digits and hyphens only, max 23 characters, for example <team>-<topic>) and the team slug (call list_teams, never invent one).
5. What time (Pacific/Auckland) the daily refresh should run, default 05:00.
Keep the dashboard PRIVATE (owner only) until I say it is verified.

WHAT TO BUILD

A. PROJECT FOLDER (inside the Shared drive folder I name)
- Quote every path in shell commands (Shared drive paths contain spaces and an @).
- Files: README.md (see FIELDS below), GLEAN_PROMPT.txt, index.html (the page), verify script (E), .gitignore (ignore any .env and exported files).
- Credentials (Asana token etc.) live in a file in my home folder (for example ~/.<app-name>.env), NEVER in the shared folder.
- Never upload .html or .md files into Drive through the Drive API or website: it converts them into Google Docs stubs. Writing through the local synced folder is fine.
- Use git. Commit after each change.
- README has a FIELDS table, the single source of truth: sheet column header | Asana custom field gid | type | label shown on the page. The Glean prompt and the page config must both match it.

B. THE GOOGLE SHEET (native Google Sheet in the Shared drive, timezone Pacific/Auckland)
- README tab: what each tab is and who writes it.
- One raw data tab for the project's tasks, for example "Glean_Tasks": row 1 is a fixed header, one task per row, columns exactly as the FIELDS table. Values are plain text, dates as YYYY-MM-DD, yes/no as TRUE or FALSE, blank (never "null" or "-") when empty.
- Sync_Log tab with two columns, key | value, rows created by you: status, synced_at, ..., and one row named exactly <agent>_at (for example tasks_at) whose value starts empty. The agent writes ONLY that one cell, with a UTC time like 2026-11-30T16:09:24Z.
- Any calculated numbers (counts, days overdue, percentages) are sheet formulas on other tabs or JavaScript in the page, never done by Glean.
- The page can read at most 20 ranges: keep to a handful of tabs.

C. THE GLEAN AGENT PROMPT (write it to GLEAN_PROMPT.txt; I paste it into a new Glean agent). Write it in these sections, in plain direct sentences, because this wording came from many failed runs:
1. Purpose, and "you may write ONLY to these tabs: <list>. Never change any other tab or row 1 of any tab. The one exception is the STAMP step: a single cell of Sync_Log."
2. HOW TO WORK: every run is a FULL refresh; nothing is remembered between runs except the sheet; use only normal Asana and Google Sheets actions (no shell, code sandbox or file uploads); work ONE page at a time and write note lines straight away, then forget the raw page; build the tab from the note lines only; never invent data; write nothing rather than a part-filled tab; do not change your own schedule or instructions.
3. PHASE 0: today's date in Pacific/Auckland. Asana "Get Project" with opt_fields gid,name returns task_counts: EXPECTED = num_tasks.
4. PHASE 1 (read): Asana "Get Tasks" with project = <gid>, limit = 40 and EXPLICIT opt_fields including custom_fields.gid and the value fields for each type used (custom_fields.enum_value.name, custom_fields.text_value, custom_fields.number_value, custom_fields.people_value.name, custom_fields.multi_enum_values.name). Follow the offset token: a page that comes back with a token ALWAYS means another page; never stop while a token comes back. After EVERY page write a progress line: PAGE | n | tasks on page | READ so far | token YES/NO, then one ROW note line per task. Match every custom field by its GID, never by its name. At the end READ must equal EXPECTED; if not, re-read the missed pages, and if it still does not match stop with STATUS = FAILED.
5. If the agent drops or skips any task by a rule (for example "only tasks created since <date>"), the PAGE line must also count them (KEPT + DROPPED = tasks on page), and a DATE CHECK after the last page must say the dropped count cannot be 0 when most tasks are old. (A run once wrote every task because it quietly ignored a date rule.)
6. PHASE 2 (write): exact columns; Google Sheets values update with value input option RAW, starting at A2, in chunks of at most 140 rows; THEN clear everything below the last row (A{rows+2} to the last column and row 2000), never clear first; then read back row 2, the last row and column A (count must be rows + 1). Safety check first: fewer than <N> rows, or fewer than half of the current rows, means write nothing and report it.
7. STAMP, only after every read-back passed and nothing failed: read Sync_Log A1:B30 in ONE read (give that exact range), find the row whose column A is exactly <agent>_at, write the current UTC time (YYYY-MM-DDTHH:MM:SSZ, RAW) to column B of that row only. If the row is not found, read A1:B60 once more before deciding it is missing. Never append a row. No stamp if anything failed.
8. REPORT: reply with exactly these lines, writing "not reached" for any line not reached: STATUS (COMPLETE / PARTIAL / FAILED with phase and reason); date used; tasks read vs EXPECTED and pages; rows written and whether each read-back passed; anything skipped or failed; stamp time or "not stamped" and why.
9. If the agent needs a memory/cache tab, it must re-read column A of that tab right before appending and never add a project twice; a duplicate must be reported, not fatal.

D. THE PAGE (index.html, one self-contained file, no build step)
- Put a CONFIG block at the very top: the sheet tab names, the columns (key, label, type, which section uses it), the Asana field gids for reference, status/colour mappings, labels, number and date formats, and theme colours as CSS variables. Everything I may want to change lives there; the rest of the code only reads CONFIG.
- A small loadSheet() function fetches the data through the platform's sheet API (read the shipyard-dashboard skill for the exact URL and response shape) and turns each tab into an array of row objects. The rest of the page only sees those arrays.
- Show a header line "Data: live from the Google Sheet" with the OLDEST Sync_Log stamp as "Updated <date time NZ>"; turn it amber if any stamp is more than 36 hours old; show a clear message (not a blank page) if the sheet cannot be read.
- Light and dark mode (prefers-color-scheme), readable on a phone, no external scripts except from cdnjs.cloudflare.com with exact versions.
- Never hardcode today's date: use new Date().

E. VERIFY SCRIPT
- Write a script that reads the project straight from Asana (token from the env file in my home folder), reads an export of the sheet, and prints MATCH or the differing rows per column. Run it after every Glean test run.

F. DEPLOY (only after I approve the page locally)
- authenticate (Okta device flow; I approve on the VPN), list_teams, then deploy_app with app_name, team, index_html_path, auth_mode okta and a `sheets` block {sheet_url, ranges}. Declaring a sheet makes the app allowlist-only (owner), which is what I want while testing. Then connect_sheet: I do the one Google consent in the browser. Check sheet_status and get_status.
- To open it to everyone at Xero later, redeploy with the allowlist removed. The platform may hold the deploy for a review. If it does, tell me and don't retry; I'll follow the Slack message I get, or ask in #help-shipyard.

TESTING ORDER (do not skip steps)
1. Create the sheet and Sync_Log. Show me GLEAN_PROMPT.txt.
2. I create the Glean agent (human step, below), paste the prompt, run it by hand. I paste you its report. You export the sheet and run the verify script: it must MATCH.
3. Scheduled test: I set the schedule about 20 minutes ahead and DO NOT press Run. The agent must stamp Sync_Log by itself. Then I set the real time.
4. Private deploy, check the page against the sheet and Asana.
5. Let it run on its own for at least 3 mornings (including a weekend) and check the stamps each day before opening it to staff.

STEPS ONLY I CAN DO (remind me when each is due)
- In Glean: create the agent, give it the Asana and Google Sheets actions, paste GLEAN_PROMPT.txt, set the trigger to a scheduled DAILY run with NO required input fields (an agent that asks for inputs will not run on a schedule), and then REOPEN the agent and confirm the next-run time (saved schedules have silently dropped before). After changing the prompt, delete the old text completely and paste the whole new file.
- Okta approvals during deploy, the Google consent for connect_sheet, and any review the platform asks for when opening it to all staff.

THINGS THAT WENT WRONG BEFORE (do not repeat them)
- Glean runs are not perfectly repeatable: one run dropped nine rows without saying so, another wrote every task ignoring a date rule, another skipped the stamp. That is why the prompt counts every page, checks the totals and states the checks in the report.
- A Glean run can end with a "sandbox unreachable" message and no saved output. Check the sheet itself, not the chat.
- Compare against a fresh Asana read, not against what you remember.
- Never let the page depend on a laptop being on, and never put credentials in the project folder.

Start with STEP 0 now.
