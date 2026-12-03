# Clockify

Access [Clockify](https://clockify.me) — a time-tracking platform — through the myHub-hosted MCP gateway (`myhub-mcp-servers/src/integrations/clockify`).

## Authentication

Clockify's API authenticates with a single static API key, sent as the `X-Api-Key` header on every request — there is no OAuth flow and no per-tenant credential. mySMB holds one API key shared across every tenant with this plugin installed.

## Configuration

No configuration variables are required.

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
| `clockify-my-time-entries` | The shared account's time entries, grouped by day with a per-day total — description, project · client, running/duration, billable badge, a start–end time range. Resolves the workspace and user automatically from `get_clockify_current_user`, so there's nothing to configure. |
| `clockify-active-projects` | Active (non-archived) projects in the default workspace — name, client, billable/non-billable pill, a per-project colour dot. `[SAMPLE] …` projects (Clockify's own seeded demo data) sort last, shown muted. |
| `clockify-clients-tags` | Every client and tag configured in the workspace — a colour dot and name per row, `[SAMPLE] …` rows sorted last and muted, same as projects. |
| `clockify-time-by-client` | Hours tracked in the last 30 days, grouped by client or project (toggle between the two) — entry count, duration, a colour dot, and a proportion bar showing each group's share of the total. |

All four tiles chain off `get_clockify_current_user`'s `defaultWorkspace`/`id` fields via a `watch`, the same pattern used by other tiles that need an ID before they can call their main data tool. They ship their own `widget-elements` module (`widget-elements/src/index.ts`) for day-grouping/duration math and a deterministic per-item colour — see that file's own header comments for what each function does and why it's needed (the system catalog has no equivalent).

**A real, observed limitation, not a tile bug:** `clockify-time-by-client` calls the same MCP tool (`list_clockify_time_entries`) as `clockify-my-time-entries`, with different params (a 30-day window vs. a recent-20 list). This system stores fetched data globally keyed by `mcp.tool`, not per tile instance — if both tiles are active in the same session, whichever one's fetch resolves last silently overwrites the other's result in that shared state path. This was reproduced during testing (not just theorized): viewing `clockify-my-time-entries` before `clockify-time-by-client` in the same browser session caused the latter to show stale or empty data until viewed in isolation. There's no tile-level fix for this — it's an architectural property of the widget system.

Two deliberate UI limitations, not oversights:
- **A running entry's elapsed time is "as of the last refresh," not a live per-second counter.** This widget system has no mechanism for a plugin to run its own client-side ticking timer.
- **Project "colour" is a consistent per-project tone from a fixed palette, not Clockify's own assigned hex.** No system component accepts an arbitrary literal colour.

Both are disclosed in each tile's own info (ⓘ) overlay.

## A note on what's verified

Endpoint behavior, field names, and query-parameter mapping (kebab-case, e.g. `page-size`, `sort-column`) were confirmed against Clockify's own published OpenAPI document (`https://docs.clockify.me/openapi.json`) while building the MCP server. The two tiles above were then live-verified end-to-end against a real connected account on staging — `UserDtoV1.defaultWorkspace`/`activeWorkspace`, `ProjectDtoV1.clientName`/`billable`, and the hydrated time-entry `project`/`timeInterval` shape all confirmed to match real responses.

Not independently confirmed: the exact JSON shape of a 4xx/5xx error body (Clockify's spec doesn't document error schemas), and whether array-valued filters are sent as a repeated query key or comma-joined (this client sends a repeated key). See `myhub-mcp-servers/src/integrations/clockify/api/client.ts` for the full breakdown.

Out of scope for this first pass: invoices, expenses, the separate Reports API (`reports.api.clockify.me`), Clockify's regional hosts (EU, USA, UK, AU — this client defaults to the global `api.clockify.me` host), and a "hours tracked this week" per-project metric on the Active Projects tile (would need a second `list_clockify_time_entries` call with different params than the Time Entries tile's own call — this system keys fetched data globally by `mcp.tool`, not per tile instance, so two tiles calling the same tool with different filters can overwrite each other's state).

## Destructive operations

`create_clockify_time_entry`, `update_clockify_time_entry`, and `delete_clockify_time_entry` all write to the connected Clockify account — and since the API key is a single credential shared across every tenant with this plugin installed, a write from one tenant's automation reaches the same underlying Clockify account as every other tenant's. Confirm with mySMB ops which Clockify account is actually configured (`CLOCKIFY_API_KEY`) before relying on any write tool in a live workflow.

## See also

- [Clockify API documentation](https://docs.clockify.me)
- [Nookal connector](../nookal/README.md) — the closest equivalent connector in this repo: same single-shared-static-key auth model.
