import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/ready-to-pay.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { computeReadyToPay, listXeroReadyToPay, } = xeroCalc.readyToPay;

// 30-Sep-26 in Sydney (UTC+10) — "today" is Wed 30-Sep-26
const NOW = new Date("2026-09-30T02:00:00Z");
const at = (iso: string) => `/Date(${Date.parse(iso + "T00:00:00Z")}+0000)/`;
const GOOD_BANK = "062-000 12345678";

let seq = 0;
function bill(o: {
  contact: string; due: string; amount: number; status?: string; date?: string;
  lines?: Array<{ desc: string; unit: number; qty?: number }>;
}) {
  seq += 1;
  return {
    InvoiceID: `inv-${seq}`,
    InvoiceNumber: `INV-${seq}`,
    Status: o.status ?? "AUTHORISED",
    Date: at(o.date ?? "2026-09-20"),
    DueDate: at(o.due),
    AmountDue: o.amount,
    Contact: { ContactID: `c-${o.contact}`, Name: o.contact },
    LineItems: (o.lines ?? [{ desc: "Service", unit: o.amount }]).map(l => ({
      Description: l.desc, UnitAmount: l.unit, Quantity: l.qty ?? 1,
    })),
  };
}

describe("computeReadyToPay", () => {
  it("splits bills into ready and held, with the failed checks", () => {
    const history = [
      bill({ contact: "Acme", date: "2026-06-15", due: "2026-06-29", amount: 100, lines: [{ desc: "Labour", unit: 100 }] }),
      bill({ contact: "Acme", date: "2026-07-15", due: "2026-07-29", amount: 100, lines: [{ desc: "Labour", unit: 100 }] }),
    ];
    const acme = bill({ contact: "Acme", due: "2026-09-30", amount: 2832, lines: [{ desc: "Labour", unit: 118, qty: 24 }] });
    const coastal = bill({ contact: "Coastal", due: "2026-10-01", amount: 1245.5 });
    const zenith = bill({ contact: "Zenith", due: "2026-10-02", amount: 1640, status: "SUBMITTED" });
    const bright = bill({ contact: "Bright", due: "2026-10-01", amount: 620 });
    const office = bill({ contact: "Office", due: "2026-10-06", amount: 312 });
    const later = bill({ contact: "Bright", due: "2026-10-07", amount: 999 }); // outside 7-day window
    const bank = new Map<string, string | null>([
      ["c-Acme", null], ["c-Coastal", "n/a"], ["c-Zenith", GOOD_BANK], ["c-Bright", GOOD_BANK], ["c-Office", GOOD_BANK],
    ]);

    const r = computeReadyToPay([acme, coastal, zenith, bright, office, later], [...history, acme], bank, NOW);

    expect(r.summary).toMatchObject({
      readyCount: 2, totalCount: 5, readyAmount: 932, heldCount: 3, heldAmount: 5717.5,
      readyOfTotalText: "2/5", readySubtitle: "2 bills cleared all checks",
      heldTitle: "Held back · 3 bills · A$5,717.50",
      rangeText: "30-Sep-26 – 06-Oct-26",
      dayCount: 5,
      ringSegments: [
        { label: "Ready", value: 2, tone: "success" },
        { label: "Held back", value: 3, tone: "destructive" },
      ],
    });
    expect(r.heldBills.map(b => [b.contactName, b.reasonText])).toEqual([
      ["Acme", "✕ bank · ✕ rate"],
      ["Zenith", "✕ not approved"],
      ["Coastal", "✕ bank"],
    ]);
    expect(r.readyBills.map(b => b.contactName)).toEqual(["Bright", "Office"]);
    expect(r.heldBills[0].reviewUrl).toContain("InvoiceID=inv-");
  });

  it("builds a business-day strip of ready amounts", () => {
    const bank = new Map([["c-A", GOOD_BANK]]);
    const unpaid = [
      bill({ contact: "A", due: "2026-09-10", amount: 500 }), // overdue → today
      bill({ contact: "A", due: "2026-09-30", amount: 2000 }),
      bill({ contact: "A", due: "2026-10-01", amount: 1000 }),
      bill({ contact: "A", due: "2026-10-01", amount: 1800 }),
      bill({ contact: "A", due: "2026-10-04", amount: 300 }), // Sunday → Friday before
      bill({ contact: "A", due: "2026-10-06", amount: 540 }),
    ];
    const { days } = computeReadyToPay(unpaid, [], bank, NOW);
    expect(days.map(d => d.dayLabel)).toEqual(["Wed", "Thu", "Fri", "Mon", "Tue"]);
    expect(days[0]).toMatchObject({ isToday: true, subLabel: "Today", count: 2, amount: 2500, amountText: "A$2.5k", pct: 89 });
    expect(days[1]).toMatchObject({ subLabel: "2 bills", amount: 2800, pct: 100 });
    expect(days[2]).toMatchObject({ subLabel: "1 bill", amount: 300 });
    expect(days[3]).toMatchObject({ subLabel: "–", amountText: "–", pct: 0 });
    expect(days[4]).toMatchObject({ subLabel: "1 bill", amountText: "A$0.5k" });
  });

  it("keeps today as a column when today is a weekend", () => {
    const bank = new Map([["c-A", GOOD_BANK]]);
    const saturday = new Date("2026-10-03T02:00:00Z");
    const unpaid = [bill({ contact: "A", due: "2026-10-04", amount: 100 })]; // Sunday, before Monday → today
    const { days } = computeReadyToPay(unpaid, [], bank, saturday);
    expect(days.map(d => d.dayLabel)).toEqual(["Sat", "Mon", "Tue", "Wed", "Thu", "Fri"]);
    expect(days[0]).toMatchObject({ subLabel: "Today", count: 1 });
  });

  it("only flags rate when there's enough earlier history", () => {
    const bank = new Map([["c-A", GOOD_BANK]]);
    const one = bill({ contact: "A", date: "2026-07-01", due: "2026-07-15", amount: 100, lines: [{ desc: "X", unit: 100 }] });
    const now = bill({ contact: "A", due: "2026-10-01", amount: 200, lines: [{ desc: "X", unit: 200 }] });
    const r = computeReadyToPay([now], [one, now], bank, NOW);
    expect(r.readyBills).toHaveLength(1);
  });

  it("handles no bills in scope", () => {
    const r = computeReadyToPay([], [], new Map(), NOW);
    expect(r.summary).toMatchObject({ readyCount: 0, totalCount: 0, readyOfTotalText: "0/0", heldTitle: "Held back · 0 bills · A$0.00" });
    expect(r.days.every(d => d.pct === 0)).toBe(true);
  });
});

describe("listXeroReadyToPay", () => {
  it("fetches unpaid + history bills and supplier bank details", async () => {
    const unpaid = [bill({ contact: "A", due: "2026-10-01", amount: 100 })];
    const get = vi.fn(async (path: string, params?: Record<string, unknown>) => {
      if (path === "/Organisation") return { Organisations: [{ ShortCode: "!ABC" }] };
      if (path === "/Contacts") return { Contacts: [{ ContactID: "c-A", BankAccountDetails: GOOD_BANK }] };
      const where = String(params?.where);
      return { Invoices: where.includes('Status=="SUBMITTED"') ? unpaid : [] };
    });
    const r = (await listXeroReadyToPay({ get } as unknown as XeroClient, NOW)) as {
      billsUrl: string; summary: { readyCount: number };
    };
    expect(r.billsUrl).toBe("https://go.xero.com/app/!ABC/bills/list/all");
    expect(r.summary.readyCount).toBe(1);
    expect(get).toHaveBeenCalledWith("/Contacts", { ids: "c-A", summaryOnly: false });
  });
});

