import { describe, it, expect } from "vitest";
// Our Xero payroll server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-payroll-au/api/leave-provision.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-accounting/widget-elements/src/index";
type XeroPayrollAuClient = any;
const { getLeaveProvisionSummary } = xeroCalc.leaveProvision;

function xeroDate(iso: string): string {
  return `/Date(${new Date(iso).getTime()}+0000)/`;
}

// NOTE: more specific path prefixes (e.g. "/Employees/e1") must be listed
// BEFORE their shorter general prefix (e.g. "/Employees") in `responses`,
// since fakeClient matches the first prefix where `path.startsWith(prefix)`
// -- the general prefix would otherwise swallow the specific one too.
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

type LeaveTypeRow = { leaveName: string; units: number; value: number };
type EmployeeRow = {
  employeeId: string; name: string; rateAvailable: boolean; hourlyRate: number | null;
  totalUnits: number; totalValue: number; leaveTypes: LeaveTypeRow[];
};
type Result = {
  hasRateReference: boolean; payRunPeriodLabel: string | null; employeeCount: number;
  employeesWithoutRate: number; totalValue: number;
  byLeaveType: Array<{ leaveName: string; totalUnits: number; totalValue: number }>;
  employees: EmployeeRow[];
};

describe("getLeaveProvisionSummary", () => {
  it("reports every active employee's leave balances, rate-unavailable when no posted pay run exists", async () => {
    const client = fakeClient({
      "/Employees/e1": { Employees: [{ EmployeeID: "e1", LeaveBalances: [
        { LeaveName: "Annual Leave", LeaveTypeID: "lt-annual", NumberOfUnits: 40, TypeOfUnits: "Hours" },
      ] }] },
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "Ann", LastName: "Lee", Status: "ACTIVE" }] },
      "/PayRuns": { PayRuns: [] },
    });

    const result = (await getLeaveProvisionSummary(client)) as Result;

    expect(result.hasRateReference).toBe(false);
    expect(result.employeeCount).toBe(1);
    expect(result.employeesWithoutRate).toBe(1);
    expect(result.totalValue).toBe(0);
    expect(result.employees[0].rateAvailable).toBe(false);
    expect(result.employees[0].hourlyRate).toBeNull();
    expect(result.employees[0].leaveTypes[0].units).toBe(40);
    expect(result.employees[0].leaveTypes[0].value).toBe(0);
  });

  it("derives each employee's rate from their payslip (RatePerUnit preferred, Amount/NumberOfUnits fallback), aggregates by leave type, and flags all leave types (RDO included, no special treatment)", async () => {
    const payRunSummary = { PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-18") };
    const client = fakeClient({
      "/Employees/e1": { Employees: [{ EmployeeID: "e1", LeaveBalances: [
        { LeaveName: "Annual Leave", LeaveTypeID: "lt-annual", NumberOfUnits: 40, TypeOfUnits: "Hours" },
        { LeaveName: "RDO", LeaveTypeID: "lt-rdo", NumberOfUnits: 8, TypeOfUnits: "Hours" },
      ] }] },
      "/Employees/e2": { Employees: [{ EmployeeID: "e2", LeaveBalances: [
        { LeaveName: "Annual Leave", LeaveTypeID: "lt-annual", NumberOfUnits: 20, TypeOfUnits: "Hours" },
      ] }] },
      "/Employees": { Employees: [
        { EmployeeID: "e1", FirstName: "Ann", LastName: "Lee", Status: "ACTIVE" },
        { EmployeeID: "e2", FirstName: "Bob", LastName: "Smith", Status: "ACTIVE" },
      ] },
      "/PayRuns/run-1": { PayRuns: [{
        ...payRunSummary,
        PayRunPeriodStartDate: xeroDate("2026-10-05"),
        PayRunPeriodEndDate: xeroDate("2026-10-18"),
        Payslips: [
          { EmployeeID: "e1", PayslipID: "slip-e1" },
          { EmployeeID: "e2", PayslipID: "slip-e2" },
        ],
      }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Payslip/slip-e1": { Payslip: { EarningsLines: [{ EarningsRateID: "ord", RatePerUnit: 30, NumberOfUnits: 76 }] } },
      "/Payslip/slip-e2": { Payslip: { EarningsLines: [{ EarningsRateID: "ord", Amount: 950, NumberOfUnits: 38 }] } }, // 25/hr via fallback
    });

    const result = (await getLeaveProvisionSummary(client)) as Result;

    expect(result.hasRateReference).toBe(true);
    expect(result.payRunPeriodLabel).toBe("5-18 Oct");
    expect(result.employeesWithoutRate).toBe(0);

    const ann = result.employees.find((e) => e.employeeId === "e1")!;
    expect(ann.hourlyRate).toBe(30);
    expect(ann.totalUnits).toBe(48); // 40 annual + 8 RDO
    expect(ann.totalValue).toBe(1440); // 48 * 30
    expect(ann.leaveTypes.find((l) => l.leaveName === "RDO")?.value).toBe(240); // 8 * 30, same mechanism as any other leave type

    const bob = result.employees.find((e) => e.employeeId === "e2")!;
    expect(bob.hourlyRate).toBe(25); // 950 / 38 fallback
    expect(bob.totalValue).toBe(500); // 20 * 25

    expect(result.totalValue).toBe(1940); // 1440 + 500
    const annualType = result.byLeaveType.find((t) => t.leaveName === "Annual Leave")!;
    expect(annualType.totalUnits).toBe(60); // 40 + 20
    expect(annualType.totalValue).toBe(1940 - 240); // everything except the RDO total
  });

  it("flags rateAvailable: false for an active employee missing from the reference pay run, without dropping their leave balance", async () => {
    const payRunSummary = { PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-18") };
    const client = fakeClient({
      "/Employees/off-calendar": { Employees: [{ EmployeeID: "off-calendar", LeaveBalances: [{ LeaveName: "Annual Leave", NumberOfUnits: 15 }] }] },
      "/Employees/e1": { Employees: [{ EmployeeID: "e1", LeaveBalances: [{ LeaveName: "Annual Leave", NumberOfUnits: 10 }] }] },
      "/Employees": { Employees: [
        { EmployeeID: "e1", FirstName: "Ann", LastName: "Lee", Status: "ACTIVE" },
        { EmployeeID: "off-calendar", FirstName: "Off", LastName: "Calendar", Status: "ACTIVE" },
      ] },
      "/PayRuns/run-1": { PayRuns: [{ ...payRunSummary, Payslips: [{ EmployeeID: "e1", PayslipID: "slip-e1" }] }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Payslip/slip-e1": { Payslip: { EarningsLines: [{ RatePerUnit: 40 }] } },
    });

    const result = (await getLeaveProvisionSummary(client)) as Result;

    expect(result.employeesWithoutRate).toBe(1);
    const offCalendar = result.employees.find((e) => e.employeeId === "off-calendar")!;
    expect(offCalendar.rateAvailable).toBe(false);
    expect(offCalendar.totalUnits).toBe(15); // units still reported
    expect(offCalendar.totalValue).toBe(0); // but no fabricated dollar value
  });

  it("treats a FixedAmount-only payslip line (fully salaried, no unit rate) as rate-unavailable rather than guessing", async () => {
    const payRunSummary = { PayRunID: "run-1", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-18") };
    const client = fakeClient({
      "/Employees/e1": { Employees: [{ EmployeeID: "e1", LeaveBalances: [{ LeaveName: "Annual Leave", NumberOfUnits: 10 }] }] },
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "Sal", LastName: "Aried", Status: "ACTIVE" }] },
      "/PayRuns/run-1": { PayRuns: [{ ...payRunSummary, Payslips: [{ EmployeeID: "e1", PayslipID: "slip-e1" }] }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Payslip/slip-e1": { Payslip: { EarningsLines: [{ FixedAmount: 2000 }] } },
    });

    const result = (await getLeaveProvisionSummary(client)) as Result;
    expect(result.employees[0].rateAvailable).toBe(false);
  });

  it("ignores a non-POSTED pay run even if it's the most recent one", async () => {
    const draftRun = { PayRunID: "run-draft", PayRunStatus: "DRAFT", PaymentDate: xeroDate("2026-10-25") };
    const postedRun = { PayRunID: "run-posted", PayRunStatus: "POSTED", PaymentDate: xeroDate("2026-10-11") };
    const client = fakeClient({
      "/Employees/e1": { Employees: [{ EmployeeID: "e1", LeaveBalances: [{ LeaveName: "Annual Leave", NumberOfUnits: 10 }] }] },
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "Ann", LastName: "Lee", Status: "ACTIVE" }] },
      "/PayRuns/run-posted": { PayRuns: [{ ...postedRun, Payslips: [{ EmployeeID: "e1", PayslipID: "slip-e1" }] }] },
      "/PayRuns": { PayRuns: [draftRun, postedRun] },
      "/Payslip/slip-e1": { Payslip: { EarningsLines: [{ RatePerUnit: 22 }] } },
    });

    const result = (await getLeaveProvisionSummary(client)) as Result;
    expect(result.hasRateReference).toBe(true);
    expect(result.employees[0].hourlyRate).toBe(22);
  });
});
