import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/bank-detail-check.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { listXeroBankDetailCheck, sourceFromHistory, } = xeroCalc.bankDetailCheck;

// History records as returned by the live Xero sandbox
const DEXT = [
  { User: "System Generated", Changes: "Attached a file", Details: "Attached the file 21767710130.jpeg through the Xero API using Dext" },
  { User: "System Generated", Changes: "Created", Details: "Received through the Xero API from Dext" },
];
const HUBDOC = [
  { User: "System Generated", Changes: "Created", Details: "Received through the Xero API from Hubdoc." },
];
const MANUAL = [
  { User: "Sean Matthew Baker", Changes: "Approved", Details: "PO-0001 from Aisha Mohamed for 150.00." },
  { User: "Rica Bracamonte", Changes: "Created", Details: "Received through PurchaseOrder.BFF" },
];

describe("sourceFromHistory", () => {
  it("reads the app that created the bill", () => {
    expect(sourceFromHistory(DEXT)).toBe("Dext");
    expect(sourceFromHistory(HUBDOC)).toBe("Hubdoc");
  });

  it("falls back to the app that attached the source document", () => {
    expect(sourceFromHistory([DEXT[0]])).toBe("Dext");
  });

  it("returns null for bills keyed in or copied in Xero", () => {
    expect(sourceFromHistory(MANUAL)).toBeNull();
    expect(sourceFromHistory([])).toBeNull();
    expect(sourceFromHistory(undefined)).toBeNull();
  });
});

describe("listXeroBankDetailCheck — source", () => {
  it("looks up history only for bills with attachments and labels the source", async () => {
    const invoices = [
      { InvoiceID: "dext-1", InvoiceNumber: "INV-1", HasAttachments: true, AmountDue: 100, Contact: { ContactID: "c1", Name: "Officeworks" } },
      { InvoiceID: "hub-1", InvoiceNumber: "INV-2", HasAttachments: true, AmountDue: 200, Contact: { ContactID: "c2", Name: "Foxglove" } },
      { InvoiceID: "plain-1", InvoiceNumber: "INV-3", HasAttachments: false, AmountDue: 300, Contact: { ContactID: "c3", Name: "Acme" } },
      { InvoiceID: "err-1", InvoiceNumber: "INV-4", HasAttachments: true, AmountDue: 400, Contact: { ContactID: "c4", Name: "Zenith" } },
    ];
    const history: Record<string, unknown> = { "dext-1": DEXT, "hub-1": HUBDOC };
    const get = vi.fn(async (path: string) => {
      if (path === "/Invoices") return { Invoices: invoices };
      if (path === "/Organisation") return { Organisations: [{ ShortCode: "!ABC" }] };
      if (path === "/Contacts") return { Contacts: [] };
      const m = path.match(/^\/Invoices\/(.+)\/History$/);
      if (m && m[1] === "err-1") throw new Error("429 Too Many Requests");
      if (m) return { HistoryRecords: history[m[1]] ?? [] };
      throw new Error(`unexpected ${path}`);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = (await listXeroBankDetailCheck({ get } as unknown as XeroClient)) as {
      bills: Array<{ id: string; source: string | null; sourceLabel: string | null }>;
    };

    const byId = Object.fromEntries(result.bills.map(b => [b.id, b]));
    expect(byId["dext-1"]).toMatchObject({ source: "Dext", sourceLabel: "via Dext" });
    expect(byId["hub-1"]).toMatchObject({ source: "Hubdoc", sourceLabel: "via Hubdoc" });
    expect(byId["plain-1"]).toMatchObject({ source: null, sourceLabel: null });
    // A failed lookup doesn't fail the tile
    expect(byId["err-1"]).toMatchObject({ source: null });
    expect(get.mock.calls.map(c => c[0])).not.toContain("/Invoices/plain-1/History");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
