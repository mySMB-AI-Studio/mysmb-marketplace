"""Email Management: add the two automations its 'package writes only' tables need, and wire them in.

email_messages and email_activity_log are kept by the package (settings.packageWritesOnly): only the package's own
automations may write them. The original build never had those automations, so the sync could not file messages or
log its run (seen on QA, 1 Dec 2026). This adds:
  - Email Management: record email messages  (upsert by message_id, so a message is never filed twice)
  - Email Management: log activity           (one or more Activity log entries)
and moves the process's message/log writes onto them (process v0.3.0: jobs on v0.2.0 are pinned).
"""
import hashlib, json, os, sys

sys.path.insert(0, os.path.dirname(__file__))
W = "C:/wt/cra-agent-official"
PKG = f"{W}/plugins/email-management"
SLUG = "email-management"


def det_uuid(name):
    h = hashlib.sha256(name.encode()).hexdigest()
    return f"{h[0:8]}-{h[8:12]}-4{h[13:16]}-{(int(h[16], 16) & 3 | 8):x}{h[17:20]}-{h[20:32]}"


def sort_keys(v):
    if isinstance(v, list):
        return [sort_keys(x) for x in v]
    if isinstance(v, dict):
        return {k: sort_keys(v[k]) for k in sorted(v)}
    return v


def with_hash(p):
    rest = {k: v for k, v in p.items() if k != "contentHash"}
    rest["contentHash"] = hashlib.sha256(json.dumps(sort_keys(rest), ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
    return sort_keys(rest)


def read(p):
    with open(p, encoding="utf8") as f:
        return json.load(f)


def write(p, v):
    with open(p, "w", encoding="utf8", newline="\n") as f:
        f.write(json.dumps(v, ensure_ascii=False, indent=2) + "\n")


def sub(s, a, b):
    assert s.count(a) == 1, (s.count(a), a[:90])
    return s.replace(a, b)


COMMON = '''import re
from datetime import datetime, timezone
from typing import Any

EM_ISO = re.compile(r"\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}")


def em_text(value: Any, limit: int) -> str:
    return str(value).strip()[:limit] if value is not None else ""


def em_items(value: Any, cap: int) -> list[Any]:
    return list(value)[:cap] if isinstance(value, list) else []

'''

MESSAGES_CODE = COMMON + '''
EM_CLASSES = ("real", "noise_newsletter", "noise_notification", "noise_no_reply")

recorded = 0
skipped = 0
problems: list[str] = []
for item in em_items(params.get("messages"), 100):
    if not isinstance(item, dict):
        skipped += 1
        continue
    message_id = em_text(item.get("message_id"), 300)
    if not message_id:
        skipped += 1
        problems.append("a message without a message_id")
        continue
    classification = em_text(item.get("classification"), 40)
    if classification not in EM_CLASSES:
        classification = "real"
    data: dict[str, Any] = {
        "message_id": message_id,
        "classification": classification,
        "is_ignored": bool(item.get("is_ignored")) or classification != "real",
    }
    for key, limit in (("thread_id", 300), ("from_address", 300), ("preview", 2000)):
        value = em_text(item.get(key), limit)
        if value:
            data[key] = value
    direction = em_text(item.get("direction"), 20)
    if direction in ("inbound", "outbound"):
        data["direction"] = direction
    received_at = em_text(item.get("received_at"), 40)
    if EM_ISO.match(received_at):
        data["received_at"] = received_at
    record: dict[str, Any] = {"title": em_text(item.get("subject"), 300) or "(no subject)", "data": data}
    work_item_id = em_text(item.get("work_item_id"), 80)
    if work_item_id:
        record["links"] = {"work_item": [work_item_id]}
    # Not an upsert: that needs a required unique key field, and message_id is neither. Search (message_id is a
    # searchable field), then match it exactly, so a message already on file is updated, never filed twice.
    page = api.records.list(type_slug="email_messages", limit=50, q=message_id)
    same = [r for r in (page.get("records") or []) if em_text(((r or {}).get("data") or {}).get("message_id"), 300) == message_id]
    if same:
        api.records.update(type_slug="email_messages", record_id=em_text(same[0].get("id"), 80), record=record)
    else:
        api.records.create(type_slug="email_messages", record=record)
    recorded += 1

summary = f"{recorded} message(s) recorded"
if skipped:
    summary += f", {skipped} skipped" + (f" ({'; '.join(problems[:3])})" if problems else "")
'''

LOG_CODE = COMMON + '''
EM_ACTIONS = ("status_change", "owner_change", "note_added", "draft_created", "workq_created", "snoozed", "ignored", "synced")

now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
logged = 0
skipped = 0
problems: list[str] = []
for entry in em_items(params.get("entries"), 50):
    if not isinstance(entry, dict):
        skipped += 1
        continue
    title = em_text(entry.get("summary"), 300)
    action_type = em_text(entry.get("action_type"), 40) or "synced"
    if not title or action_type not in EM_ACTIONS:
        skipped += 1
        problems.append("an entry without a summary" if not title else f"unknown action_type {action_type}")
        continue
    occurred_at = em_text(entry.get("occurred_at"), 40)
    data: dict[str, Any] = {
        "action_type": action_type,
        "actor_label": em_text(entry.get("actor_label"), 120) or "Email Management",
        "occurred_at": occurred_at if EM_ISO.match(occurred_at) else now,
    }
    details = em_text(entry.get("details"), 2000)
    if details:
        data["details"] = details
    record: dict[str, Any] = {"title": title, "data": data}
    work_item_id = em_text(entry.get("work_item_id"), 80)
    if work_item_id:
        record["links"] = {"work_item": [work_item_id]}
    api.records.create(type_slug="email_activity_log", record=record)
    logged += 1

summary = f"{logged} activity log entr{'y' if logged == 1 else 'ies'} written"
if skipped:
    summary += f", {skipped} skipped" + (f" ({'; '.join(problems[:3])})" if problems else "")
'''


def automation(key, name, description, param, param_label, param_desc, code, outputs, scopes, action):
    p = {"name": param, "type": "list[dict]", "control": "hidden", "label": param_label, "description": param_desc, "required": True}
    return with_hash({
        "kind": "automation",
        "originKey": det_uuid(f"automation:{SLUG}:{key}"),
        "name": name,
        "description": description,
        "level": "org",
        "declaredScopes": scopes,
        "dependencies": [],
        "tags": [],
        "practiceRun": {"intendedActions": [{"method": action, "ns": "records", "summary": f"records.{action}"}], "version": 2},
        "flowIr": {
            "irVersion": 1,
            "name": name,
            "description": description,
            "params": [p],
            "triggers": [{"kind": "manual"}],
            "rootOrder": [key.replace("-", "_")],
            "nodes": [{
                "id": key.replace("-", "_"),
                "kind": "python",
                "title": name.split(": ", 1)[1].capitalize(),
                "summary": description.split(". ")[0] + ".",
                "params": [dict(p, binding=f"{{{{ params.{param} }}}}")],
                "code": code,
                "outputs": outputs,
            }],
        },
    })


MSG = automation(
    "record-email-messages", "Email Management: record email messages",
    "Files the emails one sync run read in the Email messages table, each linked to its work item (noise with no work item). "
    "A message already on file (same message_id) is updated, never filed twice. Uses no AI.",
    "messages", "Messages",
    "One entry per email: message_id (required), thread_id, subject, from_address, direction (inbound or outbound), "
    "received_at (ISO date-time), preview, classification (real, noise_newsletter, noise_notification, noise_no_reply), "
    "is_ignored, work_item_id (the Email work items record it belongs to, for real correspondence).",
    MESSAGES_CODE,
    [{"name": "recorded", "type": "int", "description": "How many messages were filed or updated"},
     {"name": "skipped", "type": "int", "description": "How many entries could not be filed"},
     {"name": "summary", "type": "str", "description": "One line: recorded and skipped"}],
    ["records:email_messages:read", "records:email_messages:write", "records:email_work_items:read"], "create")

LOG = automation(
    "log-activity", "Email Management: log activity",
    "Writes one or more entries to the Activity log table: what changed on a work item, who did it and when, or that a "
    "sync run finished. Uses no AI.",
    "entries", "Entries",
    "One entry per action: summary (required), action_type (status_change, owner_change, note_added, draft_created, "
    "workq_created, snoozed, ignored or synced), actor_label (a person's name, or Email Management), details, "
    "work_item_id, occurred_at (ISO date-time; empty = now).",
    LOG_CODE,
    [{"name": "logged", "type": "int", "description": "How many entries were written"},
     {"name": "skipped", "type": "int", "description": "How many entries could not be written"},
     {"name": "summary", "type": "str", "description": "One line: written and skipped"}],
    ["records:email_activity_log:read", "records:email_activity_log:write", "records:email_work_items:read"], "create")

if __name__ == "__main__":
    os.makedirs(f"{PKG}/content/automations", exist_ok=True)
    rels = []
    for a in (MSG, LOG):
        rel = f"content/automations/{a['originKey']}.json"
        write(f"{PKG}/{rel}", a)
        rels.append(rel)

    # --- process: messages and log through the automations; v0.3.0 ---
    pf = [f for f in os.listdir(f"{PKG}/content/processes")][0]
    p = read(f"{PKG}/content/processes/{pf}")
    d = p["definition"]
    gone = ("records.write:email_messages", "records.write:email_activity_log")
    # Declared (the bundle requires it for automations that write records), but no direct agent tool: only the automations write these.
    assert all(c in d["capabilities"] for c in gone)
    # A process must declare the plain "records.write" when an automation it uses writes records (myHubV2 process/validate.ts).
    if "records.write" not in d["capabilities"]:
        d["capabilities"].append("records.write")
    d["tools"] = [t for t in d["tools"] if t.get("capability") not in gone] + [{"automation": MSG["originKey"]}, {"automation": LOG["originKey"]}]
    s0, s1 = d["statuses"][0], d["statuses"][1]
    t = s0["instructions"]
    t = sub(t, "is noise; record it in Email messages (records.write:email_messages) with classification set accordingly and is_ignored = true, and do not create",
            "is noise; keep it for Record email messages (step 11) with classification set accordingly and is_ignored = true, and do not create")
    t = sub(t, "5. Record the message itself (records.write:email_messages, classification = real, is_ignored = false), linked to the work item.",
            "5. Keep the message for Record email messages (step 11) with classification = real, is_ignored = false and the id of its work item.")
    t = sub(t, "11. Log every create/update on a work item to the Activity log (records.write:email_activity_log, action_type = synced, actor_label = 'Email Management').",
            "11. File and log the run. Call Record email messages (the Email Management: record email messages tool) ONCE with every message from this run, real and noise: message_id, thread_id, subject, from_address, direction, received_at, preview, classification, is_ignored, and work_item_id for real correspondence. It never files the same message twice. Then call Log activity (the Email Management: log activity tool) ONCE with one entry per work item you created or updated: summary (what changed), action_type = synced, actor_label = 'Email Management', work_item_id. These two tables are kept by Email Management: only these tools can write them.")
    assert "records.write:email_messages" not in t and "records.write:email_activity_log" not in t
    s0["instructions"] = t
    s1["instructions"] = sub(s1["instructions"],
                             "Record one Activity log entry (records.write:email_activity_log, action_type = synced, actor_label = 'Email Management', summary = 'Sync run completed', details = the counts)",
                             "Call Log activity with one entry (action_type = synced, actor_label = 'Email Management', summary = 'Sync run completed', details = the counts)")
    d["version"] = "0.3.0"
    write(f"{PKG}/content/processes/{pf}", with_hash(p))

    # --- agent: chat can't write the kept tables; say so instead of telling it to ---
    old_log = "Log anything you change to the Activity log table (actor_label = the person's name when you know it, else 'a person', action_type matching what you did) the same way the sync does, so the item detail page's history stays complete."
    new_log = "The Activity log and Email messages tables are kept by Email Management's own automations, so you can read them but not write them from chat; the sync logs its own work. When you change a work item in chat, add a dated line to its notes saying what changed and who asked, so its history stays complete."
    af = [f for f in os.listdir(f"{PKG}/content/agents")][0]
    a = read(f"{PKG}/content/agents/{af}")
    a["rolePrompt"] = sub(a["rolePrompt"], old_log, new_log)
    write(f"{PKG}/content/agents/{af}", with_hash(a))
    with open(f"{PKG}/agents/email-management.md", encoding="utf8") as f:
        md = f.read()
    with open(f"{PKG}/agents/email-management.md", "w", encoding="utf8", newline="\n") as f:
        f.write(sub(md, old_log, new_log))

    # --- manifest + marketplace entry + README ---
    pj = read(f"{PKG}/.claude-plugin/plugin.json")
    pj["content"]["automations"] = rels
    write(f"{PKG}/.claude-plugin/plugin.json", pj)
    mk = read(f"{W}/.claude-plugin/marketplace.json")
    e = [x for x in mk["plugins"] if x["name"] == SLUG][0]
    e["content"]["automations"] = rels
    write(f"{W}/.claude-plugin/marketplace.json", mk)
    with open(f"{PKG}/README.md", encoding="utf8") as f:
        rd = f.read()
    rd = sub(rd, "- **Tables:** Email work items, Email messages, Ignore rules, Activity log.",
             "- **Automations:** *record email messages* and *log activity*. Email messages and Activity log are kept by the\n"
             "  package (only these automations write them); the sync calls both every run. They install as drafts: a workspace\n"
             "  admin publishes them, and they run as that admin.\n"
             "- **Tables:** Email work items, Email messages, Ignore rules, Activity log.")
    rd = rd.replace("No environment variables of its own; the Microsoft 365 mail servers use the Microsoft 365 sign-in.\n",
                    "No environment variables of its own; the Microsoft 365 mail servers use the Microsoft 365 sign-in.\n\n"
                    "**One-off per workspace:** give the agent (its own identity, e.g. \"<name>'s Email Management\") access to the\n"
                    "4 tables in Admin → Records → Permissions: Email work items and Email messages View/Create/Edit, Activity log and\n"
                    "Ignore rules View/Create. A new table gives agents no access, and \"Everyone in the workspace\" doesn't include them.\n")
    with open(f"{PKG}/README.md", "w", encoding="utf8", newline="\n") as f:
        f.write(rd)
    print("automations:", MSG["originKey"], LOG["originKey"])
