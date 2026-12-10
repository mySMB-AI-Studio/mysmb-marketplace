import { describe, it, expect } from "vitest";
// Our Xero payroll server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-payroll-au/api/hours-reconciliation.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-payroll-au/widget-elements/src/index";
type XeroPayrollAuClient = any;
const { getHoursReconciliation } = xeroCalc.hoursReconciliation;

const CALENDAR_ID = "cal-1";
const ORDINARY_RATE = "rate-ordinary";
const OVERTIME_RATE = "rate-overtime";
const UNMAPPED_RATE = "rate-unmapped";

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

type Segment = { earningsRateId: string; name: string; timesheetHours: number; payrollHours: number; variance: number; hasVariance: boolean };
type Employee = {
  employeeId: string; name: string; category: string; notApproved: boolean; hasVariance: boolean; hasUnmappedRate: boolean;
  timesheetHours: number; payrollHours: number; variance: number; segments: Segment[];
};
type Result = {
  hasPayRun: boolean; allApproved: boolean; approvedCount: number; draftCount: number; missingTimesheetCount: number; payrollCount: number;
  anyUnmappedRate: boolean; payRun: { periodText: string; status: string; employeeCount: number }; employees: Employee[];
};

const PAY_ITEMS = {
  PayItems: {
    EarningsRates: [
      { EarningsRateID: ORDINARY_RATE, Name: "Ordinary Hours" },
      { EarningsRateID: OVERTIME_RATE, Name: "Overtime 1.5x" },
    ],
  },
};

describe("getHoursReconciliation", () => {
  it("returns hasPayRun: false when the org has no pay runs", async () => {
    const client = fakeClient({ "/PayRuns": { PayRuns: [] } });
    const result = await getHoursReconciliation(client);
    expect(result).toEqual({ hasPayRun: false });
  });

  it("breaks hours out by earnings rate and covers every category: clean match, segment variance, not_approved+variance together, missing_from_payroll, paid_without_timesheet, no_timesheet, and an unmapped rate", async () => {
    const payRunSummary = {
      PayRunID: "run-1",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-01"),
      PayRunPeriodEndDate: xeroDate("2026-09-14"),
      PaymentDate: xeroDate("2026-09-18"),
      PayrollCalendarID: CALENDAR_ID,
    };
    const client = fakeClient({
      "/PayRuns/run-1": {
        PayRuns: [{
          ...payRunSummary,
          Payslips: [
            { EmployeeID: "clean", PayslipID: "slip-clean", FirstName: "Clean", LastName: "Match" },
            { EmployeeID: "segvar", PayslipID: "slip-segvar", FirstName: "Seg", LastName: "Variance" },
            { EmployeeID: "sally", PayslipID: "slip-sally", FirstName: "Sally", LastName: "Martin" },
            { EmployeeID: "paidnoTs", PayslipID: "slip-paidnots", FirstName: "Paid", LastName: "NoTimesheet" },
            { EmployeeID: "salaried", PayslipID: "slip-salaried", FirstName: "Sal", LastName: "Aried" },
            { EmployeeID: "hourlyNoTs", PayslipID: "slip-hourlynots", FirstName: "Hourly", LastName: "NoTimesheet" },
          ],
        }],
      },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": {
        Employees: [
          { EmployeeID: "clean", FirstName: "Clean", LastName: "Match" },
          { EmployeeID: "segvar", FirstName: "Seg", LastName: "Variance" },
          { EmployeeID: "sally", FirstName: "Sally", LastName: "Martin" },
          { EmployeeID: "paidnoTs", FirstName: "Paid", LastName: "NoTimesheet" },
          { EmployeeID: "salaried", FirstName: "Sal", LastName: "Aried" },
          { EmployeeID: "hourlyNoTs", FirstName: "Hourly", LastName: "NoTimesheet" },
          { EmployeeID: "missingPayroll", FirstName: "Missing", LastName: "Payroll" },
        ],
      },
      "/PayItems": PAY_ITEMS,
      "/Timesheets": {
        Timesheets: [
          { EmployeeID: "clean", Status: "APPROVED", TimesheetLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: [8, 8, 8, 8, 8, 0, 0] }] },
          { EmployeeID: "segvar", Status: "APPROVED", TimesheetLines: [
            { EarningsRateID: ORDINARY_RATE, NumberOfUnits: [8, 8, 8, 8, 8, 0, 0] },
            { EarningsRateID: OVERTIME_RATE, NumberOfUnits: [0, 0, 0, 0, 2, 0, 0] },
          ] },
          { EmployeeID: "sally", Status: "DRAFT", TimesheetLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: [7.6, 7.6, 7.6, 7.6, 7.6, 0, 0] }] },
          { EmployeeID: "missingPayroll", Status: "APPROVED", TimesheetLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: [8, 8, 8, 8, 8, 0, 0] }] },
        ],
      },
      "/Payslip/slip-clean": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: 40 }] } },
      "/Payslip/slip-segvar": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [
        { EarningsRateID: ORDINARY_RATE, NumberOfUnits: 40 },
        { EarningsRateID: OVERTIME_RATE, NumberOfUnits: 3 }, // timesheet had 2 -> 1h variance on this segment
      ] } },
      "/Payslip/slip-sally": { Payslip: { EarningsLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: 76 }] } }, // timesheet 38 -> not_approved + 38h variance
      "/Payslip/slip-paidnots": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ EarningsRateID: UNMAPPED_RATE, NumberOfUnits: 20 }] } }, // no timesheet at all, unmapped rate
      "/Payslip/slip-salaried": { Payslip: { EarningsLines: [{ FixedAmount: 2000 }] } }, // no RatePerUnit -- salaried
      "/Payslip/slip-hourlynots": { Payslip: { EarningsLines: [{ EarningsRateID: ORDINARY_RATE, RatePerUnit: 30, NumberOfUnits: 0 }] } }, // hourly (real RatePerUnit), 0h this period, nobody submitted a timesheet -- matches the real live case
    });

    const result = (await getHoursReconciliation(client)) as Result;

    expect(result.hasPayRun).toBe(true);
    expect(result.payRun.periodText).toBe("1-14 Sep");
    expect(result.payRun.employeeCount).toBe(6);
    expect(result.allApproved).toBe(false); // sally
    expect(result.anyUnmappedRate).toBe(true); // paidnoTs's rate
    // Of the 5 employees actually in this pay run who were expected to have
    // a timesheet (salaried excluded, missing-from-payroll excluded):
    // approved: clean, segvar. draft: sally. missing: paidnoTs, hourlyNoTs.
    expect(result.approvedCount).toBe(2);
    expect(result.draftCount).toBe(1);
    expect(result.missingTimesheetCount).toBe(2);
    expect(result.payrollCount).toBe(5);

    const byId = Object.fromEntries(result.employees.map((e) => [e.employeeId, e]));

    // Clean match: both segments present, equal, no exceptions.
    expect(byId.clean).toMatchObject({ category: "both", notApproved: false, hasVariance: false, hasUnmappedRate: false, timesheetHours: 40, payrollHours: 40, variance: 0 });

    // Segment-level variance even though the TOTAL still differs correctly too.
    expect(byId.segvar).toMatchObject({ category: "both", notApproved: false, hasVariance: true, timesheetHours: 42, payrollHours: 43, variance: 1 });
    const segvarOvertime = byId.segvar.segments.find((s) => s.earningsRateId === OVERTIME_RATE);
    expect(segvarOvertime).toMatchObject({ name: "Overtime 1.5x", timesheetHours: 2, payrollHours: 3, variance: 1, hasVariance: true });
    const segvarOrdinary = byId.segvar.segments.find((s) => s.earningsRateId === ORDINARY_RATE);
    expect(segvarOrdinary).toMatchObject({ timesheetHours: 40, payrollHours: 40, hasVariance: false });

    // Sally: BOTH exceptions true at once, exactly like the real case.
    expect(byId.sally).toMatchObject({ category: "both", notApproved: true, hasVariance: true, timesheetHours: 38, payrollHours: 76, variance: 38 });

    // No timesheet at all, but real hours paid -- and that rate isn't in PayItems.
    expect(byId.paidnoTs).toMatchObject({ category: "paid_without_timesheet", hasUnmappedRate: true, timesheetHours: 0, payrollHours: 20 });
    const unmappedSeg = byId.paidnoTs.segments.find((s) => s.earningsRateId === UNMAPPED_RATE);
    expect(unmappedSeg?.name).toBe("Unmapped rate");

    // Salaried: payslip row exists but zero unit-based hours -- N/A, not an exception.
    expect(byId.salaried).toMatchObject({ category: "no_timesheet", timesheetHours: 0, payrollHours: 0 });

    // Hourly (a real rate-based EarningsLine), zero payroll hours this
    // period, no timesheet -- a real gap, NOT the same "N/A" bucket as a
    // genuinely salaried employee. This is the exact bug caught live.
    expect(byId.hourlyNoTs).toMatchObject({ category: "missing_timesheet", timesheetHours: 0, payrollHours: 0 });

    // Has an approved timesheet but never made it into this pay run's payslips.
    expect(byId.missingPayroll).toMatchObject({ category: "missing_from_payroll", timesheetHours: 40, payrollHours: 0 });
  });

  it("excludes an off-calendar employee's timesheet entirely", async () => {
    const payRunSummary = {
      PayRunID: "run-2",
      PayRunStatus: "DRAFT",
      PayRunPeriodStartDate: xeroDate("2026-09-01"),
      PayRunPeriodEndDate: xeroDate("2026-09-14"),
      PayrollCalendarID: CALENDAR_ID,
    };
    const client = fakeClient({
      "/PayRuns/run-2": { PayRuns: [{ ...payRunSummary, Payslips: [{ EmployeeID: "e1", PayslipID: "s1", FirstName: "A", LastName: "B" }] }] },
      "/PayRuns": { PayRuns: [payRunSummary] },
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "A", LastName: "B" }] },
      "/PayItems": PAY_ITEMS,
      "/Timesheets": {
        Timesheets: [
          { EmployeeID: "e1", Status: "APPROVED", TimesheetLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: [8, 8, 8, 8, 8, 0, 0] }] },
          { EmployeeID: "off-calendar", Status: "APPROVED", TimesheetLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: [99] }] },
        ],
      },
      "/Payslip/s1": { Payslip: { EarningsLines: [], TimesheetEarningsLines: [{ EarningsRateID: ORDINARY_RATE, NumberOfUnits: 40 }] } },
    });
    const result = (await getHoursReconciliation(client)) as Result;
    expect(result.employees).toHaveLength(1);
    expect(result.employees[0].employeeId).toBe("e1");
  });
});
