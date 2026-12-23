# Shiftcare MCP

NDIS/aged-care workforce and client management via **ShiftCare's own hosted remote MCP server**. ShiftCare exposes domain operations through a generic `search_tools` / `call_read_tool` / `call_write_tool` dispatcher pattern rather than individually named MCP tools, so every tile here calls `call_read_tool` with a specific tool `name` argument (e.g. `list_clients`, `list_staff`).

Auth is standard OAuth via dynamic client registration — no manual Client ID/Secret to configure; connect by signing in with your ShiftCare account.

## Configuration

No configuration variables are required. Sign in via OAuth when connecting the plugin.

## Widgets

| Widget ID | Title | Description |
|-----------|-------|-------------|
| `shiftcare-clients` | ShiftCare — Clients | Every client in the account, with NDIS number (when recorded) and status. |
| `shiftcare-staff` | ShiftCare — Staff | Every staff member (support worker), with role, employment type and contact detail. |
| `shiftcare-todays-shifts` | ShiftCare — Today's Shifts | Every rostered shift scheduled for today, with client(s) and assigned staff. |
| `shiftcare-progress-notes` | ShiftCare — Progress Notes | Progress notes logged in the last 30 days, newest first — category, message, who wrote it, and any outstanding follow-up. |

## Notes on data shape

- **`list_clients`**: `display_name` is usually the right label, but a demo-seeded client was observed with `display_name: "Sample"` while `first_name`/`family_name` held the real name — the Clients tile falls back to the composed name whenever `display_name` is missing or literally `"Sample"`.
- **`list_staff`**: `onboarding_status` only has one confirmed live value so far (`"pending"`) — anything else (including a hypothetical `"complete"`) reads as the neutral/complete tone rather than guessing a second specific tone.
- **`list_shifts`** (called with `include_staff` and `include_clients` both `true`): a shift can carry more than one client or staff member — the Today's Shifts tile joins all names into one display string per row rather than only showing the first. Scoped to a single day (`$today_date` for both `from_date` and `to_date`) rather than a week, since this connector's day-boundary parsing against the platform's week-range date tokens hasn't been independently verified.
- **`list_progress_notes`**: requires an explicit time window (`time_zone` + `created_from`) rather than defaulting to one. Categories are `incident` / `injury` / `feedback` / `enquiry` / `notes` / `mileage` (confirmed by creating and reading back a real note) — `mileage` is read-only, never written by `create_progress_note`. `incident`/`injury` are treated as urgent (red status dot); `feedback`/`enquiry` as routine-but-notable; `notes`/`mileage` as plain.

## See also

- [ShiftCare's remote MCP server setup](https://help.shiftcare.com/en/articles/14612387)
