import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/rate-variance.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { computeRateVariance, listXeroRateVariance, } = xeroCalc.rateVariance;

const NOW = new Date("2026-09-30T00:00:00Z");
const daysAgo = (n: number) => `/Date(${NOW.getTime() - n * 86_400_000}+0000)/`;

function bill(
  id: string,
  contact: string,
  ageDays: number,
  lines: Array<{ desc?: string; code?: string; unit: number; qty?: number }>,
) {
  return {
    InvoiceID: id,
    InvoiceNumber: `INV-${id}`,
    Date: daysAgo(ageDays),
    Contact: { ContactID: `c-${contact}`, Name: contact },
    LineItems: lines.map(l => ({ Description: l.desc, ItemCode: l.code, UnitAmount: l.unit, Quantity: l.qty ?? 1 })),
  };
}

describe("computeRateVariance", () => {
  it("compares recent unit price to the baseline median and sorts by $ impact", () => {
    const invoices = [
      // Acme labour: usual 100/hr (median of 95, 100, 105), billed 118 x 24h
      bill("1", "Acme", 60, [{ desc: "Labour", unit: 95 }]),
      bill("2", "Acme", 90, [{ desc: "Labour", unit: 100 }]),
      bill("3", "Acme", 120, [{ desc: "Labour", unit: 105 }]),
      bill("4", "Acme", 5, [{ desc: "Labour", unit: 118, qty: 24 }]),
      // Greenline mowing: usual 60, billed 54 x 10 (-10%)
      bill("5", "Greenline", 45, [{ code: "MOW", desc: "Mowing", unit: 60 }]),
      bill("6", "Greenline", 75, [{ code: "MOW", desc: "Mowing visit", unit: 60 }]),
      bill("7", "Greenline", 10, [{ code: "MOW", desc: "Mowing", unit: 54, qty: 10 }]),
      // Office paper: usual 50, billed 48 (-4%, within tolerance)
      bill("8", "Office", 50, [{ desc: "A4 paper", unit: 50 }]),
      bill("9", "Office", 80, [{ desc: "A4 paper", unit: 50 }]),
      bill("10", "Office", 3, [{ desc: "A4 paper", unit: 48, qty: 6 }]),
    ];
    const { lines, summary } = computeRateVariance(invoices, NOW);

    expect(lines.map(l => l.contactName)).toEqual(["Acme", "Greenline", "Office"]);
    const acme = lines[0];
    expect(acme).toMatchObject({
      usualUnit: 100, billedUnit: 118, quantity: 24, variancePct: 18,
      variancePctText: "+18.0%", impact: 432, impactText: "+A$432.00",
      status: "above", invoiceNumber: "INV-4",
    });
    expect(acme.reviewUrl).toContain("InvoiceID=4");
    expect(lines[1]).toMatchObject({ variancePctText: "−10.0%", impactText: "−A$60.00", status: "below" });
    expect(lines[2]).toMatchObject({ variancePct: -4, status: "within" });
    expect(summary).toMatchObject({
      overAmount: 432, aboveCount: 1, belowCount: 1, withinCount: 1, compared: 3,
      summaryText: "1 line above · 1 within ±5%",
    });
  });

  it("matches items by item code before description", () => {
    const invoices = [
      bill("1", "Greenline", 40, [{ code: "MOW", desc: "Mowing (front)", unit: 60 }]),
      bill("2", "Greenline", 70, [{ code: "MOW", desc: "Mowing (back)", unit: 60 }]),
      bill("3", "Greenline", 2, [{ code: "MOW", desc: "Mowing - Oct", unit: 66 }]),
    ];
    const { lines } = computeRateVariance(invoices, NOW);
    expect(lines).toHaveLength(1);
    expect(lines[0].variancePct).toBe(10);
  });

  it("combines several recent lines into a quantity-weighted rate", () => {
    const invoices = [
      bill("1", "Coastal", 40, [{ desc: "Pallet delivery", unit: 100 }]),
      bill("2", "Coastal", 70, [{ desc: "Pallet delivery", unit: 100 }]),
      bill("3", "Coastal", 20, [{ desc: "Pallet delivery", unit: 110, qty: 3 }]),
      bill("4", "Coastal", 4, [{ desc: "Pallet delivery", unit: 130, qty: 1 }]),
    ];
    const [line] = computeRateVariance(invoices, NOW).lines;
    expect(line).toMatchObject({ quantity: 4, billedUnit: 115, variancePct: 15, impact: 60, invoiceNumber: "INV-4" });
  });

  it("skips items without enough history and bills outside the window", () => {
    const invoices = [
      bill("1", "Zenith", 40, [{ desc: "Managed services", unit: 1000 }]), // only 1 baseline line
      bill("2", "Zenith", 5, [{ desc: "Managed services", unit: 1100 }]),
      bill("3", "Old", 400, [{ desc: "Widget", unit: 10 }]), // older than baseline window
      bill("4", "Old", 380, [{ desc: "Widget", unit: 10 }]),
      bill("5", "Old", 1, [{ desc: "Widget", unit: 20 }]),
      bill("6", "Free", 40, [{ desc: "Sample", unit: 0 }]),
    ];
    const { lines, summary } = computeRateVariance(invoices, NOW);
    expect(lines).toEqual([]);
    expect(summary).toMatchObject({ overAmount: 0, compared: 0, summaryText: "0 lines above · 0 within ±5%" });
  });
});

describe("listXeroRateVariance", () => {
  it("queries ACCPAY bills in the window, pages until a short page, and adds the bills link", async () => {
    const full = Array.from({ length: 100 }, (_, i) => bill(String(i), "Acme", 200, [{ desc: "x", unit: 1 }]));
    const get = vi.fn(async (path: string, params?: Record<string, unknown>) => {
      if (path === "/Organisation") return { Organisations: [{ ShortCode: "!ABC" }] };
      return { Invoices: params?.page === 1 ? full : [] };
    });
    const client = { get } as unknown as XeroClient;

    const result = (await listXeroRateVariance(client, NOW)) as Record<string, unknown>;

    const invoiceCalls = get.mock.calls.filter(c => c[0] === "/Invoices");
    expect(invoiceCalls).toHaveLength(2);
    const where = String((invoiceCalls[0][1] as Record<string, unknown>).where);
    expect(where).toContain('Type=="ACCPAY"');
    expect(where).toContain('Status!="DRAFT"');
    expect(where).toContain("Date>=DateTime(2026,3,");
    expect(result.billsUrl).toBe("https://go.xero.com/app/!ABC/bills/list/all");
    expect(result.baselineText).toBe("Baseline: 6-month median per supplier + item");
  });
});
