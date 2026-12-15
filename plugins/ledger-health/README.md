# Ledger Health

A practice-wide view of every client's ledger health, built on the Bookkeeping Ledger checks.

## What's in the box

- **Custom table** *Ledger check findings*: one row per finding from the Bookkeeping Ledger checks, for every client and
  ledger (Xero, MYOB, QuickBooks): the check, severity, amount, status (open, snoozed, not an issue, resolved), when it
  was first seen and, for a dismissed or snoozed finding, who changed it and why.

## How it works

- **The Bookkeeping Ledger checks fill the table.** Each night they copy every client's findings here, then only what
  changed. A finding that's fixed closes as *Resolved* and keeps no details. Nothing is ever written to your ledgers.
- **Without this extension the checks carry on as before.** Bookkeeping doesn't need it, and doesn't need Records.
- **Dismiss or snooze a finding with the Check findings form** on the client's Checks item in WorkQ, as before. The
  change reaches the table straight away. Don't edit rows here by hand: the next run overwrites them.
- **To refill the table** (after reinstalling it, say), run *Bookkeeping: Ledger checks* by hand with the client's name.
- **No bank numbers** are ever stored: the bank-change checks keep only keyed fingerprints.

## Setting it up

1. **Records must be on** in the workspace (Admin › Features). The extension can't be installed without it.
2. **Install Ledger Health**, then **publish** the *Ledger check findings* table.
3. **Who can see it:** on the table's Permissions tab, give **View** to *Everyone in the workspace* (or the groups that
   should see it). Leave Create, Edit and Delete off, so rows only change through the checks: admins can always write,
   and the checks write as the owner of the Ledger checks automation.
4. **The owner of each Bookkeeping Ledger checks automation must be an admin**, or have Create and Edit on the table.
   Otherwise the checks skip the copy (the run summary says why).
5. **Re-publish Bookkeeping: Ledger checks** (Automations) after updating Bookkeeping, and approve its access to the
   *Ledger check findings* table. Until then the previous version keeps running and writes nothing here.
6. The first night after the table appears writes every open finding, so it may check fewer clients that night; the next
   run carries on.

## Configuration

None: no connection, credentials or settings. The Bookkeeping extensions (Xero, MYOB, QuickBooks) supply the findings.
