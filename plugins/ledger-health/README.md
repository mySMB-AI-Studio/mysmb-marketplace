# Ledger Health

A practice-wide view of every client's ledger health, built on the Bookkeeping Ledger checks.

## What's in the box

- **Custom table** *Client ledger health*: one row per client and ledger (Xero, MYOB, QuickBooks) with a status, open
  findings by severity, $ at risk, the top findings, who follows them up and when the client was last checked:
  - **Red: needs attention**: an open High finding.
  - **Amber: check soon**: an open Medium finding, or $ at risk over the client's threshold ($2,000 unless set).
  - **Green: no issues found by automated checks**: nothing open above Low.
  - **Grey: not checked**: the last check failed (the row's *Last error* says why).
  Each row also shows the client's **next BAS due** date (from its BAS period in the Bookkeeping client settings: the
  standard ATO dates, the agent dates when an agent lodges, or its own dates), whether it's **due soon**, the number
  and oldest date of **unreconciled** bank transactions up to the end of last month, and its **last bank transaction**.
  Whether a BAS was lodged isn't known (there's no ATO lodgement connection), and neither is bank feed status.
- **Custom table** *Ledger health snapshots*: one row per client, ledger and week with its status, open findings by
  severity and $ at risk, for trends.
- **Custom table** *Ledger check findings*: one row per finding from the Bookkeeping Ledger checks, for every client and
  ledger: the check, severity, amount, status (open, snoozed, not an issue, resolved), when it was first seen and, for a
  dismissed or snoozed finding, who changed it and why.

## How it works

- **The Bookkeeping Ledger checks fill the tables.** Each night they write every client's health row (and this
  week's snapshot) and copy its
  findings here, then only what changed. A finding that's fixed closes as *Resolved* and keeps no details. Nothing is
  ever written to your ledgers.
- **Without this extension the checks carry on as before.** Bookkeeping doesn't need it, and doesn't need Records.
- **Dismiss or snooze a finding with the Check findings form** on the client's Checks item in WorkQ, as before. The
  change reaches both tables straight away. Don't edit rows here by hand: the next run overwrites them.
- **To refill the tables** (after reinstalling them, say), run *Bookkeeping: Ledger checks* by hand with the client's
  name.
- **A row whose *Last checked* is more than a day old** wasn't checked last night (the run ran out of time, the client's
  checks were turned off, or its ledger file is disconnected): treat it as grey.
- **No bank numbers** are ever stored: the bank-change checks keep only keyed fingerprints.

## Setting it up

1. **Records must be on** in the workspace (Admin › Features). The extension can't be installed without it.
2. **Install Ledger Health**, then **publish** the tables: *Client ledger health*, *Ledger health snapshots* and
   *Ledger check findings*.
3. **Who can see them:** on each table's Permissions tab, give **View** to *Everyone in the workspace* (or the groups
   that should see it). Leave Create, Edit and Delete off, so rows only change through the checks: admins can always
   write, and the checks write as the owner of the Ledger checks automation.
4. **The owner of each Bookkeeping Ledger checks automation must be an admin**, or have Create and Edit on the tables.
   Otherwise the checks skip the table (the run summary says why).
5. **Re-publish Bookkeeping: Ledger checks** (Automations) after updating Bookkeeping, and approve its access to the
   tables. Until then the previous version keeps running and writes nothing new here.
6. The first night after a table appears writes every client's rows, so it may check fewer clients that night; the
   next run carries on.

## Configuration

None: no connection, credentials or settings. The Bookkeeping extensions (Xero, MYOB, QuickBooks) supply the data.
