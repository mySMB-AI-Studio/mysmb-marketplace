# Xero Accounting

Full-coverage access to the Xero Accounting API via the myHub-hosted OAuth MCP gateway. Browser OAuth flow — no env vars, no keys, just click Connect.

**119 tools** spanning sales, purchases, banking, attachments, history, linked transactions, expense claims, payment services, receipts, and all 8 standard financial reports.

## Configuration

No configuration variables are required.

## Xero API connector (tiles)

This extension also ships a copy of the **Xero API** API connector (`.api.json`, name `xero-api`). The `xero-accounting` MCP server is being retired, and a tile may only use a connector its own extension ships, so the copy lets these tiles read Xero through Xero API (4 Dec 2026):

Aged Receivables, Awaiting Payment (Accounts Payable and Receivable), Bill Entry, Bills to Pay, Autopay Vendor Exclusion Check, Cash at Bank, Cash Flow, Draft Invoice Inbox, Duplicate Bill Detection, Duplicate Check, Excluded / Voided Documents, Fee & Reimbursement Drafts, Job Allocation, Offsets, Overdue Chase List, P&L Pulse, Reconciliation, Recurring Bills and Remittance.

The original is Xero Official's `xero-api`. A connection is keyed by connector name and the platform uses the first definition it finds, so the two must stay identical: after changing Xero Official's, run `node scripts/sync-api-connectors.mjs`. `scripts/api-connector-copies.test.ts` fails CI when they differ. The Developer Instance keeps this file as a repo file, because Xero Official owns the connector there.

The other tiles still read through `xero-accounting`, because they call tools the server computes, which Xero API doesn't have: Action Queue, Bank Balance Change, Bank-Detail Check, Batch Payments, Bill Validation, Captured Bills, Expense File Transform & Batch, Owner Payments Pack, Payroll Email Draft, Provision Journal Drafts, Rate-Variance Check, Ready to Pay and Reimbursement Drafts (Xero has retired Receipts).

## Tool categories

### Sales (27)
- **Invoices (6)** — `list_invoices`, `get_invoice`, `create_invoice`, `update_invoice`, `email_invoice`, `get_invoice_pdf`
- **Credit Notes (4)** — `list_credit_notes`, `get_credit_note`, `create_credit_note`, `update_credit_note`
- **Quotes (4)** — `list_quotes`, `get_quote`, `create_quote`, `update_quote`
- **Contacts (5)** — `list_contacts`, `get_contact`, `create_contact`, `update_contact`, `archive_contact`
- **Contact Groups (6)** — `list_contact_groups`, `get_contact_group`, `create_contact_group`, `update_contact_group`, `add_contacts_to_group`, `remove_contact_from_group`
- **Repeating Invoices (2)** — `list_repeating_invoices`, `get_repeating_invoice`

### Purchases & banking (26)
- **Purchase Orders (5)** — `list_purchase_orders`, `get_purchase_order`, `create_purchase_order`, `update_purchase_order`, `get_purchase_order_pdf`
- **Bank Transactions (4)** — `list_bank_transactions`, `get_bank_transaction`, `create_bank_transaction`, `update_bank_transaction`
- **Bank Transfers (3)** — `list_bank_transfers`, `get_bank_transfer`, `create_bank_transfer`
- **Payments (4)** — `list_payments`, `get_payment`, `create_payment`, `delete_payment` (soft-delete)
- **Overpayments (3)** — `list_overpayments`, `get_overpayment`, `allocate_overpayment`
- **Prepayments (3)** — `list_prepayments`, `get_prepayment`, `allocate_prepayment`
- **Manual Journals (4)** — `list_manual_journals`, `get_manual_journal`, `create_manual_journal`, `update_manual_journal`

### Core & reference (31)
- **Accounts (5)** — `list_accounts`, `get_account`, `create_account`, `update_account`, `archive_account`
- **Items (5)** — `list_items`, `get_item`, `create_item`, `update_item`, `delete_item`
- **Employees (4)** — `list_employees`, `get_employee`, `create_employee`, `update_employee`
- **Tax Rates (3)** — `list_tax_rates`, `create_tax_rate`, `update_tax_rate`
- **Tracking Categories (8)** — `list_tracking_categories`, `get_tracking_category`, `create_tracking_category`, `update_tracking_category`, `delete_tracking_category`, `create_tracking_option`, `update_tracking_option`, `delete_tracking_option`
- **Users (2)** — `list_users`, `get_user`
- **Journals (1)** — `list_journals`
- **Misc (3)** — `list_currencies`, `list_branding_themes`, `list_budgets`+`get_budget` (2)

### Attachments (3)
Uniform across 8 host types via a `hostType` enum (Invoices / CreditNotes / BankTransactions / Receipts / ManualJournals / Contacts / RepeatingInvoices / PurchaseOrders).
- `list_attachments` — list attachments on an entity
- `get_attachment` — download an attachment (returned as base64 bytes)
- `upload_attachment` — upload or overwrite an attachment from base64 content

### Batch Payments (4)
- `list_batch_payments`, `get_batch_payment`, `create_batch_payment`, `delete_batch_payment` (soft-delete)

### History & Notes (2)
Uniform across 15 host types.
- `list_history` — the audit log + notes on any entity
- `add_note` — attach a user note (visible in the Xero UI history panel, max 2500 chars)

### Linked Transactions (5)
Billable-expense passthrough from bills (ACCPAY) to invoices (ACCREC).
- `list_linked_transactions`, `get_linked_transaction`, `create_linked_transaction`, `update_linked_transaction`, `delete_linked_transaction`

### Expense Claims (4)
- `list_expense_claims`, `get_expense_claim`, `create_expense_claim`, `update_expense_claim`

> Xero is phasing this endpoint out in favor of the UK-only Expenses API, but it remains live for AU / NZ / global orgs.

### Receipts (4)
Spent-money receipts for employee reimbursement via expense claims.
- `list_receipts`, `get_receipt`, `create_receipt`, `update_receipt`

### Payment Services (2)
- `list_payment_services`, `create_payment_service` — online payment methods shown on invoices

### Reports (8)
- `get_profit_and_loss`
- `get_balance_sheet`
- `get_trial_balance`
- `get_bank_summary`
- `get_aged_receivables_by_contact`
- `get_aged_payables_by_contact`
- `get_budget_summary`
- `get_executive_summary`

### Organisation (2)
- `get_organisation`
- `get_organisation_actions`

## Destructive operations

These are irreversible or semi-irreversible in Xero — the agent will warn you, but confirm before calling:

- `delete_item`, `delete_tracking_category`, `delete_tracking_option`, `delete_linked_transaction` — hard DELETE
- `archive_contact`, `archive_account` — soft archive, un-archiveable from the Xero UI
- `delete_payment`, `delete_batch_payment` — soft-delete (Status=DELETED); Xero treats the amount as reversed but the record remains for audit

## See also

- [Xero Accounting API docs](https://developer.xero.com/documentation/api/accounting/overview)

## Inbound door recipe: Xero events

`door-recipes/events.json` lets a workspace Inbound door receive what Xero sends when
an invoice or a contact is created or changed in an organisation. Xero signs every
call with one key that belongs to the mySMB app, so the platform receives for every
workspace at its own address and hands each event to the right door: the one whose
connected Xero account reaches the organisation the event is about (`tenantId`). A
manager only picks a connected account on Admin, Inbound; nothing is set up in Xero
by the customer. An event says what changed and where (`resourceId`, `eventCategory`,
`eventType`); a job reads the record itself with this connector. mySMB sets the
webhook key for each environment and registers the platform's address in the Xero
developer portal. The format and rules live in
`myHubV2/packages/shared/src/plugins/authoring/door-recipe.ts` and
`myHubV2/architecture/technical/inbound.md` section 14.
