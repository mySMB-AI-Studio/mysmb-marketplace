# Bookkeeping AP

Reads supplier bills from your mailbox, Hubdoc or Dext, checks and codes them, and enters or approves each one in the client's Xero once a person says yes.

Packaged from a MyHub workspace via the /developer Plugins page.

## What's in the box

- **Automations:** Bookkeeping AP: Read bill emails (Outlook), Bookkeeping AP: Read bill emails (Hotmail), Bookkeeping AP: Read bill emails (Gmail), Bookkeeping AP: Find new bills in Xero (Hubdoc, Dext), Bookkeeping AP: read Xero, Bookkeeping AP: build review sheet, Bookkeeping AP: send to internal review, Bookkeeping AP: approve in Xero, Bookkeeping AP: approve in Xero after internal review (installed as Draft — publish in the installing workspace)
- **Custom tables:** AP bills (review and publish during extension setup)
- **Fields on built-in tables:** Client AP settings (10 fields) (added on install; uninstalling keeps them and their data)
- **Setup:** Bookkeeping AP setup (each person reviews their configuration and account bindings)
- **Processes:** Enter a supplier bill
- **Capabilities:** Correct and approve a bill in Xero, Create bill in Xero, Find Xero bills, Find Xero contacts, Read one Xero bill, Read Xero chart of accounts, Read Xero tax rates, Read Xero tracking categories
- **Evaluations:** Enter a supplier bill: bills already in Xero, Enter a supplier bill: controls
- **Agent views:** Setup
- **MCP servers:** m365-mail-read, hotmail-mail, google-workspace-gmail
- **Reports:** Creditors Report
- **Skills:** 4
- **Agents:** 1

## Xero

Bookkeeping AP reads and writes Xero only through the **Xero API** connector (`xero-api`), which ships in the Xero Official extension. Install Xero Official and connect Xero API with a login that can see your clients' organisations. Setup asks for that account as the one Bookkeeping AP's Xero capabilities run with. The agent itself has no Xero connector: a job reads Xero through the 'read Xero' tool, and only the approval tools change Xero, after a person's yes. No Xero Accounting connection is used (4 Dec 2026).

After a person approves a new email bill, Bookkeeping AP attaches its original single-bill PDF to the exact bill in the client's Xero organisation. This requires the Xero API attachment permission and a Workspace build that supports binary connector uploads. For previously captured files without a verified single-bill source, mixed documents, or an upload that cannot be confirmed, the PDF stays on the AP bill row. Check the existing bill in Xero and attach the appropriate PDF manually if needed; do not enter the bill a second time.

## Configuration

No configuration variables are required.
