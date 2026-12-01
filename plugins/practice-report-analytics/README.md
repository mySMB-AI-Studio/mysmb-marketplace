# Practice Report Analytics

Live, validated reports **across every client** the user's Xero and MYOB connections expose, one row per client, computed server-side. This is Wave 1 of the Practice & Client Report Analytics Reporting Library (practice side, step 2).

| ID | Report | Template |
|---|---|---|
| PRA-00 | Practice Report Catalogue: every practice-wide report as a box | `practice-report-catalogue` |
| PRA-01 | Client Summary Metrics: counts of contacts, accounts, invoices, bills, employees per client | `practice-client-summary` |
| PRA-02 | Sales Summary Metrics: outstanding/overdue, DSO, receipts, per client | `practice-sales-summary` |
| PRA-03 | Purchases Summary Metrics: outstanding/overdue bills, DPO, suppliers, per client | `practice-purchases-summary` |
| PRA-04 | Bank Reconciliation Summary: statement vs ledger, unreconciled lines, per client | `practice-bank-reconciliation-summary` |
| PRA-05 | Banking Summary Metrics: cash in/out, net, unreconciled, per client | `practice-banking-summary` |
| PRA-06 | Financial Overview: revenue, GP, NP, bank balances, AR/AP ageing, per client | `practice-financial-overview` |

Each report fans out across every client: MYOB through the `get_practice_*` tools on the `myob-accounting` connector, Xero inside the report itself (one `xero-api` call per organisation, from Xero Official's API connectors). It recomputes its validation checks on every open, and has PDF/Excel downloads with the mySMB.com brand by default.

**QuickBooks is excluded** from every practice-wide report: it is one company per connection, so there is nothing to consolidate. Its one connected company has its own reports in the Client Report Analytics extension instead.

## Configuration

No configuration variables are required. Users connect Xero and/or MYOB in Settings → Connections: for Xero that is **Xero API** from the Xero Official extension. Client Summary's Employees column also reads **Xero Payroll AU API** (same extension, its own sign-in with just `payroll.employees.read`); without it, or for an organisation without Xero Payroll, that column shows N/A with the reason and the rest of the report is unaffected. The MYOB per-company-file fan-out needs the `myob-accounting` connector's company-file override (dev/staging only as of this writing — see the connector's own notes); MYOB practice reports are not yet production-ready for that reason.

## Maintaining it

The report templates and skills are generated from `scripts/practice-report-analytics-kit` (see its README). **Don't save this extension in the Developer Instance before you Pull it.** A save commits the Developer Instance's copy over dev; Pull keeps `reports/` (myHubV2's report component kind, since late October 2026), so Pull first and the templates survive. Better still, change it in the kit and publish from dev.
