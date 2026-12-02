---
name: quickbooks-schedule-report
description: Set up a QuickBooks Reporting Studio report to be made again on a schedule (daily, weekly, monthly or once) and to tell the user when it's ready. Use when the user asks to "send me the P&L every Monday", "schedule a monthly report pack", "refresh this report each week" or "give me the aged receivables on Fridays", or when a scheduled report's template is not found (retired templates).
---
# Schedule a QuickBooks report

Use when the user wants a QuickBooks Reporting Studio report made again on a schedule. This works in mySidekick, which has the scheduled-task tools (`schedule_task_create`, `schedule_task_list`, `schedule_task_update`, `schedule_task_delete`). Without them (a reporting agent, or scheduled tasks turned off for the workspace) you can't schedule: say so, and suggest asking mySidekick with the report's name. Never promise a schedule you can't set.

1. **The report:** its template slug in the extension `quickbooks-reporting-studio` is the report skill's name (for example `quickbooks-profit-and-loss`, `quickbooks-aged-receivables`, `quickbooks-management-reports`). If unsure, ask, or offer the Reports Catalogue. Never schedule a report the studio doesn't ship.
2. **The client:** the company: a QuickBooks connection reaches one company, so there is no client input. For another company, the user connects it first. One task per client: never mix clients in one task. Ask when more than one could be meant.
3. **When:** daily, weekdays, weekly (which day), monthly (day 1 to 28) or once, at a time of day (24-hour, the user's timezone). If they don't say, use Monday 08:00 for a weekly report and say so.
4. **The period:** keep the template's own rolling period (its defaults, such as last month or this financial year to date), so each run covers the right dates. Set only the inputs the user asked for.
5. Call `schedule_task_create`:
   - `title`: "<report name> — <client>";
   - `preset` and `time`, plus `weekday` (0 = Sunday … 6 = Saturday) or `monthday`;
   - `instruction`: a complete brief, for example: "Create the report with artifact_from_template: plugin quickbooks-reporting-studio, slug quickbooks-profit-and-loss, title '<report name> — <client> — <today's date>'. Then tell me it's ready, with the report's link. If the tool returns an error, tell me the error word for word."
6. Read back what the tool scheduled: the report, the client, when, and the next run.

Each run saves a new copy of the report (the workspace keeps no versions of a report). To change or stop it: `schedule_task_list`, then `schedule_task_update` or `schedule_task_delete`.

Never put passwords, bank details, tax file numbers or anyone's pay in the instruction. Schedule a payroll report only for the payroll officer, at the Summary detail level unless they ask for Detail.

Example: "Send me the aged receivables every Friday at 4pm" → slug `quickbooks-aged-receivables`, weekly, weekday 5, 16:00 → `schedule_task_create` → "Scheduled: QuickBooks Aged Receivables, every Friday at 16:00; the next run is on <date>."

**A retired template.** These templates were retired and another template now covers each one. If a request or a scheduled run names a retired slug, `artifact_from_template` can't find it: create the replacement instead, with the same client input and the replacement's name in the title, then tell the user the schedule names a retired report and offer to update it with `schedule_task_update` (new slug in the instruction).

| Retired slug | Was | Use slug | What to pick |
|---|---|---|---|
| `quickbooks-inventory-overview` | QuickBooks Inventory Overview (Q14) | `quickbooks-inventory` | Report = Inventory overview (`display` `v` = `overview`) |
| `quickbooks-projects-overview` | QuickBooks Projects Overview (Q13) | `quickbooks-projects` | Report = Projects overview (`display` `v` = `overview`) |
| `quickbooks-business-feed` | QuickBooks Business Feed (Q01) | `quickbooks-homepage` | The Profit & Loss widget on Last month. Month-on-month trends: QuickBooks Performance Overview (`quickbooks-performance-centre`) |
| `quickbooks-business-snapshot` | QuickBooks Business Snapshot (Q20) | `quickbooks-homepage` | The Profit & Loss and Expenses widgets. Against last year, and who owes you / who you owe: QuickBooks Performance Overview (`quickbooks-performance-centre`, Compare to = Previous year) |
| `quickbooks-gst-overview` | QuickBooks GST Overview (Q15) | `quickbooks-gst-bas` | The same period (1A collected, 1B paid, 9 refund or payable). For the previous period, run it again with that period |
| `quickbooks-customer-hub` | QuickBooks Customer Hub (Q12) | `quickbooks-sales-overview` | The invoices funnel (unpaid and overdue). Open quotes: QuickBooks Customer Sales (`quickbooks-sales-and-customers`, Report = Quotes by Customer) |
