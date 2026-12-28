import type { ComputedFunction, PluginElementsModule } from './types';

// Department is a portal-defined, open-ended label with no inherent
// good/bad meaning — a categorical (non-status) case per
// TILE-DISPLAY-STANDARDS.md §7, which calls for the `chart-1`..`chart-5`
// palette rather than a status tone. Deputy's own OperationalUnit record
// carries a `Colour` hex field, but the platform's tone system doesn't
// accept raw hex (§7's "Decorative color" section forbids it explicitly,
// to keep color decisions funneled through the shared token table) — so
// departments are assigned the standard categorical palette instead,
// ranked by Deputy's own `RosterSortOrder` (its own display order) rather
// than re-deriving an order with no real meaning here.
const CHART_TONES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];

/**
 * Flattens a `list_departments` response into rows for the Departments
 * tile, ordered by Deputy's own `RosterSortOrder` and assigned a
 * `chart-1..5` tone in that order (cycling past 5 departments rather than
 * crashing or falling back to a status tone).
 *
 * Args: { departments: array }
 * Returns: array of { id, name, company, tone, active }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_department_rows",
 *     "args": { "departments": { "$state": "/deputy-token/list_departments" } }
 *   }
 */
const department_rows: ComputedFunction = (args) => {
  const departments = Array.isArray(args.departments) ? (args.departments as Record<string, unknown>[]) : [];

  return [...departments]
    .sort((a, b) => (Number(a.RosterSortOrder) || 0) - (Number(b.RosterSortOrder) || 0))
    .map((dept, i) => ({
      id: dept.Id,
      name: dept.OperationalUnitName ?? 'Unnamed department',
      company: (dept.CompanyName as string | null) ?? '—',
      tone: CHART_TONES[i % CHART_TONES.length],
      active: dept.Active !== false,
    }));
};

/**
 * Flattens a `list_timesheets` response into rows for the Timesheets tile.
 * Deputy nests the employee name and department name under `_DPMetaData`
 * (`EmployeeInfo.DisplayName`, `OperationalUnitInfo.OperationalUnitName`)
 * rather than as flat fields, and the Table component only reads a single
 * flat field per cell — so this flattens both up front, falling back to an
 * honest placeholder rather than a blank cell if either is missing on a
 * given record.
 *
 * Args: { timesheets: array }
 * Returns: array of { id, employee, department, date, hours, comment }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_timesheet_rows",
 *     "args": { "timesheets": { "$state": "/deputy-token/list_timesheets" } }
 *   }
 */
const timesheet_rows: ComputedFunction = (args) => {
  const timesheets = Array.isArray(args.timesheets) ? (args.timesheets as Record<string, unknown>[]) : [];

  return timesheets.map((sheet) => {
    const meta = sheet._DPMetaData as Record<string, unknown> | undefined;
    const employeeInfo = meta?.EmployeeInfo as { DisplayName?: string } | undefined;
    const opUnitInfo = meta?.OperationalUnitInfo as { OperationalUnitName?: string } | undefined;
    const totalTime = sheet.TotalTime;

    return {
      id: sheet.Id,
      employee: employeeInfo?.DisplayName ?? '—',
      department: opUnitInfo?.OperationalUnitName ?? '—',
      date: sheet.Date ?? null,
      hours: typeof totalTime === 'number' ? `${totalTime.toFixed(1)} hrs` : '—',
      comment: (sheet.EmployeeComment as string | null) || '—',
    };
  });
};

/**
 * Flattens a `get_my_tasks` response into rows for the My Tasks tile.
 * Deputy nests the assignee's name under `_DPMetaData.UserResponsibleInfo.
 * DisplayName` rather than as a flat field — flattened here for the same
 * reason as `deputy-token_timesheet_rows`. `dueDate` and `completed` are kept
 * as their own fields (raw ISO date, plain boolean) rather than
 * pre-formatted, since the widget spec drives the due-date label/tone
 * per row via the system's own `due_date_au`/`is_overdue` — connector-
 * agnostic date logic that belongs in the system, not duplicated here.
 *
 * Args: { tasks: array }
 * Returns: array of { id, title, comment, assignee, dueDate, completed }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_my_task_rows",
 *     "args": { "tasks": { "$state": "/deputy-token/get_my_tasks" } }
 *   }
 */
const my_task_rows: ComputedFunction = (args) => {
  const tasks = Array.isArray(args.tasks) ? (args.tasks as Record<string, unknown>[]) : [];

  return tasks.map((task) => {
    const meta = task._DPMetaData as Record<string, unknown> | undefined;
    const responsibleInfo = meta?.UserResponsibleInfo as { DisplayName?: string } | undefined;

    return {
      id: task.Id,
      title: (task.Question as string | null) || 'Untitled task',
      comment: (task.Comment as string | null) || '—',
      assignee: responsibleInfo?.DisplayName ?? '—',
      dueDate: task.DueDate ?? null,
      completed: task.TsCompleted != null,
    };
  });
};

interface DeputyTimesheet {
  Id?: number;
  Employee?: number; // confirmed live: the real field is "Employee", NOT
                      // "EmployeeId" as list_timesheets' tool description
                      // claims -- checked actual data before using it.
  TotalTime?: number;
  TimeApproved?: boolean;
  Exported?: unknown; // confirmed live: null when not exported; truthy
                       // (a timestamp or similar) once it has been --
                       // treated as a plain truthiness check rather than
                       // assuming a specific type.
  _DPMetaData?: { EmployeeInfo?: { DisplayName?: string } };
}

/**
 * Deputy has no payroll/payslip data at all (confirmed against every tool
 * this integration exposes) -- there's nothing to reconcile HOURS against
 * the way the Xero Payroll AU tiles do. What Deputy DOES track per
 * timesheet is whether it's been approved (`TimeApproved`) and whether
 * it's actually been exported toward payroll (`Exported`, null until it
 * has). This flattens list_timesheets into one row per employee over the
 * fetched window, counting how many of their timesheets are missing each
 * step, so "needs approval" and "approved but never exported" surface as
 * two distinct, real problems rather than being conflated or guessed at.
 *
 * Args: { timesheets: array }
 * Returns: array of { id, name, totalHours, timesheetCount,
 *   notApprovedCount, notExportedCount, label, tone }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_timesheet_check_rows",
 *     "args": { "timesheets": { "$state": "/deputy-token/list_timesheets" } }
 *   }
 */
const timesheet_check_rows: ComputedFunction = (args) => {
  const timesheets = Array.isArray(args.timesheets) ? (args.timesheets as DeputyTimesheet[]) : [];

  const byEmployee = new Map<number, {
    name: string;
    totalHours: number;
    timesheetCount: number;
    notApprovedCount: number;
    notExportedCount: number;
  }>();

  for (const sheet of timesheets) {
    const employeeId = sheet.Employee;
    if (employeeId == null) continue;
    const name = sheet._DPMetaData?.EmployeeInfo?.DisplayName ?? `Employee #${employeeId}`;
    const entry = byEmployee.get(employeeId) ?? { name, totalHours: 0, timesheetCount: 0, notApprovedCount: 0, notExportedCount: 0 };

    entry.totalHours += Number(sheet.TotalTime ?? 0);
    entry.timesheetCount += 1;
    if (sheet.TimeApproved !== true) entry.notApprovedCount += 1;
    else if (!sheet.Exported) entry.notExportedCount += 1; // only a distinct problem once it's actually approved

    byEmployee.set(employeeId, entry);
  }

  const rows = Array.from(byEmployee.entries()).map(([employeeId, e]) => {
    const issues: string[] = [];
    if (e.notApprovedCount > 0) issues.push(`${e.notApprovedCount} not approved`);
    if (e.notExportedCount > 0) issues.push(`${e.notExportedCount} not exported`);

    return {
      id: String(employeeId),
      name: e.name,
      totalHours: Math.round(e.totalHours * 100) / 100,
      timesheetCount: e.timesheetCount,
      notApprovedCount: e.notApprovedCount,
      notExportedCount: e.notExportedCount,
      label: issues.length ? issues.join(' · ') : 'All approved & exported',
      tone: e.notApprovedCount > 0 ? 'destructive' : e.notExportedCount > 0 ? 'warning' : 'success',
    };
  });

  // Issues first, then clean rows -- same "problems surface first"
  // convention as the Xero payroll tiles.
  const rank = (r: (typeof rows)[number]) => (r.notApprovedCount > 0 ? 0 : r.notExportedCount > 0 ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return rows;
};

interface DeputyEmployee {
  Id?: number;
  Company?: number; // confirmed live 2026-12-14: the real field is "Company",
                     // NOT "CompanyId" as list_employees' tool description
                     // claims -- checked actual data before using it, same
                     // kind of doc/reality gap as Timesheet's Employee field.
  DisplayName?: string;
  FirstName?: string;
  LastName?: string;
  Active?: boolean;
  StartDate?: string | null;
  TerminationDate?: string | null;
}

interface DeputyCompany {
  Id?: number;
  CompanyName?: string;
}

/**
 * Flattens a `list_employees` response into rows for the Employee Roster
 * tile, joining each employee's raw `Company` id against a `list_companies`
 * call for a display name -- Deputy has no combined employee+company
 * endpoint, same reason the Staff Roster tile (ServiceM8) joins staff
 * against security roles separately. Active employees only, matching the
 * Staff Roster tile's own convention of excluding ex-staff from a roster
 * view; terminated employees stay available to every other Deputy tile via
 * list_employees directly. There's no Email/phone field on this endpoint at
 * all (confirmed live) -- Deputy only returns a `Contact` id with no tool to
 * resolve it, so this never shows contact details rather than guessing.
 *
 * Args: { employees: array, companies: array }
 * Returns: array of { id, name, company, startDate }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_employee_rows",
 *     "args": {
 *       "employees": { "$state": "/deputy-token/list_employees" },
 *       "companies": { "$state": "/deputy-token/list_companies" }
 *     }
 *   }
 */
const employee_rows: ComputedFunction = (args) => {
  const employees = Array.isArray(args.employees) ? (args.employees as DeputyEmployee[]) : [];
  const companies = Array.isArray(args.companies) ? (args.companies as DeputyCompany[]) : [];

  const companyNameById = new Map<number, string>();
  for (const c of companies) {
    if (c.Id != null) companyNameById.set(c.Id, c.CompanyName || `Company #${c.Id}`);
  }

  return employees
    .filter((e) => e.Active !== false)
    .map((e) => ({
      id: String(e.Id),
      name: e.DisplayName || [e.FirstName, e.LastName].filter(Boolean).join(' ') || 'Unnamed employee',
      company: e.Company != null ? companyNameById.get(e.Company) ?? `Company #${e.Company}` : '—',
      startDate: e.StartDate ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

interface DeputyLeave {
  Id?: number;
  Employee?: number;
  DateStart?: string;
  DateEnd?: string;
  Days?: number;
  Comment?: string | null;
  Status?: number;
  _DPMetaData?: { EmployeeInfo?: { DisplayName?: string } };
}

// Deputy's own published Leave resource docs (developer.deputy.com/docs/leave,
// confirmed 2026-12-14, cross-checked against a second independent source):
// Status is numeric, not a string -- 0 Awaiting approval, 1 Approved,
// 2 Declined, 3 Cancelled, 4 Date only approved, 5 Pay approved. This
// account had zero leave records to verify the shape live against, so the
// mapping rests on Deputy's own API docs rather than a real response --
// re-check against a live record the first time one exists, the same way
// Timesheet's Employee/EmployeeId mismatch was only caught by checking
// real data.
const LEAVE_STATUS: Record<number, { label: string; tone: string }> = {
  0: { label: 'Awaiting approval', tone: 'warning' },
  1: { label: 'Approved', tone: 'success' },
  2: { label: 'Declined', tone: 'destructive' },
  3: { label: 'Cancelled', tone: 'muted' },
  4: { label: 'Date approved', tone: 'success' },
  5: { label: 'Pay approved', tone: 'success' },
};

/**
 * Flattens a `list_leave` response into rows for the Leave Requests tile.
 * Resolves the employee's name from `_DPMetaData.EmployeeInfo.DisplayName`
 * when Deputy includes it (confirmed present on Timesheet via the same
 * `resourceSearch` client method Leave uses -- see client.ts), falling back
 * to a join against a separate `list_employees` call, then a plain
 * "Employee #<id>" placeholder if neither resolves. Awaiting-approval rows
 * sort first (the one actionable status), then soonest-starting leave,
 * matching the "problems/action-needed first" convention already used by
 * the Timesheet Approval & Export Check tile.
 *
 * Args: { leave: array, employees?: array }
 * Returns: array of { id, employee, dateStart, dateEnd, days, comment,
 *   label, tone }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_leave_rows",
 *     "args": {
 *       "leave": { "$state": "/deputy-token/list_leave" },
 *       "employees": { "$state": "/deputy-token/list_employees" }
 *     }
 *   }
 */
const leave_rows: ComputedFunction = (args) => {
  const leave = Array.isArray(args.leave) ? (args.leave as DeputyLeave[]) : [];
  const employees = Array.isArray(args.employees) ? (args.employees as DeputyEmployee[]) : [];

  const employeeNameById = new Map<number, string>();
  for (const e of employees) {
    if (e.Id != null) employeeNameById.set(e.Id, e.DisplayName || [e.FirstName, e.LastName].filter(Boolean).join(' ') || `Employee #${e.Id}`);
  }

  const rows = leave.map((l) => {
    const status = LEAVE_STATUS[l.Status ?? -1] ?? { label: 'Unknown status', tone: 'muted' };
    const employeeName =
      l._DPMetaData?.EmployeeInfo?.DisplayName ??
      (l.Employee != null ? employeeNameById.get(l.Employee) : undefined) ??
      (l.Employee != null ? `Employee #${l.Employee}` : 'Unknown employee');

    return {
      id: String(l.Id),
      employee: employeeName,
      dateStart: l.DateStart ?? null,
      dateEnd: l.DateEnd ?? null,
      days: l.Days ?? null,
      comment: l.Comment || '—',
      label: status.label,
      tone: status.tone,
      isAwaitingApproval: l.Status === 0,
    };
  });

  rows.sort((a, b) => {
    if (a.isAwaitingApproval !== b.isAwaitingApproval) return a.isAwaitingApproval ? -1 : 1;
    return String(a.dateStart ?? '').localeCompare(String(b.dateStart ?? ''));
  });
  return rows;
};

/**
 * Builds Select-ready options from a `list_employees` response: active
 * employees only, sorted by name, `value` kept as Deputy's real numeric Id
 * (not stringified) -- `list_shifts`' `employee_id` param is a number, and
 * passing a string there would fail validation. Separate from
 * `employee_rows` above (which stringifies `id` for use as a repeat/Table
 * row key) rather than overloading one field for two different needs.
 *
 * Args: { employees: array }
 * Returns: array of { value: number, label: string }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_employee_options",
 *     "args": { "employees": { "$state": "/deputy-token/list_employees" } }
 *   }
 */
const employee_options: ComputedFunction = (args) => {
  const employees = Array.isArray(args.employees) ? (args.employees as DeputyEmployee[]) : [];

  return employees
    .filter((e) => e.Active !== false && e.Id != null)
    .map((e) => ({
      value: e.Id as number,
      label: e.DisplayName || [e.FirstName, e.LastName].filter(Boolean).join(' ') || `Employee #${e.Id}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
};

interface DeputyShift {
  id?: number;
  start?: string;
  end?: string;
  duration?: number;
  areaName?: string;
  locationName?: string;
  isPublished?: boolean;
}

/**
 * Flattens a `list_shifts` response into rows for the Employee Shifts tile,
 * earliest shift first. Field names (id, start, end, duration, areaName,
 * locationName, isPublished) confirmed against Deputy's own published v2
 * shifts API docs (developer.deputy.com/reference/scheduleshiftv2controller_list)
 * -- this account had zero shifts to check the shape against live, so unlike
 * the v1-resource fields elsewhere in this file (checked against real data),
 * this one rests on Deputy's own documentation. `start`/`end` are passed
 * through as raw ISO strings rather than pre-formatted here, matching how
 * every other date/time field in this plugin's tiles is formatted at the
 * spec level (format_date / format_time), not inside a computed function.
 *
 * Args: { shifts: array }
 * Returns: array of { id, start, end, duration, place, published }
 *
 * Spec example:
 *   {
 *     "$computed": "deputy-token_shift_rows",
 *     "args": { "shifts": { "$state": "/deputy-token/list_shifts" } }
 *   }
 */
const shift_rows: ComputedFunction = (args) => {
  const shifts = Array.isArray(args.shifts) ? (args.shifts as DeputyShift[]) : [];

  return [...shifts]
    .sort((a, b) => String(a.start ?? '').localeCompare(String(b.start ?? '')))
    .map((s) => ({
      id: String(s.id),
      start: s.start ?? null,
      end: s.end ?? null,
      duration: typeof s.duration === 'number' ? `${s.duration.toFixed(1)}h` : '—',
      place: s.areaName || s.locationName || '—',
      published: s.isPublished !== false,
    }));
};

const elements: PluginElementsModule = {
  slug: 'deputy-token',
  functions: {
    department_rows,
    timesheet_rows,
    my_task_rows,
    timesheet_check_rows,
    employee_rows,
    leave_rows,
    employee_options,
    shift_rows,
  },
};

export default elements;
