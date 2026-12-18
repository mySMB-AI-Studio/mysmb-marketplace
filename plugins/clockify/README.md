# Clockify

Access [Clockify](https://clockify.me) — a time-tracking platform — through the myHub-hosted MCP gateway (`myhub-mcp-servers/src/integrations/clockify`).

## Authentication

Clockify's API authenticates with a single static API key, sent as the `X-Api-Key` header on every request — there is no OAuth flow and no per-tenant credential. mySMB holds one API key shared across every tenant with this plugin installed.

## Configuration

No environment variables are required in this plugin — the API key lives server-side in the myHub-hosted MCP gateway (`CLOCKIFY_API_KEY`), not here.

| Variable | Required | Description |
|---|---|---|
| *(none)* | — | Server-side static key — nothing to configure in this plugin. |

## Tools

### `clockify-core`

| Tool | Description |
|---|---|
| `get_clockify_current_user` | Get the Clockify user the configured API key belongs to. Cheap connectivity/credential check; also returns the `user_id` needed by time-entry tools. |
| `list_clockify_workspaces` | List the Clockify workspaces the authenticated user belongs to. |
| `list_clockify_clients` | List clients in a workspace, optionally filtered by name or archived status. |

### `clockify-projects`

| Tool | Description |
|---|---|
| `list_clockify_projects` | List projects in a workspace, optionally filtered by name, archived/billable status, or client IDs. |
| `get_clockify_project` | Get a single project by ID. |
| `list_clockify_tasks` | List tasks belonging to a project, optionally filtered by name or active status. |
| `list_clockify_tags` | List tags defined in a workspace, used to classify time entries. |

### `clockify-time-entries`

| Tool | Description |
|---|---|
| `list_clockify_time_entries` | List time entries for a user in a workspace, optionally filtered by date range, project, task, tags, or description search term. |
| `get_clockify_time_entry` | Get a single time entry by ID. |
| `create_clockify_time_entry` | Create a new time entry. Omit `end` to start a running timer. |
| `update_clockify_time_entry` | Update an existing time entry (start, end, description, project, task, tags, etc). |
| `delete_clockify_time_entry` | Delete a time entry by ID. This cannot be undone. |

Start with `list_clockify_workspaces` to find a `workspace_id`, then `get_clockify_current_user` for a `user_id` — both are needed by most other tools.

## Tiles

| Tile | Description |
|---|---|
| `clockify-workspace` | One tile, four tabs: Time Entries (recent, grouped by day), Active Projects, Clients & Tags, and Time by Client (last 30 days, grouped by client or project). Resolves the workspace and user automatically from `get_clockify_current_user`, so there's nothing to configure. |

This was originally four separate tiles (`clockify-my-time-entries`, `clockify-active-projects`, `clockify-clients-tags`, `clockify-time-by-client`), consolidated into one. The Time Entries and Time by Client tabs both call `list_clockify_time_entries` with different params — this widget system keys state by tool name only, not per tile instance, so two separate tiles calling the same tool concurrently could silently overwrite each other's data (this was reproduced live). One tile with only one tab's query active at a time removes that risk: each tab's button explicitly re-fires its own query on click, so switching tabs always refetches with the right params instead of relying on stale shared state.

Every tab chains off `get_clockify_current_user`'s `defaultWorkspace`/`id` fields via a `watch`, the same pattern used by other tiles that need an ID before they can call their main data tool.

## A note on what's verified

No live Clockify account was available while building this integration. Endpoint behavior, field names, and query-parameter mapping (kebab-case, e.g. `page-size`, `sort-column`) were confirmed against Clockify's own published OpenAPI document (`https://docs.clockify.me/openapi.json`), fetched live during the build. Not independently confirmed: the exact JSON shape of a 4xx/5xx error body (Clockify's spec doesn't document error schemas), and whether array-valued filters are sent as a repeated query key or comma-joined (this client sends a repeated key). See `myhub-mcp-servers/src/integrations/clockify/api/client.ts` for the full breakdown.

The tile above relies on well-documented, stable Clockify response fields (`UserDtoV1.defaultWorkspace`, `ProjectDtoV1.clientName`/`color`, hydrated time-entry `project`/`timeInterval`) that were not independently re-verified against a live account — there is no real `CLOCKIFY_API_KEY` configured in any environment yet. Treat exact field names as provisional until checked against a real workspace.

Out of scope for this first pass: invoices, expenses, the separate Reports API (`reports.api.clockify.me`), and Clockify's regional hosts (EU, USA, UK, AU) — this client defaults to the global `api.clockify.me` host.

## Destructive operations

`create_clockify_time_entry`, `update_clockify_time_entry`, and `delete_clockify_time_entry` all write to the connected Clockify account — and since the API key is a single credential shared across every tenant with this plugin installed, a write from one tenant's automation reaches the same underlying Clockify account as every other tenant's. Confirm with mySMB ops which Clockify account is actually configured (`CLOCKIFY_API_KEY`) before relying on any write tool in a live workflow.

## See also

- [Clockify API documentation](https://docs.clockify.me)
- [Nookal connector](../nookal/README.md) — the closest equivalent connector in this repo: same single-shared-static-key auth model.
