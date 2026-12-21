# Zanda Health

Packaged from a MyHub workspace via the /developer Plugins page.

Zanda Health is allied-health/wellness practice management software (scheduling, client records, billing, telehealth) used by psychology, physiotherapy, podiatry and similar practices.

**The MCP server behind this connector is not a Zanda Health API** — it's `cotlet.dev`, a generic browser-automation tool (navigate, click, type, fill forms, screenshot, etc.) scoped to drive Zanda Health's web app. There is no typed resource API (no `list_appointments`, `list_clients`, etc.) to build a live-wired tile against.

## What's in the box

- **MCP servers:** zanda-health (routes to `cotlet.dev`)
- **Widgets:** two static demo tiles — Today's Schedule and Outstanding Invoices — built with dummy data to show what a future real integration could look like. Neither has a `dataProvider`; nothing in them is live.

## Configuration

No configuration variables are required.
