import { describe, it, expect, vi, beforeEach } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/bill-validation.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { isValidAbn, validateBills, listXeroBillValidation, } = xeroCalc.billValidation;

const NOW = new Date("2026-10-01T00:00:00Z");
const at = (iso: string) => `/Date(${Date.parse(iso + "T00:00:00Z")}+0000)/`;
// Real, publicly listed ABNs (checksum-valid): ATO and Australia Post
const GOOD_ABN = "51824753556";
const GOOD_ABN_2 = "28864970579";

// Reset per test so invoice ids are predictable (inv-1, inv-2, …)
let seq = 0;
beforeEach(() => { seq = 0; });

function bill(o: {
  contact: string; date?: string; total: number; subTotal?: number; tax?: number;
  inclusive?: boolean; lines?: Array<{ amount: number; tax?: number }>;
  number?: string; attachments?: boolean; amountDue?: number;
}) {
  seq += 1;
  const total = o.total;
  const inclusive = o.inclusive ?? true;
  const tax = o.tax ?? Math.round((total / 11) * 100) / 100;
  const subTotal = o.subTotal ?? Math.round((total - tax) * 100) / 100;
  const lines = o.lines ?? [{ amount: inclusive ? total : subTotal, tax }];
  return {
    InvoiceID: `inv-${seq}`,
    InvoiceNumber: o.number ?? `INV-${seq}`,
    Date: at(o.date ?? "2026-09-20"),
    Total: total,
    SubTotal: subTotal,
    TotalTax: tax,
    AmountDue: o.amountDue ?? total,
    LineAmountTypes: inclusive ? "Inclusive" : "Exclusive",
    HasAttachments: o.attachments ?? true,
    Contact: { ContactID: `c-${o.contact}`, Name: o.contact },
    LineItems: lines.map(l => ({ LineAmount: l.amount, TaxAmount: l.tax ?? 0 })),
  };
}
const abnMap = (entries: Array<[string, string | null]> = []) =>
  new Map(entries.map(([k, v]) => [`c-${k}`, v]));

describe("isValidAbn", () => {
  it("accepts valid ABNs, with or without spaces", () => {
    expect(isValidAbn(GOOD_ABN)).toBe(true);
    expect(isValidAbn("51 824 753 556")).toBe(true);
    expect(isValidAbn(GOOD_ABN_2)).toBe(true);
  });

  it("rejects typos, wrong lengths and junk", () => {
    expect(isValidAbn("51824753557")).toBe(false); // last digit changed
    expect(isValidAbn("12345678901")).toBe(false);
    expect(isValidAbn("5182475355")).toBe(false); // 10 digits
    expect(isValidAbn("")).toBe(false);
    expect(isValidAbn(null)).toBe(false);
    expect(isValidAbn("ABC12345678")).toBe(false);
  });
});

describe("validateBills", () => {
  it("passes a clean bill on every rule", () => {
    const b = bill({ contact: "Acme", total: 1100 });
    const { bills, summary } = validateBills([b], abnMap([["Acme", GOOD_ABN]]), NOW);
    expect(bills[0]).toMatchObject({
      status: "pass", dupState: "pass", abnState: "pass", gstState: "pass",
      totalState: "pass", dateState: "pass", fileState: "pass", reasonText: "",
    });
    expect(summary).toMatchObject({ total: 1, passed: 1, warnings: 0, failed: 0, checkedText: "1 bill checked" });
  });

  it("flags same supplier + amount within the window, but not a month apart", () => {
    const near = [bill({ contact: "Acme", date: "2026-09-20", total: 500 }), bill({ contact: "Acme", date: "2026-09-24", total: 500 })];
    const far = [bill({ contact: "Beta", date: "2026-07-15", total: 700 }), bill({ contact: "Beta", date: "2026-08-15", total: 700 })];
    const { bills } = validateBills([...near, ...far], abnMap([["Acme", GOOD_ABN], ["Beta", GOOD_ABN]]), NOW);
    const byId = Object.fromEntries(bills.map(b => [b.id, b]));
    expect(byId["inv-1"].dupState).toBe("fail");
    expect(byId["inv-1"].dupReason).toContain("within 7 days");
    expect(byId["inv-3"].dupState).toBe("pass");
    expect(byId["inv-4"].dupState).toBe("pass");
  });

  it("flags a repeated invoice number for the same supplier", () => {
    const bills = [bill({ contact: "Acme", total: 100, number: "INV-900" }), bill({ contact: "Acme", total: 250, number: "inv-900 " })];
    const r = validateBills(bills, abnMap([["Acme", GOOD_ABN]]), NOW);
    expect(r.bills.every(b => b.dupState === "fail")).toBe(true);
    expect(r.bills[0].dupReason).toContain("more than one bill");
  });

  it("warns on a missing ABN and fails an invalid one", () => {
    const bs = [bill({ contact: "NoAbn", total: 100 }), bill({ contact: "BadAbn", total: 200 })];
    const { bills } = validateBills(bs, abnMap([["NoAbn", null], ["BadAbn", "12345678901"]]), NOW);
    const byId = Object.fromEntries(bills.map(b => [b.id, b]));
    expect(byId["inv-1"]).toMatchObject({ abnState: "warn", status: "warn" });
    expect(byId["inv-1"].abnReason).toContain("No ABN recorded");
    expect(byId["inv-2"]).toMatchObject({ abnState: "fail", status: "fail" });
    expect(byId["inv-2"].abnReason).toContain("checksum");
  });

  it("checks line totals against Total when inclusive and SubTotal when exclusive", () => {
    // Inclusive: lines carry the gross amount
    const inc = bill({ contact: "Acme", total: 1100, inclusive: true, lines: [{ amount: 1100, tax: 100 }] });
    // Exclusive: lines carry the net amount
    const exc = bill({ contact: "Acme", total: 1100, subTotal: 1000, tax: 100, inclusive: false, lines: [{ amount: 1000, tax: 100 }] });
    // Exclusive bill whose lines wrongly carry the gross amount
    const bad = bill({ contact: "Acme", total: 1100, subTotal: 1000, tax: 100, inclusive: false, lines: [{ amount: 1100, tax: 100 }] });
    const { bills } = validateBills([inc, exc, bad], abnMap([["Acme", GOOD_ABN]]), NOW);
    const byId = Object.fromEntries(bills.map(b => [b.id, b]));
    expect(byId["inv-1"].totalState).toBe("pass");
    expect(byId["inv-2"].totalState).toBe("pass");
    expect(byId["inv-3"].totalState).toBe("fail");
    expect(byId["inv-3"].totalReason).toContain("subtotal");
  });

  it("fails when line GST does not match the bill, and warns when there is none", () => {
    const mismatch = bill({ contact: "Acme", total: 1100, tax: 100, lines: [{ amount: 1100, tax: 40 }] });
    const noGst = bill({ contact: "Acme", total: 500, subTotal: 500, tax: 0, lines: [{ amount: 500, tax: 0 }] });
    const { bills } = validateBills([mismatch, noGst], abnMap([["Acme", GOOD_ABN]]), NOW);
    const byId = Object.fromEntries(bills.map(b => [b.id, b]));
    expect(byId["inv-1"]).toMatchObject({ gstState: "fail", status: "fail" });
    expect(byId["inv-2"]).toMatchObject({ gstState: "warn" });
  });

  it("warns on future-dated, very old, and attachment-less bills", () => {
    const future = bill({ contact: "Acme", date: "2026-10-30", total: 100 });
    const old = bill({ contact: "Acme", date: "2024-01-05", total: 200 });
    const noFile = bill({ contact: "Acme", date: "2026-09-20", total: 300, attachments: false });
    const { bills } = validateBills([future, old, noFile], abnMap([["Acme", GOOD_ABN]]), NOW);
    const byId = Object.fromEntries(bills.map(b => [b.id, b]));
    expect(byId["inv-1"].dateReason).toContain("future");
    expect(byId["inv-2"].dateReason).toContain("year old");
    expect(byId["inv-3"]).toMatchObject({ fileState: "warn" });
    expect(byId["inv-3"].fileReason).toContain("No source document");
  });

  it("sorts failures first, then warnings, then by amount", () => {
    const clean = bill({ contact: "Acme", total: 9000 });
    const warn = bill({ contact: "Acme", total: 100, attachments: false });
    const failBill = bill({ contact: "Acme", total: 50, lines: [{ amount: 1, tax: 0 }] });
    const { bills, summary } = validateBills([clean, warn, failBill], abnMap([["Acme", GOOD_ABN]]), NOW);
    expect(bills.map(b => b.status)).toEqual(["fail", "warn", "pass"]);
    expect(summary).toMatchObject({ passed: 1, warnings: 1, failed: 1 });
  });

  it("handles no bills", () => {
    const { bills, summary } = validateBills([], abnMap(), NOW);
    expect(bills).toEqual([]);
    expect(summary).toMatchObject({ total: 0, passed: 0, checkedText: "0 bills checked" });
  });
});

describe("listXeroBillValidation", () => {
  it("fetches unpaid bills and supplier ABNs, and skips fully paid bills", async () => {
    const unpaid = bill({ contact: "Acme", total: 1100 });
    const paid = { ...bill({ contact: "Acme", total: 500 }), AmountDue: 0 };
    const get = vi.fn(async (path: string, params?: Record<string, unknown>) => {
      if (path === "/Organisation") return { Organisations: [{ ShortCode: "!ABC" }] };
      if (path === "/Contacts") return { Contacts: [{ ContactID: "c-Acme", TaxNumber: GOOD_ABN }] };
      return { Invoices: params?.page === 1 ? [unpaid, paid] : [] };
    });
    const r = (await listXeroBillValidation({ get } as unknown as XeroClient, NOW)) as {
      billsUrl: string; summary: { total: number; passed: number }; bills: Array<{ id: string }>;
    };
    expect(r.billsUrl).toBe("https://go.xero.com/app/!ABC/bills/list/all");
    expect(r.bills.map(b => b.id)).toEqual([unpaid.InvoiceID]);
    expect(r.summary).toMatchObject({ total: 1, passed: 1 });
    const where = String((get.mock.calls.find(c => c[0] === "/Invoices")?.[1] as Record<string, unknown>).where);
    expect(where).toContain('Type=="ACCPAY"');
    expect(where).toContain('Status=="SUBMITTED"');
  });
});
