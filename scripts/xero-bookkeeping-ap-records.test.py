"""Execute packaged AP Python against synthetic APIs only; no network or live runs."""
import ast
import base64
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "plugins/xero-bookkeeping-ap/content"
CLIENT = "11111111-1111-4111-8111-111111111111"


def scripts():
    for path in (PACKAGE / "automations").glob("*.json"):
        document = json.loads(path.read_text(encoding="utf-8"))
        for node in document["flowIr"]["nodes"]:
            if "code" in node:
                yield document, node["code"]


def is_intake(code):
    """The intakes add AP bill rows. Other packaged automations that create rows (the payment run) are not intakes."""
    return 'records.create(type_slug="ap_bill"' in code


class FakeApi:
    def __init__(self, scratch):
        self.created, self.updated, self.calls = [], [], []
        self.persisted = "{}"
        self.writes = 0
        self.files = SimpleNamespace(read=self.read_file, get=self.get_file, put=self.put_file, scratch_path=lambda name: str(Path(scratch) / name))
        self.scratch = Path(scratch)
        self.extension = SimpleNamespace(settings=lambda: {"start_reading_from": "2026-11-01", "mail_folders": ["Inbox"]})
        self.records = SimpleNamespace(list=self.list_records, create=self.create, update=self.update)
        self.connectors = SimpleNamespace(invoke=self.invoke)
        self.artifacts = SimpleNamespace(put=lambda **kw: {"artifact_id": "artifact-a"}, get=lambda **kw: str(Path(scratch) / "bill.pdf"))
        self.ai = SimpleNamespace(extract=lambda **kw: {"documents": [{"kind": "tax_invoice", "supplier_name": "Supplier", "bill_to_name": "Alpha", "invoice_number": "INV-1", "total": 123.45, "gst": 11.22, "confidence": 90, "currency": "AUD"}]})
        (Path(scratch) / "bill.pdf").write_bytes(b"synthetic PDF")

    def read_file(self, *, file):
        return self.persisted

    def get_file(self, *, file):
        # Match the live binary API: get returns a path, never file contents.
        path = self.scratch / "downloaded-state.json"
        path.write_text(self.persisted)
        return str(path)

    def put_file(self, *, file, content):
        self.writes += 1
        self.persisted = content

    def list_records(self, *, type_slug, **kw):
        rows = [{"id": CLIENT, "title": "Alpha", "data": {"ap_enabled": True, "ap_xero_tenant_id": "xero-a", "ap_xero_org_name": "Alpha", "ap_approval_route": "draft_only"}}] if type_slug == "client" else []
        return {"records": rows, "nextCursor": None}

    def create(self, *, type_slug, record):
        if set(record) != {"title", "data", "links"}:
            raise ValueError("strict Records envelope required")
        self.created.append(record)
        return {"id": "bill-a", **record}

    def update(self, *, type_slug, record_id, record):
        if set(record) != {"data"}:
            raise ValueError("strict Records patch envelope required")
        self.updated.append(record)

    def invoke(self, *, server, tool, args):
        self.calls.append((server, tool, args))
        if tool == "list_connections":
            if server == "xero-api":
                return [{"tenantId": "xero-a", "tenantName": "Alpha", "tenantType": "ORGANISATION"}]
            return {"tenants": [{"tenantId": "xero-a", "tenantName": "Alpha"}]}
        if tool == "list_invoices":
            return {"Invoices": [{"InvoiceID": "xero-bill-a", "InvoiceNumber": "INV-1", "UpdatedDateUTC": "2026-11-17T01:00:00Z", "Contact": {"Name": "Supplier"}, "Total": 123.45, "TotalTax": 11.22, "CurrencyCode": "AUD", "Status": "DRAFT"}]}
        if tool in ("list_history", "list_attachments"):
            return []
        if tool == "list_labels":
            return []
        if tool == "list_messages":
            return {"messages": [{"id": "email-a", "internalDate": "2026-11-17T01:00:00Z", "from": "supplier@example.test", "subject": "Invoice", "hasAttachments": True}]}
        if tool == "get_message":
            return {"attachments": [{"attachmentId": "attachment-a", "filename": "bill.pdf", "mimeType": "application/pdf", "size": 500}]}
        if tool == "list_emails":
            return {"emails": [{"id": "email-a", "receivedDateTime": "2026-11-17T01:00:00Z", "from": "supplier@example.test", "subject": "Invoice", "hasAttachments": True}]}
        if tool == "list_email_attachments":
            return {"attachments": [{"id": "attachment-a", "name": "bill.pdf", "contentType": "application/pdf", "size": 500}]}
        if server == "xero-api" and tool == "get_attachment":
            return {"contentType": "application/pdf", "base64": base64.b64encode(b"synthetic PDF").decode()}
        if tool in ("get_email_attachment", "get_attachment"):
            return {"name": "bill.pdf", "contentType": "application/pdf", "contentBase64": base64.b64encode(b"synthetic PDF").decode()}
        if tool == "upload_attachment":
            return {}
        raise AssertionError(f"Unexpected synthetic connector call: {server}/{tool}")


class PackagedRecordCalls(unittest.TestCase):
    def test_checkpoint_read_errors_and_corruption_stop_before_effects(self):
        for document, code in scripts():
            if not is_intake(code):
                continue
            for saved in ("not JSON", "[]", "null", '{"Inbox": []}', '{"Inbox": {"recent": "bad"}}', '{"Inbox": {"cursor": 4}}', '{"Inbox": {"hold": null}}', '{"Inbox": {"hold": {}}}'):
                with self.subTest(automation=document["name"], saved=saved), tempfile.TemporaryDirectory() as scratch:
                    api = FakeApi(scratch)
                    api.persisted = saved
                    with self.assertRaises((RuntimeError, ValueError)):
                        exec(compile(code, document["name"], "exec"), {"api": api})
                    self.assertEqual((api.created, api.calls, api.writes), ([], [], 0))
                    self.assertEqual(api.persisted, saved)
            with self.subTest(automation=document["name"], failure="read"), tempfile.TemporaryDirectory() as scratch:
                api = FakeApi(scratch)
                def fail_read(**kw):
                    raise RuntimeError("EACCES: permission denied")
                api.files.read = fail_read
                with self.assertRaisesRegex(RuntimeError, "EACCES"):
                    exec(compile(code, document["name"], "exec"), {"api": api})
                self.assertEqual((api.created, api.calls, api.writes), ([], [], 0))

    def test_confirmed_missing_checkpoint_starts_fresh(self):
        for document, code in scripts():
            if not is_intake(code):
                continue
            with self.subTest(automation=document["name"]), tempfile.TemporaryDirectory() as scratch:
                api = FakeApi(scratch)
                def missing_read(**kw):
                    raise RuntimeError("ENOENT: no such file or directory, open checkpoint")
                api.files.read = missing_read
                exec(compile(code, document["name"], "exec"), {"api": api})
                self.assertEqual(len(api.created), 1)

    def test_create_failure_preserves_cursor_and_holds_item_without_automatic_retry(self):
        for document, code in scripts():
            if not is_intake(code):
                continue
            with self.subTest(automation=document["name"]), tempfile.TemporaryDirectory() as scratch:
                api = FakeApi(scratch)
                key = "xero-a" if "Find new bills" in document["name"] else "Inbox"
                original = {"cursor": "2026-11-01T00:00:00Z", "recent": ["older-item"], "history": "keep"}
                api.persisted = json.dumps({key: original})
                attempts = []
                def fail_create(**kw):
                    attempts.append(kw)
                    raise RuntimeError("create outcome needs reconciliation")
                api.records.create = fail_create
                with self.assertRaisesRegex(RuntimeError, "held"):
                    exec(compile(code, document["name"], "exec"), {"api": api})
                held = json.loads(api.persisted)[key]
                self.assertEqual(held["cursor"], original["cursor"])
                self.assertEqual(held["recent"], original["recent"])
                self.assertEqual(held["history"], "keep")
                self.assertIn("hold", held)
                with self.assertRaisesRegex(RuntimeError, "held"):
                    exec(compile(code, document["name"], "exec"), {"api": api})
                self.assertEqual(len(attempts), 1)
                self.assertEqual(json.loads(api.persisted)[key], held)

    def test_partial_message_and_failed_success_checkpoint_never_automatically_duplicate(self):
        document, code = next((doc, code) for doc, code in scripts() if "(Outlook)" in doc["name"])
        for failure in ("second_create", "success_checkpoint"):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as scratch:
                api = FakeApi(scratch)
                if failure == "second_create":
                    extract = api.ai.extract
                    api.ai.extract = lambda **kw: {"documents": extract(**kw)["documents"] * 2}
                    create = api.records.create
                    def create_or_fail(**kw):
                        if api.created:
                            raise RuntimeError("second bill failed")
                        return create(**kw)
                    api.records.create = create_or_fail
                else:
                    put = api.files.put
                    def fail_after_create(**kw):
                        if api.created:
                            raise RuntimeError("checkpoint unavailable")
                        return put(**kw)
                    api.files.put = fail_after_create
                with self.assertRaises(RuntimeError):
                    exec(compile(code, document["name"], "exec"), {"api": api})
                self.assertEqual(len(api.created), 1)
                self.assertIn("hold", json.loads(api.persisted)["Inbox"])
                api.files.put = api.put_file
                with self.assertRaisesRegex(RuntimeError, "held"):
                    exec(compile(code, document["name"], "exec"), {"api": api})
                self.assertEqual(len(api.created), 1)

    def test_all_intakes_run_to_strict_create_envelopes(self):
        for document, code in scripts():
            if not is_intake(code):
                continue
            with self.subTest(automation=document["name"]), tempfile.TemporaryDirectory() as scratch:
                api = FakeApi(scratch)
                namespace = {"api": api}
                exec(compile(code, document["name"], "exec"), namespace)
                self.assertEqual(namespace["problems"], "")
                self.assertEqual(len(api.created), 1)
                record = api.created[0]
                self.assertEqual(record["title"], "Supplier · INV-1")
                self.assertEqual(record["links"], {"client": [CLIENT]})
                self.assertEqual(record["data"]["approval_route"], "draft_only")
                self.assertEqual(record["data"]["total"], 12345)
                self.assertEqual(record["data"]["gst"], 1122)
                self.assertIs(type(record["data"]["total"]), int)
                self.assertNotIn("bill_name", record["data"])
                self.assertNotIn("client", record["data"])
                self.assertTrue(all("hold" not in value for value in json.loads(api.persisted).values()))
                self.assertTrue(all(args.get("xero_tenant_id") == "xero-a" for server, tool, args in api.calls if server == "xero-api" and tool != "list_connections"))
                self.assertFalse([call for call in api.calls if call[0] == "xero-accounting"])

    def test_unmatched_mail_bill_has_no_client_relation_or_title_in_data(self):
        document, code = next((doc, code) for doc, code in scripts() if "(Outlook)" in doc["name"])
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApi(scratch)
            api.records.list = lambda **kw: {"records": [], "nextCursor": None}
            namespace = {"api": api}
            exec(compile(code, document["name"], "exec"), namespace)
            self.assertEqual(namespace["problems"], "")
            self.assertEqual(len(api.created), 1)
            self.assertEqual(api.created[0]["links"], {})
            self.assertNotIn("client", api.created[0]["data"])
            self.assertNotIn("bill_name", api.created[0]["data"])

    def test_no_packaged_automation_calls_xero_accounting(self):
        # Bookkeeping AP reads and writes Xero only through the Xero API connector (4 Dec 2026).
        for document, code in scripts():
            with self.subTest(automation=document["name"]):
                self.assertNotIn("xero-accounting", code)
                self.assertNotIn("connectors:xero-accounting", document["declaredScopes"])

    def test_read_xero_tool_reads_only_through_xero_api(self):
        document, code = next((doc, code) for doc, code in scripts() if doc["name"] == "Bookkeeping AP: read Xero")
        with tempfile.TemporaryDirectory() as scratch:
            def run(params):
                api = FakeApi(scratch)
                namespace = {"api": api, "params": params}
                exec(compile(code, document["name"], "exec"), namespace)
                return namespace, api.calls
            ns, calls = run({"operation": "list_invoices", "xero_tenant_id": "xero-a", "args": {"invoiceNumbers": ["INV-1", "INV-2"], "where": 'Type=="ACCPAY"'}})
            self.assertTrue(ns["ok"], ns["error"])
            self.assertEqual(ns["result"]["Invoices"][0]["InvoiceID"], "xero-bill-a")
            self.assertEqual(calls, [("xero-api", "list_invoices", {"invoiceNumbers": "INV-1,INV-2", "where": 'Type=="ACCPAY"', "xero_tenant_id": "xero-a"})])
            for params, message in (
                ({"operation": "create_invoice", "xero_tenant_id": "xero-a", "args": {}}, "operation must be"),
                ({"operation": "get_invoice", "xero_tenant_id": "", "args": {"invoiceId": "x"}}, "xero_tenant_id"),
                ({"operation": "list_contacts", "xero_tenant_id": "xero-a", "args": {"bogus": 1}}, "doesn't take bogus"),
            ):
                ns, calls = run(params)
                self.assertFalse(ns["ok"])
                self.assertIn(message, ns["error"])
                self.assertEqual(calls, [])

    def test_attach_pdf_uses_strict_patch_and_tenant_bound_connector_calls(self):
        found = next(((doc, code) for doc, code in scripts() if "Attach bill PDFs" in doc["name"]), None)
        if found is None:
            self.skipTest("Attach bill PDFs is paused: API connectors can't upload files yet (4 Dec 2026)")
        document, code = found
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApi(scratch)
            api.records.list = lambda **kw: {"records": [{"id": "bill-a", "data": {"document_artifact_id": "artifact-a", "xero_tenant_id": "xero-a", "invoice_number": "INV-1", "supplier_name": "Supplier"}}], "nextCursor": None}
            namespace = {"api": api}
            exec(compile(code, document["name"], "exec"), namespace)
            self.assertEqual(namespace["problems"], "")
            self.assertEqual(api.updated, [{"data": {"pdf_attached": True, "xero_bill_id": "xero-bill-a"}}])

    def test_all_intakes_use_minor_units_and_read_projected_extension_fields(self):
        for document, code in scripts():
            if not is_intake(code):
                continue
            with self.subTest(automation=document["name"]):
                # Load actual pure helpers without executing a mailbox or ledger loop.
                tree = ast.parse(code)
                tree.body = [node for node in tree.body if isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef))]
                namespace = {}
                exec(compile(tree, document["name"], "exec"), namespace)
                self.assertEqual(namespace["minor_units"]("1.005"), 101)
                self.assertEqual(namespace["minor_units"]("0"), 0)
                self.assertEqual(namespace["minor_units"](None), None)
                self.assertEqual(namespace["minor_units"]("not money"), None)
                self.assertEqual(namespace["minor_units"]("NaN"), None)
                self.assertIs(namespace["field"]({"data": {"ap_enabled": False}, "ap_enabled": True}, "ap_enabled"), False)
                self.assertEqual(namespace["field"]({"data": {"ap_xero_tenant_id": "xero-a"}}, "ap_xero_tenant_id"), "xero-a")


if __name__ == "__main__":
    unittest.main()
