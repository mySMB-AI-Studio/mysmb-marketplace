# Xero Reporting Studio — report kit (source, tests, generator)

This folder is the source of the **kit reports** in `plugins/xero-reporting-studio/skills/` and their **report templates** in `plugins/xero-reporting-studio/reports/<skill name>/` (`report.json` + `report.html`). Each kit skill carries a `dataBindings` manifest and its complete report document: the skeleton, the stylesheet (`xk.css`), the kit (`xk-kit.js`) cut down to what that report uses, and the report config. The template is the same document and manifest.

The extension has no agent (removed 2026-11-12). People open the templates from Reports → From your plugins ("Use this report"), or ask mySidekick, which loads the extension's skills:

- **With myHubV2's `artifact_from_template` tool** (mySidekick has it), the report is created from the template: the platform saves an exact copy, and only the starting inputs (period, organisation …), the title and the description are set. Nothing is retyped.
- **Without it**, the skill's blocks are copied verbatim, changing only the dates.

Either way nobody writes report code. The foundation skill carries the build steps and rules, not code.

> **Change this extension only here, then publish from dev in the Console. Don't edit or save it in the Developer Instance.** Its copy there is older than dev, and a save would commit that old copy over dev. Pull keeps `reports/` since myHubV2's report component kind (29 Oct 2026), but this kit stays the source of truth.

**Never hand-edit the report document or `dataBindings` blocks in the skill `.md` files.** Change the files here, run the tests, then regenerate.

## Setup

```bash
cd scripts/xero-reporting-kit
npm install
```

## Change → test → generate → round trip

```bash
npm test             # ledger consistency + every report (jsdom + a host-like mock SDK)
npm run gen          # reports/{ar,ap,so,pu} from the templates, then every kit skill + the foundation
npm run roundtrip    # extract from the generated skills, rerun all tests on that copy, build, platform validators, size limits
cd ../.. && npx tsx scripts/validate.ts
```

Open the PR only when `npm run roundtrip` and `validate.ts` both pass.

## What is where

| File | What it is |
|---|---|
| `xk-kit.js` / `xk.css` / `skeleton.html` | The kit, stylesheet and page skeleton (one copy each). |
| `kit-prune.js` / `build.js` | `build.js` assembles one report's document. `kit-prune.js` cuts the kit down to the `XK.*` members that report's config calls (plus what they use), minified with names kept and lines of about 300 characters. |
| `reports/<id>.cfg.js` + `<id>.manifest.json` | One kit report: its config and its `dataBindings`. `aged.tpl.js` and `pipeline.tpl.js` are templates: `mk-aged.js` writes `ar` / `ap` and `mk-pipeline.js` writes `so` / `pu`. Edit the templates, not those four. |
| `retired.js` | Templates retired from the studio (2 Dec 2026: Profit and Loss by Tracking Category, Cash Position, Visualise; 3 Dec 2026: GST Reconciliation, now the GST Summary's By tax rate view) and the template that covers each. `gen-xero.js` writes the table into the foundation and the schedule skill, so a request or an older schedule that names a retired slug builds the replacement. To retire another report, remove its family, config, manifest, tests and skill file, and add it here. |
| `families.js` | One entry per kit skill (skill file, title, trigger, discovery, dates, members, checks, golden set, file name). |
| `gen-xero.js` | Writes the foundation and every kit skill (each with its document from `build.js`), and each skill's template in `reports/<skill>/`. It fails if a skill or a document is over the limits below. It writes `report.json` with its keys sorted at every level, as the Developer Instance writes JSON, so a Pull or save after a regeneration changes nothing. It removes any template folder that isn't a kit family: every template is a kit report (Unpaid & Aged Accounts, `ua`, since 1 Dec 2026). The foundation's "Rules for report skills without a kit config" come from `foundation-written-spec.md`. That section is the guidance for the written-spec skills, so edit it there. |
| `harness.js` | Runs a built report in jsdom against a mock `MyHubReport` that behaves like the host: params come from the manifest, defaults are filled, unknown inputs are rejected, plus `getData`, snapshot mode and a fixed clock (25 Sep 2026). |
| `ledger.js` | A small double-entry set of books. **Every Xero response is derived from it:** P&L (accrual and cash, `periods`/`timeframe`), Balance Sheet, Bank Summary, Trial Balance, and lists with statuses, `where` and 100-row paging. Cross-report ties therefore hold by construction, and a tampered value must fail. |
| `fixtures.js` | The original P&L / Balance Sheet fixtures used by `test-xero.js`. |
| `test-ledger.js` · `test-xero.js` · `test-dash.js` · `test-spec.js` · `test-ua.js` | The tests. Run `node test-dash.js <group>` to run one group (`aged`, `pipe`, `bo`, `pf`, `hs`, `cs`, `cf`, `gst`, `rc`, `pnlx`, `tb`, `me`, `cmp`). `test-spec.js [report]` covers the reports that were written specifications before they moved onto the kit (`sr`, `ex`, `br`, `gl`, `bv`, `rp`). `test-ua.js` covers Unpaid & Aged Accounts (`ua`: both ties, the views, Show / Issued, the email draft). |
| `check-reports.mts` + `platform/` | The platform's own validators. `report-bindings.ts` is a verbatim copy of myHubV2 `packages/shared/src/artifacts/report-bindings.ts`. |
| `roundtrip.js` | The pre-PR check described above. It extracts each document from its skill and runs the tests on that exact text. |
| `demo.js` | `node demo.js <id> [light|dark] [xero|mysmb]` writes `out/<id>…demo.html`, which runs offline on the ledger. Open it in a browser to look at a report. |

## What every report's tests cover

1. **Happy path:** figures equal the ledger, and every check passes with a green banner.
2. **Tampering:** each source is tampered in turn and the right check must fail. Confirm a new test fails without the fix, so it isn't vacuous.
3. **Failures:** a failed binding turns the banner red and never shows $0 with a tick. HTTP 429 is retried one call at a time. Lists over 100 rows load page 2, and the 20-page cap is reported.
4. **Controls:** every control, snapshot mode, branding (Xero default, mySMB under Customise), dark theme and the Excel download.

## Platform facts the kit relies on

- **Inputs:** at most 8 per report, of type string, date, enum or number (no boolean). Boolean tool params such as `paymentsOnly` are static, so a switchable cash/accrual basis needs two bindings.
- **Bindings:** at most 12. The host hydrates all of them at once and Xero allows 5 calls in progress per organisation, so the kit retries 429s sequentially.
- **Opening a report:** the host hydrates with the **manifest** defaults. A newer platform also sends the input values the bundle ran at (`bundle.inputs`), and the kit takes them first — so a template copy whose manifest defaults the agent set (and a snapshot captured at the reader's inputs) shows the right period and organisation. The kit then compares the dates in Xero's report title with its controls and refetches if they differ.
- **Skill limits:** markdown up to 128 × 1024 characters and a description of at most 500 characters (myHubV2 developer skills). The generator enforces both.
- **What the agent can produce in one turn.** An agent chat turn is aborted after **10 minutes** (and 15 steps), and an aborted turn shows **no reply at all** (myHubV2 `apps/web/src/lib/chat/service.ts`, `TURN_BUDGET_MS`). The agent writes the whole document in a single `artifact_save` call, so the document size decides how long that takes. Keep it small:
  - **No line over 1,500 characters** in any skill. A long skill result can reach the model as a file, and reading it back cuts lines over 2,000 characters. In #1015 the whole kit sat on one 65,000-character line in a 115 KB foundation, and Month-End got no reply in QA.
  - **Report document + dataBindings ≤ 35,000 tokens** (counted with `@anthropic-ai/tokenizer`). QuickBooks Forecasts, which works in QA, counts about 35,300 on the same tokenizer. That's why each report carries only the kit parts it uses — and why new features should stay lean.
  - Both limits are enforced by `gen-xero.js` and `roundtrip.js`.
- **The save check** is a plain text match on `MyHubReport.onData`. The kit calls it in full.
- **Bindings from other connectors** (e.g. `xero-payroll-au-api`, `xero-assets-api`) work like any other binding. Declare them in `cfg.sources` (`{ bindingId: { name: 'Xero Payroll AU API', extension: 'Xero Official', optional: true } }`):
  - a missing connection then names that connector;
  - only the main Xero connection raises the top "Connect Xero" banner;
  - an optional source that fails is an N/A line, not a red banner;
  - `extension` names the extension that ships the connector when it is not the connector's own: "Xero Payroll AU API is not connected — add the Xero Official extension and connect Xero Payroll AU API".
- **Chained fans** (`fanChain: true`, the Payroll Summary): a fan's list may depend on another fan's results (payslips once their pay run is in) or grow a page at a time (timesheets). The kit runs the fans again after each round and keeps the items already loaded; `fanTries` sets the HTTP 429 retries (default 3). This code, and the `extension` message, sit between `/* fanx: */` and `/* ext: */` markers that kit-prune.js removes from every report that doesn't use them, so the other documents don't change.

  Both connectors accept `xero_tenant_id`. Bind the organisation input to them too, or a report could mix two organisations' data.
- **Every document checks itself.** The agent retypes the document when it saves it, and in QA it once turned `isFinite` into `isfinite`. The skeleton's last script hashes the kit and the config from `render:` on (whitespace ignored; the agent edits only the defaults above it) and compares the result with the sum `build.js` embeds. A damaged copy shows a red "This copy of the report is damaged" line at once, and the kit adds a failed check. `test-conformance.js` checks a good copy passes and a one-character change is caught on every report.
- **A report config owns its body.** Statements use `XK.statement`; dashboards and task lists (e.g. `me.cfg.js`) build their own layout from the kit pieces. Findings such as month-end tasks are content, not checks; the banner is for data-integrity ties.

## Kit reference (for writing a report config)

`XK.app(cfg)` keys: `title`, `primary` (binding whose title a snapshot reads), `dated` (bindings whose Xero report title must name the selected dates — checked on open and after each refetch), `org` (the `get_organisation` binding id), `conns` (the `list_connections` binding id), `fyMonth` (override the organisation's financial-year start), `retryMs`, `inputs` (role → declared input: start, end, asAt, basis, cmpStart, cmpEnd, cmpAsAt, org, persona, display), `defaults`, `uses` (binding id → the declared inputs it consumes; drives refetching), `tools`, `compare`, `enums`, `views`, `options` ([{id, label, options:[[v, l]], def}] → display `o`), `presets` / `asats` (preset lists), `paged` ({binding: {input: 'page', key: 'Invoices'}}; for a feed paged by a cursor add `cursor(lastPage)` → the next input value, and `seek: {target(inputs), dateOf(row), label}` to find where the period starts before paging — the General Ledger's journal feed. The kit keeps that code only in the documents whose config uses it), `fan` ({binding: (inputs, ctx) → [{key, inputs}]} — extra calls after open), `noBasis`, `derive(inputs, fyMonth)` (applied on open and on every change), `roll`, `render(ctx)` → `{checks:[{name, pass:true|false|null, info?, detail}], na, notes, title, period}`, `excel(ctx)`. In `render`, `ctx` also gives `rows(id)` (every page of a list), `truncated(id)`, `fan(id)`, `opt(key)` / `setOpt(key, value)`, `change(inputs, display)`, `today`.

Helpers: `XK.walk(report)` → `{lines:[{kind:'header'|'row'|'total', depth, label, id, group, parent, calc, closes, values}], sections, columns, titles}`; `sectionTotal` / `sectionBy(walked, /title/)`; `linesTies` (SummaryRow = Σ rows) / `parentTies` (Total Assets = Σ sections) / `runningTies` (Gross / Net Profit = running Σ); `currentYearEarnings(lines)`; `orgOf` / `connections` / `companyOf` / `fiscalStart`; `find` / `val`; `money` / `pct` / `periodLine` / `rangeLabel` / `asOfLine` / `footerStamp`; `statement` / `grid` / `kpis` / `bars` / `line` / `donut` / `waterfall`; `preset` / `asAt` / `compare` / `fyStartOf`; `xlsx` / `sheetFromLines`. Lists: `doc` / `openDocs(sets, base, asAt)` (credits negative) / `ageingCols(asAt, by, n, len)` / `byContact` / `pipeline(invoices, asAt)` (draft, approval, awaiting, overdue). Parts: `plParts(walked, col)` (income, expenses, trading, cos, opex, gp, np) / `bsParts(walked, col)` (bank, currentAssets, currentLiabilities, ar, ap, gst, totals, cye). Months: `monthCols(walked)` / `monthsEnding(end, n)` / `monthKey` / `monthLabel`; `dateWhere(field, from, to)` (Xero `where` for a date window).

A document carries only the members its config calls (`kit-prune.js` finds them by the text `XK.<name>`), so call kit members as `XK.<name>`, never through an alias.


### GL explicit organisation contract (coordinated platform change)

The GL source manifest declares `organisation: { input: "org", choicesBinding: "connections" }`.
This requires the platform explicit-organisation gate and pre-provider validation before
publication: older strict parsers reject the new key. The coordinated platform worktree is
`fix/report-explicit-org-20261208` (base `a3bd0203258e3357b525fa3a4b8508e66d93e324`). Its
synthetic integration fixture validates this exact generated manifest and unchanged GL HTML
through ArtifactBody, including the connected-but-Journals-unavailable message.

This local Dev source advances Reporting Studio 0.2.1 to 0.2.2 in the package and catalog.
QA's previously published 3.2.36 is a separate lifecycle version; this does not publish a QA
release. Deploy platform support first, then review ordinary package publication separately.
No Xero Official connector defaults change. Installing the updated package does not rewrite
saved artifacts. The platform recognizes supported old Xero GL operation manifests at read
time, preserves saved explicit inputs and blocks missing or unsupported scope before any
accounting call. Unsupported old copies must be recreated; never substitute the first org.

Local verification: kit 746 checks; round-trip 708 checks plus all 23 generated manifests,
documents and templates; root validation; root Vitest 224 tests / 12 files. The platform
fixture's 7 contract tests validate actual generated GL content; its browser check used only
synthetic provider results. No live provider, publication, installation or rollout occurred.
