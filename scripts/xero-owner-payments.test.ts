import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/owner-payments.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { buildPayrollEmailDraft, computeOwnerPaymentsPack, draftXeroOwnerSuperBill, getXeroOwnerPaymentsPack, lastWeekEnding } = xeroCalc.ownerPayments;

// Tue 27-Oct-26 09:00 in Sydney (UTC+11)
const NOW = new Date("2026-10-26T22:00:00Z");
const at = (iso: string) => `/Date(${Date.parse(iso + "T00:00:00Z")}+0000)/`;
const day = (iso: string) => Date.parse(iso + "T00:00:00Z");

const accounts = [
  { AccountID: "a-bank", Code: "090", Name: "Business Bank Account", Type: "BANK", Class: "ASSET" },
  { AccountID: "a-tax", Code: "091", Name: "Tax Holding Account", Type: "BANK", Class: "ASSET" },
  { AccountID: "a-draw", Code: "880", Name: "Owner A Drawings", Type: "EQUITY", Class: "EQUITY" },
  { AccountID: "a-wages", Code: "477", Name: "Wages and Salaries", Type: "EXPENSE", Class: "EXPENSE" },
];

const superBill = (id: string, date: string, total: number, contact = "AustralianSuper") => ({
  InvoiceID: id,
  Type: "ACCPAY",
  Date: at(date),
  Total: total,
  Reference: "Super FY27",
  Contact: { Name: contact },
  LineItems: [{ Description: "Owner super contribution", AccountCode: "478", LineAmount: total }],
});

const drawings = (id: string, date: string, amount: number, contact = "Owner A") => ({
  BankTransactionID: id,
  Type: "SPEND",
  Date: at(date),
  Contact: { Name: contact },
  BankAccount: { AccountID: "a-bank", Name: "Business Bank Account" },
  LineItems: [{ AccountCode: "880", LineAmount: amount }],
});

const paygTransfer = (id: string, date: string, amount: number) => ({
  BankTransferID: id,
  Date: at(date),
  Amount: amount,
  FromBankAccount: { AccountID: "a-bank", Name: "Business Bank Account" },
  ToBankAccount: { AccountID: "a-tax", Name: "Tax Holding Account" },
});

describe("lastWeekEnding", () => {
  it("is the Sunday before the current week", () => {
    expect(lastWeekEnding(day("2026-10-27"))).toBe(day("2026-10-25")); // Tue → Sun 25th
    expect(lastWeekEnding(day("2026-10-25"))).toBe(day("2026-10-18")); // Sun → the Sunday before
    expect(lastWeekEnding(day("2026-10-26"))).toBe(day("2026-10-25")); // Mon → yesterday
  });
});

describe("computeOwnerPaymentsPack", () => {
  const bills = [superBill("b-1", "2026-10-12", 1150), superBill("b-2", "2026-10-19", 1150)];
  const bankTransactions = [
    drawings("d-0", "2026-10-06", 2500),
    drawings("d-1", "2026-10-13", 2500),
    drawings("d-2", "2026-10-20", 3000),
    // Wages: not an owner payment
    { ...drawings("w-1", "2026-10-20", 900), LineItems: [{ AccountCode: "477", LineAmount: 900 }] },
  ];
  const transfers = [paygTransfer("t-1", "2026-10-13", 710), paygTransfer("t-2", "2026-10-20", 710)];

  it("copies the latest cycle forward and flags what changed", () => {
    const r = computeOwnerPaymentsPack(accounts, bills, bankTransactions, transfers, NOW);

    expect(r.items.map(i => [i.key, i.amountText, i.wasText, i.changeText, i.changeTone])).toEqual([
      ["super", "A$1,150.00", "was A$1,150.00", "no change", "muted"],
      ["drawings", "A$3,000.00", "was A$2,500.00", "▲ A$500.00", "warning"],
      ["payg", "A$710.00", "was A$710.00", "no change", "muted"],
    ]);
    expect(r.summary).toMatchObject({
      packLabel: "To authorise · copied from the week of 19-Oct-26",
      totalText: "A$4,860.00",
      compareText: "last cycle A$4,360.00 · ▲ A$500.00",
      compareTone: "warning",
      flagText: "1 flag",
    });
    expect(r.checks[0]).toMatchObject({
      tone: "warning",
      title: "Owner drawings up A$500.00 on the cycle before",
      detail: "The 2 earlier cycles were all A$2,500.00. Confirm with the client before sending.",
    });
    expect(r.checks.map(c => c.id)).toEqual(["change-drawings", "payees", "double"]);
    expect(r.items[0].detail).toBe("AustralianSuper · Super FY27 · bill dated 19-Oct-26");
    expect(r.items[2].detail).toBe("Transfer from Business Bank Account to Tax Holding Account · 20-Oct-26");
    expect(r.superBill).toEqual({ id: "b-2", copyDate: "2026-10-25", copyDateText: "Sun 25-Oct-26" });
  });

  it("flags missing items, changed payees and double payments", () => {
    const r = computeOwnerPaymentsPack(
      accounts,
      [],
      [drawings("d-1", "2026-10-13", 2500), drawings("d-2", "2026-10-20", 2500, "Owner B"), drawings("d-3", "2026-10-22", 2500, "Owner B")],
      [],
      NOW,
    );
    const ids = r.checks.map(c => c.id);
    expect(ids).toContain("missing-super");
    expect(ids).toContain("missing-payg");
    expect(ids).toContain("payee-drawings");
    expect(ids).toContain("double-drawings");
    expect(r.items[0]).toMatchObject({ found: false, amountText: "Not found" });
    expect(r.superBill.id).toBe("");
  });

  it("uses the account and match overrides", () => {
    const r = computeOwnerPaymentsPack(
      accounts,
      [superBill("b-1", "2026-10-19", 500, "Smith Family SMSF")],
      [{ ...drawings("x-1", "2026-10-20", 300), LineItems: [{ AccountCode: "477", LineAmount: 300 }] }],
      [],
      NOW,
      { superMatch: "smsf", drawingsAccounts: ["Wages and Salaries"] },
    );
    expect(r.items[0].amountText).toBe("A$500.00");
    expect(r.items[1].amountText).toBe("A$300.00");
  });
});

describe("getXeroOwnerPaymentsPack", () => {
  it("queries 10 weeks of bills, spend money and transfers", async () => {
    const get = vi.fn(async (path: string) =>
      path === "/Accounts" ? { Accounts: accounts } : path === "/BankTransfers" ? { BankTransfers: [] } : {},
    );
    await getXeroOwnerPaymentsPack({ get } as unknown as XeroClient, {}, NOW);
    const since = "Date>=DateTime(2026,8,17)";
    expect(get).toHaveBeenCalledWith("/Invoices", { where: `Type=="ACCPAY"&&Status!="DELETED"&&Status!="VOIDED"&&${since}`, page: 1 });
    expect(get).toHaveBeenCalledWith("/BankTransactions", { where: `Status=="AUTHORISED"&&Type=="SPEND"&&${since}`, page: 1 });
    expect(get).toHaveBeenCalledWith("/BankTransfers", { where: since });
  });
});

describe("draftXeroOwnerSuperBill", () => {
  it("copies the bill as a draft with the same due-date gap", async () => {
    const get = vi.fn(async () => ({
      Invoices: [
        {
          ...superBill("b-2", "2026-10-19", 1150),
          Contact: { ContactID: "c-1", Name: "AustralianSuper" },
          DueDate: at("2026-10-26"),
          LineAmountTypes: "NoTax",
          CurrencyCode: "AUD",
          LineItems: [{ Description: "Owner super", Quantity: 1, UnitAmount: 1150, AccountCode: "478", TaxType: "BASEXCLUDED", LineAmount: 1150 }],
        },
      ],
    }));
    const post = vi.fn(async () => ({ Invoices: [{ InvoiceID: "new-1", Total: 1150 }] }));

    const r = await draftXeroOwnerSuperBill({ get, post } as unknown as XeroClient, "b-2", "2026-10-25");

    expect(post).toHaveBeenCalledWith("/Invoices", {
      Invoices: [
        expect.objectContaining({
          Type: "ACCPAY",
          Status: "DRAFT",
          Contact: { ContactID: "c-1" },
          Date: "2026-10-25",
          DueDate: "2026-11-01",
          Reference: "Super FY27",
          LineItems: [{ Description: "Owner super", Quantity: 1, UnitAmount: 1150, AccountCode: "478", TaxType: "BASEXCLUDED" }],
        }),
      ],
    });
    expect(r).toMatchObject({ invoiceId: "new-1", status: "DRAFT", url: "https://go.xero.com/AccountsPayable/Edit.aspx?InvoiceID=new-1" });
  });

  it("refuses anything that isn't a bill", async () => {
    const get = vi.fn(async () => ({ Invoices: [{ Type: "ACCREC" }] }));
    await expect(draftXeroOwnerSuperBill({ get } as unknown as XeroClient, "x", "2026-10-25")).rejects.toThrow("Couldn't find");
  });
});

describe("buildPayrollEmailDraft", () => {
  it("fills the approval request and keeps missing fields visible", () => {
    const r = buildPayrollEmailDraft({ template: "approval", client_name: "Jane", total_to_pay: "A$18,420.35" }, 4860, NOW);
    expect(r.subject).toBe("Please approve: week ending 25-Oct-26 payroll and payments");
    expect(r.body).toContain("The total to pay is A$18,420.35, plus owner payments of A$4,860.00.");
    expect(r.body).toContain('by [Reply by] so we can');
    expect(r.missing).toEqual(["Client email", "Reply by", "Your name"]);
    expect(r).toMatchObject({ ready: false, statusTone: "destructive", outlookUrl: "", toText: "[Client email]" });
  });

  it("returns an Outlook compose link once everything is filled", () => {
    const r = buildPayrollEmailDraft(
      { template: "notice", to: "jane@example.com", client_name: "Jane", total_to_pay: "A$100.00", payment_date: "Thu 30-Oct-26", sender_name: "Sam" },
      0,
      NOW,
    );
    expect(r.ready).toBe(true);
    expect(r.statusText).toBe("All fields filled");
    expect(r.outlookUrl).toMatch(/^https:\/\/outlook\.office\.com\/mail\/deeplink\/compose\?to=jane%40example\.com&subject=Payments%20scheduled/);
  });

  it("asks for changes ahead of the next week and rejects a bad email", () => {
    const r = buildPayrollEmailDraft({ template: "adjustments", to: "not-an-email" }, 0, NOW);
    expect(r.subject).toBe("Any payroll changes for the week ending 01-Nov-26?");
    expect(r.missing).toContain("Client email");
    expect(r.fields.map(f => f.key)).toEqual(["to", "client_name", "reply_by", "sender_name"]);
    expect(r.show).toMatchObject({ to: true, total_to_pay: false, payment_date: false, reply_by: true });
    expect(r.sources.map(s => s.text)).toEqual(["from Xero", "from you"]);
  });
});
