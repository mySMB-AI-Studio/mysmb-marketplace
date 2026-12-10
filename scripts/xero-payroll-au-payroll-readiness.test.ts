import { describe, it, expect } from "vitest";
// Our Xero payroll server's tests for this calculation, moved here with the code
// (myhub-mcp-servers tests/integrations/xero-payroll-au/api/payroll-readiness.test.ts).
// Only the imports changed.
import { xeroCalc } from "../plugins/xero-payroll-au/widget-elements/src/index";
type XeroPayrollAuClient = any;
const { getPayrollReadinessCheck } = xeroCalc.payrollReadiness;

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

const COMPLETE_EMPLOYEE = {
  EmployeeID: "e1",
  FirstName: "Ann",
  LastName: "Lee",
  Status: "ACTIVE",
  DateOfBirth: "/Date(631152000000+0000)/",
  HomeAddress: { AddressLine1: "1 Test St", Region: "NSW" },
  BankAccounts: [{ AccountNumber: "123456" }],
  TaxDeclaration: { TaxFileNumber: "123456782", EmploymentBasis: "FULLTIME", ResidencyStatus: "AUSTRALIANRESIDENT" },
  OrdinaryEarningsRateID: "rate-1",
  PayrollCalendarID: "cal-1",
  LeaveBalances: [{ LeaveTypeID: "lt-annual", LeaveName: "Annual Leave", NumberOfUnits: 40 }],
};

type Result = {
  employeeCount: number; readyCount: number; notReadyCount: number; balanceConflictCount: number;
  employees: Array<{
    employeeId: string; name: string; isTerminated: boolean; ready: boolean; missingFields: string[];
    hasPendingLeave: boolean; hasBalanceConflict: boolean;
    pendingLeave: Array<{ leaveTypeId: string; title: string; requestedUnits: number; currentBalance: number; exceedsBalance: boolean }>;
  }>;
};

describe("getPayrollReadinessCheck", () => {
  it("marks a fully complete employee with no pending leave as ready", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [COMPLETE_EMPLOYEE] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.employeeCount).toBe(1);
    expect(result.readyCount).toBe(1);
    expect(result.employees[0].ready).toBe(true);
    expect(result.employees[0].missingFields).toEqual([]);
  });

  it("flags every missing required field by name", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [{ EmployeeID: "e1", FirstName: "Bare", LastName: "Bones", Status: "ACTIVE" }] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    const emp = result.employees[0];
    expect(emp.ready).toBe(false);
    expect(emp.missingFields).toEqual(
      expect.arrayContaining([
        "Home address", "Date of birth", "Tax declaration", "Bank account",
        "Ordinary earnings rate", "Payroll calendar",
      ]),
    );
  });

  it("flags partial tax declaration gaps individually (TFN, employment basis, residency) without a blanket 'Tax declaration' flag", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [{
        ...COMPLETE_EMPLOYEE,
        TaxDeclaration: { EmploymentBasis: "FULLTIME" }, // missing TFN/exemption and residency
      }] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    const emp = result.employees[0];
    expect(emp.missingFields).toContain("TFN or exemption");
    expect(emp.missingFields).toContain("Residency status");
    expect(emp.missingFields).not.toContain("Tax declaration");
    expect(emp.missingFields).not.toContain("Employment basis");
  });

  it("accepts a TFN exemption type in place of a TFN, and AustralianResidentForTaxPurposes in place of ResidencyStatus", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [{
        ...COMPLETE_EMPLOYEE,
        TaxDeclaration: { TFNExemptionType: "NOTQUOTED", EmploymentBasis: "CASUAL", AustralianResidentForTaxPurposes: false },
      }] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.employees[0].missingFields).toEqual([]);
  });

  it("requires a termination date for a terminated employee, on top of the normal checks", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [{ ...COMPLETE_EMPLOYEE, Status: "TERMINATED" }] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    const emp = result.employees[0];
    expect(emp.isTerminated).toBe(true);
    expect(emp.missingFields).toContain("Termination date");
  });

  it("does not flag a missing termination date when one is present", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [{ ...COMPLETE_EMPLOYEE, TerminationDate: "/Date(1793059200000+0000)/" }] },
      "/LeaveApplications": { LeaveApplications: [] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.employees[0].isTerminated).toBe(true);
    expect(result.employees[0].missingFields).not.toContain("Termination date");
  });

  it("flags still-REQUESTED leave periods as pending, separate from SCHEDULED/PROCESSED/REJECTED ones", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [COMPLETE_EMPLOYEE] },
      "/LeaveApplications": { LeaveApplications: [
        { EmployeeID: "e1", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [
          { NumberOfUnits: 8, LeavePeriodStatus: "REQUESTED" },
          { NumberOfUnits: 8, LeavePeriodStatus: "SCHEDULED" },
          { NumberOfUnits: 8, LeavePeriodStatus: "PROCESSED" },
          { NumberOfUnits: 8, LeavePeriodStatus: "REJECTED" },
        ] },
      ] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    const emp = result.employees[0];
    expect(emp.hasPendingLeave).toBe(true);
    expect(emp.ready).toBe(false);
    expect(emp.pendingLeave).toHaveLength(1);
    expect(emp.pendingLeave[0].requestedUnits).toBe(8); // only the REQUESTED period counted
  });

  it("flags hasBalanceConflict when requested units exceed the current balance, but not when within it", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [COMPLETE_EMPLOYEE] }, // balance: 40
      "/LeaveApplications": { LeaveApplications: [
        { EmployeeID: "e1", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [
          { NumberOfUnits: 50, LeavePeriodStatus: "REQUESTED" },
        ] },
      ] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.balanceConflictCount).toBe(1);
    expect(result.employees[0].pendingLeave[0].exceedsBalance).toBe(true);
    expect(result.employees[0].hasBalanceConflict).toBe(true);
  });

  it("does not flag a balance conflict when requested units are within the current balance", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [COMPLETE_EMPLOYEE] }, // balance: 40
      "/LeaveApplications": { LeaveApplications: [
        { EmployeeID: "e1", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [
          { NumberOfUnits: 16, LeavePeriodStatus: "REQUESTED" },
        ] },
      ] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.balanceConflictCount).toBe(0);
    expect(result.employees[0].pendingLeave[0].exceedsBalance).toBe(false);
    expect(result.employees[0].hasBalanceConflict).toBe(false);
    // still not "ready" though -- unconfirmed leave exists regardless of balance
    expect(result.employees[0].ready).toBe(false);
  });

  it("sorts balance-conflict employees first, then not-ready, then ready, each alphabetically", async () => {
    // Specific /Employees/<id> entries MUST be listed before the general
    // /Employees prefix -- see fakeClient's note above.
    const client = fakeClient({
      "/Employees/e-ready-z": { Employees: [{ ...COMPLETE_EMPLOYEE, EmployeeID: "e-ready-z", FirstName: "Zoe", LastName: "Ready" }] },
      "/Employees/e-ready-a": { Employees: [{ ...COMPLETE_EMPLOYEE, EmployeeID: "e-ready-a", FirstName: "Amy", LastName: "Ready" }] },
      "/Employees/e-missing": { Employees: [{ ...COMPLETE_EMPLOYEE, EmployeeID: "e-missing", FirstName: "Mia", LastName: "Missing", HomeAddress: undefined }] },
      "/Employees/e-conflict": { Employees: [{ ...COMPLETE_EMPLOYEE, EmployeeID: "e-conflict", FirstName: "Cal", LastName: "Conflict" }] },
      "/Employees": { Employees: [
        { EmployeeID: "e-ready-z", FirstName: "Zoe", LastName: "Ready" },
        { EmployeeID: "e-ready-a", FirstName: "Amy", LastName: "Ready" },
        { EmployeeID: "e-missing", FirstName: "Mia", LastName: "Missing" },
        { EmployeeID: "e-conflict", FirstName: "Cal", LastName: "Conflict" },
      ] },
      "/LeaveApplications": { LeaveApplications: [
        { EmployeeID: "e-conflict", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [{ NumberOfUnits: 999, LeavePeriodStatus: "REQUESTED" }] },
      ] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.employees.map((e) => e.employeeId)).toEqual(["e-conflict", "e-missing", "e-ready-a", "e-ready-z"]);
  });

  it("aggregates requested units across multiple leave applications for the same employee and leave type", async () => {
    const client = fakeClient({
      "/Employees": { Employees: [COMPLETE_EMPLOYEE] },
      "/LeaveApplications": { LeaveApplications: [
        { EmployeeID: "e1", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [{ NumberOfUnits: 8, LeavePeriodStatus: "REQUESTED" }] },
        { EmployeeID: "e1", LeaveTypeID: "lt-annual", Title: "Annual Leave", LeavePeriods: [{ NumberOfUnits: 8, LeavePeriodStatus: "REQUESTED" }] },
      ] },
    });
    const result = (await getPayrollReadinessCheck(client)) as Result;
    expect(result.employees[0].pendingLeave).toHaveLength(1);
    expect(result.employees[0].pendingLeave[0].requestedUnits).toBe(16);
  });

  it("makes no write calls -- only GET requests", async () => {
    let anyNonGet = false;
    const client = {
      get: async (path: string) => {
        if (path === "/Employees") return { Employees: [COMPLETE_EMPLOYEE] };
        if (path === "/LeaveApplications") return { LeaveApplications: [] };
        throw new Error(`Unexpected path: ${path}`);
      },
      post: async () => { anyNonGet = true; return {}; },
    } as unknown as XeroPayrollAuClient;
    await getPayrollReadinessCheck(client);
    expect(anyNonGet).toBe(false);
  });
});
