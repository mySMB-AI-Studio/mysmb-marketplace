import time

started = time.monotonic()
# Stop starting new clients after this long, so a run stays inside the 20-minute limit; the next run carries on.
BUDGET_SECONDS = 13 * 60
WEEKLY_START_SECONDS = 8 * 60
# A client whose Xero file fails this many times in a day (a disconnected organisation, say) isn't retried until tomorrow.
FAIL_TRIES = 3
only = params.get("only") or []
# The ledger this pack checks (Xero when the node has no ledger param): its name and the client setting naming its file.
where, id_key, file_word, name_key = bk_ledger_info(params.get("ledger"))
start = "Bookkeeping: Start setup" if where == "Xero" else "Bookkeeping: Start checks setup (" + where + ")"
settings = bk_read_json(BK_SETTINGS)
summary = {"checked": [], "errors": [], "left": 0, "report_due": False}
problem = ""

if not settings:
    problem = ("Bookkeeping isn't set up yet. Run **" + start + "** and submit the Bookkeeping "
               + ("" if where == "Xero" else "checks ") + "setup form.")
else:
    today = bk_today(settings)
    clients = []
    known = []

    def _same(a, b):
        # "Irvine Jackson Pty Ltd", "irvine-jackson-pty-ltd" and "Irvine Jackson" are the same client.
        return bool(a) and bk_norm(str(a).replace("-", " ")) == bk_norm(str(b or "").replace("-", " "))

    for f in api.files.list(path=BK_CLIENTS):
        c = bk_read_json(f["path"]) if str(f.get("name") or "").endswith(".json") else None
        if c and c.get(id_key) and c.get("checks_enabled", True) is not False:
            known.append(str(c.get("name") or c.get("slug") or ""))
            if not only or any(_same(o, c.get(k)) for o in only for k in ("slug", "name", name_key)):
                clients.append(c)
    if not known:
        problem = ("No client business has ledger checks on (none in " + BK_CLIENTS + " with a " + file_word + " and ledger "
                   "checks on). To add one, run **" + start + "** with the business name and submit its Client "
                   + ("bookkeeping" if where == "Xero" else "checks") + " settings form.")
    elif only and not clients:
        problem = ("No client with ledger checks turned on matches \"" + ", ".join(only) + "\". Use the business name from its "
                   "Client bookkeeping settings" + (": " + ", ".join(sorted(known)) if known else "") + ".")
    secret = ck_secret()
    key_id = hashlib.sha256(secret.encode("utf-8")).hexdigest()[:8]
    for client in clients:
        path = BK_CHECKS + "/" + client["slug"] + ".json"
        state = bk_read_json(path) or {"version": 1, "slug": client["slug"]}
        # A manual run for named clients can set how far back the checks look (a test company's seeded history); it
        # stays until a manual run sets 0, so its findings don't close the next night.
        if only and str(params.get("look_back_months") or "").strip():
            months = int(re.sub(r"\D", "", str(params.get("look_back_months"))) or 0)
            if months:
                state["look_back_months"] = min(months, CK_LOOK_BACK_MAX_MONTHS)
            else:
                state.pop("look_back_months", None)
        if not only and state.get("last_daily") == str(today):
            continue
        failed = state.get("failed") or {}
        if not only and failed.get("on") == str(today) and failed.get("tries", 0) >= FAIL_TRIES:
            summary["errors"].append(str(client.get("name")) + ": " + str(failed.get("error") or "") + " (not retried again today)")
            continue
        last_weekly = ck_day(state.get("last_weekly"))
        weekly = bool(only) or not last_weekly or (today - last_weekly).days >= 7
        # A weekly check reads a lot more of the file, so it only starts with plenty of the budget left.
        if time.monotonic() - started > (WEEKLY_START_SECONDS if weekly else BUDGET_SECONDS):
            summary["left"] += 1
            continue
        exc = None
        try:
            since = (min(ck_fy_start(today), today - datetime.timedelta(days=90)) if weekly
                     else today - datetime.timedelta(days=CK_DAILY_DAYS))
            look_back = ck_look_back_days(state)
            if look_back:
                since = min(since, today - datetime.timedelta(days=look_back))
            ledger = bk_ledger(client, today, since, weekly)
            snap = state.setdefault("snapshot", {})
            if snap.get("key_id") != key_id:
                # A new key: start the bank fingerprints again rather than report every account as changed.
                snap["banks"] = {}
                snap["key_id"] = key_id
                snap["seeded"] = False
            intake = bk_read_json(BK_CHECKS + "/" + client["slug"] + "-intake.json") or {}
            register = bk_read_json(BK_CHECKS + "/" + client["slug"] + "-abr.json") if weekly else None
            assets = bk_read_json(BK_CHECKS + "/" + client["slug"] + "-assets.json") if weekly else None
            found, evaluated = ck_run(ledger, client, snap, today, secret, intake.get("captured"), register, intake.get("abns"), assets,
                                      look_back)
            item = ck_find_item(state, client)
            ticked = ck_ticked((item or {}).get("description")) if ck_item_open(item) else set()
            before = dict(state.get("findings") or {})
            new, resolved = ck_reconcile(state, found, evaluated, ticked, today)
            gone = [f for k, f in before.items() if k not in (state.get("findings") or {})]
            ck_bank_figures(ledger, state, today, weekly)
            state["last_daily"] = str(today)
            if weekly:
                state["last_weekly"] = str(today)
            state["truncated"] = ledger.get("truncated") or []
            # Only a weekly run reads everything, so only it decides what isn't checked (a daily run skips the
            # weekly lookups and would list those again).
            if "na" in ledger and (weekly or "na" not in state):
                state["na"] = sorted(ledger["na"] or [])
            state.pop("failed", None)
            what = ck_sync_item(client, settings, state, item, new, resolved, params["findings_form"])
            state["ledger"] = where
            # A copy for the findings table, where it's installed; Knowledge stays the checks' own record.
            # A manual run for named clients writes every row again, to refill a reinstalled or hand-edited table.
            rows = ck_publish(client, state, where, today, gone, resync=bool(only))
            health = ck_health(client, settings, state, where, resync=bool(only))
            bk_write_json(path, state)
            summary["checked"].append({"client": client["name"], "weekly": weekly, "open": len(ck_open(state)),
                                       "new": len(new), "resolved": len(resolved), "item": what, "table_rows": rows,
                                       "health_row": health})
        except Exception as exc:
            error = str(exc)[:300]
            summary["errors"].append(str(client.get("name")) + ": " + error)
            # Count today's failures on a fresh copy of the state, so nothing half-done is saved.
            try:
                fresh = bk_read_json(path) or {"version": 1, "slug": client["slug"]}
                before = fresh.get("failed") or {}
                tries = before.get("tries", 0) if before.get("on") == str(today) else 0
                fresh["failed"] = {"on": str(today), "tries": tries + 1, "error": error}
                # The health row turns grey with the error (only where a run has already recorded the client's ledger).
                if fresh.get("ledger"):
                    ck_health(client, settings, fresh, fresh["ledger"], error=error)
                bk_write_json(path, fresh)
            except Exception:
                pass
    # The weekly Data Quality report goes out once every client is checked and a week has passed since the last one.
    last = ck_day((bk_read_json(ck_report_path(params.get("ledger"))) or {}).get("on"))
    if CK_TABLE_OFF["why"]:
        summary["findings_table"] = "skipped: " + CK_TABLE_OFF["why"]
    if CK_TABLE_OFF["rows"]:
        summary["findings_table_rows_failed"] = CK_TABLE_OFF["rows"][:20]
    if CK_HEALTH_OFF["why"]:
        summary["health_table"] = "skipped: " + CK_HEALTH_OFF["why"]
    if CK_HEALTH_OFF["rows"]:
        summary["health_table_rows_failed"] = CK_HEALTH_OFF["rows"][:20]
    if CK_SNAPSHOT_OFF["why"]:
        summary["snapshot_table"] = "skipped: " + CK_SNAPSHOT_OFF["why"]
    if CK_SNAPSHOT_OFF["rows"]:
        summary["snapshot_table_rows_failed"] = CK_SNAPSHOT_OFF["rows"][:20]
    summary["report_due"] = bool(not only and not summary["left"] and clients and (not last or (today - last).days >= 7))
