import { describe, it, expect } from "vitest";
// Our Xero payroll server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-payroll-au/api/timesheet-approval-check.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-payroll-au/widget-elements/src/index";
type XeroPayrollAuClient = any;
const { getTimesheetApprovalCheck } = xeroCalc.timesheetApprovalCheck;

const CALENDAR_ID = "cal-1";

function xeroDate(iso: string): string {
  return `/Date(${new Date(iso).getTime()}+0000)/`;
}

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

type Employee = {
  employeeId: string;
  name: string;
  timesheetHours: number;
  payrollHours: number;
  variance: number;
  category: string;
  notApproved: boolean;
  hasVariance: boolean;
};

type Result = {
  hasPayRun: boolean;
  allApproved: boolean;
  allMatched: boolean;
  approvedCount: number;
  payrollCount: number;
  payRun: { status: string; employeeCount: number; periodText: string };
  employees: Employee[];
};

describe("getTimesheetApprovalCheck", () => {
  it("returns hasPayRun: false when the org has no pay runs", async () => {
    const client = fakeClient({ "/PayRuns": { PayRuns: [] } });
    const result = await getTimesheetApprovalCheck(client);
    expect(result).toEqual({ hasPayRun: false });
  });

  it("fortnight ending 14 Sep (Draft): Sally shows BOTH not_approved AND a variance at once; James/Oliver match; counts mismatch 2/3 since Sally's timesheet is Draft", async () => {
    const payRunSummary = {
      PayRunID: "run-fortnight",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-01"),
      PayRunPeriodEndDate: xeroDate("2026-09-14"),
      PaymentDate: xeroDate("2026-09-18"),
      PayrollCalendarID: CALENDAR_ID,
    };
    const client = fakeClient({
      "/PayRuns/run-fortnight": {
        PayRuns: [{
          ...payRunSummary,
          Payslips: [
            { EmployeeID: "sally", PayslipID: "slip-sally", FirstName: "Sally", LastName: "Martin" },
            { EmployeeID: "james", PayslipID: "slip-james", FirstName: "James", LastName: "Lebron" },
            { EmployeeID: "oliver", PayslipID: "slip-oliver", FirstName: "Oliver", LastName: "Gray" },
          ],
        }],
      },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": {
        Employees: [
          { EmployeeID: "sally", FirstName: "Sally", LastName: "Martin" },
          { EmployeeID: "james", FirstName: "James", LastName: "Lebron" },
          { EmployeeID: "oliver", FirstName: "Oliver", LastName: "Gray" },
        ],
      },
      "/Timesheets": {
        Timesheets: [
          { EmployeeID: "sally", Status: "DRAFT", Hours: 38 },
          { EmployeeID: "james", Status: "APPROVED", Hours: 76 },
          { EmployeeID: "oliver", Status: "APPROVED", Hours: 68.4 },
        ],
      },
      "/Payslip/slip-sally": { Payslip: { EarningsLines: [{ NumberOfUnits: 76 }] } },
      "/Payslip/slip-james": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ NumberOfUnits: 76 }] } },
      "/Payslip/slip-oliver": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ NumberOfUnits: 68.4 }] } },
    });

    const result = (await getTimesheetApprovalCheck(client)) as Result;

    expect(result.payRun.periodText).toBe("1-14 Sep");
    expect(result.allApproved).toBe(false);
    expect(result.allMatched).toBe(false); // 2 approved / 3 in payroll
    expect(result.approvedCount).toBe(2);
    expect(result.payrollCount).toBe(3);

    const byId = Object.fromEntries(result.employees.map((e) => [e.employeeId, e]));
    expect(byId.sally).toMatchObject({
      timesheetHours: 38, payrollHours: 76, variance: 38,
      category: "both", notApproved: true, hasVariance: true,
    });
    expect(byId.james).toMatchObject({
      timesheetHours: 76, payrollHours: 76, variance: 0,
      category: "both", notApproved: false, hasVariance: false,
    });
    expect(byId.oliver).toMatchObject({
      timesheetHours: 68.4, payrollHours: 68.4, variance: 0,
      category: "both", notApproved: false, hasVariance: false,
    });
  });

  it("week ending 21 Sep (Draft): Odette matches (approved), Tracy is paid_without_timesheet; all approved (Tracy has no non-approved timesheet, just none at all); counts mismatch 1/2", async () => {
    const payRunSummary = {
      PayRunID: "run-week",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-15"),
      PayRunPeriodEndDate: xeroDate("2026-09-21"),
      PaymentDate: xeroDate("2026-09-25"),
      PayrollCalendarID: "cal-weekly",
    };
    const client = fakeClient({
      "/PayRuns/run-week": {
        PayRuns: [{
          ...payRunSummary,
          Payslips: [
            { EmployeeID: "odette", PayslipID: "slip-odette", FirstName: "Odette", LastName: "Garrison" },
            { EmployeeID: "tracy", PayslipID: "slip-tracy", FirstName: "Tracy", LastName: "Green" },
          ],
        }],
      },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": {
        Employees: [
          { EmployeeID: "odette", FirstName: "Odette", LastName: "Garrison" },
          { EmployeeID: "tracy", FirstName: "Tracy", LastName: "Green" },
        ],
      },
      "/Timesheets": { Timesheets: [{ EmployeeID: "odette", Status: "APPROVED", Hours: 38 }] },
      "/Payslip/slip-odette": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ NumberOfUnits: 38 }] } },
      "/Payslip/slip-tracy": { Payslip: { EarningsLines: [{ NumberOfUnits: 30 }] } },
    });

    const result = (await getTimesheetApprovalCheck(client)) as Result;

    expect(result.allApproved).toBe(true);
    expect(result.allMatched).toBe(false); // 1 approved / 2 in payroll
    expect(result.approvedCount).toBe(1);
    expect(result.payrollCount).toBe(2);

    const byId = Object.fromEntries(result.employees.map((e) => [e.employeeId, e]));
    expect(byId.odette).toMatchObject({ timesheetHours: 38, payrollHours: 38, category: "both", notApproved: false, hasVariance: false });
    expect(byId.tracy).toMatchObject({ timesheetHours: 0, payrollHours: 30, category: "paid_without_timesheet", notApproved: false, hasVariance: false });
  });

  it("excludes an off-calendar employee's timesheet entirely", async () => {
    const payRunSummary = {
      PayRunID: "run-cal",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-01"),
      PayRunPeriodEndDate: xeroDate("2026-09-14"),
      PayrollCalendarID: CALENDAR_ID,
    };
    const client = fakeClient({
      "/PayRuns/run-cal": { PayRuns: [{ ...payRunSummary, Payslips: [{ EmployeeID: "e1", PayslipID: "s1", FirstName: "A", LastName: "B" }] }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "A", LastName: "B" }] },
      "/Timesheets": {
        Timesheets: [
          { EmployeeID: "e1", Status: "APPROVED", Hours: 40 },
          { EmployeeID: "off-calendar", Status: "APPROVED", Hours: 99 },
        ],
      },
      "/Payslip/s1": { Payslip: { EarningsLines: [{ NumberOfUnits: 40 }] } },
    });
    const result = (await getTimesheetApprovalCheck(client)) as Result;
    expect(result.employees).toHaveLength(1);
    expect(result.employees[0].employeeId).toBe("e1");
  });

  it("a salaried employee (FixedAmount only, no timesheet) is no_timesheet, not paid_without_timesheet, and doesn't affect counts", async () => {
    const payRunSummary = {
      PayRunID: "run-salaried",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-01"),
      PayRunPeriodEndDate: xeroDate("2026-09-14"),
      PayrollCalendarID: CALENDAR_ID,
    };
    const client = fakeClient({
      "/PayRuns/run-salaried": { PayRuns: [{ ...payRunSummary, Payslips: [{ EmployeeID: "sal", PayslipID: "s1", FirstName: "Sal", LastName: "Aried" }] }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": { Employees: [{ EmployeeID: "sal", FirstName: "Sal", LastName: "Aried" }] },
      "/Timesheets": { Timesheets: [] },
      "/Payslip/s1": { Payslip: { EarningsLines: [{ FixedAmount: 2000 }] } },
    });
    const result = (await getTimesheetApprovalCheck(client)) as Result;
    expect(result.employees[0]).toMatchObject({ category: "no_timesheet", timesheetHours: 0, payrollHours: 0 });
    expect(result.approvedCount).toBe(0);
    expect(result.payrollCount).toBe(1);
    expect(result.allMatched).toBe(false); // 0 approved / 1 in payroll -- salaried employee still counts as "in payroll"
  });
});
