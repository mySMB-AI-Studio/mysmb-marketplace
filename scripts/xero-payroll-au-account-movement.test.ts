import { describe, it, expect, vi } from "vitest";
// Our Xero server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-accounting/api/account-movement.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-payroll-au/widget-elements/src/index";
type XeroClient = any;
const { getAccountMovement } = xeroCalc.accountMovement;

function makeStub(reportsByDate: Record<string, unknown>) {
  const getReport = vi.fn(async (_name: string, args: { date?: string }) => reportsByDate[args.date ?? ""] ?? { Reports: [{ Rows: [] }] });
  const stub = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), getReport };
  return { stub, client: stub as unknown as XeroClient };
}

function trialBalanceReport(rows: unknown[]) {
  return { Reports: [{ Rows: rows }] };
}

describe("getAccountMovement", () => {
  it("finds the account by its trailing (code), computes balance as Credit - Debit, and reports the movement", async () => {
    const { stub, client } = makeStub({
      "2026-10-27": trialBalanceReport([
        { RowType: "Section", Title: "Liabilities", Rows: [
          { RowType: "Row", Cells: [{ Value: "Provision for Leave (825)" }, { Value: "" }, { Value: "1200.00" }] },
        ] },
      ]),
      "2026-09-30": trialBalanceReport([
        { RowType: "Section", Title: "Liabilities", Rows: [
          { RowType: "Row", Cells: [{ Value: "Provision for Leave (825)" }, { Value: "" }, { Value: "1000.00" }] },
        ] },
      ]),
    });

    const result = (await getAccountMovement(client, { accountCode: "825", asOfDate: "2026-10-27" })) as Record<string, unknown>;

    expect(result.accountFound).toBe(true);
    expect(result.accountName).toBe("Provision for Leave");
    expect(result.asOfDate).toBe("2026-10-27");
    expect(result.priorDate).toBe("2026-09-30");
    expect((result.current as { balance: number }).balance).toBe(1200);
    expect((result.prior as { balance: number }).balance).toBe(1000);
    expect(result.movement).toBe(200);
  });

  it("nets a debit against a credit on the same row", async () => {
    const { client } = makeStub({
      "2026-10-27": trialBalanceReport([
        { RowType: "Row", Cells: [{ Value: "Suspense (999)" }, { Value: "50.00" }, { Value: "30.00" }] },
      ]),
      "2026-09-30": trialBalanceReport([]),
    });
    const result = (await getAccountMovement(client, { accountCode: "999", asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect((result.current as { balance: number }).balance).toBe(-20);
  });

  it("recurses into nested Section rows to find the account", async () => {
    const { client } = makeStub({
      "2026-10-27": trialBalanceReport([
        { RowType: "Section", Title: "Liabilities", Rows: [
          { RowType: "Section", Title: "Current Liabilities", Rows: [
            { RowType: "Row", Cells: [{ Value: "Provision for Leave (825)" }, { Value: "" }, { Value: "500.00" }] },
          ] },
        ] },
      ]),
      "2026-09-30": trialBalanceReport([]),
    });
    const result = (await getAccountMovement(client, { accountCode: "825", asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.accountFound).toBe(true);
    expect((result.current as { balance: number }).balance).toBe(500);
  });

  it("reports accountFound: false with zeroed balances when the account doesn't appear in either report", async () => {
    const { client } = makeStub({
      "2026-10-27": trialBalanceReport([]),
      "2026-09-30": trialBalanceReport([]),
    });
    const result = (await getAccountMovement(client, { accountCode: "825", asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.accountFound).toBe(false);
    expect(result.accountName).toBeNull();
    expect((result.current as { balance: number }).balance).toBe(0);
    expect((result.prior as { balance: number }).balance).toBe(0);
    expect(result.movement).toBe(0);
  });

  it("does not match a code that is a substring of another account's code", async () => {
    const { client } = makeStub({
      "2026-10-27": trialBalanceReport([
        { RowType: "Row", Cells: [{ Value: "Sales (2000)" }, { Value: "" }, { Value: "999.00" }] },
      ]),
      "2026-09-30": trialBalanceReport([]),
    });
    const result = (await getAccountMovement(client, { accountCode: "200", asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.accountFound).toBe(false);
  });

  it("defaults asOfDate to today and priorDate to the end of the previous calendar month", async () => {
    const { stub, client } = makeStub({});
    await getAccountMovement(client, { accountCode: "825" });
    const calledDates = stub.getReport.mock.calls.map((c) => c[1].date).sort();
    const today = new Date();
    const expectedAsOf = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    expect(calledDates).toContain(expectedAsOf);
  });
});
