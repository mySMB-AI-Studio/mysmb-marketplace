---
name: client-report-analytics-platform-reports
description: CRA-16 Platform-native reports — opens any report of the Xero (P01–P15), MYOB (M00–M63) or QuickBooks (Q00–Q39) report library for the selected client from the reporting-studio extensions. Use when the user asks for a standard platform report for a client (Profit and Loss, Balance Sheet, aged receivables, GST/BAS summary, trial balance, general ledger …) that is not one of the Client Report Analytics reports. The client is a connected Xero organisation, MYOB company file or QuickBooks company, named in full or in part (for example "Irvine Jackson" for Irvine Jackson Pty Ltd); it is never a contact.
---

# CRA-16 Platform-native reports (pass-through)

Use when the user wants one of the platform's own library reports for a client. These templates belong to the Xero, MYOB and QuickBooks Reporting Studio extensions; this skill only routes to them. Do not rebuild them.

1. Confirm the client and the report. Find the client's platform and id with the discovery call (Xero `list_connections`, MYOB `list_company_files`, QuickBooks `qbo_query` `SELECT * FROM CompanyInfo`).
2. Pick the template from that platform's list below (match the title or code; ask if two fit). A report, code or slug in a platform's **Retired** list now lives in the kept template it names: use that slug and tell the user which view to pick.
3. Call `artifact_from_template` with `plugin` = that platform's extension, `slug` = the template slug, `title` = "<Report> — <client name>", and `inputs` = only the client input (Xero `{ "org": "<tenantId>" }`, MYOB `{ "company_file": "<Id>" }`, QuickBooks: none). Leave the period to the template's defaults and tell the user to change the period in the report's controls; if they gave a period and the tool error lists the template's declared inputs, you may retry once with the matching date inputs.
4. If the tool returns template_not_found for a slug in a **Retired** list (for example a schedule set up before the template was retired), retry once with the kept template it names. Otherwise the platform's Reporting Studio extension is not installed or not up to date in this workspace: say "Ask your admin to install or update <Platform> Reporting Studio" and stop. Never hand-write the report.
5. Reply with the report button. The report validates itself; point the user to its checks banner.

### Xero — extension `xero-reporting-studio` (client input `org`)

- P09 Xero Aged Payables: `xero-aged-payables`
- P08 Xero Aged Receivables: `xero-aged-receivables`
- P07 Xero Balance Sheet: `xero-balance-sheet`
- Xero Bank Reconciliation Status: `xero-bank-reconciliation-status`
- Xero Budget vs Actual: `xero-budget-vs-actual`
- P14 Xero Business Health Scorecard: `xero-business-health-scorecard`
- P01 Xero Business Overview: `xero-business-overview`
- P13 Xero Cash Flow Forecast: `xero-cash-flow-manager`. Also covers P12 Xero Cash Position (today's balance and the 30-day projection; for cash in and out by month open Xero Business Overview, for bank balances and debtor and creditor days Xero Performance Overview)
- P10 Xero Cash Summary: `xero-cash-summary`
- Xero Exceptions Dashboard: `xero-exceptions-dashboard`
- Xero General Ledger: `xero-general-ledger`
- P05 Xero GST Summary (BAS): `xero-activity-statement`. Also covers Xero GST Reconciliation (View = By tax rate: GST per tax rate, then the reconciliation to the GST account)
- Xero Month-End Task List: `xero-month-end-task-list`
- Xero Payroll Summary for Client: `xero-payroll-summary-for-client`
- P11 Xero Performance Overview: `xero-performance-overview`. Also covers P15 Xero Visualise (profit, margins and expenses by month; for ratios and KPIs against targets open Xero Business Health Scorecard)
- P06 Xero Profit and Loss: `xero-profit-and-loss`. Also covers Xero Profit and Loss by Tracking Category (Columns by tracking category, then pick the category)
- P03 Xero Purchases Overview: `xero-purchases-overview`
- Xero Report Pack: `xero-report-pack`
- P04 Xero Reports Catalogue: `xero-reports-catalog`
- P02 Xero Sales Overview: `xero-sales-overview`
- Xero Sales Register: `xero-sales-register`
- Xero Trial Balance: `xero-trial-balance`
- Xero Unpaid & Aged Accounts: `unpaid-aged-accounts-xero`

Retired Xero templates (lean report plan, December 2026). Use the kept template instead and tell the user what to pick:

- Xero Profit and Loss by Tracking Category (`xero-tracking-category-pnl`) → Xero Profit and Loss `xero-profit-and-loss`: Columns by tracking category, then pick the category
- P12 Xero Cash Position (`xero-cash-position`) → Xero Cash Flow Forecast `xero-cash-flow-manager`: today's balance and the 30-day projection; for cash in and out by month open Xero Business Overview, for bank balances and debtor and creditor days Xero Performance Overview
- P15 Xero Visualise (`xero-visualise`) → Xero Performance Overview `xero-performance-overview`: profit, margins and expenses by month; for ratios and KPIs against targets open Xero Business Health Scorecard
- Xero GST Reconciliation (`xero-gst-reconciliation-detail`) → Xero GST Summary (BAS) `xero-activity-statement`: View = By tax rate: GST per tax rate, then the reconciliation to the GST account

### MYOB — extension `myob-reporting-studio` (client input `company_file`)

- M40 MYOB Aged Payables: `unpaid-bills`
- M32 MYOB Aged Receivables: `unpaid-invoices`. Also covers M12 MYOB Contacts (customer balances; for supplier balances open MYOB Aged Payables; for the contact list itself, list the MYOB contacts in chat)
- M02 MYOB Balance Sheet: `balance-sheet`
- M17 MYOB Bank Reconciliation Status: `myob-bank-reconciliation-status`
- M16 MYOB Bank Transactions: `bank-transactions`. Also covers M18 MYOB Coding (Report = Coding)
- M01 MYOB Budget vs Actual: `budget-management`
- M00 MYOB Business Overview: `dashboard`
- M37 MYOB Customer Transactions: `customer-transactions`
- M59 MYOB Exceptions Dashboard: `exceptions-dashboard`. Also covers M33 MYOB Receivables Reconciliation (Report = Receivables reconciliation with tax; the exceptions (M34) are in the Transaction review on the default view); M41 MYOB Payables Reconciliation (Report = Payables reconciliation with tax; the exceptions (M42) are in the Transaction review on the default view)
- M08 MYOB General Ledger: `general-ledger`. Also covers M09 MYOB Journal Entries (Report = Journal entries); M11 MYOB Categories Transactions (Report = Category transactions); M15 MYOB Bank Activity (Report = Bank activity, then pick the bank account or leave it on all bank and credit-card accounts)
- M06 MYOB GST Summary (BAS): `gst-summary`
- M39 MYOB Item Sales: `item-sales`. Also covers M49 MYOB Item Sales Analysis (Report = Item sales analysis (by month)); M36 MYOB Customer Sales (Detail) (Report = Customer sales (detail))
- M50 MYOB Items Register: `items-register`
- M53 MYOB Job Profit and Loss: `job-profit-and-loss`. Also covers M54 MYOB Job Profit and Loss Comparison (Report = Jobs side by side)
- M55 MYOB Job Transactions: `job-transactions`. Also covers M56 MYOB Job Activity (Report = Job activity by category); M57 MYOB Job Exceptions (Report = Job exceptions)
- M28 MYOB Leave Balance: `leave-balance`
- M23 MYOB Payroll Summary: `myob-pay-run-history`. Also covers M21 MYOB Payroll Register (Report = Payroll register); M25 MYOB Accrual by Fund (Report = Accrual by fund); M27 MYOB Superannuation Payments (Report = Superannuation payments); M30 MYOB Pay Item Transactions (Report = Pay item transactions)
- M04 MYOB Profit and Loss: `profit-and-loss`
- M46 MYOB Purchase Register: `purchase-register`. Also covers M43 MYOB Supplier Purchases (Report = Supplier purchases)
- M60 MYOB Report Pack: `myob-report-pack`
- M63 MYOB Reports Catalogue: `myob-reports-catalogue`
- M38 MYOB Sales Register: `sales-register`. Also covers M35 MYOB Customer Sales (Report = Customer sales)
- M19 MYOB Statement of Cash Flows: `myob-statement-of-cash-flows`. Also covers M05 MYOB Cash Movement (the same figures laid out by activity; MYOB Report Pack keeps a Cash movement page)
- M48 MYOB Stock on Hand: `stock-on-hand`. Also covers M47 MYOB Reorder (Report = Reorder); M51 MYOB Item List (Report = Item list); M52 MYOB Inventory Value Reconciliation (Report = Inventory value reconciliation)
- M44 MYOB Supplier Purchases (Detail): `myob-supplier-purchases-detail`
- M45 MYOB Supplier Transactions: `supplier-transactions`
- M14 MYOB Taxable Payments Annual Report: `taxable-payments-annual-report`
- M24 MYOB Timesheets: `timesheets`
- M03 MYOB Trial Balance: `trial-balance`. Also covers M10 MYOB Categories List (Report = Categories list)
- MYOB Unpaid & Aged Accounts: `unpaid-aged-accounts-myob`

Retired MYOB templates (lean report plan, December 2026). Use the kept template instead and tell the user what to pick:

- M32 MYOB Aged Receivables (`aged-receivables`) → MYOB Aged Receivables `unpaid-invoices`: Ageing method = Days since due date
- M40 MYOB Aged Payables (`aged-payables`) → MYOB Aged Payables `unpaid-bills`: Ageing method = Days since due date
- M35 MYOB Customer Sales (`customer-sales`) → MYOB Sales Register `sales-register`: Report = Customer sales
- M43 MYOB Supplier Purchases (`supplier-purchases`) → MYOB Purchase Register `purchase-register`: Report = Supplier purchases
- M49 MYOB Item Sales Analysis (`item-sales-analysis`) → MYOB Item Sales `item-sales`: Report = Item sales analysis (by month)
- M36 MYOB Customer Sales (Detail) (`myob-customer-sales-detail`) → MYOB Item Sales `item-sales`: Report = Customer sales (detail)
- M21 MYOB Payroll Register (`payroll-register`) → MYOB Payroll Summary `myob-pay-run-history`: Report = Payroll register
- M20 MYOB Payroll Summary (`payroll-summary`) → MYOB Payroll Summary `myob-pay-run-history`: Report = Payroll summary
- M25 MYOB Accrual by Fund (`accrual-by-fund`) → MYOB Payroll Summary `myob-pay-run-history`: Report = Accrual by fund
- M27 MYOB Superannuation Payments (`myob-superannuation-payments`) → MYOB Payroll Summary `myob-pay-run-history`: Report = Superannuation payments
- M30 MYOB Pay Item Transactions (`pay-item-transactions`) → MYOB Payroll Summary `myob-pay-run-history`: Report = Pay item transactions
- M09 MYOB Journal Entries (`journal-entries`) → MYOB General Ledger `general-ledger`: Report = Journal entries
- M11 MYOB Categories Transactions (`categories-transactions`) → MYOB General Ledger `general-ledger`: Report = Category transactions
- M10 MYOB Categories List (`categories-list`) → MYOB Trial Balance `trial-balance`: Report = Categories list
- M18 MYOB Coding (`coding`) → MYOB Bank Transactions `bank-transactions`: Report = Coding
- M47 MYOB Reorder (`reorder`) → MYOB Stock on Hand `stock-on-hand`: Report = Reorder
- M51 MYOB Item List (`item-list`) → MYOB Stock on Hand `stock-on-hand`: Report = Item list
- M52 MYOB Inventory Value Reconciliation (`inventory-value-reconciliation`) → MYOB Stock on Hand `stock-on-hand`: Report = Inventory value reconciliation
- M54 MYOB Job Profit and Loss Comparison (`job-profit-and-loss-comparison`) → MYOB Job Profit and Loss `job-profit-and-loss`: Report = Jobs side by side
- M56 MYOB Job Activity (`job-activity`) → MYOB Job Transactions `job-transactions`: Report = Job activity by category
- M57 MYOB Job Exceptions (`job-exceptions`) → MYOB Job Transactions `job-transactions`: Report = Job exceptions
- M05 MYOB Cash Movement (`cash-movement`) → MYOB Statement of Cash Flows `myob-statement-of-cash-flows`: the same figures laid out by activity; MYOB Report Pack keeps a Cash movement page
- M33 MYOB Receivables Reconciliation (`receivables-reconciliation`) → MYOB Exceptions Dashboard `exceptions-dashboard`: Report = Receivables reconciliation with tax; the exceptions (M34) are in the Transaction review on the default view
- M41 MYOB Payables Reconciliation (`payables-reconciliation`) → MYOB Exceptions Dashboard `exceptions-dashboard`: Report = Payables reconciliation with tax; the exceptions (M42) are in the Transaction review on the default view
- M15 MYOB Bank Activity (`bank-activity`) → MYOB General Ledger `general-ledger`: Report = Bank activity, then pick the bank account or leave it on all bank and credit-card accounts
- M12 MYOB Contacts (`contacts`) → MYOB Aged Receivables `unpaid-invoices`: customer balances; for supplier balances open MYOB Aged Payables; for the contact list itself, list the MYOB contacts in chat

### QuickBooks — extension `quickbooks-reporting-studio` (no client input: one company per connection)

- Q26 QuickBooks Aged Payables: `quickbooks-aged-payables`
- Q24 QuickBooks Aged Receivables: `quickbooks-aged-receivables`
- Q18 QuickBooks Balance Sheet: `quickbooks-balance-sheet`
- Q08 QuickBooks Budget vs Actual: `quickbooks-budgets`
- Q00 QuickBooks Business Overview: `quickbooks-homepage`. Also covers Q01 QuickBooks Business Feed (last month's Profit and Loss; for trends by month open QuickBooks Performance Overview); Q20 QuickBooks Business Snapshot (income and expenses; for the year-on-year comparison and A/R and A/P ageing open QuickBooks Performance Overview)
- Q07 QuickBooks Cash Flow Forecast: `quickbooks-cash-flow-overview`
- Q16 QuickBooks Client Overview: `quickbooks-client-overview`
- Q25 QuickBooks Customer Sales: `quickbooks-sales-and-customers`
- Q36 QuickBooks Exchange Gains and Losses: `quickbooks-exchange-gains-losses`
- Q09 QuickBooks Forecasts: `quickbooks-forecasts`
- Q23 QuickBooks General Ledger: `quickbooks-general-ledger`
- Q28 QuickBooks GST Summary (BAS): `quickbooks-gst-bas`. Also covers Q15 QuickBooks GST Overview (run it for each period to compare them)
- Q30 QuickBooks Inventory Valuation: `quickbooks-inventory`. Also covers Q14 QuickBooks Inventory Overview (Report = Inventory overview)
- Q06 QuickBooks Performance Overview: `quickbooks-performance-centre`
- Q17 QuickBooks Profit and Loss: `quickbooks-profit-and-loss`
- Q29 QuickBooks Project Profit and Loss: `quickbooks-projects`. Also covers Q13 QuickBooks Projects Overview (Report = Projects overview)
- Q10 QuickBooks Purchases Overview: `quickbooks-expenses-overview`
- Q04 QuickBooks Report Pack: `quickbooks-management-reports`
- Q02 QuickBooks Reports Catalogue: `quickbooks-reports-catalogue`
- Q11 QuickBooks Sales Overview: `quickbooks-sales-overview`. Also covers Q12 QuickBooks Customer Hub (unpaid and overdue invoices; for quotes open QuickBooks Customer Sales, Report = Quotes by Customer)
- Q19 QuickBooks Statement of Cash Flows: `quickbooks-statement-of-cash-flows`
- Q27 QuickBooks Supplier Purchases: `quickbooks-expenses-and-suppliers`
- Q31 QuickBooks Timesheets: `quickbooks-employees-and-time`
- Q22 QuickBooks Trial Balance: `quickbooks-trial-balance`
- QuickBooks Unpaid & Aged Accounts: `unpaid-aged-accounts-quickbooks`

Retired QuickBooks templates (lean report plan, December 2026). Use the kept template instead and tell the user what to pick:

- Q14 QuickBooks Inventory Overview (`quickbooks-inventory-overview`) → QuickBooks Inventory Valuation `quickbooks-inventory`: Report = Inventory overview
- Q13 QuickBooks Projects Overview (`quickbooks-projects-overview`) → QuickBooks Project Profit and Loss `quickbooks-projects`: Report = Projects overview
- Q01 QuickBooks Business Feed (`quickbooks-business-feed`) → QuickBooks Business Overview `quickbooks-homepage`: last month's Profit and Loss; for trends by month open QuickBooks Performance Overview
- Q20 QuickBooks Business Snapshot (`quickbooks-business-snapshot`) → QuickBooks Business Overview `quickbooks-homepage`: income and expenses; for the year-on-year comparison and A/R and A/P ageing open QuickBooks Performance Overview
- Q15 QuickBooks GST Overview (`quickbooks-gst-overview`) → QuickBooks GST Summary (BAS) `quickbooks-gst-bas`: run it for each period to compare them
- Q12 QuickBooks Customer Hub (`quickbooks-customer-hub`) → QuickBooks Sales Overview `quickbooks-sales-overview`: unpaid and overdue invoices; for quotes open QuickBooks Customer Sales, Report = Quotes by Customer
