# Xero Official

Connects Workspace to **Xero's own hosted MCP server** (`https://api.xero.com/mcp/v1`, HTTP transport), the URL in Xero's
Remote MCP docs (developer.xero.com/documentation/guides/remote-mcp/overview). The server publishes OAuth
protected-resource metadata at `https://api.xero.com/.well-known/oauth-protected-resource/mcp/v1`.

## Configuration

Xero's hosted server uses Xero's normal OAuth 2.0 sign-in (`identity.xero.com`) and does not support dynamic
client registration, so every client needs an app registered in the Xero developer portal. This plugin uses
**mySMB's** registered Xero app through `connection.serverClientEnv`:

| Tenant env var | Meaning |
| --- | --- |
| `XERO_MCP_OAUTH_CLIENT_ID` | Client ID of mySMB's Xero app for this environment |
| `XERO_MCP_OAUTH_CLIENT_SECRET` | Its client secret (Container App secret `xero-mcp-oauth-client-secret`) |

When both are set on the tenant, **Connect** goes straight to Xero's sign-in. When they are not, the user is
asked for their own app's Client ID and Secret (bring-your-own-app fallback).

The Xero app must list each Workspace environment's callback as a redirect URI:

- QA: `https://qa-workspace.myimpact.group/api/user/connections/oauth/callback`
- UAT: `https://uat-workspace.myimpact.group/api/user/connections/oauth/callback`
- Production: `https://workspace.myimpact.group/api/user/connections/oauth/callback`

Shared (admin) connections use `/api/admin/service-connections/oauth/callback` on the same hosts.

## Scopes and tools

Xero's server has 39 Accounting tools (18 read, 21 write); each tool needs its own scope, and an agent can only
call tools whose scope the connection was granted. Requested scopes (all from the server's published
`scopes_supported`): `openid profile email offline_access accounting.settings accounting.settings.read
accounting.invoices.read accounting.contacts.read accounting.banktransactions.read accounting.payments.read
accounting.manualjournals.read accounting.reports.aged.read accounting.reports.balancesheet.read
accounting.reports.profitandloss.read accounting.reports.trialbalance.read`.

Write scopes (`accounting.invoices`, `accounting.contacts`, `accounting.banktransactions`, `accounting.payments`,
`accounting.manualjournals`) are not requested yet; add them when an agent that writes moves to this connector.
Xero's tools don't ask for confirmation before writing, so an agent must confirm with the user first.

Access to real (non-demo) organisations needs mySMB's Xero app to be on Xero's Core plan or above.

## Xero API connector (tiles, reports, automations)

This extension also ships the **Xero API** API connector (`.api.json`, name `xero-api`): 64 read operations straight
to Xero's Accounting API, named and shaped like the retiring `xero-accounting` MCP tools, so a tile, report or
automation moves over by changing its connector name only. Agents can't use an API connector (the platform refuses
one); they use the MCP server above. It connects separately from the MCP server, through the same mySMB Xero app
(`XERO_MCP_OAUTH_CLIENT_ID` / `XERO_MCP_OAUTH_CLIENT_SECRET`), with read scopes for transactions, contacts, settings,
reports, journals, budgets and attachments.

Only one extension can own an API connector, so every Xero extension binds to `xero-api` from here; this extension
has to be installed wherever those tiles, reports and automations run.

`get_attachment` downloads one attachment of a record (`hostType`, `hostId`, `fileName` from `list_attachments`), such as the bill PDF Hubdoc or Dext attached. It asks Xero for `application/pdf` and returns `{contentType, base64}` (4 Dec 2026, for Bookkeeping AP's "Find new bills in Xero").

## Xero Projects API connector (tiles, reports, automations)

A second API connector, **Xero Projects API** (name `xero-projects-api`), reads Xero Projects: `list_projects`,
`get_project`, `list_project_users`, `list_tasks`, `get_task` and `list_time_entries` (plus `list_connections`).
Names and inputs match the retiring `xero-projects` MCP tools, and responses are Xero's raw JSON, so a report moves
over by changing its connector name only. It is read-only and has its own sign-in with just `projects.read`, so
people who only need accounting reports are never asked for Projects access (and the reverse). Same mySMB Xero app
and redirect URLs as above.

## Xero Payroll AU API connector (tiles, reports, automations)

A third API connector, **Xero Payroll AU API** (name `xero-payroll-au-api`), reads Australian payroll from the Xero
Payroll AU API. Every operation is read-only and returns Xero's raw JSON (`/Date()/` dates; lists 100 a page):

- employees: `list_employees` (filter with `where`, e.g. `Status=="ACTIVE"`) and `get_employee`;
- pay runs: `list_pay_runs` (totals only) and `get_pay_run` (with its payslips); `get_payslip` (earnings lines with hours);
- `list_timesheets`, `list_leave_applications`, `list_pay_items` and `list_payroll_calendars`;
- `list_connections`.

It replaces the Accounting API Employees endpoint, which Xero removed in November 2025, and the retiring
`xero-payroll-au` MCP for reports: Xero Reporting Studio's GST Summary (BAS), Month-End Task List and Payroll Summary
for Client read it (2 Dec 2026). Operation names and inputs (`payRunId`, `payslipId`) match the `xero-payroll-au` MCP
tools, so a caller moves by changing its connector name. The MCP's computed tools (`get_payroll_processing`,
`get_timesheet_approval_check`, …) have no equivalent here: build them from these reads, as the Payroll Summary does.

It has its own sign-in with only payroll read scopes (`payroll.employees.read`, `payroll.payruns.read`,
`payroll.payslip.read`, `payroll.timesheets.read`, `payroll.settings.read`), so people who never need payroll data are
not asked for it. A connection made before 2 Dec 2026 has only `payroll.employees.read`: it must sign in again before pay
runs, payslips, timesheets or pay items load. An organisation without Xero Payroll answers 404 "Payroll has not been
provisioned"; callers should treat that as "no payroll", not as a failure. Same mySMB Xero app and redirect URLs as above.

`xero-api` no longer lists operations Xero no longer serves to this app: employees (moved here), expense claims and
receipts (Xero is retiring Classic Expenses; new Xero Expenses claims are bills, so read them with `list_invoices`),
and payment services (certified payment partners only).

## Xero Assets API connector (tiles, reports, automations)

A fourth API connector, **Xero Assets API** (name `xero-assets-api`), reads and registers fixed assets through the Xero
Assets API (`assets.xro/1.0`). Responses are Xero's raw JSON, which for this API is camelCase, with lists as
`{pagination, items}`:

- `list_assets` (`status` is required: `Draft`, `Registered` or `Disposed`; `page`, `pageSize` up to 500, `orderBy`,
  `sortDirection`, `filterBy`) and `get_asset` (`assetId`);
- `list_asset_types` and `get_asset_settings`;
- `create_asset` (write): registers an asset from Xero's Asset body (`assetName` required). Confirm with the person
  first; Xero doesn't ask;
- `list_connections`.

It replaces the retiring `xero-assets` MCP. Operation names and inputs match its tools, so a caller moves by changing
its connector name. Xero Reporting Studio's Month-End Task List and Bookkeeping for Xero's Asset lookups automation
read it (2 Dec 2026). It has its own sign-in with `assets` and `assets.read`, so people who never need fixed assets
aren't asked for them. Same mySMB Xero app and redirect URLs as above.
