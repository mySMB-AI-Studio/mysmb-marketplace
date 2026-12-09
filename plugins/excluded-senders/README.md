# Excluded Senders

A practice-specific sender/domain exclusion list. Add a sender email address or a bare
domain, and any tile that reads this list (today, just myOutlook in the `microsoft-365`
plugin) hides matching messages from its inbox view — on top of, and separate from,
whatever the mail provider itself already filed as Junk.

This is a small internal store, not a vendor integration: `excluded-senders` has no
Microsoft Graph scopes and no OAuth. It authenticates with a single header
(`X-MySMB-Tenant-Key`, filled from `EXCLUDED_SENDERS_TENANT_KEY` — see Configuration
below) rather than a vendor account — connect it the same way as any API-key
integration, by entering that value once. Make up any unique value yourself; it just
keeps your organisation's list separate from every other tenant's.

Split out into its own plugin (rather than living inside `microsoft-365`) specifically
so its `api_key` connection block never shares a `plugin.json` with an OAuth connector
— the platform resolves one `connection` spec per plugin and applies it to every server
in that plugin, so mixing auth types in one plugin silently breaks the OAuth ones.

## Configuration

| Variable | Used by |
|---|---|
| `EXCLUDED_SENDERS_TENANT_KEY` | `excluded-senders` MCP server |

## MCP servers

### Excluded Senders (4 tools, `excluded-senders`)
- `list_excluded_senders` — List every excluded sender/domain for this tenant
- `add_excluded_sender` — Add a sender email address or bare domain
- `update_excluded_sender` — Update an existing row's pattern or note
- `remove_excluded_sender` — Remove a row by id

## Tiles

- **Excluded Senders** — add, view and remove entries in the exclusion list.

Consumed today by the `microsoft-365` plugin's myOutlook tile (declared via
`connectorsFrom` there, since that tile's connector lives in this plugin).
