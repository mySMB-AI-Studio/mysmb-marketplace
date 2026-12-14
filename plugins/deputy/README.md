# Deputy

Manage your **Deputy** workforce scheduling via the myHub-hosted Deputy MCP gateway — a self-hosted connector (`myhub-mcp-servers/src/integrations/deputy`, served at `/deputy`) that talks to Deputy's own REST API on your behalf. Covers companies, departments, teams, employees, timesheets, shifts (roster), and leave requests.

This is one of Deputy's two supported auth modes. The other, a long-lived permanent token, is a separate extension — see [Deputy (Token)](../deputy-token), which is also where this connector's tiles live, since all of Deputy's current tiles connect through the permanent-token path.

**OAuth (this extension)** — Browser OAuth through myHub, no API keys, no env vars. Click Connect, sign in to your Deputy account, authorize access, and you're done. Tokens auto-refresh.

## Configuration

No configuration needed — authentication is handled entirely through the browser OAuth flow.

## Tools & resources

This connector exposes the following MCP tools, backed directly by Deputy's REST API (v1, plus the v2 schedule endpoint for shifts). Identical tool set to [Deputy (Token)](../deputy-token) — the two extensions share the same underlying server, authenticated differently.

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
