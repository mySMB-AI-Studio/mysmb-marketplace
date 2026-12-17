"""Execute packaged AP Python against synthetic APIs only; no network or live runs."""
import ast
import base64
import hashlib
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


def xero_400(reason=None):
    """Xero's validation refusal as the platform passes it on: the body cut at 600 characters, then "…"."""
    bill = {"Type": "ACCPAY", "InvoiceID": "3e3c1e3f-361f-414a-98e1-9e89acba0ee9", "Payments": [], "CreditNotes": [],
            "HasErrors": True, "Contact": {"ContactID": "0672b6e1-27b5-408f-9cb2-675a402a382e", "HasValidationErrors": False},
            "DateString": "2026-12-11T00:00:00", "DueDateString": "2027-01-10T00:00:00", "LineItems": [{"Description": "x" * 300}]}
    if reason:
        bill = {"Type": "ACCPAY", "ValidationErrors": [{"Message": reason}]}
    body = json.dumps({"ErrorNumber": 10, "Type": "ValidationException", "Message": "A validation exception occurred",
                       "Elements": [bill]}, separators=(",", ":"))
    return "tool_error: xero-api.update_invoice failed (400): " + (body[:600] + "…" if len(body) > 600 else body)


PRE_WRITE_READS = {"list_accounts", "list_tax_rates", "list_tracking_categories"}


def effects(api):
    """The calls that matter for writes and attachments, without the pre-write check's reads."""
    return [call[1] for call in api.calls if call[1] not in PRE_WRITE_READS]


class FakeApprovalApi:
    def __init__(self, scratch):
        self.row = {"source": "gmail", "xero_tenant_id": "xero-a", "document_artifact_id": "artifact-a",
                    "pdf_upload_source": "artifact-a", "attachment_name": "Supplier + INV-1.pdf",
                    "invoice_number": "INV-1", "page_range": "1"}
        self.client = {"ap_xero_tenant_id": "xero-a"}
        self.record_reads, self.updated, self.calls, self.artifact_reads = [], [], [], []
        self.pdf = b"%PDF-1.7\nsynthetic fixture\n%%EOF"
        self.row["pdf_upload_source"] = f"artifact-a:{hashlib.sha256(self.pdf).hexdigest()}"
        self.pdf_pages, self.pdf_encrypted = 1, False
        self.path = Path(scratch) / "invoice.pdf"
        self.path.write_bytes(self.pdf)
        self.records = SimpleNamespace(get=self.get, list=self.list_records, update=self.update)
        self.connectors = SimpleNamespace(invoke=self.invoke)
        self.artifacts = SimpleNamespace(get=self.download)
        self.created_bill = None
        self.attachment = None
        self.upload_outcome = "ok"
        self.create_outcome = "ok"
        self.fail_id_save = False
        self.org_name, self.org_outcome = "Alpha Pty Ltd", "ok"
        # What the pre-write check reads from Xero (an unreadable list is None: the read fails).
        self.accounts = [{"Code": "400", "Name": "Advertising", "Type": "EXPENSE", "Class": "EXPENSE", "Status": "ACTIVE"},
                         {"Code": "445", "Name": "Light, Power, Heating", "Type": "OVERHEADS", "Class": "EXPENSE", "Status": "ACTIVE"}]
        self.tax_rates = [{"TaxType": "INPUT", "Name": "GST on Expenses", "Status": "ACTIVE",
                           "CanApplyToExpenses": True, "CanApplyToRevenue": False}]
        self.tracking = []
        self.lock_date = None
        # The bill already in Xero, for updates.
        self.xero_lines, self.xero_date, self.xero_due = [], "2026-12-11T00:00:00", "2027-01-10T00:00:00"
        self.update_error = None

    def download(self, *, artifact_id):
        self.artifact_reads.append(artifact_id)
        return str(self.path)

    def get(self, *, type_slug, record_id):
        self.record_reads.append((type_slug, record_id))
        if type_slug == "ap_bill" and record_id == "bill-a":
            return {"links": {"client": [CLIENT]}, "data": self.row.copy()}
        if type_slug == "client":
            # Like the platform: records.get refuses built-in tables; only records.list reads them.
            raise RuntimeError("record type not found")
        raise AssertionError((type_slug, record_id))

    def list_records(self, *, type_slug, limit=None, cursor=None, **kw):
        assert type_slug == "client", type_slug
        self.record_reads.append(("client", "list"))
        other = {"id": "22222222-2222-4222-8222-222222222222", "data": {"ap_xero_tenant_id": "xero-b"}}
        if cursor is None:
            return {"records": [other], "nextCursor": "page-2"}
        return {"records": [{"id": CLIENT, "data": self.client.copy()}], "nextCursor": None}

    def update(self, *, type_slug, record_id, record):
        assert (type_slug, record_id, set(record)) == ("ap_bill", "bill-a", {"data"})
        if self.fail_id_save and "xero_bill_id" in record["data"]:
            raise RuntimeError("record could not be updated")
        self.updated.append(record)
        self.row.update(record["data"])

    def invoke(self, *, server, tool, args):
        self.calls.append((server, tool, args))
        assert server == "xero-api"
        if tool == "list_invoices":
            return {"Invoices": [self.created_bill] if self.created_bill else []}
        if tool == "create_invoice":
            # Like the platform's action gate (QA, 10 Dec 2026): text fields must be text, "445" never 445.
            for key in ("InvoiceNumber", "Reference"):
                assert key not in args["invoice"] or isinstance(args["invoice"][key], str), (key, args["invoice"][key])
            for line in args["invoice"].get("LineItems") or []:
                for key in ("AccountCode", "TaxType", "Description"):
                    assert key not in line or isinstance(line[key], str), (key, line[key])
            self.created_bill = {**args["invoice"], "InvoiceID": "created-xero-bill"}
            if self.create_outcome == "lost":
                raise RuntimeError("creation response lost after provider write")
            if self.create_outcome == "different":
                return {"Invoices": [{**self.created_bill, "InvoiceNumber": "a-different-bill"}]}
            if self.create_outcome == "refused":
                self.created_bill = None
                raise RuntimeError(xero_400("Account code '999' is not a valid code for this document."))
            return {"Invoices": [self.created_bill]}
        if tool == "upload_attachment":
            self.upload_started_after = self.row.get("xero_bill_id")
            if self.upload_outcome != "failed":
                self.attachment = args["base64Content"]
            if self.upload_outcome != "ok":
                raise RuntimeError("private provider error")
            return {"Attachments": [{"AttachmentID": "pdf-a", "FileName": args["fileName"]}]}
        if tool == "get_attachment":
            return {"base64": self.attachment, "contentType": "application/pdf"} if self.attachment else {}
        if tool == "get_organisation":
            assert args == {"xero_tenant_id": "xero-a"}, args
            if self.org_outcome == "fail":
                raise RuntimeError("private provider error")
            return {"Organisations": [{"Name": self.org_name, "OrganisationID": "org-a", "EndOfYearLockDate": self.lock_date}]}
        if tool in ("list_accounts", "list_tax_rates", "list_tracking_categories"):
            assert args == {"xero_tenant_id": "xero-a"}, args
            rows = {"list_accounts": ("Accounts", self.accounts), "list_tax_rates": ("TaxRates", self.tax_rates),
                    "list_tracking_categories": ("TrackingCategories", self.tracking)}[tool]
            if rows[1] is None:
                raise RuntimeError("private provider error")
            return {rows[0]: rows[1]}
        if tool == "update_invoice" and self.update_error:
            raise RuntimeError(self.update_error)
        if tool in ("get_invoice", "update_invoice"):
            return {"Invoices": [{"InvoiceID": args["invoiceId"], "UpdatedDateUTC": "2026-12-01T00:00:00Z",
                                  "Type": "ACCPAY", "Status": "DRAFT", "InvoiceNumber": "INV-1",
                                  "DateString": self.xero_date, "DueDateString": self.xero_due,
                                  "LineItems": [dict(line) for line in self.xero_lines]}]}
        raise AssertionError((server, tool, args))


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
        # Accounts Payable reads and writes Xero only through the Xero API connector (4 Dec 2026).
        for document, code in scripts():
            with self.subTest(automation=document["name"]):
                self.assertNotIn("xero-accounting", code)
                self.assertNotIn("connectors:xero-accounting", document["declaredScopes"])

    def test_clients_are_read_through_records_list(self):
        # The platform's records.get refuses built-in tables such as client (QA, 10 Dec 2026):
        # a script that reads one client finds it with records.list instead.
        for document, code in scripts():
            if 'get_record("client"' not in code:
                continue
            with self.subTest(automation=document["name"]):
                self.assertIn('if type_slug == "client":\n        return find_client(record_id)', code)
                self.assertIn('api.records.list(type_slug="client"', code)

    def test_read_client_settings_finds_the_client_on_a_later_page(self):
        document, code = next((doc, code) for doc, code in scripts() if doc["name"] == "AP: read client settings")
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.client = {"ap_enabled": True, "ap_xero_tenant_id": "xero-a", "ap_approval_route": "bookkeeper"}
            namespace = {"api": api, "params": {"bill_record_id": "bill-a"}}
            exec(compile(code, document["name"], "exec"), namespace)
            self.assertTrue(namespace["ok"], namespace.get("error"))
            self.assertEqual(namespace["client"]["id"], CLIENT)
            self.assertNotIn(("client", CLIENT), api.record_reads)

    def test_read_xero_tool_reads_only_through_xero_api(self):
        document, code = next((doc, code) for doc, code in scripts() if doc["name"] == "AP: read Xero")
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

    def test_email_intake_marks_only_a_single_document_for_automatic_pdf_upload(self):
        for document, code in scripts():
            if not is_intake(code) or "Find new bills" in document["name"]:
                continue
            invoice = {"kind": "tax_invoice", "pages": "1", "supplier_name": "Supplier", "bill_to_name": "Alpha",
                       "invoice_number": "INV-1", "total": 123.45, "gst": 11.22, "confidence": 90, "currency": "AUD"}
            for mixed in (False, True):
                with self.subTest(automation=document["name"], mixed=mixed), tempfile.TemporaryDirectory() as scratch:
                    api = FakeApi(scratch)
                    docs = [invoice] + ([{"kind": "statement", "pages": "2"}] if mixed else [])
                    api.ai.extract = lambda **kw: {"documents": docs}
                    exec(compile(code, document["name"], "exec"), {"api": api})
                    self.assertEqual(len(api.created), 1)
                    self.assertEqual(api.created[0]["data"].get("pdf_upload_source"),
                                     None if mixed else f"artifact-a:{hashlib.sha256(b'synthetic PDF').hexdigest()}")

    def run_approval_pdf(self, api, *, internal=False, changes=None, params_changes=None, trigger=None):
        from unittest.mock import patch
        from sys import modules

        code = next(code for doc, code in scripts() if doc["name"] ==
                    "AP: approve in Xero" + (" after internal review" if internal else ""))
        bill = {"Type": "ACCPAY", "Status": "DRAFT", "InvoiceNumber": "INV-1", "Contact": {"ContactID": "contact-a"},
                "LineItems": [{"Description": "Bookkeeping", "Quantity": 1, "UnitAmount": 100, "AccountCode": "400"}]}
        params = {"action": "create", "bill_record_id": "bill-a", "xero_tenant_id": "xero-a", "invoice": bill,
                  "route": "hj_reviewer" if internal else "draft_only"}
        params.update(params_changes or {})
        helpers = ast.parse(code)
        helpers.body = [n for n in helpers.body if isinstance(n, (ast.Import, ast.ImportFrom, ast.FunctionDef))]
        exports = {}
        exec(compile(helpers, "approval_digest", "exec"), exports)
        params.setdefault("sheet_digest", exports["approval_digest"](
            params["action"], params["xero_tenant_id"], params.get("invoice"), params.get("invoice_id"), params.get("patch")))
        api.row.update({"approval_route": params["route"], "internal_review_digest": params["sheet_digest"], **(changes or {})})
        api.client["ap_approval_route"] = params["route"]
        namespace = {"api": api, "params": params, "trigger": trigger if trigger is not None else
                     {"kind": "process", "runId": "test-approval", "stepKey": "approve"}}
        # The shipped runtime supplies pypdf; CI's Python requirement is otherwise stdlib-only.
        # Stub only the PDF parser, not any node, record or connector paths.
        with patch.dict(modules, {"pypdf": SimpleNamespace(PdfReader=lambda _stream: SimpleNamespace(
                is_encrypted=api.pdf_encrypted, pages=[None] * api.pdf_pages))}):
            exec(compile(code, "approved Xero write", "exec"), namespace)
        return namespace

    def test_approved_text_values_reach_xero_as_text(self):
        # tidy() is for the check code only: an account code "445" or invoice number "12345" is sent as text.
        bill = {"Type": "ACCPAY", "Status": "DRAFT", "InvoiceNumber": "12345", "Contact": {"ContactID": "contact-a"},
                "LineItems": [{"Description": "2024", "Quantity": 1, "UnitAmount": 412.65, "AccountCode": "445", "TaxType": "INPUT"}]}
        for internal in (False, True):
            with self.subTest(internal=internal), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                api.row["invoice_number"] = "12345"
                ns = self.run_approval_pdf(api, internal=internal, params_changes={"invoice": bill})
                self.assertTrue(ns["written"], ns["result"])
                sent = next(args["invoice"] for server, tool, args in api.calls if tool == "create_invoice")
                self.assertEqual(sent, bill)

    def test_pdf_attaches_original_bytes_to_exact_new_bill_after_each_approval_route(self):
        for internal in (False, True):
            with self.subTest(internal=internal), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                ns = self.run_approval_pdf(api, internal=internal)
                self.assertTrue(ns["written"], ns["result"])
                self.assertEqual(ns["invoice_id"], "created-xero-bill")
                self.assertIn("original supplier PDF is attached", ns["problems"])
                self.assertEqual(effects(api), ["list_invoices", "create_invoice", "upload_attachment"])
                self.assertEqual(api.calls[-1], ("xero-api", "upload_attachment", {
                    "xero_tenant_id": "xero-a", "hostType": "Invoices", "hostId": "created-xero-bill",
                    "fileName": "Supplier-INV-1.pdf", "mimeType": "application/pdf",
                    "base64Content": base64.b64encode(api.pdf).decode("ascii"),
                }))
                self.assertEqual(api.artifact_reads, ["artifact-a"])
                self.assertEqual(api.updated[-1], {"data": {"pdf_attached": True}})
                self.assertEqual(api.updated[-2]["data"]["xero_bill_id"], "created-xero-bill")
                self.assertEqual(api.upload_started_after, "created-xero-bill")

    def test_an_ambiguous_upload_is_only_read_back_never_recreated(self):
        for provider_saved in (False, True):
            with self.subTest(provider_saved=provider_saved), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                api.upload_outcome = "lost" if provider_saved else "failed"
                ns = self.run_approval_pdf(api)
                self.assertTrue(ns["written"], ns["result"])
                self.assertEqual(effects(api), ["list_invoices", "create_invoice", "upload_attachment", "get_attachment"])
                self.assertEqual(api.row.get("pdf_attached"), provider_saved or None)
                if not provider_saved:
                    self.assertIn("attach the relevant PDF manually", ns["problems"])
                    self.assertNotIn("private provider error", ns["problems"])
                retry = self.run_approval_pdf(api)
                self.assertFalse(retry["written"])
                self.assertTrue(retry["refused"].startswith("already_entered:"))
                self.assertEqual([call[1] for call in api.calls].count("create_invoice"), 1)
                self.assertEqual([call[1] for call in api.calls].count("upload_attachment"), 1)

    def test_pdf_is_never_uploaded_without_verified_document_and_creation(self):
        for case, changes in (
            ("different-source", {"pdf_upload_source": "wrong-artifact"}),
            ("mixed-source", {"pdf_upload_source": None}),
            ("changed-pdf", {"pdf_upload_source": "artifact-a:" + ("0" * 64)}),
            ("wrong-number", {"invoice_number": "INV-other"}),
            ("missing-org-link", {"xero_tenant_id": ""}),
            ("partial-pages", {"page_range": "2"}),
            ("unmarked-extra-page", {}),
            ("encrypted", {}),
            ("creation-response-lost", {}),
            ("save-id-failed", {}),
            ("returned-another-invoice", {}),
        ):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                api.pdf_pages = 2 if case == "unmarked-extra-page" else 1
                api.pdf_encrypted = case == "encrypted"
                api.create_outcome = "lost" if case == "creation-response-lost" else "different" if case == "returned-another-invoice" else "ok"
                api.fail_id_save = case == "save-id-failed"
                ns = self.run_approval_pdf(api, changes=changes)
                self.assertTrue(ns["written"], ns["result"])
                self.assertNotIn("upload_attachment", [call[1] for call in api.calls])
                self.assertIn("attach the relevant PDF manually", ns["problems"])
                self.assertNotIn("pdf_attached", api.row)

    def test_no_upload_for_unapproved_wrong_tenant_or_existing_bill_changes(self):
        for case in ("not-in-job", "wrong-tenant", "sheet-mismatch", "existing-update"):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                overrides = {"xero_tenant_id": "xero-b"} if case == "wrong-tenant" else {"sheet_digest": "changed"} if case == "sheet-mismatch" else {}
                if case == "existing-update":
                    api.row["xero_bill_id"] = "created-xero-bill"
                    overrides = {"action": "update", "invoice_id": "created-xero-bill", "patch": {"DueDate": "2026-12-30"},
                                 "expected_updated_utc": "2026-12-01T00:00:00Z"}
                ns = self.run_approval_pdf(api, params_changes=overrides, trigger={"kind": "manual"} if case == "not-in-job" else None)
                self.assertEqual(ns["written"], case == "existing-update")
                self.assertNotIn("upload_attachment", [call[1] for call in api.calls])
                self.assertEqual(api.artifact_reads, [])

    def test_pdf_attaches_when_the_client_has_no_org_id_but_xero_has_its_name(self):
        for internal in (False, True):
            with self.subTest(internal=internal), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                # No organisation ID saved on the client (QA, 10 Dec 2026): the name settles it, ignoring case and punctuation.
                api.client = {"ap_xero_org_name": "alpha  pty. ltd"}
                ns = self.run_approval_pdf(api, internal=internal)
                self.assertTrue(ns["written"], ns["result"])
                self.assertIn("original supplier PDF is attached", ns["problems"])
                self.assertEqual(effects(api), ["list_invoices", "create_invoice", "get_organisation", "upload_attachment"])
                self.assertEqual(api.updated[-1], {"data": {"pdf_attached": True}})

    def test_no_pdf_when_the_org_id_is_blank_and_xero_does_not_confirm_the_name(self):
        for case, client, outcome, expected in (
            ("other-name", {"ap_xero_org_name": "Beta Pty Ltd"}, "ok", "doesn't match this organisation's name in Xero (Alpha Pty Ltd)"),
            ("no-name", {}, "ok", "has no Xero organisation ID or name saved"),
            ("xero-unreadable", {"ap_xero_org_name": "Alpha Pty Ltd"}, "fail", "(not readable)"),
        ):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                api.client = dict(client)
                api.org_outcome = outcome
                ns = self.run_approval_pdf(api)
                self.assertTrue(ns["written"], ns["result"])
                called = [call[1] for call in api.calls]
                self.assertNotIn("upload_attachment", called)
                self.assertEqual("get_organisation" in called, case != "no-name")
                self.assertIn(expected, ns["problems"])
                self.assertIn("attach the relevant PDF manually", ns["problems"])
                self.assertNotIn("private provider error", ns["problems"])
                self.assertNotIn("pdf_attached", api.row)

    def run_update(self, api, patch, *, internal=False, route=None):
        api.row["xero_bill_id"] = "bill-x"
        changes = {"action": "update", "invoice_id": "bill-x", "patch": patch, "expected_updated_utc": "2026-12-01T00:00:00Z"}
        if route:
            changes["route"] = route
        return self.run_approval_pdf(api, internal=internal, params_changes=changes)

    def test_lines_xero_would_refuse_are_never_sent(self):
        line = {"LineItemID": "line-1", "Description": "Ads", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100,
                "AccountCode": "445", "TaxType": "INPUT"}
        for case, setup, patch, expected in (
            ("archived-account", lambda api: api.accounts[0].update(Status="ARCHIVED"),
             {"AccountCode": "400"}, "account 400 (Advertising) is archived in Xero"),
            ("unknown-account", lambda api: None, {"AccountCode": "999"}, "account 999 isn't in this Xero organisation"),
            ("bank-account", lambda api: api.accounts.append({"Code": "090", "Name": "Business Bank", "Type": "BANK",
                                                              "Class": "ASSET", "Status": "ACTIVE"}),
             {"AccountCode": "090"}, "090 (Business Bank) is a bank account"),
            ("system-account", lambda api: api.accounts.append({"Code": "800", "Name": "Accounts Payable", "Type": "CURRLIAB",
                                                                "Class": "LIABILITY", "Status": "ACTIVE", "SystemAccount": "CREDITORS"}),
             {"AccountCode": "800"}, "800 (Accounts Payable) is a Xero system account"),
            ("tax-for-income", lambda api: api.tax_rates.append({"TaxType": "OUTPUT", "Name": "GST on Income", "Status": "ACTIVE",
                                                                 "CanApplyToExpenses": False, "CanApplyToRevenue": True}),
             {"TaxType": "OUTPUT"}, "tax code OUTPUT (GST on Income) can't be used with account 445"),
            ("deleted-tax", lambda api: api.tax_rates.append({"TaxType": "INPUT3", "Name": "Old GST", "Status": "DELETED"}),
             {"TaxType": "INPUT3"}, "tax code INPUT3 (Old GST) is no longer active in Xero"),
            ("inactive-option", lambda api: api.tracking.append({"TrackingCategoryID": "t1", "Name": "Region", "Status": "ACTIVE",
                                                                 "Options": [{"TrackingOptionID": "o1", "Name": "North", "Status": "ACTIVE"},
                                                                             {"TrackingOptionID": "o2", "Name": "South", "Status": "ARCHIVED"}]}),
             {"Tracking": [{"Name": "Region", "Option": "South"}]}, "South isn't an active option of tracking category Region"),
        ):
            for internal in (False, True):
                with self.subTest(case=case, internal=internal), tempfile.TemporaryDirectory() as scratch:
                    api = FakeApprovalApi(scratch)
                    api.xero_lines = [line]
                    setup(api)
                    ns = self.run_update(api, {"LineItems": [{"LineItemID": "line-1", **patch}]}, internal=internal)
                    self.assertFalse(ns["written"])
                    self.assertTrue(ns["refused"].startswith("xero_check: Xero would refuse this bill"), ns["refused"])
                    self.assertIn(expected, ns["refused"])
                    self.assertTrue(ns["result"].startswith("Nothing was sent to Xero."), ns["result"])
                    self.assertNotIn("update_invoice", [call[1] for call in api.calls])
                    # Refused before the claim, so the same approval isn't used up on the AP bill row.
                    self.assertNotIn("xero_write_claims", api.row)

    def test_approving_checks_accounts_due_date_and_the_year_end_lock(self):
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.xero_lines = [{"LineItemID": "line-1", "Description": "Ads", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100}]
            api.xero_date, api.xero_due, api.lock_date = "2026-06-15T00:00:00", None, "/Date(1782777600000+0000)/"
            ns = self.run_update(api, {"Status": "AUTHORISED"}, route="bookkeeper")
            self.assertFalse(ns["written"])
            for expected in ("line 1 has no account", "the bill has no due date",
                             "dated 2026-06-15, on or before Xero's end-of-year lock date (2026-06-30)"):
                self.assertIn(expected, ns["refused"])
            self.assertNotIn("update_invoice", [call[1] for call in api.calls])

    def test_a_draft_correction_is_not_held_to_approval_rules(self):
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.xero_lines = [{"LineItemID": "line-1", "Description": "Ads", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100}]
            api.xero_due, api.lock_date = None, "2026-12-31T00:00:00"
            ns = self.run_update(api, {"LineItems": [{"LineItemID": "line-1", "AccountCode": "400", "TaxType": "INPUT"}]})
            self.assertTrue(ns["written"], ns["result"])
            self.assertNotIn("get_organisation", [call[1] for call in api.calls])
            sent = next(args["patch"] for server, tool, args in api.calls if tool == "update_invoice")
            self.assertEqual(sent["LineItems"][0]["LineAmount"], 100)

    def test_xero_refusing_an_update_returns_its_reason_instead_of_failing(self):
        line = {"LineItemID": "line-1", "Description": "Ads", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100,
                "AccountCode": "445", "TaxType": "INPUT"}
        for case, error, expected in (
            ("reason-cut-short", xero_400(), "its reason was cut short"),
            ("reason-given", xero_400("The TaxType code 'INPUT' cannot be used with account code '445'."),
             "Xero refused the change: The TaxType code 'INPUT' cannot be used with account code '445'."),
        ):
            for internal in (False, True):
                with self.subTest(case=case, internal=internal), tempfile.TemporaryDirectory() as scratch:
                    api = FakeApprovalApi(scratch)
                    api.xero_lines, api.update_error = [line], error
                    ns = self.run_update(api, {"LineItems": [{"LineItemID": "line-1", "AccountCode": "400"}]}, internal=internal)
                    self.assertFalse(ns["written"])
                    self.assertTrue(ns["refused"].startswith("xero_refused: "), ns["refused"])
                    self.assertIn(expected, ns["refused"])
                    self.assertTrue(ns["result"].startswith("Nothing changed in Xero."), ns["result"])
                    self.assertNotIn("A validation exception occurred", ns["refused"])
                    self.assertNotIn("xero_bill_id", [k for u in api.updated for k in u["data"]])

    def test_an_unknown_outcome_still_fails_the_run(self):
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.xero_lines = [{"LineItemID": "line-1", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100, "AccountCode": "445"}]
            api.update_error = "tool_error: xero-api.update_invoice failed (503): Service Unavailable"
            with self.assertRaises(RuntimeError):
                self.run_update(api, {"LineItems": [{"LineItemID": "line-1", "AccountCode": "400"}]})

    def test_an_unreadable_xero_list_does_not_block_an_approved_write(self):
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.accounts = api.tax_rates = None
            api.xero_lines = [{"LineItemID": "line-1", "Quantity": 1, "UnitAmount": 100, "LineAmount": 100, "AccountCode": "445"}]
            ns = self.run_update(api, {"LineItems": [{"LineItemID": "line-1", "AccountCode": "999", "TaxType": "ANY"}]})
            self.assertTrue(ns["written"], ns["result"])
            self.assertIn("update_invoice", [call[1] for call in api.calls])

    def test_xero_refusing_a_new_bill_returns_its_reason_and_creates_nothing(self):
        for internal in (False, True):
            with self.subTest(internal=internal), tempfile.TemporaryDirectory() as scratch:
                api = FakeApprovalApi(scratch)
                api.create_outcome = "refused"
                ns = self.run_approval_pdf(api, internal=internal)
                self.assertFalse(ns["written"])
                self.assertEqual(ns["refused"], "xero_refused: Xero refused the change: Account code '999' is not a valid code for this document.")
                self.assertEqual(effects(api), ["list_invoices", "create_invoice"])
                self.assertNotIn("xero_bill_id", api.row)

    def test_a_new_bill_with_an_archived_account_is_never_created(self):
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApprovalApi(scratch)
            api.accounts[0]["Status"] = "ARCHIVED"
            ns = self.run_approval_pdf(api)
            self.assertFalse(ns["written"])
            self.assertIn("account 400 (Advertising) is archived in Xero", ns["refused"])
            self.assertEqual(effects(api), ["list_invoices"])
            self.assertNotIn("xero_write_claims", api.row)

    def gmail_intake(self):
        return next((doc, code) for doc, code in scripts() if doc["name"] == "AP: Read bill emails (Gmail)")

    def test_gmail_intake_opens_every_email_even_when_gmail_lists_no_attachments(self):
        document, code = self.gmail_intake()
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApi(scratch)
            listed = api.invoke

            def invoke(*, server, tool, args):
                result = listed(server=server, tool=tool, args=args)
                if tool == "list_messages":
                    # Like Gmail (QA, 10 Dec 2026): the list reads headers only, so this is false even with a PDF attached.
                    for message in result["messages"]:
                        message["hasAttachments"] = False
                return result

            api.connectors.invoke = invoke
            namespace = {"api": api}
            exec(compile(code, document["name"], "exec"), namespace)
            self.assertEqual(namespace["problems"], "")
            self.assertEqual(len(api.created), 1)
            self.assertIn("get_message", [call[1] for call in api.calls])

    def test_gmail_intake_lists_an_email_it_takes_no_file_from(self):
        document, code = self.gmail_intake()
        with tempfile.TemporaryDirectory() as scratch:
            api = FakeApi(scratch)
            listed = api.invoke

            def invoke(*, server, tool, args):
                if tool == "get_message":
                    api.calls.append((server, tool, args))
                    return {"attachments": [{"attachmentId": "logo-a", "filename": "logo.png", "mimeType": "image/png", "size": 2000}]}
                return listed(server=server, tool=tool, args=args)

            api.connectors.invoke = invoke
            namespace = {"api": api}
            exec(compile(code, document["name"], "exec"), namespace)
            self.assertEqual(api.created, [])
            self.assertEqual(namespace["emails_checked"], 1)
            self.assertEqual(namespace["problems"], "Invoice: skipped, no PDF or photo of a bill is attached")
            state = json.loads(api.persisted)
            self.assertTrue(all("hold" not in value for value in state.values()))
            self.assertIn("email-a", state["Inbox"]["recent"])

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
