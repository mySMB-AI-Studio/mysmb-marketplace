# Client Report Analytics: report kit (source, tests, generator)

This folder is the source of `plugins/client-report-analytics`: its report templates (`reports/<slug>/report.json` + `report.html`), and its skills (it has no agent since 2026-11-12; the separate `client-report-analytics-agent` package uses its templates). Change the source here and regenerate; never hand-edit the generated files.

> **Don't save this extension in the Developer Instance until it has been Pulled after your change.** A save commits the Developer Instance's copy over dev. Pull keeps `reports/` since myHubV2's report component kind (late October 2026); on 12 Nov 2026 a Pull imported all 39 templates. Change it here, then publish from dev in Admin Center.

## Design

- **One template per platform per report.** The host hydrates every binding on open and allows at most 12 bindings, and one platform's report already needs most of them, so each report (Wave 1: CRA-01 / CRA-05 / CRA-07; Wave 2: CRA-03 / CRA-04 / CRA-06 / CRA-11; live checks: CRA-02 / CRA-08 / CRA-09 / CRA-10) ships as `client-xero-…`, `client-myob-…` and `client-quickbooks-…`. Same layout, sections, checks and controls on all three. The exception is CRA-14 (Ledger User Activity): it has no templates at all — it is a skill-only router to the QuickBooks and MYOB Reporting Studios' own export-based audit-log skills, because Xero has no org-wide audit log to report on in the first place.
- **The `workspace` built-in report server.** A first CRA-15 (Workspace User Activity) bound `{ mcp: 'workspace', name: 'workq_activity' }`; it was retired after live QA on 13 Oct 2026, because that data is workspace-wide counts per user with no client link. The CRA-15 box now routes to the platform's built-in Workspace Activity report.
- **Built on the platform kits, not copies of them.** `engines.js` assembles each document from that platform's own skeleton, stylesheet and engine in `scripts/{xero,myob,quickbooks}-reporting-kit/` (read in place; for Xero, pruned with its `kit-prune.js` and stamped with its self-check sum). The output is byte-identical to what each kit's `build.js` produces for the same config. So a Client Report Analytics report behaves exactly like the platform's library reports: client picker (LIB-002), presets, refetch of only the affected bindings, 429 retry, checks banner, snapshot mode, dark theme, Excel / PDF, `bundle.inputs`. The house style defaults to mySMB (Prompt Library v1.1, Branding tab); the platform styling stays under Customise.
- **Live checks (CRA-02 Data Quality, CRA-08 Client Queries, CRA-09 Health Check, CRA-10 GST Check).** These run the checks engine's rules (`scripts/bookkeeping-kit/src/lib/checks.py`, ported to `shared/live-checks.js`) on the client's ledger as the report opens.
  - Each platform's `<platform>/live-checks.inc.js` turns its own tool responses into a neutral ledger. The views (`shared/live-views.js` + `shared/views/<view>.js`) are the same on every platform.
  - A check a platform can't answer reads N/A with the reason. Register (ABR) checks and checks that compare with the last run read "runs overnight". Neither is ever shown as passed.
  - Each config pulls these files in with `/* @include <path> */` lines. `build.js` expands them and compacts them with esbuild.
  - These four templates are never written by the agent (they're opened with Use this report, or copied with `artifact_from_template`), so the 35,000-token limit, whose reason is the agent writing a whole document in one turn, is raised for them. The caps are Xero 40,000, MYOB 47,000 and QuickBooks 46,000; the MYOB and QuickBooks kits go in whole, not pruned like the Xero kit.
- **Time and estimates from the client's own file.**
  - CRA-12 Actual Time reads Xero Projects time entries, MYOB timesheets and QuickBooks time activities. That's the client's staff time, not the practice's.
  - CRA-13 Estimate Accuracy:
    - on Xero, each Xero Projects task's time estimate against the time logged on it, and each project's estimate against its time and expenses;
    - on QuickBooks, estimates against the invoices raised from them, in dollars.
    - MYOB's API has no job budgets or quotes linked to invoices, so the MYOB box routes to the MYOB Reporting Studio's MYOB Budget vs Actual (`ROUTE` in the catalogue).
  - **The Xero versions bind a second connector, `xero-projects-api`** (Xero Official's Xero Projects API connector, its own sign-in, scope `projects.read`; was the `xero-projects` MCP server until Dec 2026). Its `list_time_entries` and `list_tasks` take one project per call. A report can only pass text, so each runs once per project after the projects load (`cfg.fan`, up to 40 projects). An internal `project` input is set per call.
    - Time entries come back as UTC instants. Adding 13 hours puts each one on its own local date, from UTC−10 to UTC+13.
    - A snapshot can't hold the per-project calls, so it says so.
  - CRA-15 has no template: the catalogue box routes to the platform's built-in Workspace Activity report, which covers the whole workspace.
- **Nobody writes report code.** Skills tell mySidekick (and the Client Reporting Agent's own skills tell it) to call `artifact_from_template` (myHubV2 dev and qa; not uat or master on 6 Oct 2026) with `plugin: "client-report-analytics"`, the slug and the inputs the request changes. `gen-ext.js` writes each skill's input table from the real manifests.
- **CRA-00 catalogue** (`catalogue/client-catalogue.js`) is a small standalone document: its only live data is the client list from the viewer's own connections. Boxes start from "Use this report" on a template or by asking mySidekick (decision D5); there is no "latest saved instance" lookup, no sparkline and no client-portal toggle (Workspace has none).
- **CRA-16** routes to the three Reporting Studio extensions' templates (`libraries.json`, written by `mk-libraries.js` from `plugins/*-reporting-studio/reports`). Their client inputs are `org` (Xero) and `company_file` (MYOB); QuickBooks has none (one company per connection).

## Commands

```bash
npm install                 # once, here and in the three platform kits
node test.js [platform]     # every <platform>/*.test.js (catalogue, xero, myob, quickbooks)
node mk-libraries.js        # refresh libraries.json when a studio adds, renames or retires a template (RETIRED and TITLES in it)
node gen.js                 # templates → plugins/client-report-analytics/reports
node gen-ext.js             # skills and plugin.json content (no agent)
npx tsx check-reports.mts   # myHubV2's validators on every manifest, built document and template
cd ../.. && npx tsx scripts/validate.ts
```

Open a PR only when `node test.js`, `check-reports.mts` and `validate.ts` all pass.

## What is where

| File | What it is |
|---|---|
| `reports.js` | Every template: slug, title, description, tags, CRA id. The catalogue, skills and tests read it. |
| `engines.js` / `build.js` | Assemble `<platform>/<id>.cfg.js` with that platform's kit → `out/<platform>-<id>.html`. |
| `harness.js` | jsdom + a mock `MyHubReport` that behaves like the host (manifest params, defaults, unknown inputs rejected, `getData`, snapshot mode, a pinned clock per platform). Same contract as the platform kits' harnesses. |
| `<platform>/<id>.cfg.js` + `.manifest.json` + `.test.js` | One report: config, `dataBindings`, tests on the platform kit's fixtures / ledger (so ties hold by construction and tampering must fail). |
| `catalogue/` | CRA-00: builder, manifest, tests. |
| `gen.js` · `gen-ext.js` · `mk-libraries.js` | Generators (above). |
| `check-reports.mts` | myHubV2's own validators (the Xero kit's verbatim copy of `packages/shared/src/artifacts/report-bindings.ts`). |

## Platform facts relied on (verified 6 Oct 2026)

- Hydrate: every binding on open, 60 requests a minute per user, ≤ 12 bindings and ≤ 8 inputs per report (`apps/web/src/app/api/artifacts/[id]/hydrate/route.ts`, `report-bindings.ts`).
- `artifact_from_template` copies an installed extension's template and sets declared input defaults (`apps/web/src/lib/agent/tools/artifact-sdk-tools.ts`), on myHubV2 dev and qa.
- Connector tools on myhub-mcp-servers `origin/dev` = `origin/staging` (what QA calls): xero-accounting 126, myob-accounting 51 (with `myob_company_file_id`), quickbooks-accounting entity + report tools. master has fewer (Xero 120, MYOB 29, no MYOB company-file override), so MYOB per-file reports are not production-ready.
- QuickBooks is one company per connection.
