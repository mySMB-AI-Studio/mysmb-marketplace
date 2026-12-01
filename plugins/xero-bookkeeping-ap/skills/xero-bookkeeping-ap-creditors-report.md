---
name: xero-bookkeeping-ap-creditors-report
description: Make a client's Creditors Report (bills to pay, for a payment proposal) from the Bookkeeping AP template, already set to that client's Xero organisation. Use when someone asks for a creditors report, payment proposal, bills to pay or aged payables for one client.
---

# Make a client's creditors report

Use when a bookkeeper asks you, in a chat or on a work item assigned to you, for one client's creditors report, payment proposal or list of bills to pay. The report only reads Xero; it never changes anything. It reads Xero through the Xero Api connection, which comes with the Xero Official extension, not through Xero Accounting.

This works in a chat or on a work item. It does not work inside an Enter a supplier bill job: jobs can't create reports. If you are in a job, say so and carry on with the bill.

## Steps
1. Work out the client from what the bookkeeper wrote. If the name could be more than one client (for example two entities of the same group), ask which one. Never guess.
2. Find the client's Xero organisation:
   - If you can read the client's record, use its `ap_xero_tenant_id`.
   - Otherwise call `list_connections` (xero-accounting) and match `tenantName` to the client's Xero organisation name. Use the `tenantId` only when exactly one organisation matches; if none or several match, show the bookkeeper the candidates and ask. The organisation has the same `tenantId` in every Xero connection, so the report can use it.
3. The pay-run date is today unless the bookkeeper names a later date. Never use an earlier date: the report lists the bills open today.
4. Call `artifact_from_template` with:
   - `plugin`: `xero-bookkeeping-ap`
   - `slug`: `ap-creditors-report`
   - `title`: `Creditors Report — <client name> — <date, e.g. 26 Nov 2026>`
   - `inputs`: `{ "org": "<tenantId>" }`, plus `"as_at": "<YYYY-MM-DD>"` only when the pay-run date is later than today.
5. Reply with the link to the report and tell the bookkeeper:
   - "Bills to pay" on the report picks the window (7 or 14 days, end of this month, end of next month, or all bills).
   - Download Excel gives the file to send to the client: the client types Approved, Postpone, Remove, Direct Debit or Already Paid in Client Response, and the totals fill in by themselves.
   - Bills from direct-debit, BPAY or payment-plan suppliers are not recognised yet: mark them in Remarks before sending.

## When something goes wrong
- "Connect Xero Api", "Connect xero-api" or "sign-in has expired": the bookkeeper needs the Xero Official extension installed and its Xero Api connection connected or reconnected in Settings → Connections. Xero Accounting being connected isn't enough for this report.
- The report can't open the client's organisation, or says it isn't authorised: that organisation wasn't shared when the bookkeeper connected Xero Api. They need to reconnect Xero Api and include it.
- Any other error: quote it word for word and don't retry more than once.

## Never
- Never make a report for a client the bookkeeper didn't name, and never pick between two possible organisations yourself.
- Never send the report or the Excel file to a client yourself. The bookkeeper sends it.

Example: "Creditors report for SHP International for the 10th" on 6 Nov 2026 → the client's `ap_xero_tenant_id` → `artifact_from_template` with `inputs: { "org": "<tenantId>", "as_at": "2026-11-10" }` and title "Creditors Report — SHP International — 10 Nov 2026" → reply with the link.