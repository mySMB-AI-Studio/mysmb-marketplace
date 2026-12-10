import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/unreconciled-by-account.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroClient = any;
const { computeUnreconciledByAccount, getXeroUnreconciledByAccount } = xeroCalc.unreconciledByAccount;

const at = (iso: string) => `/Date(${Date.parse(iso + "T00:00:00Z")}+0000)/`;
const day = (iso: string) => Date.parse(iso + "T00:00:00Z");
const NOW = new Date("2026-11-30T02:00:00Z");

const FED = "acc-fed";
const IDLE = "acc-idle";
const CLEARING = "acc-clearing";
const bankAccounts = [
  { AccountID: FED, Name: "Business Cheque", Type: "BANK" },
  { AccountID: IDLE, Name: "Old Term Deposit", Type: "BANK" },
  { AccountID: "acc-empty", Name: "Savings", Type: "BANK" },
];

const tx = (account: string, date: string, extra: Record<string, unknown> = {}) => ({
  BankAccount: { AccountID: account },
  Date: at(date),
  Status: "AUTHORISED",
  IsReconciled: false,
  Type: "SPEND",
  Total: 10,
  ...extra,
});
const pay = (account: string, date: string, extra: Record<string, unknown> = {}) => ({
  Account: { AccountID: account },
  Date: at(date),
  Status: "AUTHORISED",
  IsReconciled: false,
  PaymentType: "ACCRECPAYMENT",
  Amount: 25,
  ...extra,
});

describe("computeUnreconciledByAccount", () => {
  it("splits the count between accounts reconciled lately and idle ones", () => {
    const result = computeUnreconciledByAccount(
      bankAccounts,
      [
        tx(FED, "2026-11-20"),
        tx(FED, "2026-11-21", { Type: "RECEIVE", Total: 40 }),
        tx(IDLE, "2024-03-01"),
        tx(FED, "2026-11-22", { IsReconciled: true }), // already matched
        tx(FED, "2026-11-22", { Status: "VOIDED" }),
      ],
      [
        pay(FED, "2026-11-18"),
        pay(FED, "2026-11-18", { BatchPaymentID: "b1" }),
        pay(FED, "2026-11-18", { BatchPaymentID: "b1" }), // same batch: one line
        pay(CLEARING, "2026-11-18"), // not a bank account
        pay(IDLE, "2023-07-01", { PaymentType: "ACCPAYPAYMENT" }),
      ],
      new Map([[FED, day("2026-11-25")]]),
    );

    expect(result.summary).toMatchObject({
      count: 6,
      reconciledAccountsCount: 4,
      idleAccountsCount: 2,
      reconciledAccounts: 1,
      idleAccounts: 1,
      lookbackDays: 90,
      truncated: false,
      reconciledText: "4 on 1 account reconciled in the last 90 days",
      idleText: "2 on 1 account with nothing reconciled in the last 90 days",
    });
    expect(result.accounts.map(a => a.accountId)).toEqual([FED, IDLE]); // empty account left out
    expect(result.accounts[0]).toMatchObject({
      name: "Business Cheque",
      count: 4,
      moneyIn: 90,
      moneyOut: -10,
      oldest: "2026-11-18",
      reconciledRecently: true,
      lastReconciled: "2026-11-25",
      reconciledText: "Last reconciled entry 25 Nov 2026",
    });
    expect(result.accounts[1]).toMatchObject({
      count: 2,
      moneyOut: -35,
      oldest: "2023-07-01",
      reconciledRecently: false,
      lastReconciled: "",
      reconciledText: "Nothing reconciled in the last 90 days",
    });
  });

  it("says when the unreconciled read was cut short", () => {
    const result = computeUnreconciledByAccount(bankAccounts, [], [], new Map(), { truncated: true, lookbackDays: 30 });
    expect(result.summary).toMatchObject({ count: 0, truncated: true, lookbackDays: 30 });
    expect(result.accounts).toEqual([]);
  });
});

describe("getXeroUnreconciledByAccount", () => {
  it("marks accounts reconciled in the window from the bulk read", async () => {
    const get = vi.fn(async (path: string, params: Record<string, unknown>) => {
      const where = String(params.where ?? "");
      if (path === "/Accounts") return { Accounts: bankAccounts };
      if (where.startsWith("IsReconciled==false")) {
        return path === "/BankTransactions"
          ? { BankTransactions: [tx(FED, "2026-11-20"), tx(IDLE, "2024-03-01")] }
          : { Payments: [] };
      }
      // reconciled activity since 31 Aug 2026
      expect(where).toContain("DateTime(2026,9,1)");
      expect(params.order).toBe("Date DESC");
      return path === "/BankTransactions"
        ? { BankTransactions: [tx(FED, "2026-11-26", { IsReconciled: true })] }
        : { Payments: [pay(IDLE, "2026-01-01", { IsReconciled: true })] }; // outside the window
    });
    const result = await getXeroUnreconciledByAccount({ get } as unknown as XeroClient, NOW);
    expect(result.summary).toMatchObject({ count: 2, reconciledAccountsCount: 1, idleAccountsCount: 1 });
    expect(result.accounts.find(a => a.accountId === FED)?.lastReconciled).toBe("2026-11-26");
    // nothing truncated, so no one-by-one checks
    expect(get).toHaveBeenCalledTimes(5);
  });

  it("checks unsettled accounts one by one when the bulk read was cut short", async () => {
    const full = Array.from({ length: 100 }, () => tx(FED, "2026-11-26", { IsReconciled: true }));
    const get = vi.fn(async (path: string, params: Record<string, unknown>) => {
      const where = String(params.where ?? "");
      if (path === "/Accounts") return { Accounts: bankAccounts };
      if (where.startsWith("IsReconciled==false")) {
        return path === "/BankTransactions"
          ? { BankTransactions: [tx(FED, "2026-11-20"), tx(IDLE, "2024-03-01")] }
          : { Payments: [] };
      }
      if (where.includes(`Guid("${IDLE}")`)) {
        expect(params.pageSize).toBe(1);
        return path === "/BankTransactions"
          ? { BankTransactions: [] }
          : { Payments: [pay(IDLE, "2026-10-02", { IsReconciled: true })] };
      }
      return path === "/BankTransactions" ? { BankTransactions: full } : { Payments: [] };
    });
    const result = await getXeroUnreconciledByAccount({ get } as unknown as XeroClient, NOW);
    expect(result.accounts.find(a => a.accountId === IDLE)).toMatchObject({
      reconciledRecently: true,
      lastReconciled: "2026-10-02",
    });
    expect(result.summary).toMatchObject({ reconciledAccounts: 2, idleAccounts: 0 });
    // FED was settled by the bulk read, so only IDLE is asked about
    expect(get.mock.calls.filter(([, p]) => String(p.where ?? "").includes("Guid(")).length).toBe(2);
  });
});
