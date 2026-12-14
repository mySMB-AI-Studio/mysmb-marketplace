---
name: expense-claim-checker-scan
description: Review approved reimbursement bills in Xero for duplicates, mis-coding, mixed charges, missing receipts and GST that looks off, and write the findings file. Use in Check expense claims before pay run, while checking this week's claims and when checking again.
---

# Expense claim checks (Xero)

Pull approved, unpaid bills: `list_invoices` with `where: Type=="ACCPAY" AND Status=="AUTHORISED"`, page by page until a page comes back short. Keep the bills with at least one line coded to the reimbursement account (the setting `reimbursementAccountCode`). If the list doesn't show a bill's lines, read the bill in full with `get_invoice`: you need its lines, its tax and its `HasAttachments` flag. Resolve employees with `list_contacts` when the names alone don't settle who is who.

If the reimbursement account isn't set, or more than one account could be it, don't guess: ask for help and list the accounts you can see on this week's approved bills.

## Checks

| Check | What | Severity |
|---|---|---|
| ECC-001 Mis-coded line | The line item's own description doesn't match the nature of the account it's coded to (e.g. "taxi fare" on a "Cleaning" account, even though the account itself is valid) | medium |
| ECC-002 Mixed charges | The bill has another line item on a different account riding alongside the reimbursement line: the full bill amount will be paid, not just the reimbursement portion | medium |
| ECC-003 Missing receipt | `HasAttachments` is false on an AUTHORISED reimbursement bill. Worth flagging, not necessarily blocking | low |
| ECC-004 Likely duplicate | Same employee contact, same or very close amount, same or nearby date, across two or more bills | high |
| ECC-005 GST looks off | No GST applied where the supplier and amount suggest there should be one. A guess from the pattern: Xero's own tax type on the line is the source of truth | low |

If you can't run a check for a bill (for example the bill couldn't be read), list it under "Not checked" with the reason. Never call it clear.

## Findings

One finding per `<ECC id>:<invoice id(s)>`, with:
- `check`: the ECC id;
- `employee`: the contact name;
- `amount`: in dollars;
- `text`: one line, quoting the real line description and account name (never a generic "please review");
- `link`: the deep link into Xero, `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=<id>`;
- `severity`.

## The findings file

Write it to `Expense claim checks/<runDate> findings.md` with `files_write`:

1. A heading with the run date, and the line "Read from Xero only: nothing was changed."
2. Bills reviewed: per employee, how many bills and their total, in dollars with two decimals ($1,234.50).
3. Findings, grouped by employee: check, bill (with its link), amount, what was found, severity. Mark ECC-005 as "looks off (a guess)".
4. The three largest amounts at risk.
5. Not checked: anything you couldn't check, with the reason.

When there are no findings, say so plainly in one line. Don't invent a caveat.

On a re-check, add a "Re-check" section at the end: each earlier finding marked cleared (and why: fixed, voided or dismissed by the owner) or still open.

## Never

Change, approve, code or pay a bill. Create a batch payment. Guess which account is "the" reimbursement account. Report ECC-005 (a heuristic) as a definite error.