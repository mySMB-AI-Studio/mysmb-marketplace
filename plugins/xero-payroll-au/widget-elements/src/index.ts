/**
 * xero-payroll-au — widget-elements module
 * ──────────────────────────────────────────────────────────────────
 * Connector-specific `$computed` helpers contributed to the host's
 * widgets-system at runtime. The host prepends the slug `xero-payroll-au_`
 * to every name in `functions`, so e.g. the spec-side reference is
 * `xero-payroll-au_fortnightly_pay_run_rows`.
 */

import type { ComputedFunction, PluginElementsModule, PluginToolSession, PluginWidgetAction } from './types';

function toEpochMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return null;
  const m = raw.match(/\/Date\((-?\d+)([+-]\d{4})?\)\//);
  if (m) return Number(m[1]);
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

// TILE-DISPLAY-STANDARDS.md §3: never show a raw connector enum straight —
// Title Case the Xero PayRunStatus string (e.g. "POSTED" → "Posted") rather
// than the raw SCREAMING_CASE. Tone alone (statusTone) only controls color.
function titleCase(raw: string): string {
  if (!raw) return '';
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function formatShortDate(raw: unknown): string {
  const ms = toEpochMs(raw);
  if (ms == null) return '—';
  return new Date(ms).toLocaleDateString(undefined, { year: '2-digit', month: 'short', day: 'numeric' });
}

/**
 * Formats a number as a plain "$1,234.56" — no locale currency prefix.
 * The system's own `format_currency` uses `Intl.NumberFormat('en-US', {
 * style: 'currency', currency: 'AUD' })`, which renders "A$1,234.56" (the
 * standard AUD/USD disambiguation prefix for the en-US locale). Since this
 * connector is AU-only by definition, that disambiguation is redundant
 * here — a plain "$" is unambiguous and was requested explicitly.
 *
 * Args: { value: number }
 *
 * Spec example:
 *   { "$computed": "xero-payroll-au_format_dollars", "args": { "value": { "$item": "wages" } } }
 */
const format_dollars: ComputedFunction = (args) => {
  const raw = args.value;
  if (raw == null || raw === '') return '';
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return String(raw);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// PayRunStatus is a real binary-ish status (TILE-DISPLAY-STANDARDS.md §7's
// restraint model applies) — POSTED means the pay run is finalized and paid
// out, a genuine "done" state (success); DRAFT/anything else is a real
// pending action item still awaiting review/posting (warning), not a
// no-news-is-good-news default.
function statusTone(status: unknown): string {
  return String(status ?? '').toUpperCase() === 'POSTED' ? 'success' : 'warning';
}

/**
 * Flattens a `list_pay_runs` response, filtered to only the pay runs whose
 * `PayrollCalendarID` belongs to a FORTNIGHTLY calendar — resolved from a
 * `list_payroll_calendars` response rather than hardcoding any specific
 * calendar ID, since that ID is org-specific and differs per Xero
 * organisation. Ranked most-recent pay period first.
 *
 * Args: { payRuns: array, payrollCalendars: array }
 * Returns: array of { id, periodStart, periodEnd, paymentDate, wages, tax,
 *                      superAmount, deductions, netPay, status, statusTone }
 *
 * Spec example:
 *   {
 *     "$computed": "xero-payroll-au_fortnightly_pay_run_rows",
 *     "args": {
 *       "payRuns": { "$state": "/xero-payroll-au/list_pay_runs/PayRuns" },
 *       "payrollCalendars": { "$state": "/xero-payroll-au/list_payroll_calendars/PayrollCalendars" }
 *     }
 *   }
 */
const fortnightly_pay_run_rows: ComputedFunction = (args) => {
  const payRuns = Array.isArray(args.payRuns) ? (args.payRuns as Record<string, unknown>[]) : [];
  const calendars = Array.isArray(args.payrollCalendars) ? (args.payrollCalendars as Record<string, unknown>[]) : [];

  const fortnightlyCalendarIds = new Set(
    calendars
      .filter((c) => String(c.CalendarType ?? '').toUpperCase() === 'FORTNIGHTLY')
      .map((c) => c.PayrollCalendarID as string),
  );

  return payRuns
    .filter((r) => fortnightlyCalendarIds.has(r.PayrollCalendarID as string))
    .sort((a, b) => (toEpochMs(b.PayRunPeriodEndDate) ?? 0) - (toEpochMs(a.PayRunPeriodEndDate) ?? 0))
    .map((r) => ({
      id: r.PayRunID,
      periodStart: formatShortDate(r.PayRunPeriodStartDate),
      periodEnd: formatShortDate(r.PayRunPeriodEndDate),
      paymentDate: formatShortDate(r.PaymentDate),
      wages: Number(r.Wages) || 0,
      tax: Number(r.Tax) || 0,
      superAmount: Number(r.Super) || 0,
      deductions: Number(r.Deductions) || 0,
      netPay: Number(r.NetPay) || 0,
      status: titleCase((r.PayRunStatus as string) || 'DRAFT'),
      statusTone: statusTone(r.PayRunStatus),
    }));
};

/**
 * Groups fortnightly pay-run rows (from `fortnightly_pay_run_rows`) into a
 * Posted/Draft breakdown bar, reading each row's already-assigned
 * `statusTone` rather than re-deriving it, so the bar always agrees with
 * each row's own badge.
 *
 * Args: { rows: array }
 * Returns: { total, segments: [{ status, count, tone }], template }
 *
 * Spec example:
 *   {
 *     "$computed": "xero-payroll-au_pay_run_breakdown",
 *     "args": { "rows": { "$state": "/ui/rows" } }
 *   }
 */
const pay_run_breakdown: ComputedFunction = (args) => {
  const rows = Array.isArray(args.rows) ? (args.rows as Record<string, unknown>[]) : [];

  const posted = rows.filter((r) => r.statusTone === 'success').length;
  const draft = rows.length - posted;

  const segments = [
    { status: 'Posted', count: posted, tone: 'success' },
    { status: 'Draft', count: draft, tone: 'warning' },
  ].filter((s) => s.count > 0);

  return {
    total: rows.length,
    segments,
    template: segments.length ? segments.map((s) => `${s.count}fr`).join(' ') : '1fr',
  };
};

// get_timesheet_approval_check's per-employee `category` (structural:
// where the employee's data is present) combined with its two independent
// exception flags `notApproved`/`hasVariance` (only meaningful within
// category "both") into a single display label/tone/icon. An employee can
// be not-approved AND have a variance at the same time (e.g. a Draft
// timesheet whose hours also don't match an already-built payslip) — both
// must show, not just whichever was checked first, so this combines them
// into one label (e.g. "Not approved · 38h variance") rather than picking
// one. "no_timesheet" (salaried, nothing to check) deliberately reads as
// muted/neutral, not success — it isn't a passed check, it's not
// applicable.
interface CheckRowArgs {
  category?: unknown;
  notApproved?: unknown;
  hasVariance?: unknown;
  variance?: unknown;
}

const NON_BOTH_META: Record<string, { label: string; tone: string; icon: string }> = {
  missing_from_payroll: { label: 'Missing from payroll', tone: 'warning', icon: 'AlertTriangle' },
  paid_without_timesheet: { label: 'Paid without timesheet', tone: 'destructive', icon: 'AlertTriangle' },
  // get_hours_reconciliation only: an hourly employee (a real rate-based
  // earnings line) with no timesheet and zero hours this period -- a real
  // gap, not the same neutral "nothing to check" state as no_timesheet.
  // Caught live: this was previously indistinguishable from a salaried
  // employee because both had zero unit-based payroll hours.
  missing_timesheet: { label: 'No timesheet · 0h', tone: 'warning', icon: 'AlertTriangle' },
  no_timesheet: { label: 'N/A (salaried)', tone: 'muted', icon: 'Minus' },
};

function checkRowMeta(args: CheckRowArgs): { label: string; tone: string; icon: string } {
  const category = String(args.category ?? '');
  if (category !== 'both') {
    return NON_BOTH_META[category] ?? { label: category || 'Unknown', tone: 'muted', icon: 'HelpCircle' };
  }
  const notApproved = Boolean(args.notApproved);
  const hasVariance = Boolean(args.hasVariance);
  const variance = Number(args.variance ?? 0);
  const varianceLabel = `${Math.abs(variance)}h variance`;

  if (notApproved && hasVariance) return { label: `Not approved · ${varianceLabel}`, tone: 'destructive', icon: 'AlertTriangle' };
  if (hasVariance) return { label: varianceLabel, tone: 'destructive', icon: 'AlertTriangle' };
  if (notApproved) return { label: 'Not approved', tone: 'warning', icon: 'Clock' };
  return { label: 'Match', tone: 'success', icon: 'CheckCircle2' };
}

/** Args: { category, notApproved, hasVariance, variance } — one employee row. */
const check_row_label: ComputedFunction = (args) => checkRowMeta(args).label;

/** Args: { category, notApproved, hasVariance, variance } — one employee row. */
const check_row_tone: ComputedFunction = (args) => checkRowMeta(args).tone;

/** Args: { category, notApproved, hasVariance, variance } — one employee row. */
const check_row_icon: ComputedFunction = (args) => checkRowMeta(args).icon;

/**
 * Title-cases a raw connector enum (e.g. Xero's PayRunStatus "DRAFT" →
 * "Draft") — TILE-DISPLAY-STANDARDS.md §3 never shows a raw SCREAMING_CASE
 * enum straight. Exported standalone (the existing private `titleCase`
 * above only serves `fortnightly_pay_run_rows`) for any tile that needs to
 * display a raw status string directly, e.g. get_timesheet_approval_check's
 * `payRun.status`, which isn't pre-labeled server-side.
 *
 * Args: { value: string }
 */
const title_case: ComputedFunction = (args) => titleCase(String(args.value ?? ''));

// get_hours_reconciliation's per-employee row has THREE independent
// exception flags (notApproved, hasVariance, hasUnmappedRate — vs. the
// Timesheet Check's two), any combination of which can be true at once
// within category "both". Built as a generic "list the active issues"
// combiner rather than hand-coding every combination, since 3 independent
// booleans means 8 possible states.
interface HoursReconRowArgs {
  category?: unknown;
  notApproved?: unknown;
  hasVariance?: unknown;
  hasUnmappedRate?: unknown;
  variance?: unknown;
}

function hoursReconRowMeta(args: HoursReconRowArgs): { label: string; tone: string; icon: string } {
  const category = String(args.category ?? '');
  if (category !== 'both') {
    return NON_BOTH_META[category] ?? { label: category || 'Unknown', tone: 'muted', icon: 'HelpCircle' };
  }
  const notApproved = Boolean(args.notApproved);
  const hasVariance = Boolean(args.hasVariance);
  const hasUnmappedRate = Boolean(args.hasUnmappedRate);
  const variance = Number(args.variance ?? 0);

  const issues: string[] = [];
  if (notApproved) issues.push('Not approved');
  if (hasVariance) issues.push(`${Math.abs(variance)}h variance`);
  if (hasUnmappedRate) issues.push('Unmapped rate');

  if (issues.length === 0) return { label: 'Match', tone: 'success', icon: 'CheckCircle2' };
  const tone = hasVariance || hasUnmappedRate ? 'destructive' : 'warning';
  const icon = hasVariance || hasUnmappedRate ? 'AlertTriangle' : 'Clock';
  return { label: issues.join(' · '), tone, icon };
}

/** Args: { category, notApproved, hasVariance, hasUnmappedRate, variance } — one employee row. */
const hours_recon_row_label: ComputedFunction = (args) => hoursReconRowMeta(args).label;

/** Args: { category, notApproved, hasVariance, hasUnmappedRate, variance } — one employee row. */
const hours_recon_row_tone: ComputedFunction = (args) => hoursReconRowMeta(args).tone;

/** Args: { category, notApproved, hasVariance, hasUnmappedRate, variance } — one employee row. */
const hours_recon_row_icon: ComputedFunction = (args) => hoursReconRowMeta(args).icon;

// get_hours_reconciliation's approved/draft/missing breakdown -- replaces
// the old single approved-vs-payroll "match" figure, which read as a false
// mismatch when timesheets simply existed as drafts rather than being
// missing or rejected. approvedCount + draftCount + missingTimesheetCount
// always equals payrollCount by construction (confirmed backend-side), so
// "all clear" is just draft === 0 && missing === 0.
interface HoursReconSummaryArgs {
  approvedCount?: unknown;
  draftCount?: unknown;
  missingTimesheetCount?: unknown;
}

function hoursReconSummaryMeta(args: HoursReconSummaryArgs): { label: string; tone: string; icon: string } {
  const approved = Number(args.approvedCount) || 0;
  const draft = Number(args.draftCount) || 0;
  const missing = Number(args.missingTimesheetCount) || 0;
  const allClear = draft === 0 && missing === 0;
  return {
    label: `${approved} approved · ${draft} draft · ${missing} missing`,
    tone: allClear ? 'success' : 'warning',
    icon: allClear ? 'CheckCircle2' : 'AlertTriangle',
  };
}

/** Args: { approvedCount, draftCount, missingTimesheetCount }. */
const hours_recon_summary_label: ComputedFunction = (args) => hoursReconSummaryMeta(args).label;

/** Args: { approvedCount, draftCount, missingTimesheetCount }. */
const hours_recon_summary_tone: ComputedFunction = (args) => hoursReconSummaryMeta(args).tone;

/** Args: { approvedCount, draftCount, missingTimesheetCount }. */
const hours_recon_summary_icon: ComputedFunction = (args) => hoursReconSummaryMeta(args).icon;

/** One employee's segment (earnings-rate) sub-row — no approval concept at this level, just a hours match/variance. Args: { hasVariance, variance }. */
const segment_row_label: ComputedFunction = (args) =>
  args.hasVariance ? `${Math.abs(Number(args.variance ?? 0))}h variance` : 'Match';

/** Args: { hasVariance }. */
const segment_row_tone: ComputedFunction = (args) => (args.hasVariance ? 'destructive' : 'success');

interface HoursReconSegment {
  earningsRateId?: string;
  name?: string;
  timesheetHours?: number;
  payrollHours?: number;
  variance?: number;
  hasVariance?: boolean;
}

interface HoursReconEmployee {
  employeeId?: string;
  name?: string;
  category?: string;
  notApproved?: boolean;
  hasVariance?: boolean;
  hasUnmappedRate?: boolean;
  timesheetHours?: number;
  payrollHours?: number;
  variance?: number;
  segments?: HoursReconSegment[];
}

/**
 * Flattens get_hours_reconciliation's `employees` array (each with a nested
 * `segments` array) into a single FLAT list of rows for the Hours
 * Reconciliation tile: one "employee" row per employee, immediately
 * followed by one "segment" row per earnings rate on that employee. There's
 * no nested/relative repeat in this plugin system's widget schema
 * (repeat.statePath is always an absolute state path) — same reasoning and
 * pattern already used for the Read.ai Meeting Folders tile's
 * folder->meetings flattening. The tile's single repeated row template
 * shows either the employee header or a segment line depending on each
 * row's own `row_type`, with segment rows additionally gated on matching
 * the currently-expanded employee id.
 *
 * Args: { value: array } — get_hours_reconciliation's raw `employees` array.
 */
const flatten_employee_segments: ComputedFunction = (args) => {
  const employees = Array.isArray(args.value) ? (args.value as HoursReconEmployee[]) : [];
  const rows: Record<string, unknown>[] = [];

  for (const emp of employees) {
    const employeeId = String(emp.employeeId ?? '');
    rows.push({
      id: employeeId,
      row_type: 'employee',
      employee_id: employeeId,
      name: emp.name,
      category: emp.category,
      notApproved: Boolean(emp.notApproved),
      hasVariance: Boolean(emp.hasVariance),
      hasUnmappedRate: Boolean(emp.hasUnmappedRate),
      variance: emp.variance ?? 0,
      timesheetHours: emp.timesheetHours ?? 0,
      payrollHours: emp.payrollHours ?? 0,
    });
    for (const seg of emp.segments ?? []) {
      rows.push({
        id: `${employeeId}:${seg.earningsRateId ?? ''}`,
        row_type: 'segment',
        employee_id: employeeId,
        name: seg.name,
        timesheetHours: seg.timesheetHours ?? 0,
        payrollHours: seg.payrollHours ?? 0,
        variance: seg.variance ?? 0,
        hasVariance: Boolean(seg.hasVariance),
      });
    }
  }

  return rows;
};

interface ReadinessPendingLeave {
  title?: string;
  requestedUnits?: number;
  currentBalance?: number;
  exceedsBalance?: boolean;
}
interface ReadinessEmployee {
  employeeId?: string;
  name?: string;
  isTerminated?: boolean;
  ready?: boolean;
  missingFields?: string[];
  hasBalanceConflict?: boolean;
  pendingLeave?: ReadinessPendingLeave[];
}

/**
 * Flattens get_payroll_readiness_check's per-employee output into rows for
 * the system Table component. Table cells are single-line by design (see
 * the Reconciliation tile fix this session), so missing fields and
 * pending-leave detail are each combined into one readable summary string
 * per employee rather than split into separate columns per issue.
 *
 * Args: { employees: array }
 * Returns: array of { id, name, employmentType, statusLabel, issuesSummary }
 */
const payroll_readiness_rows: ComputedFunction = (args) => {
  const employees = Array.isArray(args.employees) ? (args.employees as ReadinessEmployee[]) : [];

  return employees.map((e) => {
    const missing = e.missingFields ?? [];
    const pending = e.pendingLeave ?? [];

    const statusLabel = e.hasBalanceConflict ? 'Balance conflict' : e.ready ? 'Ready' : 'Needs attention';

    const parts: string[] = [];
    if (missing.length) parts.push(`Missing: ${missing.join(', ')}`);
    if (pending.length) {
      const pendingText = pending
        .map((p) => {
          const flag = p.exceedsBalance ? ' — exceeds balance' : '';
          return `${p.title ?? 'Leave'} ${p.requestedUnits ?? 0}h (balance ${p.currentBalance ?? 0}h)${flag}`;
        })
        .join('; ');
      parts.push(`Pending: ${pendingText}`);
    }

    return {
      id: e.employeeId ?? '',
      name: e.name || 'Unknown employee',
      employmentType: e.isTerminated ? 'Terminated' : 'Active',
      statusLabel,
      issuesSummary: parts.length ? parts.join(' · ') : 'No issues',
    };
  });
};

// Compares get_super_contribution_summary's totalAccrued (payroll side)
// against get_account_movement's movement (balance-sheet side, the same
// liability account's actual GL movement for the same calendar-month
// window) -- a real binary-ish status (TILE-DISPLAY-STANDARDS.md §7's
// restraint model applies): "success" when they match within a cent
// (rounding), a genuine "done" state; "destructive" for a real mismatch
// that needs investigation, not a no-news-is-good-news default; "muted"
// only when the liability account itself couldn't be matched on the
// balance sheet at all (a setup problem, not a reconciliation result).
interface SuperStatusArgs {
  totalAccrued?: unknown;
  movement?: unknown;
  accountFound?: unknown;
  accountName?: unknown;
}

const super_reconciliation_status: ComputedFunction = (args: SuperStatusArgs) => {
  const totalAccrued = Math.round((Number(args.totalAccrued) || 0) * 100) / 100;
  const movement = Math.round((Number(args.movement) || 0) * 100) / 100;
  const accountFound = Boolean(args.accountFound);
  const accountName = typeof args.accountName === 'string' ? args.accountName : null;
  const difference = Math.round((movement - totalAccrued) * 100) / 100;
  const isMatch = accountFound && Math.abs(difference) < 0.01;

  return {
    accountName,
    accountFound,
    totalAccrued,
    movement,
    difference,
    matchLabel: !accountFound ? 'Account not found' : isMatch ? 'Reconciled' : 'Mismatch',
    matchTone: !accountFound ? 'muted' : isMatch ? 'success' : 'destructive',
  };
};

// ── Calculations moved from our Xero server ──────────────────────────
// Each block below is one module of our Xero servers (myhub-mcp-servers,
// xero-payroll-au/api/*.ts and xero-accounting/api/*.ts) moved here line for line, in its own function
// scope, so these tiles no longer need that server. Only the reads changed:
// `client.get(path, query)` now goes through the host's isolated tool calls
// (`ctx.tools`) on the Xero API connector. The server's tests moved with the
// code (scripts/xero-payroll-au-*.test.ts).

/** The reads a calculation makes, as our server's Xero client offered them. */
interface CalcClient {
  get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
  getReport<T>(name: string, params?: Record<string, unknown>): Promise<T>;
}

/** Our server's Xero paths as Xero API connector operations. */
const CALC_OPERATIONS: Record<string, string> = {
  '/Organisation': 'get_organisation',
  '/Accounts': 'list_accounts',
  '/BankTransactions': 'list_bank_transactions',
  '/Payments': 'list_payments',
  '/Invoices': 'list_invoices',
  '/Contacts': 'list_contacts',
};
const CALC_REPORTS: Record<string, string> = { BankSummary: 'get_bank_summary', TrialBalance: 'get_trial_balance' };

/** Reads in flight at once for one calculation. Xero allows 5 per organisation, shared with other tiles. */
const CALC_MAX_IN_FLIGHT = 3;

type CalcRead = <T>(connector: string, operation: string, args: Record<string, unknown>) => Promise<T>;

/** One calculation's reads over one isolated tool session. A refused or failed read throws. */
function calcReader(tools: PluginToolSession): CalcRead {
  let inFlight = 0;
  const waiting: Array<() => void> = [];
  return async <T,>(connector: string, operation: string, args: Record<string, unknown>): Promise<T> => {
    if (inFlight >= CALC_MAX_IN_FLIGHT) await new Promise<void>((go) => waiting.push(go));
    else inFlight++;
    try {
      const reply = await tools.call(connector, operation, args);
      if (!reply.ok) throw new Error(reply.error);
      return reply.data as T;
    } finally {
      // Hand the place straight to the next read in line, if there is one.
      const next = waiting.shift();
      if (next) next();
      else inFlight--;
    }
  };
}

/** Our accounting server's Xero client, on the Xero API connector. */
function calcClient(reader: CalcRead): CalcClient {
  const read = <T,>(operation: string, args: Record<string, unknown>) => reader<T>('xero-api', operation, args);
  return {
    get: <T,>(path: string, query: Record<string, unknown> = {}) => {
      const history = path.match(/^\/([A-Za-z]+)\/([^/]+)\/History$/);
      if (history) return read<T>('list_history', { hostType: history[1], hostId: history[2] });
      const invoice = path.match(/^\/Invoices\/([^/]+)$/);
      if (invoice) return read<T>('get_invoice', { invoiceId: invoice[1] });
      const operation = CALC_OPERATIONS[path];
      if (!operation) return Promise.reject(new Error(`No Xero API operation for ${path}`));
      // The connector spells Xero's `IDs` filter `ids`.
      const { IDs, ...rest } = query;
      return read<T>(operation, IDs === undefined ? rest : { ...rest, ids: IDs });
    },
    getReport: <T,>(name: string, query: Record<string, unknown> = {}) => {
      const operation = CALC_REPORTS[name];
      if (!operation) return Promise.reject(new Error(`No Xero API operation for the ${name} report`));
      return read<T>(operation, query);
    },
  };
}

/** The reads a payroll calculation makes, as our payroll server's Xero client offered them. */
interface PayrollCalcClient {
  get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
}

/** Our payroll server's Xero paths as Xero Payroll AU API connector operations. */
const PAYROLL_OPERATIONS: Record<string, string> = {
  '/Employees': 'list_employees',
  '/LeaveApplications': 'list_leave_applications',
  '/PayItems': 'list_pay_items',
  '/PayRuns': 'list_pay_runs',
  '/Timesheets': 'list_timesheets',
};
/** One record by id: first path part → [operation, the input that takes the id]. */
const PAYROLL_SINGLE: Record<string, [string, string]> = {
  Employees: ['get_employee', 'employeeId'],
  PayRuns: ['get_pay_run', 'payRunId'],
  Payslip: ['get_payslip', 'payslipId'],
};

/** Our payroll server's Xero client, on the Xero Payroll AU API connector. */
function payrollCalcClient(reader: CalcRead): PayrollCalcClient {
  const read = <T,>(operation: string, args: Record<string, unknown>) => reader<T>('xero-payroll-au-api', operation, args);
  return {
    get: <T,>(path: string, query: Record<string, unknown> = {}) => {
      const single = path.match(/^\/([A-Za-z]+)\/([^/]+)$/);
      if (single && PAYROLL_SINGLE[single[1]]) {
        const [operation, input] = PAYROLL_SINGLE[single[1]];
        return read<T>(operation, { [input]: single[2] });
      }
      const operation = PAYROLL_OPERATIONS[path];
      if (!operation) return Promise.reject(new Error(`No Xero Payroll AU API operation for ${path}`));
      return read<T>(operation, query);
    },
  };
}

/** The moved modules by name, for their tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const xeroCalc: Record<string, any> = {};
/** What `xero_calc_load` can work out: calc name → run it on a client. */
const XERO_CALCS: Record<
  string,
  (client: CalcClient, args: Record<string, unknown>, payroll: PayrollCalcClient) => Promise<unknown>
> = {};

// The plain reads of payroll.ts that the calculations use, as on our Xero payroll server.
const payrollApi = (() => {
  type Paged = { where?: string; order?: string; page?: number };
  async function listEmployees(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/Employees", a);
  }
  async function getEmployee(c: PayrollCalcClient, id: string) {
    return c.get(`/Employees/${id}`);
  }
  async function listLeaveApplications(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/LeaveApplications", a);
  }
  async function listPayItems(c: PayrollCalcClient) {
    return c.get("/PayItems");
  }
  async function listPayRuns(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/PayRuns", a);
  }
  async function getPayRun(c: PayrollCalcClient, id: string) {
    return c.get(`/PayRuns/${id}`);
  }
  async function getPayslip(c: PayrollCalcClient, id: string) {
    return c.get(`/Payslip/${id}`);
  }

  return { listEmployees, getEmployee, listLeaveApplications, listPayItems, listPayRuns, getPayRun, getPayslip };
})();

// hours-reconciliation.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const hoursReconciliation = (() => {
  const { getPayslip, listEmployees, listPayItems } = payrollApi;
  // -- Helpers (duplicated from timesheet-approval-check.ts rather than
  // shared: each of this plugin's dashboard aggregates intentionally stays
  // independent of the others' evolution) ------------------------------------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatPeriodRange(start: Date, end: Date): string {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const sMon = months[start.getUTCMonth()];
    const eMon = months[end.getUTCMonth()];
    const sD = start.getUTCDate();
    const eD = end.getUTCDate();
    return start.getUTCMonth() === end.getUTCMonth() ? `${sD}-${eD} ${sMon}` : `${sD} ${sMon} - ${eD} ${eMon}`;
  }

  interface PayRun {
    PayRunID?: string;
    PayRunStatus?: string;
    PayRunPeriodStartDate?: string;
    PayRunPeriodEndDate?: string;
    PaymentDate?: string;
    PayrollCalendarID?: string;
    Payslips?: Array<{ EmployeeID?: string; PayslipID?: string; FirstName?: string; LastName?: string }>;
  }

  interface TimesheetLine {
    EarningsRateID?: string;
    NumberOfUnits?: number[];
  }

  interface Timesheet {
    EmployeeID?: string;
    Status?: string;
    TimesheetLines?: TimesheetLine[];
  }

  interface PayslipEarningsLine {
    EarningsRateID?: string;
    NumberOfUnits?: number;
    RatePerUnit?: number;
  }

  interface PayslipDetail {
    EarningsLines?: PayslipEarningsLine[];
    TimesheetEarningsLines?: PayslipEarningsLine[];
  }

  interface EarningsRate {
    EarningsRateID?: string;
    Name?: string;
  }

  type HoursReconciliationCategory = "both" | "missing_from_payroll" | "paid_without_timesheet" | "missing_timesheet" | "no_timesheet";

  // A realized Payslip's EarningsLine does NOT echo back CalculationType at
  // all (confirmed live -- get_payslip returns only EarningsRateID,
  // RatePerUnit, NumberOfUnits; CalculationType only exists on the employee's
  // PayTemplate definition, not on a pay run's own payslip). RatePerUnit is
  // the real discriminator instead, same technique already used by
  // leave-provision.ts's pickHourlyRate: a rate-based (hourly) line carries a
  // real per-unit rate even when NumberOfUnits is 0 this period; a salaried
  // line is FixedAmount-based with no RatePerUnit at all. An employee with at
  // least one rate-based line is hourly by definition, even if this period's
  // payslip ended up with zero units on it -- that's a
  // real gap (nobody submitted a timesheet), not "nothing to check".

  const HOURS_EPSILON = 0.01;
  const APPROVED_TIMESHEET_STATUSES = new Set(["APPROVED", "PROCESSED"]);

  /**
   * "Hours Reconciliation" — compares each employee's hours between the
   * approved timesheet (time source) and the draft/next pay run's payslip,
   * broken out by earnings rate (Ordinary, Overtime, etc.), not just a single
   * total. Same structural approach as get_timesheet_approval_check (same
   * "next" pay run pick, same calendar-scoping fix, same multi-exception
   * category/notApproved/hasVariance model), extended with a per-segment
   * breakdown.
   *
   * Day-level reconciliation was explicitly requested but is NOT possible
   * from this API: confirmed live that a payslip's earnings lines
   * (EarningsLines/TimesheetEarningsLines) carry only ONE number per earnings
   * rate for the WHOLE period — no date field, no daily array. Only the
   * timesheet side has daily granularity (TimesheetLines[].NumberOfUnits is a
   * per-day array). There is nothing on the payroll side to compare a
   * timesheet's daily hours against, so this tool does Total + Segment levels
   * only, not Days — confirmed with the requester before building rather
   * than fabricating a daily payroll figure that doesn't exist.
   *
   * An earnings rate seen on either side that isn't in list_pay_items (should
   * not normally happen, but Xero doesn't guarantee every historical rate ID
   * is still configured) is flagged `hasUnmappedRate` rather than silently
   * dropped or shown as a raw GUID.
   */
  async function getHoursReconciliation(client: PayrollCalcClient): Promise<unknown> {
    // 1. Pick the "current" pay run: earliest-payment-date Draft, else most
    //    recent Posted — same selection rule as the other payroll aggregates.
    const payRunsResult = await client.get<{ PayRuns?: PayRun[] }>("/PayRuns", { order: "PaymentDate DESC" });
    const allPayRuns = payRunsResult.PayRuns ?? [];
    const drafts = allPayRuns.filter((r) => (r.PayRunStatus ?? "").toUpperCase() === "DRAFT");
    const posted = allPayRuns.filter((r) => (r.PayRunStatus ?? "").toUpperCase() === "POSTED");
    const draftsSortedAsc = drafts.slice().sort((a, b) => {
      const ap = parseXeroDate(a.PaymentDate)?.getTime() ?? Infinity;
      const bp = parseXeroDate(b.PaymentDate)?.getTime() ?? Infinity;
      return ap - bp;
    });
    const current = draftsSortedAsc[0] ?? posted[0] ?? null;

    if (!current?.PayRunID) {
      return { hasPayRun: false };
    }

    // 2. Full pay run detail (Payslips list).
    const currentDetail = (await client.get<{ PayRuns?: PayRun[] }>(`/PayRuns/${current.PayRunID}`)).PayRuns?.[0] ?? current;
    const periodStart = parseXeroDate(currentDetail.PayRunPeriodStartDate);
    const periodEnd = parseXeroDate(currentDetail.PayRunPeriodEndDate);
    const status = (currentDetail.PayRunStatus ?? "DRAFT").toUpperCase();
    const payslips = currentDetail.Payslips ?? [];

    // 3. Earnings-rate id -> display name, so segments read "Ordinary Hours"
    //    rather than a raw GUID. Fetched once, not per employee.
    const earningsRateNames = new Map<string, string>();
    try {
      const payItemsResult = (await listPayItems(client)) as { PayItems?: { EarningsRates?: EarningsRate[] } };
      for (const rate of payItemsResult.PayItems?.EarningsRates ?? []) {
        if (rate.EarningsRateID) earningsRateNames.set(rate.EarningsRateID, rate.Name || "Unnamed rate");
      }
    } catch {
      // Non-fatal -- segments just fall back to "Unknown rate" below.
    }

    // 4. Which employees actually belong to THIS pay run's payroll calendar
    //    (same cross-calendar leakage fix as get_timesheet_approval_check).
    const calendarEmployees = new Map<string, string>();
    if (currentDetail.PayrollCalendarID) {
      const empResult = (await listEmployees(client, {
        where: `PayrollCalendarID==Guid("${currentDetail.PayrollCalendarID}")`,
      })) as { Employees?: Array<{ EmployeeID?: string; FirstName?: string; LastName?: string }> };
      for (const emp of empResult.Employees ?? []) {
        if (!emp.EmployeeID) continue;
        calendarEmployees.set(emp.EmployeeID, [emp.FirstName, emp.LastName].filter(Boolean).join(" ").trim() || "Unknown employee");
      }
    }

    // 5. Timesheet hours per employee, broken out by earnings rate, summed
    //    across each line's daily array -- restricted to calendar employees.
    const timesheetByEmployee = new Map<string, { segments: Map<string, number>; hasNonApproved: boolean; hasApprovedOrProcessed: boolean }>();
    if (periodStart && periodEnd) {
      const startIso = periodStart.toISOString().slice(0, 10);
      const endIso = periodEnd.toISOString().slice(0, 10);
      const tsResult = await client.get<{ Timesheets?: Timesheet[] }>("/Timesheets", {
        where: `StartDate>=DateTime(${startIso.replace(/-/g, ",")})&&EndDate<=DateTime(${endIso.replace(/-/g, ",")})`,
      });
      for (const ts of tsResult.Timesheets ?? []) {
        const employeeId = ts.EmployeeID;
        if (!employeeId || !calendarEmployees.has(employeeId)) continue;
        const entry = timesheetByEmployee.get(employeeId) ?? { segments: new Map<string, number>(), hasNonApproved: false, hasApprovedOrProcessed: false };
        const tsStatus = (ts.Status ?? "").toUpperCase();
        if (APPROVED_TIMESHEET_STATUSES.has(tsStatus)) entry.hasApprovedOrProcessed = true;
        else entry.hasNonApproved = true;
        for (const line of ts.TimesheetLines ?? []) {
          if (!line.EarningsRateID) continue;
          const lineHours = (line.NumberOfUnits ?? []).reduce((sum, n) => sum + (Number(n) || 0), 0);
          entry.segments.set(line.EarningsRateID, (entry.segments.get(line.EarningsRateID) ?? 0) + lineHours);
        }
        timesheetByEmployee.set(employeeId, entry);
      }
    }

    // 6. Payroll hours per employee, broken out by earnings rate -- one
    //    get_payslip-equivalent call per payslip, since the pay run's own
    //    response has no hours at all (see docstring re: no daily data).
    const payslipByEmployee = new Map<string, { name: string; segments: Map<string, number>; hasRateBasedEarningsLine: boolean }>();
    await Promise.all(
      payslips.map(async (slip) => {
        if (!slip.EmployeeID || !slip.PayslipID) return;
        const segments = new Map<string, number>();
        let hasRateBasedEarningsLine = false;
        try {
          const result = (await getPayslip(client, slip.PayslipID)) as { Payslip?: PayslipDetail };
          const earningsLines = result.Payslip?.EarningsLines ?? [];
          hasRateBasedEarningsLine = earningsLines.some((l) => typeof l.RatePerUnit === "number" && l.RatePerUnit > 0);
          const lines = [...earningsLines, ...(result.Payslip?.TimesheetEarningsLines ?? [])];
          for (const line of lines) {
            if (!line.EarningsRateID || typeof line.NumberOfUnits !== "number") continue;
            segments.set(line.EarningsRateID, (segments.get(line.EarningsRateID) ?? 0) + line.NumberOfUnits);
          }
        } catch {
          // leave segments empty -- surfaces as a total of 0, same as a
          // genuinely empty payslip would.
        }
        const name = [slip.FirstName, slip.LastName].filter(Boolean).join(" ").trim() || "Unknown employee";
        payslipByEmployee.set(slip.EmployeeID, { name, segments, hasRateBasedEarningsLine });
      }),
    );

    // 7. Every calendar employee, plus any payslip employee somehow off that
    //    calendar (shouldn't happen, kept defensive).
    const allEmployeeIds = new Set([...calendarEmployees.keys(), ...payslipByEmployee.keys()]);

    const employees = Array.from(allEmployeeIds).map((employeeId) => {
      const ts = timesheetByEmployee.get(employeeId);
      const ps = payslipByEmployee.get(employeeId);
      const name = ps?.name ?? calendarEmployees.get(employeeId) ?? "Unknown employee";

      const tsSegments = ts?.segments ?? new Map<string, number>();
      const psSegments = ps?.segments ?? new Map<string, number>();
      const totalPayrollHours = Array.from(psSegments.values()).reduce((s, v) => s + v, 0);

      // A salaried employee's payslip has a row but zero unit-based segments
      // (its earnings are ANNUALSALARY/FixedAmount lines, not tracked here at
      // all) -- that's "nothing to check" (no_timesheet). An hourly employee
      // (a rate-based EarningsLine, confirmed via CalculationType) with zero
      // payroll hours and no timesheet is a real gap, not a salaried no-op --
      // caught live: an hourly test employee with 0 hours this period was
      // showing as "N/A (salaried)" when nobody had actually submitted their
      // timesheet yet.
      let category: HoursReconciliationCategory;
      if (ts && ps) category = "both";
      else if (ts && !ps) category = "missing_from_payroll";
      else if (totalPayrollHours > 0) category = "paid_without_timesheet";
      else category = ps?.hasRateBasedEarningsLine ? "missing_timesheet" : "no_timesheet";

      const allRateIds = new Set([...tsSegments.keys(), ...psSegments.keys()]);
      let hasUnmappedRate = false;
      const segments = Array.from(allRateIds).map((rateId) => {
        const timesheetHours = tsSegments.get(rateId) ?? 0;
        const payrollHours = psSegments.get(rateId) ?? 0;
        const variance = Math.round((payrollHours - timesheetHours) * 100) / 100;
        const name = earningsRateNames.get(rateId);
        if (!name) hasUnmappedRate = true;
        return {
          earningsRateId: rateId,
          name: name ?? "Unmapped rate",
          timesheetHours: Math.round(timesheetHours * 100) / 100,
          payrollHours: Math.round(payrollHours * 100) / 100,
          variance,
          hasVariance: Math.abs(variance) >= HOURS_EPSILON,
        };
      }).sort((a, b) => a.name.localeCompare(b.name));

      const totalTimesheetHours = Array.from(tsSegments.values()).reduce((s, v) => s + v, 0);
      const totalVariance = Math.round((totalPayrollHours - totalTimesheetHours) * 100) / 100;
      const notApproved = category === "both" && (ts?.hasNonApproved ?? false);
      const hasVariance = category === "both" && Math.abs(totalVariance) >= HOURS_EPSILON;

      return {
        employeeId,
        name,
        category,
        notApproved,
        hasVariance,
        hasUnmappedRate,
        timesheetHours: Math.round(totalTimesheetHours * 100) / 100,
        payrollHours: Math.round(totalPayrollHours * 100) / 100,
        variance: totalVariance,
        segments,
      };
    });

    const categoryRank: Record<HoursReconciliationCategory, number> = {
      both: 0,
      missing_from_payroll: 1,
      paid_without_timesheet: 1,
      missing_timesheet: 1,
      no_timesheet: 2,
    };
    const issueRank = (e: (typeof employees)[number]) =>
      e.category !== "both" ? categoryRank[e.category] : e.notApproved || e.hasVariance || e.hasUnmappedRate ? 0 : 1.5;
    employees.sort((a, b) => issueRank(a) - issueRank(b) || a.name.localeCompare(b.name));

    const allApproved = !employees.some((e) => e.notApproved);
    // Counted over employees actually IN this pay run who were expected to
    // have a timesheet -- excludes genuinely salaried staff ("no_timesheet",
    // never supposed to have one) and "missing_from_payroll" (a timesheet
    // exists but the employee isn't even in this payroll run, a different
    // exception entirely, not part of "how many of payroll's timesheets are
    // approved"). A three-way breakdown (approved/draft/missing) is clearer
    // than a single approved-vs-payroll "match" figure, which read as a false
    // mismatch when some timesheets simply hadn't been submitted yet rather
    // than being rejected.
    const timesheetRelevant = employees.filter((e) => e.category === "both" || e.category === "paid_without_timesheet" || e.category === "missing_timesheet");
    const approvedCount = timesheetRelevant.filter((e) => e.category === "both" && !e.notApproved).length;
    const draftCount = timesheetRelevant.filter((e) => e.category === "both" && e.notApproved).length;
    const missingTimesheetCount = timesheetRelevant.filter((e) => e.category !== "both").length;
    const payrollCount = timesheetRelevant.length;
    const anyUnmappedRate = employees.some((e) => e.hasUnmappedRate);

    return {
      hasPayRun: true,
      payRun: {
        periodText: periodStart && periodEnd ? formatPeriodRange(periodStart, periodEnd) : "N/A",
        status,
        employeeCount: payslips.length,
      },
      allApproved,
      approvedCount,
      draftCount,
      missingTimesheetCount,
      payrollCount,
      anyUnmappedRate,
      employees,
    };
  }

  return { getHoursReconciliation };
})();
xeroCalc.hoursReconciliation = hoursReconciliation;
XERO_CALCS['hours_reconciliation'] = (_client, args, payroll) => hoursReconciliation.getHoursReconciliation(payroll);

// payroll-processing.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const payrollProcessing = (() => {
  // -- Helpers ------------------------------------------------------------------

  /** Parse Xero's /Date(1234567890+offset)/ format. */
  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  /** Format Date as dd-Mmm-yy (per tile display standards). */
  function formatDdMmmYy(d: Date): string {
    const dd  = String(d.getUTCDate()).padStart(2, "0");
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()];
    const yy  = String(d.getUTCFullYear()).slice(2);
    return `${dd}-${mon}-${yy}`;
  }

  /** Format Date as "D-D Mmm" (e.g. "21-27 Sep"). Assumes same month. */
  function formatPeriodRange(start: Date, end: Date): string {
    const sMon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][start.getUTCMonth()];
    const eMon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][end.getUTCMonth()];
    const sD = start.getUTCDate();
    const eD = end.getUTCDate();
    return start.getUTCMonth() === end.getUTCMonth()
      ? `${sD}-${eD} ${sMon}`
      : `${sD} ${sMon} - ${eD} ${eMon}`;
  }

  /** Format Date as "Tue 29 Sep". */
  function formatShortDay(d: Date): string {
    const dow = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getUTCDay()];
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()];
    return `${dow} ${d.getUTCDate()} ${mon}`;
  }

  /** Human-friendly relative day: "Today", "Tomorrow", or "In N days" / "N days ago". */
  function relativeDay(target: Date, now: Date): string {
    const dayMs = 86_400_000;
    const t = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
    const n = Date.UTC(now.getUTCFullYear(),    now.getUTCMonth(),    now.getUTCDate());
    const diff = Math.round((t - n) / dayMs);
    if (diff === 0)  return "Today";
    if (diff === 1)  return "Tomorrow";
    if (diff === -1) return "Yesterday";
    if (diff > 1)    return `In ${diff} days`;
    return `${-diff} days ago`;
  }

  function formatTime(d: Date): string {
    const h    = d.getHours() % 12 || 12;
    const m    = String(d.getMinutes()).padStart(2, "0");
    const ampm = d.getHours() >= 12 ? "PM" : "AM";
    return `${h}:${m} ${ampm}`;
  }

  /** Sum a numeric property across an array, treating missing as 0. */
  function sumBy<T>(items: T[], f: (x: T) => number | undefined): number {
    return items.reduce((s, x) => s + (f(x) ?? 0), 0);
  }

  // -- Main ---------------------------------------------------------------------

  interface PayRun {
    PayRunID?: string;
    PayRunStatus?: string;
    PayRunPeriodStartDate?: string;
    PayRunPeriodEndDate?: string;
    PaymentDate?: string;
    Wages?: number;
    Tax?: number;
    Super?: number;
    NetPay?: number;
    Payslips?: Array<Record<string, unknown>>;
  }

  /**
   * Aggregate the "next" pay run (Draft; otherwise most recent Posted) plus
   * comparison with the previous Posted run, timesheet + leave blockers, and
   * a snapshot of the current payroll processing state for a dashboard tile.
   *
   * Returns null-ish placeholders when the org has no pay runs so the widget
   * can render an empty state cleanly.
   */
  async function getXeroPayrollProcessing(client: PayrollCalcClient): Promise<unknown> {
    // 1. Fetch recent pay runs (list) and split by status
    const payRunsResult = await client.get<{ PayRuns?: PayRun[] }>(
      "/PayRuns",
      { order: "PaymentDate DESC" },
    );
    const allPayRuns = payRunsResult.PayRuns ?? [];

    const drafts = allPayRuns.filter(r => (r.PayRunStatus ?? "").toUpperCase() === "DRAFT");
    const posted = allPayRuns.filter(r => (r.PayRunStatus ?? "").toUpperCase() === "POSTED");

    // "Current" = next unposted draft (earliest payment date), else latest posted
    const draftsSortedAsc = drafts.slice().sort((a, b) => {
      const ap = parseXeroDate(a.PaymentDate)?.getTime() ?? Infinity;
      const bp = parseXeroDate(b.PaymentDate)?.getTime() ?? Infinity;
      return ap - bp;
    });
    const current = draftsSortedAsc[0] ?? posted[0] ?? null;

    if (!current) {
      return {
        hasPayRun:   false,
        updatedTime: formatTime(new Date()),
      };
    }

    // 2. Fetch full detail (Payslips + totals) for current + previous posted
    const currentDetail = current.PayRunID
      ? ((await client.get<{ PayRuns?: PayRun[] }>(`/PayRuns/${current.PayRunID}`)).PayRuns?.[0] ?? current)
      : current;

    const previousPosted = posted.find(r => r.PayRunID !== currentDetail.PayRunID) ?? null;
    const previousDetail = previousPosted?.PayRunID
      ? ((await client.get<{ PayRuns?: PayRun[] }>(`/PayRuns/${previousPosted.PayRunID}`)).PayRuns?.[0] ?? previousPosted)
      : previousPosted;

    // 3. Extract period + payment date + employee count
    const periodStart = parseXeroDate(currentDetail.PayRunPeriodStartDate);
    const periodEnd   = parseXeroDate(currentDetail.PayRunPeriodEndDate);
    const paymentDate = parseXeroDate(currentDetail.PaymentDate);
    const now         = new Date();

    const payslips        = currentDetail.Payslips ?? [];
    const employeeCount   = payslips.length;
    const status          = (currentDetail.PayRunStatus ?? "DRAFT").toUpperCase();
    const statusLabel     = status === "DRAFT" ? "Draft" : status === "POSTED" ? "Posted" : status;

    const periodText      = periodStart && periodEnd ? formatPeriodRange(periodStart, periodEnd) : "N/A";
    const paymentDateText = paymentDate ? formatShortDay(paymentDate) : "N/A";
    const paymentRelative = paymentDate ? relativeDay(paymentDate, now) : null;

    // 4. Totals (fall back to summing payslips if header totals are missing)
    const wages   = currentDetail.Wages   ?? sumBy(payslips, p => p.Wages   as number | undefined);
    const tax     = currentDetail.Tax     ?? sumBy(payslips, p => p.Tax     as number | undefined);
    const superN  = currentDetail.Super   ?? sumBy(payslips, p => p.Super   as number | undefined);
    const netPay  = currentDetail.NetPay  ?? sumBy(payslips, p => p.NetPay  as number | undefined);

    // 5. vs last run comparison (Net pay delta %)
    const previousNetPay = previousDetail?.NetPay
      ?? sumBy(previousDetail?.Payslips ?? [], p => p.NetPay as number | undefined);
    let vsLastRunPct: number | null = null;
    let vsLastRunTone: "success" | "warning" | "muted" = "muted";
    if (previousNetPay > 0) {
      vsLastRunPct  = Math.round(((netPay - previousNetPay) / previousNetPay) * 1000) / 10;
      vsLastRunTone = vsLastRunPct >= 0 ? "success" : "warning";
    }

    // 6. Timesheets: pull all for the current period and count APPROVED / DRAFT
    //    Only meaningful if we know the period.
    let approvedTimesheets = 0;
    let draftTimesheets    = 0;
    if (periodStart && periodEnd) {
      const startIso = periodStart.toISOString().slice(0, 10);
      const endIso   = periodEnd.toISOString().slice(0, 10);
      const tsResult = await client.get<{ Timesheets?: Array<Record<string, unknown>> }>(
        "/Timesheets",
        { where: `StartDate>=DateTime(${startIso.replace(/-/g, ",")})&&EndDate<=DateTime(${endIso.replace(/-/g, ",")})` },
      );
      for (const ts of tsResult.Timesheets ?? []) {
        const s = ((ts.Status as string) ?? "").toUpperCase();
        if (s === "APPROVED") approvedTimesheets++;
        else if (s === "DRAFT") draftTimesheets++;
      }
    }

    // 7. Leave applications awaiting approval
    let leaveAwaiting = 0;
    try {
      const laResult = await client.get<{ LeaveApplications?: Array<Record<string, unknown>> }>(
        "/LeaveApplications",
        { where: 'Status=="AWAITINGAPPROVAL"' },
      );
      leaveAwaiting = (laResult.LeaveApplications ?? []).length;
    } catch {
      leaveAwaiting = 0;
    }

    // 8. Build blockers list
    const blockers: Array<{ id: string; text: string }> = [];
    if (draftTimesheets > 0) {
      blockers.push({
        id:   "draft-timesheets",
        text: `${draftTimesheets} timesheet${draftTimesheets === 1 ? "" : "s"} in draft`,
      });
    }
    if (leaveAwaiting > 0) {
      blockers.push({
        id:   "leave-awaiting",
        text: `${leaveAwaiting} leave application${leaveAwaiting === 1 ? "" : "s"} awaiting approval`,
      });
    }

    // 9. Last posted run summary
    const lastRunPaymentDate = previousDetail
      ? parseXeroDate((previousDetail.PaymentDate as string | undefined) ?? undefined)
      : null;
    const lastRunText = lastRunPaymentDate ? `Last run ${formatDdMmmYy(lastRunPaymentDate)}` : null;

    return {
      hasPayRun: true,
      payRun: {
        periodText,
        paymentDateText,
        paymentRelative,
        employeeCount,
        status,
        statusLabel,
      },
      totals: {
        wages:  Math.round(wages  * 100) / 100,
        tax:    Math.round(tax    * 100) / 100,
        super:  Math.round(superN * 100) / 100,
        netPay: Math.round(netPay * 100) / 100,
      },
      vsLastRun: {
        pct:      vsLastRunPct,
        tone:     vsLastRunTone,
        label:    vsLastRunPct !== null
          ? `${vsLastRunPct >= 0 ? "+" : ""}${vsLastRunPct}%`
          : "N/A",
      },
      timesheets: {
        approved:      approvedTimesheets,
        total:         employeeCount,
        progressLabel: `${approvedTimesheets} / ${employeeCount}`,
        progressPct:   employeeCount > 0
          ? Math.round((approvedTimesheets / employeeCount) * 100)
          : 0,
      },
      blockers,
      lastRunText,
      updatedTime: formatTime(new Date()),
    };
  }

  return { getXeroPayrollProcessing };
})();
xeroCalc.payrollProcessing = payrollProcessing;
XERO_CALCS['payroll_processing'] = (_client, args, payroll) => payrollProcessing.getXeroPayrollProcessing(payroll);

// payroll-readiness.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const payrollReadiness = (() => {
  const { getEmployee, listEmployees, listLeaveApplications } = payrollApi;
  interface HomeAddress {
    AddressLine1?: string;
    Region?: string;
  }
  interface BankAccount {
    AccountNumber?: string;
  }
  interface TaxDeclaration {
    TaxFileNumber?: string;
    TFNExemptionType?: string;
    EmploymentBasis?: string;
    ResidencyStatus?: string;
    AustralianResidentForTaxPurposes?: boolean;
  }
  interface LeaveBalance {
    LeaveName?: string;
    LeaveTypeID?: string;
    NumberOfUnits?: number;
  }
  interface Employee {
    EmployeeID?: string;
    FirstName?: string;
    LastName?: string;
    Status?: string;
    DateOfBirth?: string;
    TerminationDate?: string;
    HomeAddress?: HomeAddress;
    BankAccounts?: BankAccount[];
    TaxDeclaration?: TaxDeclaration;
    OrdinaryEarningsRateID?: string;
    PayrollCalendarID?: string;
    LeaveBalances?: LeaveBalance[];
  }

  interface LeavePeriod {
    NumberOfUnits?: number;
    LeavePeriodStatus?: string;
  }
  interface LeaveApplication {
    EmployeeID?: string;
    LeaveTypeID?: string;
    Title?: string;
    LeavePeriods?: LeavePeriod[];
  }

  /**
   * "Payroll Readiness Check" -- read-only, no writes. For every employee
   * (active or terminated -- a terminated employee's final pay needs the
   * same complete record as a new hire's first pay), checks:
   *
   * 1. Record completeness: home address (with a region/state -- required
   *    per Xero's own Employee creation rules), date of birth, a tax
   *    declaration with either a TFN or an exemption type plus an
   *    employment basis and residency status, at least one bank account,
   *    an OrdinaryEarningsRateID, and a PayrollCalendarID. The latter two
   *    are easy to miss but block leave accrual and pay-run inclusion
   *    entirely if absent (confirmed live while building the Provision
   *    Journal Drafts tool's test data this session). list_employees only
   *    returns a summary -- confirmed live, HomeAddress/TaxDeclaration/
   *    BankAccounts/LeaveBalances are absent from it entirely even when
   *    populated on the employee -- so completeness has to be checked
   *    against get_employee's full detail per employee, one call each,
   *    same reasoning as get_leave_provision_summary's own per-employee
   *    fetch.
   * 2. Leave needing a decision: any LeavePeriod still in REQUESTED status
   *    (Xero's real statuses are SCHEDULED/PROCESSED/REQUESTED/REJECTED --
   *    there's no application-level "confirmed" flag, it lives per period)
   *    is unconfirmed by definition. Separately, if the REQUESTED units for
   *    a leave type exceed what's left in that employee's current balance,
   *    that's flagged as `exceedsBalance: true` -- paying it would need an
   *    explicit decision, not an automatic approval.
   *
   * This tool makes NO changes -- it's a checklist, not a gate. Powers the
   * Payroll Readiness Check tile.
   */
  async function getPayrollReadinessCheck(client: PayrollCalcClient): Promise<unknown> {
    const employeesResult = (await listEmployees(client)) as { Employees?: Employee[] };
    const employees = employeesResult.Employees ?? [];

    const leaveAppsResult = (await listLeaveApplications(client)) as { LeaveApplications?: LeaveApplication[] };
    const leaveApps = leaveAppsResult.LeaveApplications ?? [];

    // Pending (REQUESTED) units per employee+leaveType, summed across every
    // application/period that's still in that status.
    const pendingByEmployeeAndType = new Map<string, { leaveTypeId: string; title: string; units: number }>();
    for (const app of leaveApps) {
      if (!app.EmployeeID || !app.LeaveTypeID) continue;
      const requestedUnits = (app.LeavePeriods ?? [])
        .filter((p) => (p.LeavePeriodStatus ?? "").toUpperCase() === "REQUESTED")
        .reduce((sum, p) => sum + (Number(p.NumberOfUnits) || 0), 0);
      if (requestedUnits <= 0) continue;
      const key = `${app.EmployeeID}::${app.LeaveTypeID}`;
      const entry = pendingByEmployeeAndType.get(key) ?? { leaveTypeId: app.LeaveTypeID, title: app.Title || "Leave", units: 0 };
      entry.units += requestedUnits;
      pendingByEmployeeAndType.set(key, entry);
    }

    const rows = await Promise.all(employees.map(async (summary) => {
      const employeeId = summary.EmployeeID ?? "";
      const name = [summary.FirstName, summary.LastName].filter(Boolean).join(" ").trim() || "Unknown employee";

      let emp: Employee = summary;
      if (employeeId) {
        try {
          const detail = (await getEmployee(client, employeeId)) as { Employees?: Employee[] };
          emp = detail.Employees?.[0] ?? summary;
        } catch {
          // Fall back to the list summary -- still flags the easy-to-check
          // fields (OrdinaryEarningsRateID, PayrollCalendarID) even if the
          // detail fetch itself failed for this one employee.
        }
      }

      const isTerminated = (emp.Status ?? "").toUpperCase() === "TERMINATED" || Boolean(emp.TerminationDate);

      const missingFields: string[] = [];
      if (!emp.HomeAddress?.AddressLine1 || !emp.HomeAddress?.Region) missingFields.push("Home address");
      if (!emp.DateOfBirth) missingFields.push("Date of birth");
      const tax = emp.TaxDeclaration;
      if (!tax) missingFields.push("Tax declaration");
      else {
        if (!tax.TaxFileNumber && !tax.TFNExemptionType) missingFields.push("TFN or exemption");
        if (!tax.EmploymentBasis) missingFields.push("Employment basis");
        if (!tax.ResidencyStatus && tax.AustralianResidentForTaxPurposes == null) missingFields.push("Residency status");
      }
      if (!emp.BankAccounts || emp.BankAccounts.length === 0) missingFields.push("Bank account");
      if (!emp.OrdinaryEarningsRateID) missingFields.push("Ordinary earnings rate");
      if (!emp.PayrollCalendarID) missingFields.push("Payroll calendar");
      if (isTerminated && !emp.TerminationDate) missingFields.push("Termination date");

      const balanceByType = new Map<string, number>();
      for (const lb of emp.LeaveBalances ?? []) {
        if (lb.LeaveTypeID) balanceByType.set(lb.LeaveTypeID, Number(lb.NumberOfUnits) || 0);
      }

      const pendingLeave = Array.from(pendingByEmployeeAndType.entries())
        .filter(([key]) => key.startsWith(`${employeeId}::`))
        .map(([, entry]) => {
          const balance = balanceByType.get(entry.leaveTypeId) ?? 0;
          return {
            leaveTypeId: entry.leaveTypeId,
            title: entry.title,
            requestedUnits: Math.round(entry.units * 100) / 100,
            currentBalance: Math.round(balance * 100) / 100,
            exceedsBalance: entry.units > balance,
          };
        });

      const hasPendingLeave = pendingLeave.length > 0;
      const hasBalanceConflict = pendingLeave.some((p) => p.exceedsBalance);
      const ready = missingFields.length === 0 && !hasPendingLeave;

      return {
        employeeId,
        name,
        isTerminated,
        ready,
        missingFields,
        hasPendingLeave,
        hasBalanceConflict,
        pendingLeave,
      };
    }));

    rows.sort((a, b) => {
      const rank = (r: (typeof rows)[number]) => (r.hasBalanceConflict ? 0 : !r.ready ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

    return {
      employeeCount: rows.length,
      readyCount: rows.filter((r) => r.ready).length,
      notReadyCount: rows.filter((r) => !r.ready).length,
      balanceConflictCount: rows.filter((r) => r.hasBalanceConflict).length,
      employees: rows,
    };
  }

  return { getPayrollReadinessCheck };
})();
xeroCalc.payrollReadiness = payrollReadiness;
XERO_CALCS['payroll_readiness'] = (_client, args, payroll) => payrollReadiness.getPayrollReadinessCheck(payroll);

// super-reconciliation.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const superReconciliation = (() => {
  const { getPayRun, getPayslip, listPayRuns } = payrollApi;
  // -- Helpers (duplicated from leave-provision.ts/hours-reconciliation.ts
  // rather than shared: each of this plugin's dashboard aggregates
  // intentionally stays independent of the others' evolution) ---------------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatPeriodRange(start: Date | null, end: Date | null): string | null {
    if (!start || !end) return null;
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const sMon = months[start.getUTCMonth()];
    const eMon = months[end.getUTCMonth()];
    const sD = start.getUTCDate();
    const eD = end.getUTCDate();
    return start.getUTCMonth() === end.getUTCMonth() ? `${sD}-${eD} ${sMon}` : `${sD} ${sMon} - ${eD} ${eMon}`;
  }

  // Mirrors get_account_movement's own window exactly (today, or a given
  // asOfDate, back to the end of the prior calendar month) so the two tools'
  // numbers are comparable apples-to-apples -- same reasoning as that tool's
  // own doc comment about avoiding two differently-dated calls that would
  // silently overwrite each other in the dashboard's per-tool state model.
  function lastDayOfPreviousMonth(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 0);
  }

  function toLocalIso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  type Args = { asOfDate?: string };

  interface PayRunSummary {
    PayRunID?: string;
    PayRunStatus?: string;
    PaymentDate?: string;
    PayRunPeriodStartDate?: string;
    PayRunPeriodEndDate?: string;
  }
  interface PayRunDetail extends PayRunSummary {
    Payslips?: Array<{ EmployeeID?: string; PayslipID?: string }>;
  }
  interface SuperannuationLine {
    Amount?: number;
    LiabilityAccountCode?: string;
    ContributionType?: string;
    CalculationType?: string;
  }
  interface PayslipDetail {
    SuperannuationLines?: SuperannuationLine[];
  }

  /**
   * "Super Reconciliation" -- the payroll side. Xero's Payroll AU API has no
   * concept of a superannuation "batch" (the Auto Super feature that bundles
   * contributions and pays them to funds is UI/backend-only -- confirmed
   * against the public API surface, no SuperannuationBatch or
   * SuperFundPayment resource exists). This substitutes the closest real
   * equivalent: each POSTED pay run within the window, with its own total
   * super contribution, stands in as a "batch" -- disclosed to the caller via
   * each batch's own `payRunId`/`paymentDate` rather than implying it reflects
   * an actual fund payment batch.
   *
   * For every payslip in every POSTED pay run whose PaymentDate falls within
   * the window (today, or a given asOfDate, back to the end of the prior
   * calendar month -- same window as get_account_movement, so a tile can
   * compare this tool's totalAccrued directly against that tool's
   * `movement` for the same liability account), sums each SuperannuationLine's
   * real Amount, grouped by its LiabilityAccountCode (the exact GL account
   * each contribution posts to -- there can be more than one if an org has
   * changed its default super liability account, or set a different one on
   * some employees/pay items).
   */
  async function getSuperContributionSummary(
    client: PayrollCalcClient,
    args: Args,
  ): Promise<unknown> {
    const asOf = args.asOfDate ? new Date(args.asOfDate) : new Date();
    const windowStart = lastDayOfPreviousMonth(asOf);

    const payRunsResult = (await listPayRuns(client, { where: 'PayRunStatus=="POSTED"', order: "PaymentDate DESC" })) as {
      PayRuns?: PayRunSummary[];
    };
    const inWindow = (payRunsResult.PayRuns ?? []).filter((r) => {
      const d = parseXeroDate(r.PaymentDate);
      return d !== null && d > windowStart && d <= asOf;
    });

    const batches = await Promise.all(
      inWindow.map(async (run) => {
        let payslipIds: string[] = [];
        let periodLabel: string | null = null;
        try {
          const detail = ((await getPayRun(client, run.PayRunID!)) as { PayRuns?: PayRunDetail[] }).PayRuns?.[0];
          payslipIds = (detail?.Payslips ?? []).map((p) => p.PayslipID).filter((id): id is string => Boolean(id));
          periodLabel = formatPeriodRange(
            parseXeroDate(detail?.PayRunPeriodStartDate ?? run.PayRunPeriodStartDate),
            parseXeroDate(detail?.PayRunPeriodEndDate ?? run.PayRunPeriodEndDate),
          );
        } catch {
          // Pay run detail fetch failed -- report this batch with zero
          // payslips found rather than failing the whole summary.
        }

        let totalSuper = 0;
        const byLiabilityAccount = new Map<string, number>();
        for (const payslipId of payslipIds) {
          try {
            const slip = ((await getPayslip(client, payslipId)) as { Payslip?: PayslipDetail }).Payslip;
            for (const line of slip?.SuperannuationLines ?? []) {
              const amt = Number(line.Amount) || 0;
              totalSuper += amt;
              const code = line.LiabilityAccountCode || "unknown";
              byLiabilityAccount.set(code, (byLiabilityAccount.get(code) ?? 0) + amt);
            }
          } catch {
            // One unreadable payslip shouldn't drop the whole batch's total.
          }
        }

        return {
          payRunId: run.PayRunID ?? "",
          periodLabel,
          paymentDate: run.PaymentDate ? toLocalIso(parseXeroDate(run.PaymentDate)!) : null,
          totalSuper: round2(totalSuper),
          byLiabilityAccount: Array.from(byLiabilityAccount.entries()).map(([accountCode, total]) => ({
            accountCode,
            total: round2(total),
          })),
        };
      }),
    );

    const liabilityTotals = new Map<string, number>();
    for (const b of batches) for (const l of b.byLiabilityAccount) {
      liabilityTotals.set(l.accountCode, (liabilityTotals.get(l.accountCode) ?? 0) + l.total);
    }
    const liabilityAccounts = Array.from(liabilityTotals.entries())
      .map(([accountCode, total]) => ({ accountCode, total: round2(total) }))
      .sort((a, b) => b.total - a.total);

    return {
      windowStart: toLocalIso(windowStart),
      asOfDate: toLocalIso(asOf),
      totalAccrued: round2(batches.reduce((s, b) => s + b.totalSuper, 0)),
      // The liability account code most of this window's super posted to --
      // what a tile should pass to get_account_movement to compare against
      // the actual GL balance movement. Null when no super was found at all.
      primaryLiabilityAccountCode: liabilityAccounts[0]?.accountCode ?? null,
      liabilityAccounts,
      batches: batches.sort((a, b) => (b.paymentDate ?? "").localeCompare(a.paymentDate ?? "")),
    };
  }

  return { getSuperContributionSummary };
})();
xeroCalc.superReconciliation = superReconciliation;
XERO_CALCS['super_reconciliation'] = (_client, args, payroll) => superReconciliation.getSuperContributionSummary(payroll, args as { asOfDate?: string });

// timesheet-approval-check.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const timesheetApprovalCheck = (() => {
  const { getPayslip, listEmployees } = payrollApi;
  // -- Helpers (duplicated from payroll-processing.ts rather than shared: both
  // are small, self-contained, and this aggregate's "current pay run" pick
  // intentionally stays independent of that dashboard's own evolution) --------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatPeriodRange(start: Date, end: Date): string {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const sMon = months[start.getUTCMonth()];
    const eMon = months[end.getUTCMonth()];
    const sD = start.getUTCDate();
    const eD = end.getUTCDate();
    return start.getUTCMonth() === end.getUTCMonth() ? `${sD}-${eD} ${sMon}` : `${sD} ${sMon} - ${eD} ${eMon}`;
  }

  interface PayRun {
    PayRunID?: string;
    PayRunStatus?: string;
    PayRunPeriodStartDate?: string;
    PayRunPeriodEndDate?: string;
    PaymentDate?: string;
    PayrollCalendarID?: string;
    Payslips?: Array<{ EmployeeID?: string; PayslipID?: string; FirstName?: string; LastName?: string }>;
  }

  interface Timesheet {
    EmployeeID?: string;
    Status?: string;
    Hours?: number;
  }

  interface PayslipEarningsLine {
    NumberOfUnits?: number;
    FixedAmount?: number;
  }

  interface PayslipDetail {
    // Confirmed live: a payslip whose hours came from an approved timesheet
    // carries them under TimesheetEarningsLines, NOT EarningsLines (that one
    // is empty for a timesheet-linked payslip) — EarningsLines only holds
    // non-timesheet lines (a salaried pay-template line, allowances, etc).
    // Both must be summed to get an employee's real total payroll hours.
    EarningsLines?: PayslipEarningsLine[];
    TimesheetEarningsLines?: PayslipEarningsLine[];
  }

  // The structural relationship between an employee's timesheet(s) and their
  // payslip for this pay run — mutually exclusive. "not approved" and "has a
  // variance" are SEPARATE, independently-true flags layered on top of
  // "both" (see the employee row shape below), not additional categories:
  // an employee can be both not-approved AND have a hours variance at once
  // (e.g. a Draft timesheet whose hours differ from an already-built
  // payslip), and both must be shown, not just whichever was checked first.
  type TimesheetCheckCategory = "both" | "missing_from_payroll" | "paid_without_timesheet" | "no_timesheet";

  const HOURS_EPSILON = 0.01;
  // Only these two Xero timesheet statuses count as "approved" for the
  // source-vs-payroll COUNT check — Draft/Declined/Pending (anything else)
  // do not, even though a Draft timesheet's hours still feed the per-employee
  // variance comparison above.
  const APPROVED_TIMESHEET_STATUSES = new Set(["APPROVED", "PROCESSED"]);

  /**
   * Per-employee row comparing approved-timesheet hours against the hours
   * actually recorded on that employee's payslip for the "next" pay run
   * (Draft if any, else most recent Posted) — the real "prove hours in
   * payroll match the approved time source before the pay run is built"
   * check, not just an aggregate approval-progress count.
   *
   * Confirmed live against a real AU Payroll org before building this (and
   * corrected once more after an independent audit against the real Xero UI
   * caught two real bugs — see the two numbered notes below):
   * - Timesheets carry a pre-summed `Hours` total (all earnings rates
   *   combined) and a `Status` of DRAFT/APPROVED/PROCESSED.
   * - A pay run's own /PayRuns/{id} response has NO hours at all (dollar
   *   totals only) — hours only exist on the individual payslip's earnings
   *   lines. This is why this aggregate fetches one get_payslip-equivalent
   *   call per payslip rather than reading hours off the pay run response.
   * - (1) A timesheet-linked payslip's hours live in TimesheetEarningsLines,
   *   separately from EarningsLines (which is empty for a timesheet-linked
   *   payslip, and only holds non-timesheet lines like a salaried pay
   *   template). Both must be summed — the first version only read
   *   EarningsLines, so every timesheet-linked employee showed 0 payroll
   *   hours and a false "mismatch".
   * - (2) A plain `/Timesheets?where=StartDate>=...` date-range query returns
   *   EVERY employee's timesheets in that window regardless of which pay run
   *   or payroll calendar they belong to. An employee on a different
   *   (e.g. weekly) calendar whose timesheet happens to fall inside this pay
   *   run's date range would wrongly show as "missing_from_payroll". Fixed
   *   by first resolving which employees actually belong to this pay run's
   *   PayrollCalendarID (list_employees where=PayrollCalendarID==Guid(...))
   *   and only considering timesheets for those employees.
   * - A salaried employee with no unit-based earnings at all has no
   *   timesheet hours to compare and is reported as "no_timesheet", not a
   *   mismatch.
   *
   * Corrected a second time after a further independent audit:
   * - (3) An employee can have MORE THAN ONE exception at once — e.g. a
   *   Draft (not-approved) timesheet whose hours also don't match the
   *   payslip. The first version only ever reported one status per employee
   *   (whichever branch matched first), silently hiding a real variance
   *   behind "not_approved". Each row now carries `notApproved` and
   *   `hasVariance` as independent booleans on top of its structural
   *   `category`, so both can be true together.
   * - (4) "Counts match" is a literal COUNT of timesheets with status
   *   Approved or Processed (Draft/Declined/Pending don't count) against the
   *   number of employees in this pay run — not a presence/absence check
   *   across the per-employee rows. A Draft timesheet now correctly makes
   *   the header counts MISMATCH (that employee isn't counted as "approved"
   *   yet), even though they're still present on both sides for their own
   *   row's purposes.
   * - Added an explicit "paid_without_timesheet" category (an employee in
   *   the pay run with real unit-based payroll hours but no timesheet at
   *   all for the period) — previously labeled "missing_timesheet", renamed
   *   for a clearer tile message.
   */
  async function getTimesheetApprovalCheck(client: PayrollCalcClient): Promise<unknown> {
    // 1. Pick the "current" pay run: earliest-payment-date Draft, else most
    //    recent Posted — same selection rule as the Payroll Processing tile.
    const payRunsResult = await client.get<{ PayRuns?: PayRun[] }>("/PayRuns", { order: "PaymentDate DESC" });
    const allPayRuns = payRunsResult.PayRuns ?? [];
    const drafts = allPayRuns.filter((r) => (r.PayRunStatus ?? "").toUpperCase() === "DRAFT");
    const posted = allPayRuns.filter((r) => (r.PayRunStatus ?? "").toUpperCase() === "POSTED");
    const draftsSortedAsc = drafts.slice().sort((a, b) => {
      const ap = parseXeroDate(a.PaymentDate)?.getTime() ?? Infinity;
      const bp = parseXeroDate(b.PaymentDate)?.getTime() ?? Infinity;
      return ap - bp;
    });
    const current = draftsSortedAsc[0] ?? posted[0] ?? null;

    if (!current?.PayRunID) {
      return { hasPayRun: false };
    }

    // 2. Full pay run detail (Payslips list).
    const currentDetail = (await client.get<{ PayRuns?: PayRun[] }>(`/PayRuns/${current.PayRunID}`)).PayRuns?.[0] ?? current;
    const periodStart = parseXeroDate(currentDetail.PayRunPeriodStartDate);
    const periodEnd = parseXeroDate(currentDetail.PayRunPeriodEndDate);
    const status = (currentDetail.PayRunStatus ?? "DRAFT").toUpperCase();
    const payslips = currentDetail.Payslips ?? [];

    // 3. Resolve which employees actually belong to THIS pay run's payroll
    //    calendar — a plain date-range timesheet query returns every
    //    employee's timesheets in that window regardless of calendar, which
    //    wrongly pulls in employees paid on a different (e.g. weekly)
    //    calendar whose timesheet period happens to overlap. This also gives
    //    us every calendar employee's name, so no per-employee lookup is
    //    needed later even for an employee with no payslip yet.
    const calendarEmployees = new Map<string, string>();
    if (currentDetail.PayrollCalendarID) {
      const empResult = (await listEmployees(client, {
        where: `PayrollCalendarID==Guid("${currentDetail.PayrollCalendarID}")`,
      })) as { Employees?: Array<{ EmployeeID?: string; FirstName?: string; LastName?: string }> };
      for (const emp of empResult.Employees ?? []) {
        if (!emp.EmployeeID) continue;
        calendarEmployees.set(emp.EmployeeID, [emp.FirstName, emp.LastName].filter(Boolean).join(" ").trim() || "Unknown employee");
      }
    }

    // 4. Timesheets overlapping the pay run's period, summed per employee —
    //    restricted to employees on this pay run's own calendar (see above).
    //    Tracks two independent facts per employee: whether ANY of their
    //    timesheets isn't Approved/Processed (feeds `notApproved` + the
    //    allApproved rollup) and whether at least ONE is Approved/Processed
    //    (feeds the separate approved-vs-payroll COUNT check). An employee
    //    can be both-true at once (e.g. one Draft + one Approved timesheet).
    const timesheetsByEmployee = new Map<string, { hours: number; hasNonApproved: boolean; hasApprovedOrProcessed: boolean }>();
    if (periodStart && periodEnd) {
      const startIso = periodStart.toISOString().slice(0, 10);
      const endIso = periodEnd.toISOString().slice(0, 10);
      const tsResult = await client.get<{ Timesheets?: Timesheet[] }>("/Timesheets", {
        where: `StartDate>=DateTime(${startIso.replace(/-/g, ",")})&&EndDate<=DateTime(${endIso.replace(/-/g, ",")})`,
      });
      for (const ts of tsResult.Timesheets ?? []) {
        const employeeId = ts.EmployeeID;
        if (!employeeId || !calendarEmployees.has(employeeId)) continue;
        const entry = timesheetsByEmployee.get(employeeId) ?? { hours: 0, hasNonApproved: false, hasApprovedOrProcessed: false };
        entry.hours += Number(ts.Hours ?? 0);
        const tsStatus = (ts.Status ?? "").toUpperCase();
        if (APPROVED_TIMESHEET_STATUSES.has(tsStatus)) entry.hasApprovedOrProcessed = true;
        else entry.hasNonApproved = true;
        timesheetsByEmployee.set(employeeId, entry);
      }
    }

    // 5. Payroll hours per employee — one get_payslip-equivalent call per
    //    payslip, since the pay run's own response has no hours at all.
    //    Sums BOTH EarningsLines and TimesheetEarningsLines (see docstring).
    const payslipByEmployee = new Map<string, { name: string; hours: number }>();
    await Promise.all(
      payslips.map(async (slip) => {
        if (!slip.EmployeeID || !slip.PayslipID) return;
        let hours = 0;
        try {
          const result = (await getPayslip(client, slip.PayslipID)) as { Payslip?: PayslipDetail };
          const lines = [...(result.Payslip?.EarningsLines ?? []), ...(result.Payslip?.TimesheetEarningsLines ?? [])];
          for (const line of lines) {
            if (typeof line.NumberOfUnits === "number") hours += line.NumberOfUnits;
          }
        } catch {
          hours = 0;
        }
        const name = [slip.FirstName, slip.LastName].filter(Boolean).join(" ").trim() || "Unknown employee";
        payslipByEmployee.set(slip.EmployeeID, { name, hours });
      }),
    );

    // 6. Every calendar employee, plus any payslip employee somehow off that
    //    calendar (shouldn't happen, kept defensive rather than dropping
    //    real payroll data silently).
    const allEmployeeIds = new Set([...calendarEmployees.keys(), ...payslipByEmployee.keys()]);

    const employees = Array.from(allEmployeeIds).map((employeeId) => {
      const ts = timesheetsByEmployee.get(employeeId);
      const ps = payslipByEmployee.get(employeeId);
      const timesheetHours = ts?.hours ?? 0;
      const payrollHours = ps?.hours ?? 0;
      const name = ps?.name ?? calendarEmployees.get(employeeId) ?? "Unknown employee";

      let category: TimesheetCheckCategory;
      if (ts && ps) category = "both";
      else if (ts && !ps) category = "missing_from_payroll";
      else if (!ts && payrollHours > 0) category = "paid_without_timesheet";
      else category = "no_timesheet";

      // Only meaningful (and only ever true) within the "both" category —
      // an employee missing from one side entirely has a single, already
      // self-explanatory category instead of a separate approval/variance
      // verdict layered on top of it.
      const notApproved = category === "both" && (ts?.hasNonApproved ?? false);
      const variance = Math.round((payrollHours - timesheetHours) * 100) / 100;
      const hasVariance = category === "both" && Math.abs(variance) >= HOURS_EPSILON;

      return {
        employeeId,
        name,
        timesheetHours: Math.round(timesheetHours * 100) / 100,
        payrollHours: Math.round(payrollHours * 100) / 100,
        variance,
        category,
        notApproved,
        hasVariance,
      };
    });

    // Stable order: issues first (not approved and/or variance, then
    // missing-on-one-side), then clean matches, then n/a — so the reviewer
    // sees problems first.
    const categoryRank: Record<TimesheetCheckCategory, number> = {
      both: 0, // sub-ordered below by whether it actually has an issue
      missing_from_payroll: 1,
      paid_without_timesheet: 1,
      no_timesheet: 2,
    };
    const issueRank = (e: (typeof employees)[number]) =>
      e.category !== "both" ? categoryRank[e.category] : e.notApproved || e.hasVariance ? 0 : 1.5;
    employees.sort((a, b) => issueRank(a) - issueRank(b) || a.name.localeCompare(b.name));

    // An employee is only a real approval problem if they have an actual
    // non-approved (Draft/Declined/Pending) timesheet — an employee with NO
    // timesheet at all ("paid_without_timesheet") is a different, separate
    // problem and must not also flip this to false.
    const allApproved = !employees.some((e) => e.notApproved);

    // "Counts match" is a literal count: timesheets with status Approved or
    // Processed (per employee, at least one) vs employees in this pay run —
    // NOT a presence/absence check across the per-employee rows. A Draft
    // timesheet doesn't count toward "approved" even though that employee is
    // still fully present on both sides for their own row's purposes, so
    // this can — correctly — show a mismatch even when every employee has a
    // row with both a timesheet and a payslip.
    const approvedCount = Array.from(timesheetsByEmployee.values()).filter((t) => t.hasApprovedOrProcessed).length;
    const payrollCount = payslips.length;
    const countsMatch = approvedCount === payrollCount;

    return {
      hasPayRun: true,
      payRun: {
        periodText: periodStart && periodEnd ? formatPeriodRange(periodStart, periodEnd) : "N/A",
        status,
        employeeCount: payrollCount,
      },
      allApproved,
      allMatched: countsMatch,
      approvedCount,
      payrollCount,
      employees,
    };
  }

  return { getTimesheetApprovalCheck };
})();
xeroCalc.timesheetApprovalCheck = timesheetApprovalCheck;
XERO_CALCS['timesheet_approval_check'] = (_client, args, payroll) => timesheetApprovalCheck.getTimesheetApprovalCheck(payroll);

// account-movement.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const accountMovement = (() => {
  // reports.ts getTrialBalance, as on our Xero server.
  const getTrialBalance = (client: CalcClient, args: { date?: string } = {}): Promise<unknown> => client.getReport("TrialBalance", args);
  type Args = { accountCode: string; asOfDate?: string };

  interface TrialBalanceCell {
    Value?: string;
  }
  interface TrialBalanceRow {
    RowType?: string;
    Rows?: TrialBalanceRow[];
    Cells?: TrialBalanceCell[];
  }
  interface TrialBalanceReport {
    Reports?: Array<{ Rows?: TrialBalanceRow[] }>;
  }

  /**
   * Trial Balance row titles are "<Account Name> (<Code>)" -- confirmed live,
   * e.g. "Sales (200)". Matching on the trailing "(code)" rather than a name
   * substring avoids ambiguity between similarly-named accounts.
   */
  function findAccountRow(rows: TrialBalanceRow[] | undefined, accountCode: string): { name: string; debit: number; credit: number } | null {
    for (const row of rows ?? []) {
      if (row.RowType === "Row" && row.Cells?.length) {
        const title = row.Cells[0]?.Value ?? "";
        const match = title.match(/\(([^()]+)\)\s*$/);
        if (match && match[1] === accountCode) {
          const debit = Number(row.Cells[1]?.Value) || 0;
          const credit = Number(row.Cells[2]?.Value) || 0;
          return { name: title.replace(/\s*\([^()]+\)\s*$/, "").trim(), debit, credit };
        }
      }
      if (row.Rows) {
        const found = findAccountRow(row.Rows, accountCode);
        if (found) return found;
      }
    }
    return null;
  }

  function lastDayOfPreviousMonth(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 0);
  }

  function toLocalIso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  /**
   * Reads one account's Trial Balance position at two points in time (today,
   * or a given asOfDate, vs the end of the prior calendar month) and returns
   * the movement between them. Exists so a tile can compare a GL account's
   * actual balance movement against a payroll-side target (e.g. a leave
   * provision) WITHOUT two widget-level calls to the same get_trial_balance
   * tool -- the dashboard's state model keys a tool's result by <mcp>.<tool>
   * only, so two calls with different dates would silently overwrite each
   * other. Wrapping both calls in one tool sidesteps that entirely.
   *
   * Debit/Credit come back in separate columns on the report; `balance` is
   * reported as Credit - Debit (the standard sign convention for a
   * liability/equity/revenue account's normal balance), with the raw
   * debit/credit also included so nothing is hidden behind that assumption.
   */
  async function getAccountMovement(
    client: CalcClient,
    args: Args,
  ): Promise<unknown> {
    const asOf = args.asOfDate ? new Date(args.asOfDate) : new Date();
    const prior = lastDayOfPreviousMonth(asOf);
    const asOfIso = toLocalIso(asOf);
    const priorIso = toLocalIso(prior);

    const [currentReport, priorReport] = await Promise.all([
      getTrialBalance(client, { date: asOfIso }) as Promise<TrialBalanceReport>,
      getTrialBalance(client, { date: priorIso }) as Promise<TrialBalanceReport>,
    ]);

    const current = findAccountRow(currentReport.Reports?.[0]?.Rows, args.accountCode);
    const prior_ = findAccountRow(priorReport.Reports?.[0]?.Rows, args.accountCode);

    const currentBalance = current ? current.credit - current.debit : 0;
    const priorBalance = prior_ ? prior_.credit - prior_.debit : 0;

    return {
      accountCode: args.accountCode,
      accountName: current?.name ?? prior_?.name ?? null,
      accountFound: Boolean(current || prior_),
      asOfDate: asOfIso,
      priorDate: priorIso,
      current: { debit: current?.debit ?? 0, credit: current?.credit ?? 0, balance: Math.round(currentBalance * 100) / 100 },
      prior: { debit: prior_?.debit ?? 0, credit: prior_?.credit ?? 0, balance: Math.round(priorBalance * 100) / 100 },
      movement: Math.round((currentBalance - priorBalance) * 100) / 100,
    };
  }

  return { getAccountMovement };
})();
xeroCalc.accountMovement = accountMovement;
XERO_CALCS['account_movement'] = (client, args) => accountMovement.getAccountMovement(client, args as { accountCode: string; asOfDate?: string });

// ── end of calculations moved from our Xero server ──

/** Latest run per store and calculation: a newer run supersedes one still loading. */
const calcRuns = new WeakMap<object, Map<string, number>>();
/** Where the host shows a tile's data error; these tiles open on this read. */
const CALC_HOST_ERROR = '/_errors/xero-payroll-au-api.get_payroll_settings';

// ── xero_calc_load ───────────────────────────────────────────────────
// Runs one of the calculations above and writes the result to
// /calc/<calc>, with /calc/<calc>_status: { ready, error, loading }.
//
// Params: { calc, args?, reads, fetchedAt?, hostError? }
//   reads      only declares, in the tile's spec, the Xero API operations
//              the calculation makes: the host lets an action call only
//              operations the spec names.
//   fetchedAt  the host's stamp of the tile's own first read. Tiles fire
//              this action from a watch on it, so first load, refresh and
//              Retry all recalculate; an empty stamp (Retry clears it
//              first) does nothing.
// A failure goes to the host's own error panel for the tile, unless
// `hostError` is false: a tile that shows the calculation as one part of
// itself reads the error from the status instead.
const xero_calc_load: PluginWidgetAction = {
  description:
    'Work out one calculated Xero payroll view (hours reconciliation, payroll readiness, super reconciliation, …) from Xero API reads and write it to /calc/<calc>.',
  schema: {
    type: 'object',
    properties: {
      calc: { type: 'string' },
      args: { type: 'object' },
      reads: { type: 'array' },
      fetchedAt: {},
      hostError: { type: 'boolean' },
    },
    required: ['calc'],
  },
  handler: async (params, ctx) => {
    const store = ctx.store;
    const calc = typeof params.calc === 'string' ? params.calc : '';
    const run = XERO_CALCS[calc];
    if (!store || !run) return;
    if ('fetchedAt' in params && !params.fetchedAt) return;
    const statePath = `/calc/${calc}`;
    const statusPath = `${statePath}_status`;
    const runs = calcRuns.get(store) ?? new Map<string, number>();
    calcRuns.set(store, runs);
    const id = (runs.get(calc) ?? 0) + 1;
    runs.set(calc, id);
    const current = () => runs.get(calc) === id;
    // A recalculation keeps the figures on screen; only the first shows loading.
    // `loading` is true during every run, for a tile that recalculates on an input.
    const had = store.get(statePath) != null;
    store.set(statusPath, { ready: had, error: '', loading: true });
    const fail = (error: string) => {
      if (!current()) return;
      store.set(statusPath, { ready: true, error, loading: false });
      if (params.hostError !== false) store.set(CALC_HOST_ERROR, error);
    };
    if (!ctx.tools) return fail('This tile needs a newer version of Workspace.');
    const args = params.args && typeof params.args === 'object' ? (params.args as Record<string, unknown>) : {};
    try {
      const reader = calcReader(ctx.tools);
      const result = await run(calcClient(reader), args, payrollCalcClient(reader));
      if (!current()) return;
      store.set(statePath, result);
      store.set(statusPath, { ready: true, error: '', loading: false });
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    }
  },
};

const elements: PluginElementsModule = {
  slug: 'xero-payroll-au',
  functions: {
    fortnightly_pay_run_rows,
    pay_run_breakdown,
    format_dollars,
    check_row_label,
    check_row_tone,
    check_row_icon,
    title_case,
    hours_recon_row_label,
    hours_recon_row_tone,
    hours_recon_row_icon,
    hours_recon_summary_label,
    hours_recon_summary_tone,
    hours_recon_summary_icon,
    segment_row_label,
    segment_row_tone,
    flatten_employee_segments,
    payroll_readiness_rows,
    super_reconciliation_status,
  },
  actions: {
    xero_calc_load,
  },
};

export default elements;
