# Xero Reporting Studio

Live Xero reports for the Reports library. Each report reads the connected Xero organisation every time it opens, so the figures are always current, and it checks its own figures against Xero's other reports and shows the result in a banner at the top. Nothing is written back to Xero.

There is no agent in this extension. People open the reports from **Reports → From your plugins** ("Use this report"), or ask mySidekick, which loads this extension's skills.

## What's included

### Connectors

- **xero-api** (the Xero API connector, shipped by the **Xero Official** extension). Every report reads from its operations, so Xero Official must be installed and its **Xero Api** connection connected. This extension ships no connector of its own.
- **xero-official** (also from Xero Official). mySidekick only calls its `get_connected_tenants` to find the organisation a report should open on. It reads no figures in the chat; each report reads its own data when it opens.
- **Xero GST Summary (BAS)** also reads Xero Payroll (AU) when that connector is installed and connected. Without it, those sections say "not connected" and the rest of the report still works.
- **Xero Month-End Task List** also reads Xero Payroll (AU) and Xero Assets when those connectors are installed and connected. Without them, those sections say "not connected" and the rest of the report still works.

### Report templates (23)

| Report | Xero Reports Prompt Library | Template |
|---|---|---|
| Xero GST Summary (BAS), with the GST reconciliation in its By tax rate view | P05 | `xero-activity-statement` |
| Xero Aged Payables | P09 | `xero-aged-payables` |
| Xero Aged Receivables | P08 | `xero-aged-receivables` |
| Xero Balance Sheet | P07 | `xero-balance-sheet` |
| Xero Bank Reconciliation Status | Added | `xero-bank-reconciliation-status` |
| Xero Budget vs Actual | Added | `xero-budget-vs-actual` |
| Xero Business Health Scorecard | P14 | `xero-business-health-scorecard` |
| Xero Business Overview | P01 | `xero-business-overview` |
| Xero Cash Flow Forecast (Xero's Cash flow manager) | P13 | `xero-cash-flow-manager` |
| Xero Cash Summary | P10 | `xero-cash-summary` |
| Xero Exceptions Dashboard | Added | `xero-exceptions-dashboard` |
| Xero General Ledger | Added | `xero-general-ledger` |
| Xero Month-End Task List | Added | `xero-month-end-task-list` |
| Xero Payroll Summary for Client | Added | `xero-payroll-summary-for-client` |
| Xero Performance Overview | P11 | `xero-performance-overview` |
| Xero Profit and Loss | P06 | `xero-profit-and-loss` |
| Xero Purchases Overview | P03 | `xero-purchases-overview` |
| Xero Report Pack | Added | `xero-report-pack` |
| Xero Reports Catalogue | P04 | `xero-reports-catalog` |
| Xero Sales Overview | P02 | `xero-sales-overview` |
| Xero Sales Register | Added | `xero-sales-register` |
| Xero Trial Balance | Added | `xero-trial-balance` |
| Xero Unpaid & Aged Accounts | Added | `unpaid-aged-accounts-xero` |

Every report has an organisation picker (when the connection reaches several organisations), period and accounting-basis controls, a choice of detail level, Xero or mySMB styling, Download PDF and Download Excel. The window's Download and Share save a frozen snapshot.

What the Xero API doesn't hold is shown as "N/A — not in source": for example the lodged activity statement (the GST Summary works it out from transactions instead) and Xero's Analytics widgets.

**Retired templates (2 Dec 2026).** Three templates were retired because another report covers them: Profit and Loss by Tracking Category (use Xero Profit and Loss → Columns by tracking category), Cash Position (P12: use Xero Cash Flow Forecast, and Xero Cash Summary for cash in and out by month) and Visualise (P15: use Xero Performance Overview, and Xero Business Health Scorecard for ratios). Reports already made from them keep working. A schedule that names one builds the replacement (see `xero-schedule-report`).

**Lean template set, 3 Dec 2026.** GST Reconciliation was retired: its GST by tax rate and the reconciliation to the GST account are now the **By tax rate** view of Xero GST Summary (BAS). Cash Flow Manager is now called **Xero Cash Flow Forecast**, the same name as QuickBooks; its template name `xero-cash-flow-manager` is unchanged, so the Workspace updates it in place. Reports already made keep their old titles.

**Xero Unpaid & Aged Accounts** puts receivables and payables side by side for one organisation, as at today: each contact's open invoices or bills (less unallocated credits, as in Xero) aged by days past the due date, tied to Accounts Receivable and Accounts Payable on the Trial Balance. Each contact has a **Draft email** button: a payment reminder (customers) or a note listing the bills being processed (suppliers), signed with the organisation's name, to review and open in Outlook or copy. Nothing is sent from the report.

### Skills (26)

- **`xero-report-foundation`**: how to make any of the reports, the controls, the validation rules and the connector facts. Load it first.
- **One skill per report** (the template's name): its inputs, defaults, checks and tested document. mySidekick uses them to create a report from its template with `artifact_from_template`.
- **`xero-schedule-report`**: make a report again on a schedule, through mySidekick's scheduled tasks (LIB-003).
- **`xero-report-to-workq`**: turn what a report flags into WorkQ items (LIB-006).

## Configuration

No configuration variables are required.

## Maintaining it

The templates and skills are generated from `scripts/xero-reporting-kit` (see its README): change the kit, run its tests, regenerate, then open a PR. Publish from `dev` in the Console. Don't edit this extension in the Developer Instance: its copy is older than `dev`, and a save there would put the old copy back on `dev`.

Every template is a kit report, Unpaid & Aged Accounts included (it moved onto the kit on 1 Dec 2026, keeping its template name `unpaid-aged-accounts-xero`). `gen-xero.js` removes any `reports/` folder that isn't a kit family, so add a new report to the kit rather than by hand.
