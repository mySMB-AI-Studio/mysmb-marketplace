// The Xero Payroll package's own calculations (moved from our Xero payroll
// server) run through its xero_calc_load action on plain Xero API reads.
// Synthetic data only.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import elements from "../plugins/xero-payroll-au/widget-elements/src/index";
import accounting from "../plugins/xero-accounting/widget-elements/src/index";

const action = elements.actions!.xero_calc_load;
const HOST_ERROR = "/_errors/xero-payroll-au-api.get_payroll_settings";
const xeroDate = (ms: number) => `/Date(${ms}+0000)/`;

const makeStore = () => {
  const state = new Map<string, unknown>();
  return { get: (p: string) => state.get(p), set: (p: string, v: unknown) => void state.set(p, v) };
};
const session = (reply: (mcp: string, tool: string, params: Record<string, unknown>) => unknown) => {
  const calls: Array<{ mcp: string; tool: string; params: Record<string, unknown> }> = [];
  return {
    calls,
    tools: {
      signal: new AbortController().signal,
      call: async (mcp: string, tool: string, params: Record<string, unknown> = {}) => {
        calls.push({ mcp, tool, params });
        try {
          return { ok: true as const, data: reply(mcp, tool, params), provenance: { source: "personal" as const, accountId: "a" } };
        } catch (err) {
          return { ok: false as const, code: "tool-error", error: (err as Error).message };
        }
      },
    },
  };
};

const CALCS = ["hours_reconciliation", "payroll_processing", "payroll_readiness", "super_reconciliation", "timesheet_approval_check", "account_movement"];

/** A small organisation: one posted pay run this week with one payslip. */
const org = (_mcp: string, tool: string, params: Record<string, unknown>) => {
  const now = Date.now();
  const run = {
    PayRunID: "run-1",
    PayrollCalendarID: "cal-1",
    PayRunStatus: "POSTED",
    PaymentDate: xeroDate(now - 86_400_000),
    PayRunPeriodStartDate: xeroDate(now - 14 * 86_400_000),
    PayRunPeriodEndDate: xeroDate(now - 86_400_000),
  };
  switch (tool) {
    case "list_pay_runs":
      return { PayRuns: [run] };
    case "get_pay_run":
      return { PayRuns: [{ ...run, PayRunID: params.payRunId, Payslips: [{ EmployeeID: "emp-1", PayslipID: "slip-1" }] }] };
    case "get_payslip":
      return { Payslip: { PayslipID: params.payslipId, SuperannuationLines: [{ Amount: 120, LiabilityAccountCode: "826" }] } };
    case "list_employees":
      return { Employees: [{ EmployeeID: "emp-1", FirstName: "Sam", LastName: "Lee", Status: "ACTIVE", PayrollCalendarID: "cal-1" }] };
    case "get_employee":
      return { Employees: [{ EmployeeID: params.employeeId, FirstName: "Sam", LastName: "Lee", Status: "ACTIVE" }] };
    case "get_trial_balance":
      return { Reports: [{ Rows: [] }] };
    default:
      return {};
  }
};

describe("Xero Payroll xero_calc_load", () => {
  it("runs every moved calculation on an organisation with nothing in it", async () => {
    for (const calc of CALCS) {
      const store = makeStore();
      const s = session(() => ({}));
      await action.handler({ calc, args: calc === "account_movement" ? { accountCode: "826" } : {}, fetchedAt: 1 }, { store, tools: s.tools });
      expect(store.get(`/calc/${calc}_status`), calc).toEqual({ ready: true, error: "", loading: false });
      expect(store.get(`/calc/${calc}`), calc).toBeTruthy();
    }
  });

  it("reads payroll through Xero Payroll AU API and the ledger through Xero API", async () => {
    const store = makeStore();
    const s = session(org);
    await action.handler({ calc: "super_reconciliation", fetchedAt: 1 }, { store, tools: s.tools });
    expect(new Set(s.calls.map((c) => c.mcp))).toEqual(new Set(["xero-payroll-au-api"]));
    expect(s.calls.find((c) => c.tool === "get_pay_run")!.params).toEqual({ payRunId: "run-1" });
    expect(s.calls.find((c) => c.tool === "get_payslip")!.params).toEqual({ payslipId: "slip-1" });
    expect(store.get("/calc/super_reconciliation")).toMatchObject({ totalAccrued: 120, primaryLiabilityAccountCode: "826" });

    const ledger = session(org);
    await action.handler({ calc: "account_movement", args: { accountCode: "826" }, hostError: false }, { store, tools: ledger.tools });
    expect(ledger.calls.map((c) => `${c.mcp}.${c.tool}`)).toEqual(["xero-api.get_trial_balance", "xero-api.get_trial_balance"]);
    expect(store.get("/calc/account_movement")).toMatchObject({ accountCode: "826", accountFound: false });
  });

  it("sends a failure to the host's error panel for the tile's first read", async () => {
    const store = makeStore();
    const s = session(() => {
      throw new Error("Xero said no");
    });
    await action.handler({ calc: "payroll_readiness", fetchedAt: 1 }, { store, tools: s.tools });
    expect(store.get("/calc/payroll_readiness_status")).toEqual({ ready: true, error: "Xero said no", loading: false });
    expect(store.get(HOST_ERROR)).toBe("Xero said no");
  });

  it("does nothing without the host's stamp, and fails closed on a host without isolated tool calls", async () => {
    const store = makeStore();
    await action.handler({ calc: "payroll_readiness", fetchedAt: 0 }, { store, tools: session(org).tools });
    expect(store.get("/calc/payroll_readiness_status")).toBeUndefined();
    await action.handler({ calc: "payroll_readiness", fetchedAt: 1 }, { store });
    expect(store.get(HOST_ERROR)).toBe("This tile needs a newer version of Workspace.");
  });
});

// Each tile names, in its spec, every operation its calculation reads: the
// host lets a package action call only operations the spec names.
describe("payroll tiles declare the reads their calculations make", () => {
  const connectors = JSON.parse(readFileSync(join(process.cwd(), "plugins/xero-official/.api.json"), "utf8")).apiConnectors;
  const tiles = [
    ...readdirSync(join(process.cwd(), "plugins/xero-payroll-au/widgets")).map((f) => ["xero-payroll-au", f] as const),
    ["xero-accounting", "xero-provision-journal-drafts.json"] as const,
  ];
  const loads = (node: unknown, out: Array<{ calc: string; reads: string[] }> = []) => {
    if (Array.isArray(node)) node.forEach((n) => loads(n, out));
    else if (node && typeof node === "object") {
      const o = node as Record<string, unknown>;
      const p = o.params as { calc?: string; reads?: Array<{ action: string }> } | undefined;
      if (typeof o.action === "string" && o.action.endsWith("_xero_calc_load") && p?.calc) out.push({ calc: p.calc, reads: (p.reads ?? []).map((r) => r.action) });
      Object.values(o).forEach((v) => loads(v, out));
    }
    return out;
  };
  const modules: Record<string, typeof elements> = { "xero-payroll-au": elements, "xero-accounting": accounting };

  for (const [pkg, file] of tiles) {
    it(`${pkg}/${file}`, async () => {
      const tile = JSON.parse(readFileSync(join(process.cwd(), "plugins", pkg, "widgets", file), "utf8"));
      expect(JSON.stringify(tile)).not.toMatch(/"xero-payroll-au"|xero-payroll-au\.|\/xero-payroll-au\/|"xero-accounting"|xero-accounting\.|\/xero-accounting\//);
      const run = modules[pkg].actions!.xero_calc_load;
      for (const { calc, reads } of loads(tile.spec)) {
        for (const read of reads) {
          const [connector, operation] = read.split(".");
          expect(connectors[connector]?.operations?.[operation]?.effect, read).toBe("read");
          expect(tile.connectorsUsed, read).toContain(connector);
        }
        const s = session(org);
        await run.handler({ calc, args: { accountCode: "826" } }, { store: makeStore(), tools: s.tools });
        const made = [...new Set(s.calls.map((c) => `${c.mcp}.${c.tool}`))];
        expect(reads, `${calc} reads`).toEqual(expect.arrayContaining(made));
      }
    });
  }
});
