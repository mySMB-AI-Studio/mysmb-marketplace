// node gen-ext.js — writes the extension's skills (no agent since 2026-11-12: mySidekick loads the skills, and the
// Client Reporting Agent package uses the templates through artifact_from_template)
// from reports.js, libraries.json and each template's manifest, so every slug and input name in a skill is the real one.
// Run gen.js first (templates), then this. Never Pull this extension into the Developer Instance: it carries reports/.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { REPORTS, ITEMS, PLATFORM, PLUGIN } = require('./reports.js');
const LIB = require('./libraries.json');
const EXT = path.join(__dirname, '..', '..', 'plugins', PLUGIN);
const w = (rel, s) => { const f = path.join(EXT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s.replace(/\r\n/g, '\n')); };
const man = (r) => { const f = path.join(__dirname, r.ref + '.manifest.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
const S = (key) => PLUGIN + ':' + PLUGIN + '-' + key;
const ITEM_14 = { cra: 'CRA-14', name: 'Ledger User Activity' };
const CLIENT_INPUT = { xero: 'the organisation id (`tenantId` from `list_connections`)', myob: 'the company file id (`Id` from `list_company_files`)', quickbooks: 'none: QuickBooks is the one connected company' };
const CLIENT_IS = ' The client is a connected Xero organisation, MYOB company file or QuickBooks company, named in full or in part (for example "Irvine Jackson" for Irvine Jackson Pty Ltd); it is never a contact.';
const DISCOVERY = { xero: '`get_connected_tenants` (xero-official)', myob: '`list_company_files` (myob-accounting)', quickbooks: '`qbo_query` with `SELECT * FROM CompanyInfo` (quickbooks-accounting)' };

function inputsTable(m) {
  if (!m) return '_Not built yet._\n';
  return '| Input | Label | Type | Default |\n|---|---|---|---|\n' + m.inputs.map((i) => '| `' + i.name + '` | ' + (i.label || '') + ' | ' + i.type + (i.options ? ' (' + i.options.join(' / ') + ')' : '') + ' | `' + (typeof i.default === 'string' && i.default.length > 60 && i.name !== 'display' ? i.default.slice(0, 57) + '…' : i.default) + '` |').join('\n') + '\n';
}
const COMMON = `## Rules for every client report

- **Confirm the client first (never assume):** one client per report, from the user's own connections; ask if it isn't clear.
- **Period: use the default unless the user gives one.** If the user names no dates or period, don't ask: create the report with the template's default period (don't set \`display\` or the dates) and say in your reply which period it shows ("this financial year to date", or "the last complete quarter" for the tax and BAS reports) and that they can change it in the report's Report period control or ask you for other dates. Cash or accrual and the persona also keep their defaults unless the user asks.
- **Find the client's platform and id** with one discovery call: Xero ${DISCOVERY.xero}, MYOB ${DISCOVERY.myob}, QuickBooks ${DISCOVERY.quickbooks}. **The client is a connected organisation or company file, never a contact:** run the discovery calls first, even when the user gives only part of the name or no platform, and match the name against the organisation and company file names (case-insensitive, partial: "Irvine Jackson" matches "Irvine Jackson Pty Ltd"). Never search contacts, customers or suppliers to find the client. If more than one connection matches, ask which one. If the user names a client that none of their connections expose, say so and list the ones they can use. Never put another client's id in a report.
- **Create the report with \`artifact_from_template\`**: \`plugin\` = \`${PLUGIN}\`, \`slug\` from the table below, \`title\` = "<Report name> — <client name> — <period>", and \`inputs\` = only the declared inputs the request changes (exact names from the table; dates as \`YYYY-MM-DD\`). You write no HTML and no figures: the report fetches live data every time it opens and recomputes its checks.
- **The period is set by the \`display\` input's \`p\` key as well as the dates.** When a report opens it re-sets \`from_date\` / \`to_date\` from \`p\` unless \`p\` is \`custom\` (and \`as_at\` from \`a\` unless \`a\` is \`custom\`). So:
  - **Specific dates** (for example "1 July to 30 September 2026"): set \`from_date\` and \`to_date\` **and** \`display\` = the template's default display string from the table below with only \`"p":"custom"\` changed. For a specific as-at date, set \`as_at\` and change \`"a":"custom"\` too.
  - **A named period** ("last quarter", "this financial year to date", "last month"): set only \`display\` with \`p\` = \`this_month\`, \`last_month\`, \`this_quarter\`, \`last_quarter\`, \`this_fy\`, \`this_fy_td\`, \`last_fy\` or \`last_12m\`, and leave the dates alone.
  - Copy the default display string exactly and change only \`p\` (and \`a\`): a key left out falls back to a generic look. If the period is the template's default, don't set \`display\` at all.
  - Never put a period in the title that the report won't show: the title's dates must match what the report runs for.
- **If \`artifact_from_template\` is not available or returns template_not_found**, say the Client Report Analytics extension is not installed or not up to date in this workspace; do not hand-write a report instead.
- **Reply** with the report button the tool returns, one line on what it shows, and: "The banner at the top shows the validation checks; a red line means a figure did not tie and should not be relied on." Never quote figures you did not read from a tool result. Unsourced items are "N/A — not in source".
- **Errors:** \`needs_connection\` → "Connect <platform> (Settings → Connections)". A tool error → show it word for word; do not retry more than once.
`;

// The live-checks reports (shared/live-checks.js): what their skills say they check, and how to test them.
const LIVE_CHECKS = ['data-quality', 'client-queries', 'health-check', 'gst-check'];
const ASKS = {
  'financial-overview': ', a client dashboard, revenue / profit / bank / ageing overview', 'tax-by-type': ', GST by tax type by month, a BAS preparation review',
  'bas-transactions': ', BAS transaction detail, the transactions behind the GST figures', 'sales-by-tracking': ', sales by tracking category, class, job or department',
  'purchases-by-tracking': ', purchases or spend by tracking category, class, job or department', 'contacts-bas': ', a contact list for BAS preparation, GST evidence on file per contact',
  'activity-count': ', how active a client file has been, transaction counts by month', 'data-quality': ', what the checks found in a client file, data quality findings by category and severity',
  'client-queries': ', what to ask the client, missing receipts or ABNs, uncoded or unexplained transactions', 'health-check': ', a health check, a one-page summary of a client\'s finances and data quality',
  'gst-check': ', a GST check, GST risk, whether the GST coding is right', 'actual-time': ', hours recorded in the client\'s file, Xero Projects time, timesheets or time activities by person and job',
  'estimate-accuracy': ', estimate vs actual, how close task time estimates or estimates were to the time logged or the invoices raised'
};
const platformsOf = (id) => [...new Set(REPORTS.filter((r) => r.item === id).map((r) => PLATFORM[r.platform]))];
const BUILT = Object.keys(ITEMS).filter((id) => platformsOf(id).length); // items with at least one template
const orList = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1] : a[0];
const LIVE_VALIDATION = '- The checks run on the client\'s ledger every time the report opens, with the rules of the overnight checks engine (Ledger checks, Bookkeeping for Xero). Findings by category add up to the total, and so does the $ at risk.\n- Every check in scope is accounted for: run live, N/A on this platform with the reason (for example, MYOB doesn\'t say whether a transaction has an attachment), or "runs overnight" (register checks against the Australian Business Register, and checks that compare with the last run). None of those is ever shown as passed.\n- A finding is not a failed report: the banner checks the report\'s own sums and sources; the findings are the content.';
const VALIDATION = {
  'data-quality': LIVE_VALIDATION, 'gst-check': LIVE_VALIDATION + '\n- Resolved = the GST check runs and finds nothing in the period; unresolved = its findings, with the GST at risk. Findings dismissed in WorkQ are not read here.',
  'client-queries': LIVE_VALIDATION + '\n- Every item listed belongs to a Client Queries check (missing receipts over $82.50, suppliers with no ABN, suspense-coded or unexplained lines), with what is needed from the client; the "Ready to send" text lists the same items.',
  'health-check': LIVE_VALIDATION + '\n- Net profit = income − expenses from the platform\'s own Profit and Loss; receivables and payables overdue come from the open invoices and bills.',
  'actual-time': '- Hours by person, by job / project / customer / activity and by month each add up to the same total.\n- This is time recorded in the client\'s own file (Xero Projects time entries, MYOB timesheets, QuickBooks time activities): the client\'s staff time, not the practice\'s time on the client.\n- On Xero it needs the Xero Projects extension connected for the organisation; time entries are read one call per project, so a snapshot doesn\'t include them.',
  'estimate-accuracy': '- Each variance = actual − estimated, and the totals add up.\n- Xero: each Xero Projects task\'s time estimate against the time logged on it, and each project\'s estimate against its time and expenses to date; the task time must add up to each project\'s time logged. Needs the Xero Projects extension connected.\n- QuickBooks: each estimate against the invoices raised from it, in dollars (QuickBooks has no time estimates).\n- MYOB has no job budgets or quotes linked to invoices in its API: for a MYOB client, open MYOB Budget vs Actual from the MYOB Reporting Studio (the file\'s budgets against actual) and say that is what it measures.'
};

function reportSkill(id) {
  const it = ITEMS[id], rows = REPORTS.filter((r) => r.item === id);
  const key = id;
  const body = `---
name: ${PLUGIN}-${key}
description: ${it.cra} ${it.name} for one client (${orList(platformsOf(id))}) as a live, validated report. Use when the user asks for the ${it.name.toLowerCase()} of a client${ASKS[id] || ''}.${CLIENT_IS}
---

# ${it.cra} ${it.name}

Use when the user asks for the ${it.name} (${it.cra}) of one client: ${it.blurb}

${COMMON}
## Templates

| Platform | Template slug | Client input |
|---|---|---|
${rows.map((r) => '| ' + PLATFORM[r.platform] + ' | `' + r.slug + '` | ' + CLIENT_INPUT[r.platform] + ' |').join('\n')}

${rows.map((r) => '### ' + r.title + ' (`' + r.slug + '`)\n\n' + inputsTable(man(r))).join('\n')}
## Steps

1. Confirm the inputs (rules above). Keep the template defaults for anything the user did not ask to change.
2. Make the discovery call for the client's platform and pick the client's id.
3. Call \`artifact_from_template\` with \`plugin: "${PLUGIN}"\`, the platform's slug, and \`inputs\` holding the client input${id === 'financial-overview' ? ', the period dates and the basis' : ', the period dates (and the basis where the template has one)'} the user chose, using the input names in that platform's table.
4. Reply as the rules say. If the user wants a different period or basis later, tell them to change it in the report's controls (it refetches) rather than creating another copy.

## Validation (shown in the report, recomputed on every open)

${id === 'financial-overview' ? '- Revenue, gross profit and net profit equal the platform\'s own Profit and Loss for the same client, period and basis; last year comes from a P&L for exactly the comparison dates.\n- Bank balances total the balance sheet\'s bank accounts at the period end.\n- Receivables and payables ageing totals tie to the balance sheet\'s receivables and payables (accrual).' : id === 'tax-by-type' ? '- Each tax type\'s period total equals the platform\'s GST / tax summary for the same period and basis.\n- The months add up to the period total.\n- Net GST ties to the movement in the GST control account; any difference is shown and explained.' : id === 'bas-transactions' ? '- GST per tax type equals the same tax type in the platform\'s GST / tax summary for the period.\n- The grand total GST equals the period\'s net GST; every line\'s net + GST = gross.\n- Every page of transactions is loaded, or the truncation is a failed check (never a silent short total).' : id === 'sales-by-tracking' || id === 'purchases-by-tracking' ? '- Options (or jobs / classes), including an Unassigned / No job / Unclassified bucket, add up to the total.\n- The total ties to the same platform\'s own Profit and Loss for the same period, without a tracking split (a separate call).\n- One tracking category / dimension at a time, to avoid double counting.' : id === 'contacts-bas' ? '- Every contact seen on a transaction in the period appears in the contact list.\n- On Xero, the Australian Business Register column is the register\'s own record for each ABN on file (active or cancelled, GST registration, DGR), from the ABR Lookup extension; without it connected the column reads "N/A — connect ABR Lookup". MYOB and QuickBooks contacts carry no ABN, so it reads N/A there.\n- GST evidence and tax types used are shown only where the platform actually exposes them; otherwise "N/A — not in source" (never guessed).' : id === 'activity-count' ? '- The months for each category add up to that category\'s period total.\n- The categories add up to the grand total.\n- Payroll (and, on QuickBooks, Journals) read "N/A — not in source" where this connector has no countable source, rather than a fabricated zero.' : VALIDATION[id] || ''}
- Switching client refetches every source for the new client; nothing of the previous client stays on the page or in the Excel download.

## QA test (sandbox / demo organisations only)

On a QA workspace with the Xero demo company, a MYOB sandbox company file and a QuickBooks sandbox company connected: ask for the ${it.name} of each, for the last complete quarter, accrual. Each report opens with a green banner; compare the headline figures with the same platform's library report (${id === 'financial-overview' ? 'Profit and Loss and Balance Sheet' : id === 'tax-by-type' || id === 'bas-transactions' ? 'GST Summary (BAS) / GST Reconciliation' : id === 'sales-by-tracking' || id === 'purchases-by-tracking' ? 'Profit and Loss by tracking category / job / class' : id === 'contacts-bas' ? 'the platform\'s own contact list' : id === 'activity-count' ? 'a manual count of invoices, bills and bank transactions in the period' : LIVE_CHECKS.includes(id) ? 'the platform\'s own records for two or three of the findings (a bill with no attachment, a line coded to Suspense, a duplicate bill)' : id === 'actual-time' ? 'the platform\'s own timesheet or time activity list' : 'the estimates list and the invoices raised from them'}) for the same dates; switch client in the report and check nothing of the first client remains; download Excel and PDF.
`;
  return { key, body };
}

function catalogueSkill() {
  const key = 'catalogue';
  return { key, body: `---
name: ${PLUGIN}-${key}
description: CRA-00 Client catalogue — every client report as a box for the selected client (Financial, Tax & BAS, Sales & purchases, Quality, Activity, Time, Platform reports), with what is live and how to open it. Use when the user asks what client reports exist, for the client catalogue, or "what can you report on for <client>".${CLIENT_IS}
---

# CRA-00 Client catalogue

Use when the user asks which reports exist for a client, for the client report catalogue or menu, or is unsure which report they need.

1. If the user named a client, find it with the discovery call for its platform (Xero \`list_connections\`, MYOB \`list_company_files\`, QuickBooks \`qbo_query\` \`SELECT * FROM CompanyInfo\`) and build the client value \`<platform>:<id>\` (\`xero:<tenantId>\`, \`myob:<company file Id>\`, \`quickbooks:<CompanyInfo Id>\`).
2. Call \`artifact_from_template\` with \`plugin: "${PLUGIN}"\`, \`slug: "client-report-catalogue"\`, \`title: "Client Report Catalogue — <client name>"\` and, when you have it, \`inputs: { "client": "<platform>:<id>" }\`. The catalogue lists the user's clients from their own connections; they can switch client in it.
3. Reply with the report button and a short summary: live now are ${BUILT.map((k) => ITEMS[k].cra + ' ' + ITEMS[k].name + (platformsOf(k).length < 3 ? ' (' + platformsOf(k).join(' and ') + ')' : '')).join(', ')}, plus the platform's own report library (CRA-16) and ${ITEM_14.cra} ${ITEM_14.name} (routes to the platform's own audit-log skill for QuickBooks and MYOB; Xero has no org-wide audit log, only per-record history on request). Data Quality, Client Queries, Health Check and GST Check run the checks on the client's ledger as the report opens; register (ABR) checks and checks that compare with the last run stay in the overnight engine for Xero businesses set up in Bookkeeping for Xero (weekly Ledger checks report, "Checks: <business>" WorkQ items). Workspace User Activity (CRA-15) is the built-in Workspace Activity report in Reports: it covers the whole workspace, not one client, because Workspace doesn't link WorkQ activity to a client yet. Actual Time is the client's own staff time from their file, not the practice's time; Estimate Accuracy is in dollars, not time — say so plainly if asked.
4. To open a box, the user presses **Use this report** on that template in Reports → From your plugins, or asks you ("Financial overview for <client>"); then load the matching skill.

The catalogue does not look up the latest saved copy of each report and shows no sparklines yet; Workspace has no "Display in client portal" setting for reports, so the catalogue's portal check is "for information". Say so if asked.
` };
}

function platformSkill() {
  const key = 'platform-reports';
  const lists = Object.entries(LIB).map(([p, l]) => '### ' + PLATFORM[p] + ' — extension `' + l.plugin + '`' + (l.client ? ' (client input `' + l.client + '`)' : ' (no client input: one company per connection)') + '\n\n' + l.reports.map((r) => '- ' + (r.code ? r.code + ' ' : '') + r.title + ': `' + r.slug + '`' + (r.also ? '. Also covers ' + r.also.map((a) => (a.code ? a.code + ' ' : '') + a.title + ' (' + a.view + ')').join('; ') : '')).join('\n') +
    (l.retired && l.retired.length ? '\n\nRetired ' + PLATFORM[p] + ' templates (lean report plan, December 2026). Use the kept template instead and tell the user what to pick:\n\n' + l.retired.map((r) => '- ' + (r.code ? r.code + ' ' : '') + r.title + ' (`' + r.slug + '`) → ' + r.toTitle + ' `' + r.to + '`: ' + r.view).join('\n') : '')).join('\n\n');
  return { key, body: `---
name: ${PLUGIN}-${key}
description: CRA-16 Platform-native reports — opens any report of the Xero (P01–P15), MYOB (M00–M63) or QuickBooks (Q00–Q39) report library for the selected client from the reporting-studio extensions. Use when the user asks for a standard platform report for a client (Profit and Loss, Balance Sheet, aged receivables, GST/BAS summary, trial balance, general ledger …) that is not one of the Client Report Analytics reports.${CLIENT_IS}
---

# CRA-16 Platform-native reports (pass-through)

Use when the user wants one of the platform's own library reports for a client. These templates belong to the Xero, MYOB and QuickBooks Reporting Studio extensions; this skill only routes to them. Do not rebuild them.

1. Confirm the client and the report. Find the client's platform and id with the discovery call (Xero \`list_connections\`, MYOB \`list_company_files\`, QuickBooks \`qbo_query\` \`SELECT * FROM CompanyInfo\`).
2. Pick the template from that platform's list below (match the title or code; ask if two fit). A report, code or slug in a platform's **Retired** list now lives in the kept template it names: use that slug and tell the user which view to pick.
3. Call \`artifact_from_template\` with \`plugin\` = that platform's extension, \`slug\` = the template slug, \`title\` = "<Report> — <client name>", and \`inputs\` = only the client input (Xero \`{ "org": "<tenantId>" }\`, MYOB \`{ "company_file": "<Id>" }\`, QuickBooks: none). Leave the period to the template's defaults and tell the user to change the period in the report's controls; if they gave a period and the tool error lists the template's declared inputs, you may retry once with the matching date inputs.
4. If the tool returns template_not_found for a slug in a **Retired** list (for example a schedule set up before the template was retired), retry once with the kept template it names. Otherwise the platform's Reporting Studio extension is not installed or not up to date in this workspace: say "Ask your admin to install or update <Platform> Reporting Studio" and stop. Never hand-write the report.
5. Reply with the report button. The report validates itself; point the user to its checks banner.

${lists}
` };
}

// CRA-14 Ledger User Activity: no templates in this extension (routes to the platform's own export-based audit-log skills
// for QuickBooks and MYOB; Xero has no org-wide audit log at all). Hand-built like platformSkill(), not from ITEMS/REPORTS.
function ledgerActivitySkill() {
  const key = 'ledger-user-activity';
  return { key, body: `---
name: ${PLUGIN}-${key}
description: ${ITEM_14.cra} ${ITEM_14.name} — what people have been doing in a client's accounting file. Routes to the QuickBooks Audit Log (Q21) and MYOB Journal Security Audit (M13) skills; Xero has no organisation-wide audit log. Use when the user asks who changed, added or deleted a transaction, for an audit trail, or for ledger user activity for a client.${CLIENT_IS}
---

# ${ITEM_14.cra} ${ITEM_14.name}

Use when the user asks what people have been doing in a client's Xero, MYOB or QuickBooks file: who added, changed or deleted which transactions, and when. This skill does not build a report itself — it routes to the right place for each platform, because the three platforms expose this very differently.

1. Confirm the client and find its platform with the discovery call (Xero \`list_connections\`, MYOB \`list_company_files\`, QuickBooks \`qbo_query\` \`SELECT * FROM CompanyInfo\`).
2. **QuickBooks** → load and use the \`quickbooks-reporting-studio:quickbooks-audit-log\` skill (Q21 Audit Log). It is export-based: the QuickBooks Accounting API has no audit-log endpoint, so the user attaches the Audit Log export from QuickBooks (Reports → Audit Log) and the skill builds a static page from it. If that extension is not installed, say "Ask your admin to install QuickBooks Reporting Studio" and stop.
3. **MYOB** → load and use the \`myob-reporting-studio:myob-journal-security-audit\` skill (M13 Journal Security Audit). It is also export-based: MYOB's Business API has no change-history endpoint, so the user attaches the MYOB export and the skill builds the page from it. If that extension is not installed, say "Ask your admin to install MYOB Reporting Studio" and stop.
4. **Xero** → say plainly that Xero has **no organisation-wide audit log** in its Accounting API. What Xero does expose is **per-record history** (who created or changed one specific invoice, bill, contact, etc.) on request, one record at a time. Offer to pull the history of a specific record if the user names one (an invoice number, a contact); do not claim to cover every transaction in a period, and never fabricate an organisation-wide activity list for Xero.
5. Never build this report by hand-writing a page yourself outside the two export-based skills above: if the relevant Reporting Studio extension is missing, say so rather than approximating the data.

## Honest limitations (state these if asked, never paper over them)

- QuickBooks and MYOB: both are **export-based**, not live — the user must attach a file each time; neither is a refreshing live report.
- Xero: **no organisation-wide audit log exists in the API at all** — this is a genuine platform gap, not a build gap. Per-record history is the only thing Xero offers, and only one record at a time.
` };
}

const skills = [catalogueSkill(), ...BUILT.map(reportSkill), platformSkill(), ledgerActivitySkill()];
fs.rmSync(path.join(EXT, 'skills'), { recursive: true, force: true });
for (const s of skills) {
  const bytes = Buffer.byteLength(s.body);
  if (bytes > 128 * 1024) throw new Error(s.key + ' skill is over 128 KiB');
  if (s.body.split('\n').some((l) => l.length > 1500)) throw new Error(s.key + ' skill has a line over 1,500 characters');
  w('skills/' + PLUGIN + '-' + s.key + '.md', s.body); console.log('skill', s.key, bytes, 'bytes');
}

// ── no agent (removed 2026-11-12) ────────────────────────────────────────────────────────────────────────────────
// The extension is a plain extension: templates for Reports → From your plugins and skills for mySidekick. Its old-style agent
// listed prefixed skills, which Publish rejects; the Agents 2.0 work lives in the separate client-report-analytics-agent package.
fs.rmSync(path.join(EXT, 'agents'), { recursive: true, force: true });
fs.rmSync(path.join(EXT, 'content', 'agents'), { recursive: true, force: true });
const pj = path.join(EXT, '.claude-plugin', 'plugin.json'), pjv = JSON.parse(fs.readFileSync(pj, 'utf8'));
pjv.content.agents = [];
fs.writeFileSync(pj, JSON.stringify(pjv, null, 2) + '\n');
// the marketplace entry carries the same content block (the installer falls back to it; the store reads it)
const mf = path.join(__dirname, '..', '..', '.claude-plugin', 'marketplace.json'), raw = fs.readFileSync(mf, 'utf8'), mj = JSON.parse(raw);
const entry = mj.plugins.find((p) => p.name === PLUGIN);
if (entry && JSON.stringify(entry.content) !== JSON.stringify(pjv.content)) {
  entry.content = pjv.content; const out = JSON.stringify(mj, null, 2) + '\n';
  fs.writeFileSync(mf, raw.includes('\r\n') ? out.replace(/\n/g, '\r\n') : out); console.log('marketplace entry content updated');
}
