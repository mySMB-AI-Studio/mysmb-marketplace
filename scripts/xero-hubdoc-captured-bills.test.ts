import { describe, it, expect } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/hubdoc-captured-bills.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { listXeroHubdocCapturedBills, formatDisplayDate, } = xeroCalc.hubdocCapturedBills;

const NOW = new Date("2026-10-06T00:00:00Z");
const xeroDate = (iso: string) => `/Date(${Date.parse(iso)}+0000)/`;

// History shapes as returned by the live Xero org.
const hubdocCreated = (iso: string) => [
  { Changes: "Created", Details: "Received through the Xero API from Hubdoc.", DateUTC: xeroDate(iso) },
];
const hubdocAttached = (iso: string) => [
  { Changes: "Created", Details: "Received through PurchaseOrder.BFF", DateUTC: xeroDate("2026-08-01T00:00:00Z") },
  { Changes: "Attached", Details: "Attached the file inv.pdf through the Xero API using Hubdoc", DateUTC: xeroDate(iso) },
];
const dext = [{ Changes: "Created", Details: "Received through the Xero API from Dext", DateUTC: xeroDate("2026-10-05T00:00:00Z") }];

const bill = (id: string, contactId: string, name: string, number: string, total: number, hasAttachments = true) => ({
  InvoiceID: id,
  Contact: { ContactID: contactId, Name: name },
  InvoiceNumber: number,
  Total: total,
  Date: xeroDate("2026-09-30T00:00:00Z"),
  Status: "DRAFT",
  CurrencyCode: "AUD",
  HasAttachments: hasAttachments,
});

function fakeClient(invoices: unknown[], histories: Record<string, unknown[]>): { client: XeroClient; paths: string[] } {
  const paths: string[] = [];
  const client = {
    get: async (path: string) => {
      paths.push(path);
      if (path === "/Invoices") return { Invoices: invoices };
      if (path === "/Organisation") return { Organisations: [{ ShortCode: "!abc" }] };
      const h = path.match(/^\/Invoices\/([^/]+)\/History$/);
      if (h) return { HistoryRecords: histories[h[1]] ?? [] };
      throw new Error(`unexpected path ${path}`);
    },
  } as unknown as XeroClient;
  return { client, paths };
}

type Result = {
  bills: Array<Record<string, unknown>>;
  summary: Record<string, number>;
  billsUrl: string;
};

describe("formatDisplayDate", () => {
  it("formats as dd-Mmm-yy", () => {
    expect(formatDisplayDate(new Date("2026-09-30T00:00:00Z"))).toBe("30-Sep-26");
  });
});

describe("listXeroHubdocCapturedBills", () => {
  it("keeps only Hubdoc bills, including ones Hubdoc attached a file to", async () => {
    const { client } = fakeClient(
      [
        bill("h1", "c1", "Greenline Landscaping", "GL-221", 2450),
        bill("h2", "c2", "Foxglove Studios", "HD 995725518", 1500),
        bill("d1", "c3", "BP Australia", "RB2176", 95.5),
      ],
      { h1: hubdocCreated("2026-10-04T00:00:00Z"), h2: hubdocAttached("2026-09-14T00:00:00Z"), d1: dext },
    );
    const result = (await listXeroHubdocCapturedBills(client, {}, NOW)) as Result;
    expect(result.bills.map(b => b.supplierName)).toEqual(["Greenline Landscaping", "Foxglove Studios"]);
    expect(result.bills[1]).toMatchObject({ capturedAt: "2026-09-14T00:00:00.000Z", status: "ready" });
    expect(result.bills[0]).toMatchObject({
      invoiceNumber: "GL-221",
      dateDisplay: "30-Sep-26",
      metaLine: "GL-221 · 30-Sep-26",
      amount: 2450,
      reviewUrl: "https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=h1",
    });
    expect(result.billsUrl).toBe("https://go.xero.com/app/!abc/bills/list/all");
  });

  it("only looks up history for bills with attachments", async () => {
    const { client, paths } = fakeClient(
      [bill("h1", "c1", "Greenline", "GL-1", 10), bill("x", "c2", "Keyed In", "K-1", 20, false)],
      { h1: hubdocCreated("2026-10-04T00:00:00Z") },
    );
    await listXeroHubdocCapturedBills(client, {}, NOW);
    expect(paths.filter(p => p.endsWith("/History"))).toEqual(["/Invoices/h1/History"]);
  });

  it("flags a zero total and a likely duplicate, and counts them for review", async () => {
    const { client } = fakeClient(
      [
        bill("nt", "c1", "Metro Signage", "MS-5520", 0),
        bill("dup", "c2", "Office Supplies Co", "OS-3391", 312),
        // Keyed-in original of the same invoice — no attachment, so never looked up, but still compared.
        bill("orig", "c2", "Office Supplies Co", "OS-3391", 312, false),
        bill("ok", "c3", "Telstra", "SEP", 502.85),
      ],
      {
        nt: hubdocCreated("2026-10-05T00:00:00Z"),
        dup: hubdocCreated("2026-10-04T00:00:00Z"),
        ok: hubdocCreated("2026-09-20T00:00:00Z"),
      },
    );
    const result = (await listXeroHubdocCapturedBills(client, {}, NOW)) as Result;
    expect(result.bills.map(b => [b.supplierName, b.statusLabel, b.amount])).toEqual([
      ["Metro Signage", "No total", null],
      ["Office Supplies Co", "Possible dup", 312],
      ["Telstra", "Ready", 502.85],
    ]);
    expect(result.summary).toEqual({ captured: 3, capturedThisWeek: 2, needReview: 2, windowDays: 30 });
  });

  it("returns at most `limit` bills, newest capture first, but counts all of them", async () => {
    const invoices = Array.from({ length: 8 }, (_, i) => bill(`b${i}`, `c${i}`, `Supplier ${i}`, `N-${i}`, 10 + i));
    const histories = Object.fromEntries(invoices.map((b, i) => [b.InvoiceID, hubdocCreated(`2026-10-0${(i % 5) + 1}T0${i}:00:00Z`)]));
    const { client } = fakeClient(invoices, histories);
    const result = (await listXeroHubdocCapturedBills(client, {}, NOW)) as Result;
    expect(result.bills).toHaveLength(6);
    expect(result.summary.captured).toBe(8);
    const times = result.bills.map(b => String(b.capturedAt));
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("returns an empty result when there are no Hubdoc bills", async () => {
    const { client } = fakeClient([bill("d1", "c1", "BP", "1", 9)], { d1: dext });
    const result = (await listXeroHubdocCapturedBills(client, {}, NOW)) as Result;
    expect(result.bills).toEqual([]);
    expect(result.summary).toEqual({ captured: 0, capturedThisWeek: 0, needReview: 0, windowDays: 30 });
  });
});
