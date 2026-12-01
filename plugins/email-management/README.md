# Email Management

An Agents 2.0 package: the **Email Management** agent keeps a practice's Email work items board current from the
connected Outlook mailbox, and helps people act on it.

- **Email triage sync** (process, every 30 minutes, 8am to 6pm Sydney time, weekdays): reads new mail, files noise
  against the Ignore rules table, matches real mail to one work item per thread (never duplicated), scores priority
  (p1 to p3), suggests an owner, logs every change and posts a run summary.
- **In chat:** shows the board, assigns, changes status, adds notes, snoozes, adds ignore rules, drafts replies (never
  sends) and raises a WorkQ item at most once per work item.
- **Automations:** *record email messages* and *log activity*. Email messages and Activity log are kept by the
  package (only these automations write them); the sync calls both every run. They install as drafts: a workspace
  admin publishes them, and they run as that admin.
- **Tables:** Email work items, Email messages, Ignore rules, Activity log. **Pages:** Email Work Items, Ignore Rules.
  **Report:** Daily Email Management (read-only snapshot of the mailbox).
- **Outlook only.** It doesn't read Xero or any accounting system; an invoice or bill number in an email is noted as
  stated, not checked. (The work item table keeps its Xero match fields for a planned hand-off to the Client
  Reporting Agent.)

Moved out of the Client Reporting Agent package on 1 Dec 2026, with new table and page names, so a workspace that
had it there starts with empty tables.

## Configuration

| Connection | Server | Needed for |
| --- | --- | --- |
| Outlook mailbox (read) | `m365-mail-read` | Reading and searching mail (required) |
| Outlook draft replies | `m365-mail-send` | Saving draft replies (optional) |

No environment variables of its own; the Microsoft 365 mail servers use the Microsoft 365 sign-in.

**One-off per workspace:** give the agent (its own identity, e.g. "<name>'s Email Management") access to the
4 tables in Admin → Records → Permissions: Email work items and Email messages View/Create/Edit, Activity log and
Ignore rules View/Create. A new table gives agents no access, and "Everyone in the workspace" doesn't include them.
