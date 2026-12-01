# Teamwork

Connect Teamwork.com to MyHub via the myHub-hosted Teamwork MCP gateway. OAuth flow (Teamwork's "Launchpad" app login) — click Connect and sign in to your Teamwork.com site.

Covers Projects, Task Lists, Tasks, Milestones, People, Time Tracking and Task Comments via the Teamwork Projects API v3.

## Authentication

Click **Connect** in the MyHub workspace and sign in with your Teamwork.com site. Teamwork's Launchpad flow returns an access token scoped to your site's own API endpoint (captured automatically — there's no separate site/domain field to fill in).

Teamwork's own docs describe the resulting access token as **permanent** (no `refresh_token`, no documented expiry). This has not yet been independently confirmed by a live round-trip in this environment — if a connection ever does expire or get revoked, MyHub will surface a re-connect prompt.

## Configuration

No configuration variables are required — this plugin uses a single mySMB-owned Teamwork OAuth app (`TEAMWORK_CLIENT_ID`/`TEAMWORK_CLIENT_SECRET`, held server-side) shared across every customer portal. No bring-your-own client ID.

## Tools

Start with `list_projects` to find a `project_id`, then `list_task_lists` for its `tasklist_id` before working with tasks.

- `list_projects` — projects on the site, filterable by `search_term`, `project_statuses`, or specific `project_ids`; archived projects excluded unless `include_archived` is set
- `get_project` — a single project by `id`
- `list_task_lists` — task lists in a project (param: `project_id`); use the returned `id` as `tasklist_id` when calling `create_task`
- `list_tasks` — tasks across every project the connection can see, filterable by `project_ids`, `tasklist_ids`, due-date `status`, or a `task_filter` keyword (`completed`, `overdue`, `today`, …)
- `list_project_tasks` — tasks scoped to a single project (param: `project_id`)
- `get_task` — a single task by `id`
- `create_task` — create a task in a task list (param: `tasklist_id`, `name`; optional `description`, `priority`, `start_date`, `due_date`). Assignee management is not yet supported by this connector.
- `update_task` — update an existing task's name, description, priority, or dates
- `list_milestones` — milestones, filterable by `project_ids`, `status`, or a due-date range
- `list_people` — people (users) on the site, filterable by `user_type`, `company_ids`, `team_ids`, or specific `ids`
- `get_person` — a single person by `id`
- `list_time_entries` — logged time, filterable by `project_ids`, `task_ids`, a date range, `billable_type`, or `invoiced_type`
- `create_time_entry` — log time against a task
- `list_task_comments` — comments on a task (param: `task_id`)
- `create_task_comment` — post a comment on a task (param: `task_id`, comment text)

Pagination is `page`/`page_size` everywhere (Teamwork's default page size is 50).

**Known gap, called out honestly:** the nested write-body field names for `create_task`/`update_task`/`create_time_entry`/`create_task_comment` are inferred from the matching GET/read schema (Teamwork's interactive API docs collapse the write-body schema and couldn't be expanded automatically) — not yet independently confirmed against a live response. Read-only tools (`list_*`/`get_*`) were verified directly against Teamwork's published v3 reference pages.

## See also

- [Teamwork Projects API v3 reference](https://apidocs.teamwork.com/docs/teamwork)
- [Teamwork App Login Flow (Launchpad OAuth)](https://apidocs.teamwork.com/guides/teamwork/app-login-flow)
