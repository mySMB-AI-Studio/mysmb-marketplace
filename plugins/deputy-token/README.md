# Deputy (Token)

Manage your **Deputy** workforce scheduling via a permanent access token — a self-hosted connector (`myhub-mcp-servers/src/integrations/deputy`, served at `/deputy-token`) that talks to Deputy's own REST API on your behalf. Covers companies, departments, teams, employees, timesheets, shifts (roster), and leave requests.

This is one of Deputy's two supported auth modes. The other, browser OAuth, is a separate extension — see [Deputy](../deputy) if you'd rather sign in through a browser with auto-refreshing tokens instead of a long-lived token.

A permanent token doesn't need re-authorising and is generated directly from Deputy's own developer portal. It's also Deputy's own recommended path for first-time development/testing — see [Deputy's "Hello World" guide](https://developer.deputy.com/docs/the-hello-world-of-deputy).

## Configuration

| Variable | Description |
|---|---|
| `DEPUTY_TOKEN` | A permanent access token from Deputy's own OAuth clients admin page (`https://{installname}.{geo}.deputy.com/exec/devapp/oauth_clients` — create a client, open it, then click "Get An Access Token"). Deputy quotes these as lasting ~10 years. |
| `DEPUTY_INSTALL_URL` | Your Deputy business's own install URL, e.g. `https://simonssambos.au.deputy.com` — the `{geo}` segment (`au`, `uk`, `na`, …) is part of the real domain, not optional. This is the same URL shown in your browser's address bar once logged into Deputy. |

## Tools & resources

This connector exposes the following MCP tools, backed directly by Deputy's REST API (v1, plus the v2 schedule endpoint for shifts).

### Companies

| Tool | Description |
|------|-------------|
| `list_companies` | List companies/business entities. Returns Id, CompanyName, TradingName, ABN and other company details. |

### Departments

| Tool | Description |
|------|-------------|
| `list_departments` | List departments (OperationalUnits). Returns OperationalUnitName, CompanyId, ParentOperationalUnitId, Active. |
| `create_department` | Create a new department. Requires a name and a CompanyId; optionally assign a parent department. |

### Teams

| Tool | Description |
|------|-------------|
| `list_teams` | List teams. Returns TeamName, Active, and related fields. |

### Employees

| Tool | Description |
|------|-------------|
| `list_employees` | List employees. Returns Id, Company (the employee's business entity id — despite this tool's name, the real field is `Company`, not `CompanyId`; confirmed live), FirstName, LastName, DisplayName, Active, StartDate, TerminationDate. No email/phone field — only an unresolvable `Contact` id. |

### Timesheets

| Tool | Description |
|------|-------------|
| `list_timesheets` | List timesheets. Returns Employee (the real field; not `EmployeeId`), Date, StartTime, EndTime, TotalTime, PayPeriodId. Optionally filter by date range. |

### Shifts (Roster)

| Tool | Description |
|------|-------------|
| `list_shifts` | List scheduled shifts (Roster entries). Returns Employee, StartTime, EndTime, OperationalUnit, and related fields. Optionally filter by date range. |

### Leave

| Tool | Description |
|------|-------------|
| `list_leave` | List leave requests. Returns Employee, DateStart, DateEnd, Comment, Status, and related fields. Optionally filter by date range. `Status` is numeric per Deputy's own API docs: 0 Awaiting approval, 1 Approved, 2 Declined, 3 Cancelled, 4 Date only approved, 5 Pay approved. |

### My Tasks

| Tool | Description |
|------|-------------|
| `get_my_tasks` | List checklist-style tasks assigned to (or entered by) the connected Deputy user. |
