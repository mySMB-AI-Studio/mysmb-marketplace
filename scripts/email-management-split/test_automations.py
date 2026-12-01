"""Run both Email Management automation nodes the way the sandbox does (restricted builtins, guarded __import__),
against a mock records API: real-shaped inputs, bad inputs, and the publish practice run (no list given)."""
import builtins, json, sys
sys.path.insert(0, r"C:\wt\_check\em")
import add_automations as A

ALLOWED = {"abc", "base64", "bisect", "calendar", "collections", "contextlib", "copy", "csv", "dataclasses", "datetime", "decimal", "difflib", "enum", "fractions", "functools", "hashlib", "heapq", "html", "io", "itertools", "json", "math", "numbers", "operator", "pathlib", "random", "re", "secrets", "statistics", "string", "textwrap", "time", "types", "typing", "unicodedata", "uuid", "zoneinfo"}
real = builtins.__import__


def guarded(name, g=None, l=None, fromlist=(), level=0):
    if level > 0 or name.split(".")[0] not in ALLOWED:
        raise ImportError(f'import of "{name}" is not allowed in automation nodes')
    return real(name, g, l, fromlist, level)


BANNED = {"eval", "exec", "compile", "input", "breakpoint", "help", "exit", "quit", "globals", "vars", "memoryview", "__loader__", "__spec__"}
RB = {k: v for k, v in vars(builtins).items() if k not in BANNED}
RB["__import__"] = guarded


class Records:
    def __init__(self):
        self.calls, self.rows = [], {}

    def upsert(self, *, type_slug, key, record):
        assert set(record) <= {"title", "data", "links"}, record
        self.calls.append(("upsert", type_slug, key, record))
        self.rows[(type_slug, key["value"])] = record
        return {"id": "r-" + key["value"]}

    def create(self, *, type_slug, record):
        assert set(record) <= {"title", "data", "links"}, record
        self.calls.append(("create", type_slug, record))
        return {"id": f"r{len(self.calls)}"}


def run(auto, params):
    rec = Records()
    api = type("Api", (), {"records": rec})()
    g = {"__builtins__": RB, "api": api, "params": params}
    builtins.exec(auto["flowIr"]["nodes"][0]["code"], g)
    outs = {o["name"]: g.get(o["name"]) for o in auto["flowIr"]["nodes"][0]["outputs"]}
    return rec, outs


fails = 0


def check(label, cond, extra=""):
    global fails
    print(("ok   " if cond else "FAIL ") + label + ("" if cond else f"  {extra}"))
    fails += 0 if cond else 1


# --- record email messages ---
msgs = [
    {"message_id": "AAMk1", "thread_id": "T1", "subject": "End-of-day close-out", "from_address": "sean@client.com.au", "direction": "inbound",
     "received_at": "2026-11-30T21:14:05Z", "preview": "Hi team...", "classification": "real", "is_ignored": False, "work_item_id": "7dde71c7-97e5-4f80-a884-8a01a5069a6a"},
    {"message_id": "AAMk2", "subject": "Your weekly Xero tips", "from_address": "marketing@xero.com", "classification": "noise_newsletter", "is_ignored": True},
    {"message_id": "AAMk3", "subject": "", "classification": "weird", "received_at": "yesterday", "direction": "sideways"},
    {"subject": "no id"},
    "not a dict",
]
rec, out = run(A.MSG, {"messages": msgs})
check("messages: 3 filed, 2 skipped", out["recorded"] == 3 and out["skipped"] == 2, out)
check("messages: upsert keyed by message_id (never filed twice)", all(c[0] == "upsert" and c[2] == {"field": "message_id", "value": c[3]["data"]["message_id"]} for c in rec.calls))
r1 = rec.rows[("email_messages", "AAMk1")]
check("messages: real message linked to its work item, fields kept", r1["links"] == {"work_item": ["7dde71c7-97e5-4f80-a884-8a01a5069a6a"]} and r1["data"]["direction"] == "inbound" and r1["data"]["received_at"].startswith("2026-11-30T21:14") and r1["title"] == "End-of-day close-out" and r1["data"]["is_ignored"] is False)
r2 = rec.rows[("email_messages", "AAMk2")]
check("messages: noise has no work item and is_ignored", "links" not in r2 and r2["data"]["is_ignored"] is True and r2["data"]["classification"] == "noise_newsletter")
r3 = rec.rows[("email_messages", "AAMk3")]
check("messages: bad classification -> real, bad direction/date dropped, empty subject -> (no subject)", r3["data"]["classification"] == "real" and "direction" not in r3["data"] and "received_at" not in r3["data"] and r3["title"] == "(no subject)")
check("messages: summary names the skips", "3 message(s) recorded, 2 skipped" in out["summary"] and "message_id" in out["summary"], out["summary"])
rec, out = run(A.MSG, {})  # practice run: no list
check("messages: practice run (no messages) writes nothing and succeeds", out["recorded"] == 0 and not rec.calls, out)
rec, out = run(A.MSG, {"messages": [{"message_id": f"m{i}"} for i in range(150)]})
check("messages: capped at 100 per call", out["recorded"] == 100)

# --- log activity ---
entries = [
    {"summary": "New work item from Sean Matthew Baker", "action_type": "synced", "work_item_id": "7dde71c7-97e5-4f80-a884-8a01a5069a6a"},
    {"summary": "Sync run completed", "details": "7 new, 4 work items, 3 noise"},
    {"summary": "Assigned to Jeric", "action_type": "owner_change", "actor_label": "Jeric Ballesteros", "occurred_at": "2026-12-01T03:00:00Z"},
    {"summary": "", "action_type": "synced"},
    {"summary": "Bad type", "action_type": "deleted"},
]
rec, out = run(A.LOG, {"entries": entries})
check("log: 3 written, 2 skipped", out["logged"] == 3 and out["skipped"] == 2, out)
c0, c1, c2 = rec.calls[0][2], rec.calls[1][2], rec.calls[2][2]
check("log: linked entry keeps its work item, default actor Email Management", c0["links"] == {"work_item": ["7dde71c7-97e5-4f80-a884-8a01a5069a6a"]} and c0["data"]["actor_label"] == "Email Management" and c0["data"]["action_type"] == "synced")
check("log: empty action_type -> synced, occurred_at defaults to now (ISO)", c1["data"]["action_type"] == "synced" and c1["data"]["occurred_at"][:4] == "2026" and "T" in c1["data"]["occurred_at"] and c1["data"]["details"].startswith("7 new"))
check("log: given occurred_at and actor kept", c2["data"]["occurred_at"] == "2026-12-01T03:00:00Z" and c2["data"]["actor_label"] == "Jeric Ballesteros")
check("log: summary wording", out["summary"].startswith("3 activity log entries written, 2 skipped"), out["summary"])
rec, out = run(A.LOG, {"entries": [{"summary": "one"}]})
check("log: singular wording", out["summary"] == "1 activity log entry written", out["summary"])
rec, out = run(A.LOG, {})
check("log: practice run (no entries) writes nothing and succeeds", out["logged"] == 0 and not rec.calls)
print("ALL PASS" if not fails else f"{fails} FAILED")
sys.exit(1 if fails else 0)
