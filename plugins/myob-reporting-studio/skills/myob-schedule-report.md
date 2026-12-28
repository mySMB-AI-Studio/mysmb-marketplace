---
name: myob-schedule-report
description: Set up a MYOB Reporting Studio report to be made again on a schedule (daily, weekly, monthly or once) and to tell the user when it's ready. Use when the user asks to "send me the P&L every Monday", "schedule a monthly report pack", "refresh this report each week" or "give me the aged receivables on Fridays", or when a scheduled report's template is not found (retired templates).
---
# Schedule a MYOB report

Use when the user wants a MYOB Reporting Studio report made again on a schedule. This works in mySidekick, which has the scheduled-task tools (`schedule_task_create`, `schedule_task_list`, `schedule_task_update`, `schedule_task_delete`). Without them (a reporting agent, or scheduled tasks turned off for the workspace) you can't schedule: say so, and suggest asking mySidekick with the report's name. Never promise a schedule you can't set.

1. **The report:** its template slug in the extension `myob-reporting-studio` is the report skill's name (for example `profit-and-loss`, `unpaid-invoices`, `report-pack`, `myob-pay-run-history`). If unsure, ask, or offer the Reports Catalogue. Never schedule a report the studio doesn't ship.
2. **The client:** the company file: the template's `company_file` input takes its id from `list_company_files`. With one file, leave `company_file` out. One task per client: never mix clients in one task. Ask when more than one could be meant.
3. **When:** daily, weekdays, weekly (which day), monthly (day 1 to 28) or once, at a time of day (24-hour, the user's timezone). If they don't say, use Monday 08:00 for a weekly report and say so.
4. **The period:** keep the template's own rolling period (its defaults, such as last month or this financial year to date), so each run covers the right dates. Set only the inputs the user asked for.
5. Call `schedule_task_create`:
   - `title`: "<report name> — <client>";
   - `preset` and `time`, plus `weekday` (0 = Sunday … 6 = Saturday) or `monthday`;
   - `instruction`: a complete brief, for example: "Create the report with artifact_from_template: plugin myob-reporting-studio, slug profit-and-loss, inputs {"company_file": "<company file id>"}, title '<report name> — <client> — <today's date>'. Then tell me it's ready, with the report's link. If the tool returns an error, tell me the error word for word."
6. Read back what the tool scheduled: the report, the client, when, and the next run.

Each run saves a new copy of the report (the workspace keeps no versions of a report). To change or stop it: `schedule_task_list`, then `schedule_task_update` or `schedule_task_delete`.

Never put passwords, bank details, tax file numbers or anyone's pay in the instruction. Schedule a payroll report only for the payroll officer, at the Summary detail level unless they ask for Detail.

Example: "Send me the aged receivables every Friday at 4pm" → slug `unpaid-invoices`, weekly, weekday 5, 16:00 → `schedule_task_create` → "Scheduled: MYOB Aged Receivables, every Friday at 16:00; the next run is on <date>."

**A retired template.** These templates were retired and another template now covers each one. If a request or a scheduled run names a retired slug, `artifact_from_template` can't find it: create the replacement instead, with the same client input and the replacement's name in the title, then tell the user the schedule names a retired report and offer to update it with `schedule_task_update` (new slug in the instruction).

| Retired slug | Was | Use slug | What to pick |
|---|---|---|---|
| `aged-receivables` | MYOB Aged Receivables (M32) | `unpaid-invoices` | MYOB Aged Receivables: Ageing method = Days since due date (`method` = `Due date`) |
| `aged-payables` | MYOB Aged Payables (M40) | `unpaid-bills` | MYOB Aged Payables: Ageing method = Days since due date (`method` = `Due date`) |
| `customer-sales` | MYOB Customer Sales (M35) | `sales-register` | MYOB Sales Register: Report = Customer sales (display `v` = `customers`) |
| `supplier-purchases` | MYOB Supplier Purchases (M43) | `purchase-register` | MYOB Purchase Register: Report = Supplier purchases (display `v` = `suppliers`) |
| `item-sales-analysis` | MYOB Item Sales Analysis (M49) | `item-sales` | MYOB Item Sales: Report = Item sales analysis (display `v` = `analysis`) |
| `myob-customer-sales-detail` | MYOB Customer Sales (Detail) (M36) | `item-sales` | MYOB Item Sales: Report = Customer sales (detail) (display `v` = `customer`) |
| `payroll-register` | MYOB Payroll Register (M21, M22) | `myob-pay-run-history` | MYOB Payroll Summary: Report = Payroll register (display `v` = `register`) |
| `payroll-summary` | MYOB Payroll Summary (M20) | `myob-pay-run-history` | MYOB Payroll Summary: Report = Payroll summary (display `v` = `summary`) |
| `accrual-by-fund` | MYOB Accrual by Fund (M25, M26) | `myob-pay-run-history` | MYOB Payroll Summary: Report = Accrual by fund (display `v` = `fund`) |
| `myob-superannuation-payments` | MYOB Superannuation Payments (M27) | `myob-pay-run-history` | MYOB Payroll Summary: Report = Superannuation payments (display `v` = `super`) |
| `pay-item-transactions` | MYOB Pay Item Transactions (M30) | `myob-pay-run-history` | MYOB Payroll Summary: Report = Pay item transactions (display `v` = `items`) |
| `journal-entries` | MYOB Journal Entries (M09) | `general-ledger` | MYOB General Ledger: Report = Journal entries (display `v` = `journal`) |
| `categories-transactions` | MYOB Categories Transactions (M11) | `general-ledger` | MYOB General Ledger: Report = Category transactions (display `v` = `category`) |
| `categories-list` | MYOB Categories List (M10) | `trial-balance` | MYOB Trial Balance: Report = Categories list (display `v` = `list`, display `zeros` = `1`) |
| `coding` | MYOB Coding (M18) | `bank-transactions` | MYOB Bank Transactions: Report = Coding (display `v` = `coding`) |
| `reorder` | MYOB Reorder (M47) | `stock-on-hand` | MYOB Stock on Hand: Report = Reorder (display `v` = `reorder`) |
| `item-list` | MYOB Item List (M51) | `stock-on-hand` | MYOB Stock on Hand: Report = Item list (display `v` = `list`) |
| `inventory-value-reconciliation` | MYOB Inventory Value Reconciliation (M52) | `stock-on-hand` | MYOB Stock on Hand: Report = Inventory value reconciliation (display `v` = `recon`) |
| `job-profit-and-loss-comparison` | MYOB Job Profit and Loss Comparison (M54) | `job-profit-and-loss` | MYOB Job Profit and Loss: Report = Jobs side by side (display `v` = `compare`) |
| `job-activity` | MYOB Job Activity (M56) | `job-transactions` | MYOB Job Transactions: Report = Job activity by category (display `v` = `activity`) |
| `job-exceptions` | MYOB Job Exceptions (M57, M58) | `job-transactions` | MYOB Job Transactions: Report = Job exceptions (display `v` = `exceptions`) |
| `cash-movement` | MYOB Cash Movement (M05) | `myob-statement-of-cash-flows` | MYOB Statement of Cash Flows: the same movements, laid out by operating, investing and financing activities (the Report Pack keeps a Cash movement page) |
| `receivables-reconciliation` | MYOB Receivables Reconciliation (M33, M34) | `exceptions-dashboard` | MYOB Exceptions Dashboard: Report = Receivables reconciliation with tax (the exceptions, M34, are in the Transaction review on the default view) (display `v` = `rec`) |
| `payables-reconciliation` | MYOB Payables Reconciliation (M41, M42) | `exceptions-dashboard` | MYOB Exceptions Dashboard: Report = Payables reconciliation with tax (the exceptions, M42, are in the Transaction review on the default view) (display `v` = `pay`) |
| `bank-activity` | MYOB Bank Activity (M15) | `general-ledger` | MYOB General Ledger: Report = Bank activity (pick one account above the report, or leave it on all bank and credit-card accounts) (display `v` = `bank`) |
| `contacts` | MYOB Contacts (M12) | `unpaid-invoices` | MYOB Aged Receivables: customer balances (supplier balances: MYOB Aged Payables, `unpaid-bills`). A contact list is not a report: answer it from `list_contacts` in chat, without a template |
