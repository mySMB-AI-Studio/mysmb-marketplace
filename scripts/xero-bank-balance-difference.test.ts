import { describe, it, expect, vi } from "vitest";
import elements, { bankBalanceDifference } from "../plugins/xero-accounting/widget-elements/src/index";

// Our Xero server's tests for get_xero_bank_balance_difference, moved here with
// the calculation (myhub-mcp-servers tests/integrations/xero-accounting/api/
// bank-balance-difference.test.ts). Only the import changed.
const { computeBankBalanceDifference, getXeroBankBalanceDifference, parseIsoDay, previousBusinessDay } = bankBalanceDifference;
type XeroClient = Parameters<typeof getXeroBankBalanceDifference>[0];

// Mon 26-Oct-26 09:00 in Sydney (UTC+11) — compares against Fri 23-Oct-26
const MONDAY = new Date("2026-10-25T22:00:00Z");
// Wed 28-Oct-26 09:00 in Sydney — compares against Tue 27-Oct-26
const WEDNESDAY = new Date("2026-10-27T22:00:00Z");
const at = (iso: string) => `/Date(${Date.parse(iso + "T00:00:00Z")}+0000)/`;
const day = (iso: string) => Date.parse(iso + "T00:00:00Z");

const BANK = "acc-bank";
const SAVINGS = "acc-savings";
const bankAccounts = [
  { AccountID: BANK, Name: "Business Bank Account", Type: "BANK" },
  { AccountID: SAVINGS, Name: "Business Savings Account", Type: "BANK" },
];

function summaryRow(name: string, opening: number, received: number, spent: number, closing: number, id?: string) {
  return {
    RowType: "Row",
    Cells: [
      { Value: name, ...(id ? { Attributes: [{ Id: "accountID", Value: id }] } : {}) },
      { Value: String(opening) },
      { Value: String(received) },
      { Value: String(spent) },
      { Value: String(closing) },
    ],
  };
}

function summary(...rows: ReturnType<typeof summaryRow>[]) {
  return {
    Rows: [
      { RowType: "Header", Cells: [] },
      { RowType: "Section", Rows: [...rows, { RowType: "SummaryRow", Cells: [{ Value: "Total" }] }] },
    ],
  };
}

describe("previousBusinessDay", () => {
  it("steps back over the weekend", () => {
    expect(previousBusinessDay(day("2026-10-26"))).toBe(day("2026-10-23")); // Mon → Fri
    expect(previousBusinessDay(day("2026-10-25"))).toBe(day("2026-10-23")); // Sun → Fri
    expect(previousBusinessDay(day("2026-10-24"))).toBe(day("2026-10-23")); // Sat → Fri
    expect(previousBusinessDay(day("2026-10-28"))).toBe(day("2026-10-27")); // Wed → Tue
  });
});

describe("computeBankBalanceDifference", () => {
  it("diffs each account against the previous business day and lists the transactions", () => {
    const report = summary(
      summaryRow("Business Bank Account", -10000, 500, 2523.26, -12023.26, BANK),
      summaryRow("Business Savings Account", 6878.28, 0, 0, 6878.28), // no attribute — matched by name
    );
    const bankTransactions = [
      {
        BankTransactionID: "bt-1", Type: "SPEND", Total: 2023.26, Date: at("2026-10-24"),
        BankAccount: { AccountID: BANK, Name: "Business Bank Account" }, Contact: { Name: "Office Landlord" },
        Reference: "Oct rent",
      },
      {
        BankTransactionID: "bt-2", Type: "RECEIVE", Total: 500, Date: at("2026-10-26"),
        BankAccount: { AccountID: BANK, Name: "Business Bank Account" }, Contact: { Name: "Cash Sale" },
      },
    ];
    const payments = [
      {
        PaymentID: "p-1", PaymentType: "ACCPAYPAYMENT", Amount: 500, Date: at("2026-10-25"),
        Account: { AccountID: BANK },
        Invoice: { InvoiceID: "inv-1", InvoiceNumber: "BILL-7", Type: "ACCPAY", Contact: { Name: "Coastal Supplies" } },
      },
      // Paid into a non-bank clearing account — ignored
      { PaymentID: "p-2", PaymentType: "ACCRECPAYMENT", Amount: 99, Date: at("2026-10-26"), Account: { AccountID: "clearing" } },
    ];

    const r = computeBankBalanceDifference(report, bankAccounts, bankTransactions, payments, MONDAY);

    expect(r.summary).toMatchObject({
      todayText: "26-Oct-26",
      compareDate: "2026-10-23",
      compareText: "Fri 23-Oct-26",
      eyebrow: "2 Accounts · today vs Fri 23-Oct-26 (last business day)",
      allAccountsCaption: "· change since Fri 23-Oct-26",
      totalDifference: -2023.26,
      totalDifferenceText: "-A$2,023.26",
      totalBadgeText: "▼ -A$2,023.26",
      totalDirection: "down",
      totalTone: "destructive",
      updatedText: "From Xero bank transactions · updated 9:00 AM",
    });
    // Opens on the account that moved most
    expect(r.defaultAccountId).toBe(BANK);
    expect(r.accounts).toEqual([
      expect.objectContaining({
        accountId: BANK, name: "Business Bank Account",
        balance: -12023.26, balanceText: "-A$12,023.26",
        previousBalanceText: "-A$10,000.00", wasText: "was -A$10,000.00 on Fri 23-Oct-26",
        difference: -2023.26, differenceText: "-A$2,023.26", badgeText: "▼ -A$2,023.26",
        direction: "down", tone: "destructive",
        whyTitle: "Why it changed · Business Bank Account",
        whyHeading: "WHY IT CHANGED · BUSINESS BANK ACCOUNT",
        transactionCountText: "3 transactions",
        closingLabel: "Closing balance Fri 23-Oct-26",
        moneyIn: 500, moneyInText: "+A$500.00", moneyOut: -2523.26, moneyOutText: "-A$2,523.26",
      }),
      expect.objectContaining({
        accountId: SAVINGS, balanceText: "A$6,878.28",
        difference: 0, differenceText: "A$0.00", badgeText: "A$0.00", direction: "flat", tone: "muted",
        transactionCountText: "0 transactions", transactions: [],
      }),
    ]);
    const txns = r.accounts[0].transactions;
    // Newest first, then largest
    expect(txns.map(t => [t.title, t.amountText, t.tone])).toEqual([
      ["Cash Sale", "+A$500.00", "success"],
      ["Coastal Supplies", "-A$500.00", "destructive"],
      ["Office Landlord", "-A$2,023.26", "destructive"],
    ]);
    expect(txns[1]).toMatchObject({
      subtitle: "Sun 25-Oct-26 · Bill payment · BILL-7",
      url: "https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=inv-1",
    });
    expect(txns[2]).toMatchObject({
      subtitle: "Sat 24-Oct-26 · Money spent · Oct rent",
      url: "https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=bt-1",
    });
  });

  it("codes each transaction to its account and adds the comparison texts", () => {
    const accounts = [
      ...bankAccounts,
      { AccountID: "a-200", Code: "200", Name: "Sales", Type: "REVENUE" },
      { AccountID: "a-310", Code: "310", Name: "Cost of Goods Sold", Type: "DIRECTCOSTS" },
      { AccountID: "a-404", Code: "404", Name: "Bank Fees", Type: "EXPENSE" },
    ];
    const report = summary(summaryRow("Business Bank Account", 24000, 1000, 270, 24730, BANK));
    const bankTransactions = [
      {
        BankTransactionID: "bt-1", Type: "SPEND", Total: 20, Date: at("2026-10-26"), Reference: "Merchant fees",
        BankAccount: { AccountID: BANK }, Contact: { Name: "Westpac" }, LineItems: [{ AccountCode: "404" }],
      },
      {
        BankTransactionID: "bt-2", Type: "SPEND", Total: 250, Date: at("2026-10-26"),
        BankAccount: { AccountID: BANK }, Contact: { Name: "Remington Steel" },
        LineItems: [{ AccountCode: "310" }, { AccountCode: "404" }],
      },
    ];
    const payments = [
      {
        PaymentID: "p-1", PaymentType: "ACCRECPAYMENT", Amount: 1000, Date: at("2026-10-26"), Account: { AccountID: BANK },
        Invoice: { InvoiceID: "inv-9", InvoiceNumber: "INV-2041", Type: "ACCREC", Contact: { Name: "Irving Jackson" } },
      },
    ];
    const invoices = [{ InvoiceID: "inv-9", LineItems: [{ AccountCode: "200" }, { AccountCode: "200" }] }];

    const r = computeBankBalanceDifference(report, accounts, bankTransactions, payments, MONDAY, invoices);

    expect(r.summary.subtitle).toBe("1 account · today (Mon 26-Oct-26) vs Fri 23-Oct-26, last business day");
    const a = r.accounts[0];
    expect(a).toMatchObject({
      previousDayText: "Fri 23-Oct-26",
      todayText: "Mon 26-Oct-26",
      totalText: "A$730.00",
      checkText: "Transactions add up to the difference (A$24,000.00 → A$24,730.00)",
    });
    const byContact = Object.fromEntries(a.transactions.map(t => [t.contact, t]));
    expect(byContact["Irving Jackson"]).toMatchObject({
      accountCode: "200", accountName: "Sales", detail: "INV-2041 · Customer payment · Mon 26-Oct-26",
      amountDisplay: "A$1,000.00", amountTone: "default",
    });
    expect(byContact["Westpac"]).toMatchObject({
      accountCode: "404", accountName: "Bank Fees", detail: "Merchant fees · Money spent · Mon 26-Oct-26",
      amountDisplay: "-A$20.00", amountTone: "destructive",
    });
    expect(byContact["Remington Steel"]).toMatchObject({ accountCode: "Split", accountName: "2 accounts" });
  });

  it("adds an 'Other movements' row for any difference the transactions don't explain", () => {
    const report = summary(summaryRow("Business Bank Account", 1000, 300, 0, 1300, BANK));
    const bankTransactions = [
      { BankTransactionID: "bt-1", Type: "RECEIVE", Total: 100, Date: at("2026-10-28"), BankAccount: { AccountID: BANK } },
    ];

    const r = computeBankBalanceDifference(report, bankAccounts, bankTransactions, [], WEDNESDAY);

    expect(r.summary.compareText).toBe("Tue 27-Oct-26");
    expect(r.accounts[0]).toMatchObject({ difference: 300, differenceText: "+A$300.00", direction: "up", tone: "success" });
    expect(r.accounts[0].transactions.map(t => [t.title, t.amountText])).toEqual([
      ["Money received", "+A$100.00"],
      ["Other movements", "+A$200.00"],
    ]);
    // Other movements count toward money in, so the breakdown adds up
    expect(r.accounts[0]).toMatchObject({ moneyInText: "+A$300.00", moneyOutText: "A$0.00" });
  });

  it("handles a missing report", () => {
    const r = computeBankBalanceDifference(undefined, [], [], [], MONDAY);
    expect(r.accounts).toEqual([]);
    expect(r.defaultAccountId).toBe("");
    expect(r.summary.eyebrow).toBe("0 Accounts · today vs Fri 23-Oct-26 (last business day)");
  });
});

describe("getXeroBankBalanceDifference", () => {
  it("queries the window after the previous business day through today", async () => {
    const get = vi.fn(async (path: string) =>
      path === "/Accounts"
        ? { Accounts: bankAccounts }
        : path === "/Payments"
          ? { Payments: [{ PaymentID: "p", Invoice: { InvoiceID: "inv-1" } }, { PaymentID: "q", Invoice: { InvoiceID: "inv-1" } }] }
          : path === "/Invoices"
            ? { Invoices: [] }
            : { BankTransactions: [] },
    );
    const getReport = vi.fn(async () => ({ Reports: [summary(summaryRow("Business Bank Account", 10, 0, 0, 10, BANK))] }));
    const client = { get, getReport } as unknown as XeroClient;

    const r = (await getXeroBankBalanceDifference(client, MONDAY)) as { accounts: unknown[] };

    expect(getReport).toHaveBeenCalledWith("BankSummary", { fromDate: "2026-10-24", toDate: "2026-10-26" });
    const where = 'Status=="AUTHORISED"&&Date>=DateTime(2026,10,24)&&Date<=DateTime(2026,10,26)';
    expect(get).toHaveBeenCalledWith("/BankTransactions", { where, page: 1 });
    expect(get).toHaveBeenCalledWith("/Payments", { where, page: 1 });
    expect(get).toHaveBeenCalledWith("/Accounts");
    // The paid invoices, once each, with their lines
    expect(get).toHaveBeenCalledWith("/Invoices", { IDs: "inv-1", page: 1 });
    expect(r.accounts).toHaveLength(1);
  });
});

describe("parseIsoDay", () => {
  it("takes a calendar date and nothing else", () => {
    expect(parseIsoDay("2026-10-26", "fromDate")).toBe(day("2026-10-26"));
    expect(parseIsoDay(undefined, "fromDate")).toBeNull();
    expect(parseIsoDay("  ", "fromDate")).toBeNull();
    // A date that rolls over would silently shift the window, so it's refused
    expect(() => parseIsoDay("2026-02-31", "fromDate")).toThrow(/fromDate must be a calendar date/);
    expect(() => parseIsoDay("26-10-2026", "toDate")).toThrow(/toDate must be a calendar date/);
    expect(() => parseIsoDay("2026-10-26T00:00:00Z", "fromDate")).toThrow();
  });
});

describe("computeBankBalanceDifference over a window", () => {
  const report = summary(summaryRow("Business Bank Account", 1000, 500, 0, 1500, BANK));
  // 700 of movement against one 500 transaction, so 200 lands in "Other movements"
  const reportWithGap = summary(summaryRow("Business Bank Account", 1000, 700, 0, 1700, BANK));
  const txns = [
    { BankTransactionID: "bt-1", Type: "RECEIVE", Total: 500, Date: at("2026-10-14"), BankAccount: { AccountID: BANK } },
  ];

  it("opens at the close of the day before the window and says so", () => {
    const r = computeBankBalanceDifference(report, bankAccounts, txns, [], MONDAY, [], {
      from: day("2026-10-01"),
      to: day("2026-10-31"),
    });

    expect(r.summary).toMatchObject({
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
      compareDate: "2026-09-30",
      compareText: "Wed 30-Sep-26",
      isDefaultRange: false,
      rangeText: "Thu 01-Oct-26 to Sat 31-Oct-26",
      subtitle: "1 account · Thu 01-Oct-26 to Sat 31-Oct-26",
      eyebrow: "1 Account · Thu 01-Oct-26 to Sat 31-Oct-26",
      transactionsTruncated: false,
    });
    expect(r.accounts[0]).toMatchObject({
      previousDayText: "Wed 30-Sep-26",
      todayText: "Sat 31-Oct-26",
      wasText: "was A$1,000.00 on Wed 30-Sep-26",
    });
  });

  it("still reads as the daily comparison when the window happens to be the default one", () => {
    const r = computeBankBalanceDifference(report, bankAccounts, txns, [], MONDAY, [], {
      from: day("2026-10-24"),
      to: day("2026-10-26"),
    });

    expect(r.summary.isDefaultRange).toBe(true);
    expect(r.summary.subtitle).toBe("1 account · today (Mon 26-Oct-26) vs Fri 23-Oct-26, last business day");
  });

  it("gives every transaction a sortable date", () => {
    const r = computeBankBalanceDifference(reportWithGap, bankAccounts, txns, [], MONDAY, [], {
      from: day("2026-10-01"),
      to: day("2026-10-31"),
    });

    expect(r.accounts[0].transactions[0]).toMatchObject({ date: "2026-10-14", dateText: "Wed 14-Oct-26" });
    // The unexplained remainder is dated the last day of the window
    expect(r.accounts[0].transactions.at(-1)).toMatchObject({ title: "Other movements", date: "2026-10-31" });
  });

  it("says the list was capped rather than passing missing rows off as manual journals", () => {
    const r = computeBankBalanceDifference(reportWithGap, bankAccounts, txns, [], MONDAY, [], {
      from: day("2026-10-01"),
      to: day("2026-10-31"),
      truncated: true,
    });

    expect(r.summary.transactionsTruncated).toBe(true);
    expect(r.accounts[0].transactions.at(-1)).toMatchObject({
      contact: "Other movements",
      accountName: "Not listed",
      detail: "more transactions than this report lists",
    });
  });
});

describe("getXeroBankBalanceDifference with dates", () => {
  const client = (get: unknown, getReport: unknown) => ({ get, getReport }) as unknown as XeroClient;
  const emptyGet = vi.fn(async (path: string) =>
    path === "/Accounts" ? { Accounts: bankAccounts } : path === "/Payments" ? { Payments: [] } : { BankTransactions: [] },
  );
  const oneRow = vi.fn(async () => ({ Reports: [summary(summaryRow("Business Bank Account", 10, 0, 0, 10, BANK))] }));

  it("asks Xero for the window it was given", async () => {
    const get = vi.fn(emptyGet);
    const getReport = vi.fn(oneRow);

    await getXeroBankBalanceDifference(client(get, getReport), MONDAY, {
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
    });

    expect(getReport).toHaveBeenCalledWith("BankSummary", { fromDate: "2026-10-01", toDate: "2026-10-31" });
    const where = 'Status=="AUTHORISED"&&Date>=DateTime(2026,10,1)&&Date<=DateTime(2026,10,31)';
    expect(get).toHaveBeenCalledWith("/BankTransactions", { where, page: 1 });
  });

  it("fills in the other end of the window", async () => {
    const getReport = vi.fn(oneRow);
    // Only a start date: the window runs to today
    await getXeroBankBalanceDifference(client(vi.fn(emptyGet), getReport), MONDAY, { fromDate: "2026-10-01" });
    expect(getReport).toHaveBeenCalledWith("BankSummary", { fromDate: "2026-10-01", toDate: "2026-10-26" });

    // Only an end date: the window is that day against its previous business day
    const getReport2 = vi.fn(oneRow);
    await getXeroBankBalanceDifference(client(vi.fn(emptyGet), getReport2), MONDAY, { toDate: "2026-10-26" });
    expect(getReport2).toHaveBeenCalledWith("BankSummary", { fromDate: "2026-10-24", toDate: "2026-10-26" });
  });

  it("refuses a backwards or over-long window", async () => {
    const c = client(vi.fn(emptyGet), vi.fn(oneRow));
    await expect(getXeroBankBalanceDifference(c, MONDAY, { fromDate: "2026-10-31", toDate: "2026-10-01" })).rejects.toThrow(
      /must be on or before/,
    );
    await expect(getXeroBankBalanceDifference(c, MONDAY, { fromDate: "2024-01-01", toDate: "2026-01-01" })).rejects.toThrow(
      /366 days or fewer/,
    );
  });

  it("flags a transaction list that hit the page cap", async () => {
    const page = Array.from({ length: 100 }, (_, i) => ({
      BankTransactionID: `bt-${i}`, Type: "RECEIVE", Total: 1, Date: at("2026-10-14"),
      BankAccount: { AccountID: BANK },
    }));
    const get = vi.fn(async (path: string) =>
      path === "/Accounts" ? { Accounts: bankAccounts } : path === "/Payments" ? { Payments: [] } : { BankTransactions: page },
    );

    const r = (await getXeroBankBalanceDifference(client(get, vi.fn(oneRow)), MONDAY, {
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
    })) as { summary: { transactionsTruncated: boolean } };

    expect(r.summary.transactionsTruncated).toBe(true);
  });
});

describe("unreconciled entries", () => {
  const report = summary(
    summaryRow("Business Bank Account", 1000, 0, 0, 1000, BANK),
    summaryRow("Business Savings Account", 500, 0, 0, 500, SAVINGS),
  );
  const bankTransactions = [
    // Unreconciled, dated well before the window: still counted
    { BankTransactionID: "u1", Type: "SPEND", Total: 300, Date: at("2026-09-14"), IsReconciled: false, BankAccount: { AccountID: BANK } },
    { BankTransactionID: "u2", Type: "RECEIVE", Total: 120.5, Date: at("2026-10-20"), IsReconciled: false, BankAccount: { AccountID: BANK } },
    // Already matched — left out
    { BankTransactionID: "m1", Type: "SPEND", Total: 999, Date: at("2026-10-21"), IsReconciled: true, BankAccount: { AccountID: BANK } },
  ];
  const payments = [
    { PaymentID: "up1", PaymentType: "ACCPAYPAYMENT", Amount: 200, Date: at("2026-10-22"), IsReconciled: false, Account: { AccountID: BANK } },
    // Not a bank account — ignored
    { PaymentID: "up2", PaymentType: "ACCRECPAYMENT", Amount: 50, Date: at("2026-10-22"), IsReconciled: false, Account: { AccountID: "clearing" } },
  ];

  it("counts what Xero holds that isn't matched to the bank, per account", () => {
    const r = computeBankBalanceDifference(report, bankAccounts, [], [], MONDAY, [], {
      unreconciled: { bankTransactions, payments, truncated: false },
    });
    const bank = r.accounts.find(a => a.accountId === BANK)!;
    expect(bank.unreconciled).toEqual({
      count: 3,
      moneyIn: 120.5,
      moneyOut: -500,
      net: -379.5,
      oldest: "2026-09-14",
      oldestText: "Mon 14-Sep-26",
      text: "3 not yet matched to the bank",
    });
    const savings = r.accounts.find(a => a.accountId === SAVINGS)!;
    expect(savings.unreconciled?.count).toBe(0);
    expect(savings.unreconciled?.oldest).toBe("");
    expect(savings.unreconciled?.text).toBe("All matched to the bank");
    expect(r.summary.unreconciledAvailable).toBe(true);
    expect(r.summary.unreconciledTruncated).toBe(false);
  });

  it("is left out, not shown as zero, when the entries couldn't be fetched", () => {
    const r = computeBankBalanceDifference(report, bankAccounts, [], [], MONDAY);
    expect(r.accounts[0].unreconciled).toBeUndefined();
    expect(r.summary.unreconciledAvailable).toBe(false);
  });

  it("flags a fetch that hit its page cap", () => {
    const r = computeBankBalanceDifference(report, bankAccounts, [], [], MONDAY, [], {
      unreconciled: { bankTransactions: [], payments: [], truncated: true },
    });
    expect(r.summary.unreconciledTruncated).toBe(true);
  });

  it("asks Xero for unreconciled entries up to the end of the window", async () => {
    const get = vi.fn(async (path: string, params?: { where?: string }) =>
      path === "/Accounts"
        ? { Accounts: bankAccounts }
        : path === "/Payments"
          ? { Payments: params?.where?.includes("IsReconciled") ? payments : [] }
          : path === "/Invoices"
            ? { Invoices: [] }
            : { BankTransactions: params?.where?.includes("IsReconciled") ? bankTransactions : [] },
    );
    const getReport = vi.fn(async () => ({ Reports: [report] }));
    const client = { get, getReport } as unknown as XeroClient;

    const r = (await getXeroBankBalanceDifference(client, MONDAY)) as {
      accounts: { accountId: string; unreconciled?: { count: number } }[];
    };

    const where = 'IsReconciled==false&&Status=="AUTHORISED"&&Date<=DateTime(2026,10,26)';
    expect(get).toHaveBeenCalledWith("/BankTransactions", { where, page: 1 });
    expect(get).toHaveBeenCalledWith("/Payments", { where, page: 1 });
    expect(r.accounts.find(a => a.accountId === BANK)?.unreconciled?.count).toBe(3);
  });

  it("still returns the balances when the unreconciled read fails", async () => {
    const get = vi.fn(async (path: string, params?: { where?: string }) => {
      if (params?.where?.includes("IsReconciled")) throw new Error("Xero 429");
      return path === "/Accounts" ? { Accounts: bankAccounts } : path === "/Payments" ? { Payments: [] } : path === "/Invoices" ? { Invoices: [] } : { BankTransactions: [] };
    });
    const getReport = vi.fn(async () => ({ Reports: [report] }));
    const client = { get, getReport } as unknown as XeroClient;

    const r = (await getXeroBankBalanceDifference(client, MONDAY)) as {
      accounts: unknown[];
      summary: { unreconciledAvailable: boolean };
    };

    expect(r.accounts).toHaveLength(2);
    expect(r.summary.unreconciledAvailable).toBe(false);
  });
});

// The tile's loader: the same calculation, read through the host's isolated
// tool calls on the Xero API connector.
describe("bank_balance_load action", () => {
  const action = elements.actions!.bank_balance_load;
  const makeStore = () => {
    const state = new Map<string, unknown>();
    return { get: (p: string) => state.get(p), set: (p: string, v: unknown) => void state.set(p, v), state };
  };
  const replies: Record<string, (args: Record<string, unknown>) => unknown> = {
    get_bank_summary: () => ({ Reports: [summary(summaryRow("Business Bank Account", 1000, 500, 200, 1300, BANK))] }),
    list_accounts: () => ({ Accounts: bankAccounts }),
    list_bank_transactions: () => ({ BankTransactions: [] }),
    list_payments: (args) =>
      String(args.where).includes("IsReconciled")
        ? { Payments: [] }
        : { Payments: [{ PaymentID: "p1", PaymentType: "ACCRECPAYMENT", Amount: 500, Status: "AUTHORISED", Date: at("2026-10-26"), Account: { AccountID: BANK }, Invoice: { InvoiceID: "inv-1", Contact: { Name: "Acme" } } }] },
    list_invoices: () => ({ Invoices: [] }),
  };
  const tools = (over: Partial<typeof replies> = {}) => {
    const calls: Array<{ mcp: string; tool: string; params: Record<string, unknown> }> = [];
    return {
      calls,
      session: {
        signal: new AbortController().signal,
        call: async (mcp: string, tool: string, params: Record<string, unknown> = {}) => {
          calls.push({ mcp, tool, params });
          const reply = { ...replies, ...over }[tool];
          if (!reply) return { ok: false as const, code: "not-allowed", error: `${mcp}.${tool} isn't a tool this widget uses.` };
          return { ok: true as const, data: reply(params), provenance: { source: "personal" as const, accountId: "a" } };
        },
      },
    };
  };

  it("reads only Xero API operations, asks invoices by ids, and writes the figures and a ready status", async () => {
    const store = makeStore();
    const t = tools();
    await action.handler({ fromDate: "2026-10-26", toDate: "2026-10-26" }, { store, tools: t.session });
    expect(new Set(t.calls.map((c) => c.mcp))).toEqual(new Set(["xero-api"]));
    expect(new Set(t.calls.map((c) => c.tool))).toEqual(
      new Set(["get_bank_summary", "list_accounts", "list_bank_transactions", "list_payments", "list_invoices"]),
    );
    expect(t.calls.find((c) => c.tool === "get_bank_summary")!.params).toEqual({ fromDate: "2026-10-26", toDate: "2026-10-26" });
    expect(t.calls.find((c) => c.tool === "list_invoices")!.params).toEqual({ ids: "inv-1", page: 1 });
    expect(t.calls.every((c) => !("xero_tenant_id" in c.params))).toBe(true);
    expect(store.get("/calc/bbd_status")).toEqual({ ready: true, error: "" });
    const result = store.get("/calc/bank_balance_difference") as { accounts: Array<{ accountId: string }> };
    expect(result.accounts.map((a) => a.accountId)).toContain(BANK);
  });

  it("says why when a read fails, and leaves earlier figures alone", async () => {
    const store = makeStore();
    store.set("/calc/bank_balance_difference", { accounts: ["earlier"] });
    const t = tools({ get_bank_summary: () => { throw new Error("unreachable"); } });
    t.session.call = async () => ({ ok: false as const, code: "tool-error", error: "Xero said no" });
    await action.handler({}, { store, tools: t.session });
    expect(store.get("/calc/bbd_status")).toEqual({ ready: true, error: "Xero said no" });
    expect(store.get("/calc/bank_balance_difference")).toEqual({ accounts: ["earlier"] });
  });

  it("fails closed on a host without isolated tool calls", async () => {
    const store = makeStore();
    await action.handler({}, { store });
    expect(store.get("/calc/bbd_status")).toEqual({ ready: true, error: "This tile needs a newer version of Workspace." });
  });

  it("a newer run wins over one still loading", async () => {
    const store = makeStore();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = tools();
    const original = slow.session.call;
    slow.session.call = async (mcp, tool, params) => {
      await gate;
      return original(mcp, tool, params);
    };
    const first = action.handler({ fromDate: "2026-10-01", toDate: "2026-10-02" }, { store, tools: slow.session });
    await action.handler({ fromDate: "2026-10-26", toDate: "2026-10-26" }, { store, tools: tools().session });
    const settled = store.get("/calc/bank_balance_difference");
    release();
    await first;
    expect(store.get("/calc/bank_balance_difference")).toBe(settled);
    expect(store.get("/calc/bbd_status")).toEqual({ ready: true, error: "" });
  });
});

// The shared loader the other calculated tiles use.
describe("xero_calc_load action", () => {
  const action = elements.actions!.xero_calc_load;
  const makeStore = () => {
    const state = new Map<string, unknown>();
    return { get: (p: string) => state.get(p), set: (p: string, v: unknown) => void state.set(p, v) };
  };
  const session = (reply: (tool: string, params: Record<string, unknown>) => unknown) => {
    const calls: Array<{ mcp: string; tool: string; params: Record<string, unknown> }> = [];
    return {
      calls,
      tools: {
        signal: new AbortController().signal,
        call: async (mcp: string, tool: string, params: Record<string, unknown> = {}) => {
          calls.push({ mcp, tool, params });
          try {
            return { ok: true as const, data: reply(tool, params), provenance: { source: "personal" as const, accountId: "a" } };
          } catch (err) {
            return { ok: false as const, code: "tool-error", error: (err as Error).message };
          }
        },
      },
    };
  };
  const xero = (tool: string) =>
    tool === "get_organisation"
      ? { Organisations: [{ ShortCode: "!abc" }] }
      : tool === "list_invoices"
        ? { Invoices: [{ InvoiceID: "i1", HasAttachments: true, Type: "ACCPAY", Status: "AUTHORISED", Contact: { ContactID: "c1", Name: "Acme" }, AmountDue: 10, Total: 10 }] }
        : tool === "list_contacts"
          ? { Contacts: [{ ContactID: "c1", BankAccountDetails: "062-000 12345678" }] }
          : tool === "list_history"
            ? { HistoryRecords: [] }
            : {};

  it("reads each bill through get_invoice, at most three reads at a time, and passes the tile's args", async () => {
    const store = makeStore();
    let inFlight = 0;
    let most = 0;
    const calls: Array<{ tool: string; params: Record<string, unknown> }> = [];
    const tools = {
      signal: new AbortController().signal,
      call: async (_mcp: string, tool: string, params: Record<string, unknown> = {}) => {
        calls.push({ tool, params });
        inFlight++;
        most = Math.max(most, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight--;
        const data =
          tool === "list_invoices"
            ? { Invoices: Array.from({ length: 8 }, (_, i) => ({ InvoiceID: `i${i}` })) }
            : { Invoices: [{ InvoiceID: params.invoiceId, Contact: { ContactID: "c1", Name: "Sam" }, LineItems: [{ AccountCode: "463", LineAmount: 10 }], AmountDue: 11 }] };
        return { ok: true as const, data, provenance: { source: "personal" as const, accountId: "a" } };
      },
    };
    await action.handler({ calc: "expense_reimbursement_batches", args: { accountCode: "463" }, hostError: false }, { store, tools });
    expect(calls.filter((c) => c.tool === "get_invoice").map((c) => c.params.invoiceId).sort()).toEqual(["i0", "i1", "i2", "i3", "i4", "i5", "i6", "i7"]);
    expect(most).toBe(3);
    expect(store.get("/calc/expense_reimbursement_batches")).toMatchObject({ accountCode: "463", employeeCount: 1, grandTotal: 80, grandAmountDueTotal: 88 });
  });

  it("shows loading during every run and keeps a failure away from the host's panel when the tile asks", async () => {
    const store = makeStore();
    const seen: unknown[] = [];
    const watching = { get: store.get, set: (p: string, v: unknown) => (p.endsWith("_status") && seen.push(v), store.set(p, v)) };
    const s = session(() => {
      throw new Error("Xero said no");
    });
    await action.handler({ calc: "account_movement", args: { accountCode: "825" }, hostError: false }, { store: watching, tools: s.tools });
    expect(seen).toEqual([
      { ready: false, error: "", loading: true },
      { ready: true, error: "Xero said no", loading: false },
    ]);
    expect(store.get("/_errors/xero-api.get_organisation")).toBeUndefined();
  });

  it("drafts the owner super bill through create_invoice, sending the invoice itself, and refuses bad input", async () => {
    const store = makeStore();
    const s = session((tool, params) =>
      tool === "get_invoice"
        ? {
            Invoices: [
              {
                InvoiceID: params.invoiceId,
                Type: "ACCPAY",
                Contact: { ContactID: "c1" },
                Date: "/Date(1792713600000+0000)/",
                DueDate: "/Date(1793318400000+0000)/",
                Reference: "Owner super",
                LineItems: [{ Description: "Super", Quantity: 1, UnitAmount: 1150, AccountCode: "478", TaxType: "BASEXCLUDED" }],
              },
            ],
          }
        : { Invoices: [{ InvoiceID: "new-1", Total: 1150 }] },
    );
    await action.handler({ calc: "owner_super_bill_draft", args: { bill_id: "bill-1", date: "2026-10-25" } }, { store, tools: s.tools });
    expect(s.calls.map((c) => c.tool)).toEqual(["get_invoice", "create_invoice"]);
    expect(s.calls[1].params).toEqual({
      invoice: expect.objectContaining({ Type: "ACCPAY", Status: "DRAFT", Date: "2026-10-25", DueDate: "2026-11-01", Contact: { ContactID: "c1" } }),
    });
    expect(store.get("/calc/owner_super_bill_draft")).toMatchObject({ invoiceId: "new-1", status: "DRAFT" });

    for (const args of [{ date: "2026-10-25" }, { bill_id: "bill-1", date: "25/10/2026" }]) {
      const bad = session(() => ({}));
      const badStore = makeStore();
      await action.handler({ calc: "owner_super_bill_draft", args }, { store: badStore, tools: bad.tools });
      expect(bad.calls).toEqual([]);
      expect((badStore.get("/calc/owner_super_bill_draft_status") as { error: string }).error).not.toBe("");
      expect(badStore.get("/calc/owner_super_bill_draft")).toBeUndefined();
    }
  });

  it("fills a payroll email without reading Xero unless it quotes the owner payments total", async () => {
    const store = makeStore();
    const s = session(() => ({}));
    await action.handler({ calc: "payroll_email_draft", args: { template: "notice", client_name: "Jane" }, hostError: false }, { store, tools: s.tools });
    expect(s.calls).toEqual([]);
    expect(store.get("/calc/payroll_email_draft")).toMatchObject({ template: "notice" });
    await action.handler({ calc: "payroll_email_draft", args: { template: "approval" }, hostError: false }, { store, tools: s.tools });
    expect([...new Set(s.calls.map((c) => c.tool))].sort()).toEqual(["list_accounts", "list_bank_transactions", "list_bank_transfers", "list_invoices"]);
  });

  it("runs a calculation on Xero API reads and writes the result and a ready status", async () => {
    const store = makeStore();
    const s = session(xero);
    await action.handler({ calc: "bank_detail_check", fetchedAt: 1 }, { store, tools: s.tools });
    expect(new Set(s.calls.map((c) => c.mcp))).toEqual(new Set(["xero-api"]));
    expect(s.calls.find((c) => c.tool === "list_contacts")!.params).toEqual({ ids: "c1", summaryOnly: false });
    expect(store.get("/calc/bank_detail_check_status")).toEqual({ ready: true, error: "", loading: false });
    expect(store.get("/calc/bank_detail_check")).toBeTruthy();
    expect(store.get("/_errors/xero-api.get_organisation")).toBeUndefined();
  });

  it("asks for a bill's history through list_history", async () => {
    const store = makeStore();
    const s = session(xero);
    await action.handler({ calc: "hubdoc_captured_bills", fetchedAt: 1 }, { store, tools: s.tools });
    expect(s.calls.find((c) => c.tool === "list_history")!.params).toEqual({ hostType: "Invoices", hostId: "i1" });
    expect(store.get("/calc/hubdoc_captured_bills_status")).toEqual({ ready: true, error: "", loading: false });
  });

  it("does nothing on an empty stamp or an unknown calculation", async () => {
    const store = makeStore();
    const s = session(xero);
    await action.handler({ calc: "bank_detail_check", fetchedAt: 0 }, { store, tools: s.tools });
    await action.handler({ calc: "nope", fetchedAt: 1 }, { store, tools: s.tools });
    expect(s.calls).toHaveLength(0);
    expect(store.get("/calc/bank_detail_check_status")).toBeUndefined();
  });

  it("sends a failure to the host's error panel and keeps earlier figures", async () => {
    const store = makeStore();
    store.set("/calc/batch_payment", { earlier: true });
    const s = session(() => {
      throw new Error("Xero said no");
    });
    await action.handler({ calc: "batch_payment", fetchedAt: 2 }, { store, tools: s.tools });
    expect(store.get("/_errors/xero-api.get_organisation")).toBe("Xero said no");
    expect(store.get("/calc/batch_payment_status")).toEqual({ ready: true, error: "Xero said no", loading: false });
    expect(store.get("/calc/batch_payment")).toEqual({ earlier: true });
  });

  it("every moved calculation is registered and runs on an empty organisation", async () => {
    for (const calc of ["rate_variance", "bank_detail_check", "ready_to_pay", "bill_validation", "hubdoc_captured_bills", "batch_payment"]) {
      const store = makeStore();
      await action.handler({ calc, fetchedAt: 1 }, { store, tools: session((tool) => (tool === "get_organisation" ? { Organisations: [] } : {})).tools });
      expect(store.get(`/calc/${calc}_status`), calc).toEqual({ ready: true, error: "", loading: false });
    }
  });
});
