import { describe, it, expect } from "vitest";
// Our Xero payroll server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-payroll-au/api/super-reconciliation.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-payroll-au/widget-elements/src/index";
type XeroPayrollAuClient = any;
const { getSuperContributionSummary } = xeroCalc.superReconciliation;

function xeroDate(iso: string): string {
  return `/Date(${new Date(iso).getTime()}+0000)/`;
}

// NOTE: more specific path prefixes must be listed BEFORE their shorter
// general prefix in `responses` -- see leave-provision.test.ts for why.
function fakeClient(responses: Record<string, unknown>): XeroPayrollAuClient {
  return {
    get: async (path: string) => {
      for (const [prefix, value] of Object.entries(responses)) {
        if (path === prefix || path.startsWith(prefix)) return value;
      }
      throw new Error(`Unexpected path: ${path}`);
    },
  } as unknown as XeroPayrollAuClient;
}

describe("getSuperContributionSummary", () => {
  it("sums SuperannuationLines across every payslip in a window pay run, grouped by liability account", async () => {
    const client = fakeClient({
      "/PayRuns/run-1": { PayRuns: [{ PayRunID: "run-1", Payslips: [{ EmployeeID: "e1", PayslipID: "slip-1" }, { EmployeeID: "e2", PayslipID: "slip-2" }] }] },
      "/PayRuns": { PayRuns: [{ PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-15") }] },
      "/Payslip/slip-1": { Payslip: { SuperannuationLines: [{ Amount: 100, LiabilityAccountCode: "825" }] } },
      "/Payslip/slip-2": { Payslip: { SuperannuationLines: [{ Amount: 50, LiabilityAccountCode: "825" }] } },
    });

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;

    expect(result.totalAccrued).toBe(150);
    expect(result.primaryLiabilityAccountCode).toBe("825");
    expect(result.liabilityAccounts).toEqual([{ accountCode: "825", total: 150 }]);
    expect((result.batches as unknown[]).length).toBe(1);
  });

  it("excludes pay runs paid before the window start (end of the prior calendar month)", async () => {
    const client = fakeClient({
      "/PayRuns/run-in": { PayRuns: [{ PayRunID: "run-in", Payslips: [] }] },
      "/PayRuns": { PayRuns: [
        { PayRunID: "run-before", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-09-20") },
        { PayRunID: "run-in", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-01") },
      ] },
    });

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect((result.batches as Array<{ payRunId: string }>).map((b) => b.payRunId)).toEqual(["run-in"]);
  });

  it("excludes pay runs paid after asOfDate (future-dated/scheduled runs)", async () => {
    const client = fakeClient({
      "/PayRuns": { PayRuns: [{ PayRunID: "run-future", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-11-05") }] },
    });

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect((result.batches as unknown[]).length).toBe(0);
    expect(result.totalAccrued).toBe(0);
  });

  it("defaults windowStart/asOfDate to the same convention as get_account_movement (end of prior month / today)", async () => {
    const client = fakeClient({ "/PayRuns": { PayRuns: [] } });
    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.windowStart).toBe("2026-09-30");
    expect(result.asOfDate).toBe("2026-10-27");
  });

  it("falls back to 'unknown' when a SuperannuationLine has no LiabilityAccountCode", async () => {
    const client = fakeClient({
      "/PayRuns/run-1": { PayRuns: [{ PayRunID: "run-1", Payslips: [{ EmployeeID: "e1", PayslipID: "slip-1" }] }] },
      "/PayRuns": { PayRuns: [{ PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-15") }] },
      "/Payslip/slip-1": { Payslip: { SuperannuationLines: [{ Amount: 75 }] } },
    });

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.primaryLiabilityAccountCode).toBe("unknown");
    expect(result.liabilityAccounts).toEqual([{ accountCode: "unknown", total: 75 }]);
  });

  it("picks the liability account with the highest total as primaryLiabilityAccountCode", async () => {
    const client = fakeClient({
      "/PayRuns/run-1": { PayRuns: [{ PayRunID: "run-1", Payslips: [{ EmployeeID: "e1", PayslipID: "slip-1" }] }] },
      "/PayRuns": { PayRuns: [{ PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-15") }] },
      "/Payslip/slip-1": {
        Payslip: {
          SuperannuationLines: [
            { Amount: 10, LiabilityAccountCode: "826" },
            { Amount: 200, LiabilityAccountCode: "825" },
          ],
        },
      },
    });

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.primaryLiabilityAccountCode).toBe("825");
  });

  it("doesn't fail the whole summary when one payslip fetch throws -- reports the rest of that batch", async () => {
    const client: XeroPayrollAuClient = {
      get: async (path: string) => {
        if (path === "/PayRuns") return { PayRuns: [{ PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-15") }] };
        if (path === "/PayRuns/run-1") return { PayRuns: [{ PayRunID: "run-1", Payslips: [{ EmployeeID: "e1", PayslipID: "slip-bad" }, { EmployeeID: "e2", PayslipID: "slip-good" }] }] };
        if (path === "/Payslip/slip-bad") throw new Error("boom");
        if (path === "/Payslip/slip-good") return { Payslip: { SuperannuationLines: [{ Amount: 40, LiabilityAccountCode: "825" }] } };
        throw new Error(`Unexpected path: ${path}`);
      },
    } as unknown as XeroPayrollAuClient;

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    expect(result.totalAccrued).toBe(40);
  });

  it("doesn't fail the whole summary when a pay run's own detail fetch throws -- reports that batch with zero total", async () => {
    const client: XeroPayrollAuClient = {
      get: async (path: string) => {
        if (path === "/PayRuns") return { PayRuns: [{ PayRunID: "run-bad", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-15") }] };
        if (path === "/PayRuns/run-bad") throw new Error("boom");
        throw new Error(`Unexpected path: ${path}`);
      },
    } as unknown as XeroPayrollAuClient;

    const result = (await getSuperContributionSummary(client, { asOfDate: "2026-10-27" })) as Record<string, unknown>;
    const batches = result.batches as Array<{ payRunId: string; totalSuper: number }>;
    expect(batches).toEqual([{ payRunId: "run-bad", periodLabel: null, paymentDate: "2026-10-15", totalSuper: 0, byLiabilityAccount: [] }]);
  });

  it("makes no write calls -- only GET requests", async () => {
    let anyNonGet = false;
    const client = {
      get: async (path: string) => {
        if (path === "/PayRuns") return { PayRuns: [] };
        throw new Error(`Unexpected path: ${path}`);
      },
      post: async () => { anyNonGet = true; return {}; },
    } as unknown as XeroPayrollAuClient;
    await getSuperContributionSummary(client, { asOfDate: "2026-10-27" });
    expect(anyNonGet).toBe(false);
  });
});
