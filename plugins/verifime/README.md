# VerifiMe

Send identity-verification / AML-CTF risk-assessment invites through the
myHub-hosted VerifiMe MCP gateway. VerifiMe handles the customer's actual
verification (document checks, biometrics, risk scoring) on its own portal —
this connector only starts that process and ships 4 static demo tiles
previewing what a live connection will look like.

## Status

Connector scaffold + 4 static demo tiles (no live data yet). The paired MCP
server (`myhub-mcp-servers`, route `/verifime`) is itself a provisional
scaffold — the authentication mechanism it assumes (HTTP Basic client
ID/secret) is **not confirmed** against a live VerifiMe response, since
VerifiMe's public docs don't publish one. Nothing here has been tested
against a real VerifiMe account.

Only one tool exists: `create_verification_invite`, wrapping VerifiMe's one
fully-documented endpoint (`POST /v1/user/invite`). The actual verification
**result** is delivered later by VerifiMe as a webhook to a separately
configured endpoint — this connector cannot read that result back, so these
tiles can never show live status without further work on the webhook side.

## Authentication

VerifiMe issues your Client ID, Client Secret and Organisation Code directly
during partner onboarding — they are not available through any self-serve
signup. Contact VerifiMe support or your VerifiMe account contact to get
these, and confirm whether you've been set up for `sandbox` or `production`.

## Configuration

| Variable | Required | Description |
|---|---|---|
| `VERIFIME_CLIENT_ID` | Yes | Issued by VerifiMe at partner onboarding. |
| `VERIFIME_CLIENT_SECRET` | Yes | Issued alongside the Client ID. |
| `VERIFIME_ORG_CODE` | Yes | VerifiMe's partner organisation code, sent with every invite. |
| `VERIFIME_ENVIRONMENT` | Yes | `sandbox` or `production`. |
