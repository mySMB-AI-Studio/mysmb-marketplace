---
name: xero-bookkeeping-ar-debtors-report
description: Make a client's debtors report (who owes the client money, aged) from Xero Reporting Studio's Xero Aged Receivables template, set to that client's Xero organisation. Use when someone asks for a debtors report, aged receivables, money owed to a client or a month-end AR report for one client.
---

# Make a client's debtors report

Use when a bookkeeper asks you, in a chat or on a work item assigned to you, for one client's debtors report, aged receivables, month-end AR report or list of customers who owe the client money. The report is Xero Reporting Studio's **Xero Aged Receivables** template: every customer's open invoices, credit notes, overpayments and prepayments, aged, tied to Accounts Receivable, with an Excel download. It only reads Xero; it never changes anything. It reads Xero through the Xero API connection, which comes with the Xero Official extension.

This works in a chat or on a work item. It does not work inside a job: jobs can't create reports. If you are in a job, say so and carry on with the job.

## Steps
1. Work out the client from what the bookkeeper wrote. If the name could be more than one client (for example two entities of the same group), ask which one. Never guess.
2. Find the client's Xero organisation from the client's record: use `ar_xero_tenant_id`, or `ap_xero_tenant_id` if that is blank. If neither is filled in, leave `org` out: the report then opens with its own organisation picker, and you tell the bookkeeper to pick the client there.
3. Work out the "as at" date:
   - a date the bookkeeper names;
   - "month end", "monthly" or a month ("for November"): the last day of that month, or of last month if no month is named;
   - otherwise today.
4. Call `artifact_from_template` with:
   - `plugin`: `xero-reporting-studio`
   - `slug`: `xero-aged-receivables`
   - `title`: `Debtors Report — <client name> — <as at date, e.g. 30 Nov 2026>`
   - `inputs`: `org` (when you have the organisation ID), `as_at` as `YYYY-MM-DD`, and the two filters for the same date, written with the year, month and day as plain numbers:
     - `paid_where`: `Type=="ACCREC" AND FullyPaidOnDate>DateTime(2026,11,30)`
     - `pay_where`: `PaymentType=="ACCRECPAYMENT" AND Date>DateTime(2026,11,30)`
   If the tool refuses the inputs and lists the template's inputs, retry once with only `org`, and tell the bookkeeper to set the date in the report's controls.
5. Reply with the link to the report and tell the bookkeeper:
   - the checks banner shows whether the report ties to Accounts Receivable in Xero;
   - "View as: Client" gives a simpler version to send to the client, and Download Excel gives the file.

## When something goes wrong
- `template_not_found`: Xero Reporting Studio isn't installed or isn't up to date in this workspace. Say "Ask your admin to install or update Xero Reporting Studio" and stop. Never write the report yourself.
- "Connect Xero Api", "Connect xero-api" or "sign-in has expired": the bookkeeper needs the Xero Official extension installed and its Xero Api connection connected or reconnected in Settings → Connections.
- The report can't open the client's organisation, or says it isn't authorised: that organisation wasn't shared when the bookkeeper connected Xero Api. They need to reconnect Xero Api and include it.
- Any other error: quote it word for word and don't retry more than once.

## Never
- Never make a report for a client the bookkeeper didn't name, and never pick between two possible organisations yourself.
- Never send the report or the Excel file to a client or a customer yourself. The bookkeeper sends it.

Example: "Month-end debtors for SHP International" on 3 Dec 2026 → the client's `ar_xero_tenant_id` (or `ap_xero_tenant_id`) → `artifact_from_template` with plugin `xero-reporting-studio`, slug `xero-aged-receivables`, title "Debtors Report — SHP International — 30 Nov 2026", inputs `{ "org": "<tenantId>", "as_at": "2026-11-30", "paid_where": "Type==\"ACCREC\" AND FullyPaidOnDate>DateTime(2026,11,30)", "pay_where": "PaymentType==\"ACCRECPAYMENT\" AND Date>DateTime(2026,11,30)" }` → reply with the link.