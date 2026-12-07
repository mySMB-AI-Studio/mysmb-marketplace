# Microsoft 365

Access Microsoft 365 emails, calendar, files, Teams (chat, channels, meeting transcripts, presence), and people through Microsoft Graph — plus mail, calendar, and contacts for a **personal** Hotmail/Outlook.com/Live.com account via the `hotmail-mail`/`hotmail-calendar`/`hotmail-people` servers below.

## Servers

| Server | Description | Scopes | Consent |
|--------|-------------|--------|---------|
| m365-mail-read | Read, search, and inspect emails | `Mail.Read` | **User self-consent OK** |
| m365-mail-send | Compose, reply, forward, delete emails | `Mail.Send`, `Mail.ReadWrite` | **Admin consent required** |
| m365-calendar | View, create, and manage calendar events | `Calendars.ReadWrite` | User consent (may require admin) |
| m365-files | Browse, search, upload, and share OneDrive files | `Files.ReadWrite` | User consent (may require admin) |
| m365-teams | Read and send Teams channel and chat messages | `Team.ReadBasic.All`, `Channel.ReadBasic.All`, `ChannelMessage.Read.All`, `Chat.ReadWrite`, `Files.ReadWrite` | Admin consent required |
| m365-teams-transcripts | Read Teams meeting transcripts | `OnlineMeetingTranscript.Read.All` | **Admin consent required** |
| m365-people | Search people, view profiles and org chart | `People.Read`, `User.Read` | User self-consent OK |
| m365-presence | Read Teams/M365 presence (availability, activity) for yourself and frequent collaborators | `People.Read`, `Presence.Read.All` | **Admin consent required** (own app registration — see below) |
| hotmail-mail | Read, search, and inspect emails in a **personal** Hotmail/Outlook.com/Live.com account | `Mail.Read` | **User self-consent OK** (no tenant/admin — personal accounts self-consent individually) |
| hotmail-calendar | View, create, and manage events in a **personal** calendar | `Calendars.ReadWrite` | **User self-consent OK** |
| hotmail-people | Read contacts in a **personal** account | `Contacts.Read` | **User self-consent OK** |

`hotmail-mail`/`hotmail-calendar`/`hotmail-people` use a **separate Entra app registration**
(`HOTMAIL_CLIENT_ID`/`HOTMAIL_CLIENT_SECRET` on the gateway) from the other
seven servers — see the callout in
**[OAuth redirect URIs](#oauth-redirect-uris--register-these-before-a-server-can-be-connected)**
below for why, and don't register their redirect URIs under the main
`ENTRA_CLIENT_ID` app by mistake.

Mail is split into two servers on purpose: `Mail.Send` and `Mail.ReadWrite` are
classified as high-risk by Entra and user self-consent is blocked by default,
so a tenant admin has to pre-approve the send server. The read-only server
only needs `Mail.Read`, which users can self-consent to — so reading inbox
works without waiting on an admin.

See the **[Admin consent](#admin-consent-for-high-risk-scopes)** section below
for how to unblock `m365-mail-send` org-wide.

`m365-teams-transcripts` is likewise a separate server from `m365-teams` on
purpose, not an extra tool bolted onto it: `OnlineMeetingTranscript.Read.All`
requires tenant admin consent, while every `m365-teams` scope is
user-self-consentable. Bundling them into one authorization request would
force every existing `m365-teams` connection through admin approval just to
keep working.

`m365-teams` also requests `Channel.ReadBasic.All` — a fix, not a new
feature. `Team.ReadBasic.All` only enumerates the teams a user belongs to
(`/me/joinedTeams`); it does **not** cover `GET /teams/{id}/channels`
(confirmed against Microsoft's own docs), so `list_channels` 403'd for
every team, for every user, until this was added. Existing `m365-teams`
connections need to reconnect once to pick up the wider scope.

One more server, unlike all the ones above: `excluded-senders` has no
Microsoft Graph scopes and no OAuth at all — it isn't a Microsoft 365
connection, it's a small internal store (in `myhub-mcp-servers`) for a
tenant's own practice-specific sender-exclusion list, used by the myOutlook
tile to hide messages from senders a practice doesn't want to see, on top
of whatever each mail provider already filed as Junk. It authenticates with
a single header (`X-MySMB-Tenant-Key`, filled from `EXCLUDED_SENDERS_TENANT_KEY`
— see Configuration below) rather than a Microsoft account — connect it the
same way as any API-key integration, by entering that value once.

## Configuration

No environment variables required for any Microsoft 365/Hotmail server — each
one uses OAuth, click Connect in MyHub to sign in with your Microsoft
account. Each server requests only its own scopes.

| Variable | Required | Description |
|---|---|---|
| `EXCLUDED_SENDERS_TENANT_KEY` | Only if using the sender-exclusion feature | A value unique to your organisation, used to keep your exclusion list separate from every other tenant's. This is **not a vendor credential** — there's no third-party account behind it. Any unique string works (e.g. a generated UUID); what matters is that it's distinct from every other tenant's value and doesn't change once set, since changing it later would make your existing exclusion list unreachable. See `docs/EXCLUDED_SENDERS.md` in `myhub-mcp-servers` for why this exists. |

## Admin consent for high-risk scopes

`m365-mail-send` and `m365-teams-transcripts` (and some optional scopes on
calendar, files, teams) require **tenant admin consent** before any user can
connect — all on the main app (`ENTRA_CLIENT_ID`). Do this once:

1. Sign in to https://entra.microsoft.com as a Global Admin.
2. **Identity → Applications → Enterprise applications**.
3. Find **MyHub MCP M365** (it appears after the first user attempts consent).
4. **Security → Permissions → Grant admin consent for `<tenant>`**.

Or use the admin-consent URL:

```
https://login.microsoftonline.com/{TENANT_ID}/adminconsent?client_id={APP_CLIENT_ID}
```

After admin consent, every user in the tenant can connect the send server
without another prompt.

`m365-presence` also requires tenant admin consent, but on its **own**, separate
app registration — see
**[m365-presence uses a different, separate app registration](#m365-presence-uses-a-different-separate-app-registration)**
below. Granting consent on the main app above does nothing for `m365-presence`.

## Tools

### Mail — Read (3 tools, `m365-mail-read`)
- `list_emails` — List recent emails from inbox
- `get_email` — Get a single email with full body
- `search_emails` — Search across all folders

### Mail — Send (4 tools, `m365-mail-send`)
- `send_email` — Compose and send
- `reply_to_email` — Reply to a message
- `forward_email` — Forward to recipients
- `delete_email` — Move to trash

### Calendar (6 tools)
- `list_events` — List upcoming events
- `get_event` — Get event details
- `create_event` — Create a new event
- `update_event` — Modify an event
- `cancel_event` — Cancel with notification
- `find_free_slots` — Find available meeting times

### Files (6 tools)
- `list_files` — Browse OneDrive folders
- `get_file_content` — Download file content
- `search_files` — Search by name or content
- `upload_file` — Upload a file
- `share_file` — Create sharing link
- `list_recent_files` — Recently accessed files

### Teams (12 tools)
- `list_teams` — List joined teams
- `list_channels` — List team channels
- `list_messages` — Read channel/chat messages, enriched with `isFromMe`,
  `isSystemEvent`, `senderName`, `text`, `relativeTime`, and `reactions`
  (`[{ reactionType, glyph, displayName, count, reactedByMe, reactedBy }]`,
  count-desc; `[]` when there are none)
- `send_message` — Send to channel/chat
- `reply_to_message` — Reply in a thread
- `list_chats` — List 1:1, group, and meeting chats with display-ready
  metadata (`displayName`, `senderName`, `snippet`, `snippetFallback`,
  `relativeTime`, `unread`, `isFromMe`, `bucket`, `hasMention`, `mentionsMe`,
  `reactions`). Sorted unread-first, then newest-first. Optional `timeZone`
  (IANA name) for the recency-bucket day boundary.
- `create_chat` — Create a new 1:1 or group chat. `memberUserIds` are
  the Entra user IDs of the other members (the caller is added
  automatically); optional `topic` applies to group chats only. A 1:1
  with an existing chat partner returns that existing chat. Returns
  `{ id, chatType, topic, webUrl }` — follow up with `send_message
  { chatId }` to post the first message.
- `mark_chat_read` — Mark a chat as read for the current user (mirrors
  what the Teams client does when a user opens a chat).
- `mark_chat_unread` — Flip a chat back to unread (snooze flow).
- `mark_all_chats_read` — Clear unread on every recent chat in one call;
  returns `{ ok, marked, errors }` so partial success still wins.
- `set_message_reaction` — Add a reaction to a chat message. Accepts **any
  Unicode emoji** (`👍`, `🎉`, `✅`, skin-tone/ZWJ/flag sequences) as well as
  the legacy names `like` | `heart` | `laugh` | `surprised` | `sad` | `angry`.
- `unset_message_reaction` — Remove a previously-set reaction. Send back the
  `reactionType` exactly as it appears on the message (a legacy `like` renders
  as 👍 but must be removed as `like`).

### Teams Transcripts (3 tools, `m365-teams-transcripts`)
- `list_transcripts` — List every transcript recorded for a meeting (a
  recurring series has one per transcribed occurrence)
- `get_transcript` — Get metadata for a single transcript (created/ended
  time, organizer) — not its text
- `get_transcript_content` — Get the actual transcript text, as WebVTT
  (timestamped, speaker-tagged cues). Requires a meeting the organizer
  turned on live transcription for, and the meeting must not have expired.

### People (4 tools)
- `search_people` — Search by name or email
- `get_profile` — Get user profile
- `get_manager` — Get user's manager
- `get_direct_reports` — Get direct reports

### Presence (2 tools, `m365-presence`)
- `get_my_presence` — Get the caller's own availability and activity
- `list_colleague_presence` — Get presence for the people most relevant to
  the caller (Graph's own relevance ranking via `/me/people`, no keyword
  needed), filtered to organization users and batched through
  `getPresencesByUserId` — groups and external contacts are skipped since
  only organization users have presence

### Hotmail — Mail (5 tools, `hotmail-mail`, personal accounts only)
- `list_emails` — List recent emails from inbox or a folder
- `get_email` — Get a single email with full body
- `search_emails` — Search across all folders
- `list_email_attachments` — List an email's attachments (metadata only)
- `get_email_attachment` — Download one file attachment (up to 15 MB)

Read-only, same shape as `m365-mail-read` minus the organizational
aggregation tools (ready-to-pay notices, bill emails, hand-offs) — those are
work-account workflows that don't apply to a personal inbox. No send server
exists yet for Hotmail.

### Hotmail — Calendar (6 tools, `hotmail-calendar`, personal accounts only)
- `list_events` — List upcoming events
- `get_event` — Get event details
- `create_event` — Create a new event
- `update_event` — Modify an event
- `cancel_event` — Cancel with notification
- `respond_to_event` — Accept / tentatively accept / decline an invitation

No `find_free_slots` — Graph's scheduling-assistant API
(`/me/findMeetingTimes`) is a work-or-school (Exchange Online) feature and
isn't available for personal Microsoft accounts.

### Hotmail — Contacts (3 tools, `hotmail-people`, personal accounts only)
- `list_contacts` — List contacts, alphabetical by display name
- `get_contact` — Get a single contact by ID
- `search_contacts_by_email` — Find contacts with a given exact email address

Read-only. `search_contacts_by_email` is the only filter Microsoft Graph
documents for the contacts resource (`emailAddresses/any(a:a/address eq
...)`) — there's no general keyword search for contacts, unlike mail's
`$search`. No write server exists yet for Hotmail contacts.

### Excluded Senders (4 tools, `excluded-senders`)
- `list_excluded_senders` — List every excluded sender/domain for this tenant
- `add_excluded_sender` — Add a sender email address or bare domain
- `update_excluded_sender` — Update an existing row's pattern or note
- `remove_excluded_sender` — Remove a row by id

Not a Microsoft Graph server — see the callout above
**[excluded-senders](#servers)**. Backs the myOutlook tile's
practice-specific exclusion filter.

## Briefing email source

`briefing-sources/email.json` (declared as `briefingEmailSources` in
`.claude-plugin/plugin.json`) lets the mySidekick morning briefing read this
mailbox alongside every other connected email account.

It maps `m365-mail-read/list_emails` onto the canonical `email/Message`
contract. It passes `unreadOnly: true` so Graph filters server-side — otherwise
`limit: 10` returns "the unread subset of the ten newest", which on a busy
morning is routinely empty. `unreadFilter` repeats the check client-side as
defence in depth.

The file is inert unless declared, and `scripts/validate.ts` enforces that it
names only a server this plugin owns and uses an https compose template with
known placeholders. Schema:
`myHubV2/packages/shared/src/briefing-sources/email-source-schema.ts`.

## OAuth redirect URIs — register these before a server can be connected

**Every MCP server in this plugin has its OWN callback URL**, because the gateway
builds it as `${BASE_URL}${serverPath}/callback`. Each one must be listed in the
provider's app registration or the connect flow dies with
`redirect_uri_mismatch` / `Invalid Redirect URI` — and it dies at the moment a
user first clicks Connect, which can be months after the server shipped.

**Adding a server to `.mcp.json` therefore requires registering two more URIs.**
There is no way to discover the omission from CI: the code, the manifest and the
validator are all perfectly happy, and only a human clicking Connect finds out.

There are exactly **two gateway hosts**, not one per environment:

| Tenants in | Reach the gateway at | Why |
|---|---|---|
| QA (Azure `staging`) | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io` | tenant sets `MCP_SERVERS_BASE_URL`, which rewrites the host in this file |
| UAT and Production | `https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io` | no `MCP_SERVERS_BASE_URL` set, so the URL below is used verbatim |

So each server needs **both** rows below registered against the Entra app registration.

| Server | Redirect URIs (register both) |
|---|---|
| `m365-mail-read` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-mail-read/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-mail-read/callback` |
| `m365-mail-send` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-mail-send/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-mail-send/callback` |
| `m365-calendar` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-calendar/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-calendar/callback` |
| `m365-files` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-files/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-files/callback` |
| `m365-teams` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-teams/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-teams/callback` |
| `m365-teams-transcripts` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-teams-transcripts/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-teams-transcripts/callback` |
| `m365-people` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-people/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-people/callback` |

> Register these under the Entra app registration whose id is `ENTRA_CLIENT_ID`
> on the gateway (Azure Portal → App registrations → Authentication → Web →
> Redirect URIs). These seven servers share one app registration, differing
> only by requested scopes.
>
> `m365-mail-send` is only reached when a user creates a draft, so an unregistered
> URI there stays invisible until someone clicks "Open draft".

### `m365-presence` uses a DIFFERENT, separate app registration

(`M365_PRESENCE_CLIENT_ID`/`M365_PRESENCE_CLIENT_SECRET`) — deliberately, and
for a different reason than Hotmail's split below. `m365-presence` is still a
work-or-school app, same audience as the main app above. The split exists
because `Presence.Read.All` requires tenant admin consent, and the main app
may be administered by someone with no path to add a redirect URI or grant
that consent for it (confirmed live: connecting `m365-presence` through an
unregistered redirect URI throws `AADSTS50011: redirect_uri_mismatch`).
Registering a new app is a lower-privilege action in most tenants than
administering an existing one, so whoever can create their own app
registration can register the redirect URI and grant admin consent for just
this app, without needing access to the main one.

Register this app as **"Accounts in this organizational directory only"**
(or your tenant's equivalent) — **NOT** "Personal Microsoft accounts" (that's
the Hotmail app below).

| Server | Redirect URIs (register both, on the m365-presence app, not the main one) |
|---|---|
| `m365-presence` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/m365-presence/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/m365-presence/callback` |

Also add the **`Presence.Read.All`** delegated permission (Microsoft Graph)
on this app and grant admin consent for it specifically — consenting on the
main app does nothing here, since this is a different app entirely.

**`hotmail-mail`/`hotmail-calendar` use a DIFFERENT, separate app registration**
(`HOTMAIL_CLIENT_ID`/`HOTMAIL_CLIENT_SECRET`) — deliberately, because the main
app above is configured "work or school accounts only" (confirmed live:
signing in with a personal account there returns "You can't sign in here with
a personal account"). The Hotmail app must be registered as **"Personal
Microsoft accounts only"** with authority `https://login.microsoftonline.com/consumers`,
so the two apps stay mutually exclusive by design, not just by which env vars
happen to be set.

| Server | Redirect URIs (register both, on the HOTMAIL app, not the main one) |
|---|---|
| `hotmail-mail` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/hotmail-mail/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/hotmail-mail/callback` |
| `hotmail-calendar` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/hotmail-calendar/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/hotmail-calendar/callback` |
| `hotmail-people` | `https://myhub-mcp-servers-staging.orangesky-e321d350.westus2.azurecontainerapps.io/hotmail-people/callback`<br>`https://myhub-mcp-servers.thankfulcliff-9090ceed.westus2.azurecontainerapps.io/hotmail-people/callback` |

Also add the **`Contacts.Read`** delegated permission (Microsoft Graph) on
the HOTMAIL app for `hotmail-people` to work.

> As of this writing, `HOTMAIL_CLIENT_ID`/`HOTMAIL_CLIENT_SECRET` are only
> wired into the staging deploy (`deploy-staging.yml`) — production's
> container doesn't have them yet (`deploy-production.yml` doesn't sync env
> vars at all; see `sync-integration-env.yml` for the workflow that would
> need a new block to backfill this onto production without a redeploy).
> Registering the production redirect URI now is still worthwhile so it's
> not forgotten later.
