# MYOB Reporting Studio

Live MYOB reports for the Reports library. Each report reads the connected MYOB company file every time it opens, so the figures are always current, and it checks its own figures against MYOB's other reports and shows the result in a banner at the top. Nothing is written back to MYOB.

There is no agent in this extension. People open the reports from **Reports → From your plugins** ("Use this report"), or ask mySidekick, which loads this extension's skills.

## What's included

### Connectors

- **myob-accounting** (the mySMB MYOB connector). Every live report reads from its tools.

### Report templates (30)

| Report | MYOB Reports Prompt Library | Template | Also opens as |
|---|---|---|---|
| MYOB Aged Payables | M40 | `unpaid-bills` | Ageing method = Days since due date (M40) |
| MYOB Aged Receivables | M32 | `unpaid-invoices` | Ageing method = Days since due date (M32) |
| MYOB Balance Sheet | M02 | `balance-sheet` |  |
| MYOB Bank Reconciliation Status | M17 | `myob-bank-reconciliation-status` |  |
| MYOB Bank Transactions | M16, M18 | `bank-transactions` | Coding (M18) |
| MYOB Budget vs Actual | M01 | `budget-management` |  |
| MYOB Business Overview | M00 | `dashboard` |  |
| MYOB Customer Transactions | M37 | `customer-transactions` |  |
| MYOB Exceptions Dashboard | M59, M33, M34, M41, M42 | `exceptions-dashboard` | Receivables Reconciliation (M33; its exceptions, M34, are in the review), Payables Reconciliation (M41; M42 in the review) |
| MYOB General Ledger | M08, M09, M11, M15 | `general-ledger` | Journal Entries (M09), Categories Transactions (M11), Bank Activity (M15) |
| MYOB GST Summary (BAS) | M06, M07, M61 | `gst-summary` |  |
| MYOB Item Sales | M36, M39, M49 | `item-sales` | Item Sales Analysis (M49), Customer Sales (Detail) (M36) |
| MYOB Items Register | M50 | `items-register` |  |
| MYOB Job Profit and Loss | M53, M54 | `job-profit-and-loss` | Job Profit and Loss Comparison (M54) |
| MYOB Job Transactions | M55, M56, M57, M58 | `job-transactions` | Job Activity (M56), Job Exceptions (M57, M58) |
| MYOB Leave Balance | M28, M29 | `leave-balance` |  |
| MYOB Payroll Summary | M20, M21, M22, M23, M25, M26, M27, M30 | `myob-pay-run-history` | Payroll Register (M21, M22), Payroll summary (M20), Accrual by Fund (M25, M26), Superannuation Payments (M27), Pay Item Transactions (M30) |
| MYOB Profit and Loss | M04 | `profit-and-loss` |  |
| MYOB Purchase Register | M43, M46 | `purchase-register` | Supplier Purchases (M43) |
| MYOB Report Pack | M60 | `myob-report-pack` |  |
| MYOB Reports Catalogue | M63 | `myob-reports-catalogue` |  |
| MYOB Sales Register | M35, M38 | `sales-register` | Customer Sales (M35) |
| MYOB Statement of Cash Flows | M05, M19 | `myob-statement-of-cash-flows` |  |
| MYOB Stock on Hand | M47, M48, M51, M52 | `stock-on-hand` | Reorder (M47), Item List (M51), Inventory Value Reconciliation (M52) |
| MYOB Supplier Purchases (Detail) | M44 | `myob-supplier-purchases-detail` |  |
| MYOB Supplier Transactions | M45 | `supplier-transactions` |  |
| MYOB Taxable Payments Annual Report | M14 | `taxable-payments-annual-report` |  |
| MYOB Timesheets | M24 | `timesheets` |  |
| MYOB Trial Balance | M03, M10 | `trial-balance` | Categories List (M10) |
| MYOB Unpaid & Aged Accounts | M32, M40 together | `unpaid-aged-accounts-myob` | |

Five were renamed on 2 Dec 2026 and keep their template folders: MYOB Dashboard is now **MYOB Business Overview**, Unpaid Invoices and Unpaid Bills are **MYOB Aged Receivables** and **MYOB Aged Payables**, Pay Run History is **MYOB Payroll Summary**, and Budget Management is **MYOB Budget vs Actual**.

#### Retired on 2 Dec 2026 (lean template plan)

22 templates were retired. Reports people already made from them keep working (a report is a copy), and the foundation and `myob-schedule-report` send a request or an older schedule that names a retired template to the report that kept it.

| Retired template | Now |
|---|---|
| MYOB Aged Receivables (M32) · `aged-receivables` | MYOB Aged Receivables: Ageing method = Days since due date |
| MYOB Aged Payables (M40) · `aged-payables` | MYOB Aged Payables: Ageing method = Days since due date |
| MYOB Customer Sales (M35) · `customer-sales` | MYOB Sales Register: Report = Customer sales |
| MYOB Supplier Purchases (M43) · `supplier-purchases` | MYOB Purchase Register: Report = Supplier purchases |
| MYOB Item Sales Analysis (M49) · `item-sales-analysis` | MYOB Item Sales: Report = Item sales analysis |
| MYOB Customer Sales (Detail) (M36) · `myob-customer-sales-detail` | MYOB Item Sales: Report = Customer sales (detail) |
| MYOB Payroll Register (M21, M22) · `payroll-register` | MYOB Payroll Summary: Report = Payroll register |
| MYOB Payroll Summary (M20) · `payroll-summary` | MYOB Payroll Summary: Report = Payroll summary |
| MYOB Accrual by Fund (M25, M26) · `accrual-by-fund` | MYOB Payroll Summary: Report = Accrual by fund |
| MYOB Superannuation Payments (M27) · `myob-superannuation-payments` | MYOB Payroll Summary: Report = Superannuation payments |
| MYOB Pay Item Transactions (M30) · `pay-item-transactions` | MYOB Payroll Summary: Report = Pay item transactions |
| MYOB Journal Entries (M09) · `journal-entries` | MYOB General Ledger: Report = Journal entries |
| MYOB Categories Transactions (M11) · `categories-transactions` | MYOB General Ledger: Report = Category transactions |
| MYOB Categories List (M10) · `categories-list` | MYOB Trial Balance: Report = Categories list |
| MYOB Coding (M18) · `coding` | MYOB Bank Transactions: Report = Coding |
| MYOB Reorder (M47) · `reorder` | MYOB Stock on Hand: Report = Reorder |
| MYOB Item List (M51) · `item-list` | MYOB Stock on Hand: Report = Item list |
| MYOB Inventory Value Reconciliation (M52) · `inventory-value-reconciliation` | MYOB Stock on Hand: Report = Inventory value reconciliation |
| MYOB Job Profit and Loss Comparison (M54) · `job-profit-and-loss-comparison` | MYOB Job Profit and Loss: Report = Jobs side by side |
| MYOB Job Activity (M56) · `job-activity` | MYOB Job Transactions: Report = Job activity by category |
| MYOB Job Exceptions (M57, M58) · `job-exceptions` | MYOB Job Transactions: Report = Job exceptions |
| MYOB Cash Movement (M05) · `cash-movement` | MYOB Statement of Cash Flows: the same movements, laid out by operating, investing and financing activities (the Report Pack keeps a Cash movement page) |

#### Retired on 3 Dec 2026 (lean template plan, step 3)

Four more templates were retired, on the same terms: reports already made keep working, and the foundation and `myob-schedule-report` redirect a request or an older schedule that names one.

| Retired template | Now |
|---|---|
| MYOB Receivables Reconciliation (M33, M34) · `receivables-reconciliation` | MYOB Exceptions Dashboard: Report = Receivables reconciliation with tax. The exceptions (M34) are the Receivables reconciliation exceptions check in its Transaction review |
| MYOB Payables Reconciliation (M41, M42) · `payables-reconciliation` | MYOB Exceptions Dashboard: Report = Payables reconciliation with tax. The exceptions (M42) are in its Transaction review |
| MYOB Bank Activity (M15) · `bank-activity` | MYOB General Ledger: Report = Bank activity (opening balance, money in and out with a running balance, closing balance, per bank and credit-card account) |
| MYOB Contacts (M12) · `contacts` | No template: a contact list, not a report. mySidekick reads MYOB's contacts; customer and supplier balances are in MYOB Aged Receivables and MYOB Aged Payables |

Every report has a company-file picker (when the connection reaches several files), period and accounting-basis controls, a choice of detail level, MYOB or mySMB styling, Download PDF and Download Excel. The window's Download and Share save a frozen snapshot. At the Summary detail level, payroll reports leave each employee's pay out of the page and the Excel file.

**MYOB Unpaid & Aged Accounts** puts what customers owe and what the business owes side by side, aged by days past the due date, with a review-only email draft per contact: nothing is sent from the report, and nothing in MYOB changes. Since 1 Dec 2026 it's a kit report like the others, rebuilt from Neil Simon's hand-built version. It no longer ships in `myob-accounting`.

### Without a template

- **Journal Security Audit (M13)** and **Workers Compensation — Estimation of wages (M31)**: MYOB's API doesn't expose these, so mySidekick builds a frozen page from the MYOB export the user attaches.
- **Custom reports (M62)**: a guide. mySidekick saves any template with the user's own settings as a named live report.
- **Contacts (M12)**: mySidekick lists MYOB's contacts in chat; the balances are in the aged reports.

### Skills (36)

- **`myob-report-foundation`**: how to make any of the reports, the controls, the validation rules and the connector facts. Load it first.
- **One skill per report** (the template's name, or `myob-…` for newer ones): its inputs, defaults, checks and tested report. mySidekick uses them to create a report from its template with `artifact_from_template`.
- **`myob-schedule-report`**: make a report again on a schedule, through mySidekick's scheduled tasks (LIB-003).
- **`myob-report-to-workq`**: turn what a report flags into WorkQ items (LIB-006).

## Configuration

No configuration variables are required.

## Maintaining it

The templates and skills are generated from `scripts/myob-reporting-kit` (see its README): change the kit, run its tests, regenerate, then open a PR. Publish from `dev` in the Console. Pull it into the Developer Instance after a change on `dev`, and don't save it there before that Pull: a save commits the Developer Instance's older copy over `dev`.
