// Payroll Summary for Client (ps, moved from the Xero Payroll (Australia) extension on 2 Dec 2026) against a Xero Payroll AU fixture
// shaped like the Xero Payroll AU API through the xero-payroll-au-api connector: raw JSON, /Date()/ dates, 100 a page, an empty
// path id refused before any call. node test-ps.js
const { run } = require('./harness.js'); const fs = require('fs'), path = require('path');
const DIR = process.env.KIT_DIR || __dirname;
const man = () => JSON.parse(fs.readFileSync(path.join(DIR, 'reports', 'ps.manifest.json'), 'utf8'));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
let total = 0, fails = 0;
const ok = (name, cond, info) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  FAIL ' + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 900) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (t) => text(t.doc, '#xk-banner'), body = (t) => text(t.doc, '#xk-body');
const green = (t) => t.doc.querySelector('#xk-banner').className.includes('pass'), red = (t) => t.doc.querySelector('#xk-banner').className.includes('fail');
const $ = (v) => (v < 0 ? '(' : '') + '$' + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (v < 0 ? ')' : '');
const r2 = (v) => Math.round(v * 100) / 100;
const ms = (iso) => '/Date(' + Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + '+0000)/';
const T1 = 'org-au', T2 = 'org-nopay';
const rows = (t, sel) => [...t.doc.querySelectorAll(sel + ' tbody tr')].map((r) => [...r.children].map((c) => c.textContent.trim()));

// ---- the fixture: a weekly calendar (the draft pay run 21 – 27 Sep 2026 and two posted runs) and a monthly one
const CAL = [{ PayrollCalendarID: 'cal-w', Name: 'Weekly', CalendarType: 'WEEKLY' }, { PayrollCalendarID: 'cal-m', Name: 'Monthly', CalendarType: 'MONTHLY' }];
const RATES = [{ EarningsRateID: 'ord', Name: 'Ordinary Hours' }, { EarningsRateID: 'ot', Name: 'Overtime Hours (1.5x)' }];
const LTYPES = [{ LeaveTypeID: 'al', Name: 'Annual Leave' }, { LeaveTypeID: 'sl', Name: 'Personal/Carer\'s Leave' }];
const addr = { AddressLine1: '1 George St', City: 'Sydney', Region: 'NSW', PostalCode: '2000' }, tax = { TaxFileNumber: '123456782', EmploymentBasis: 'FULLTIME', ResidencyStatus: 'AUSTRALIANRESIDENT' };
const full = (o) => Object.assign({ DateOfBirth: ms('1990-01-01'), HomeAddress: addr, TaxDeclaration: tax, BankAccounts: [{ AccountNumber: '1234' }], OrdinaryEarningsRateID: 'ord', PayrollCalendarID: 'cal-w', LeaveBalances: [{ LeaveTypeID: 'al', NumberOfUnits: 40 }] }, o);
const EMP = [
  full({ EmployeeID: 'e1', FirstName: 'Mia', LastName: 'Nguyen', Status: 'ACTIVE' }),
  full({ EmployeeID: 'e2', FirstName: 'Liam', LastName: 'Brown', Status: 'ACTIVE', LeaveBalances: [{ LeaveTypeID: 'al', NumberOfUnits: 20 }] }),
  full({ EmployeeID: 'e3', FirstName: 'Ava', LastName: 'Singh', Status: 'ACTIVE' }),
  full({ EmployeeID: 'e4', FirstName: 'Noah', LastName: 'Patel', Status: 'ACTIVE' }),
  full({ EmployeeID: 'e5', FirstName: 'Zoe', LastName: 'Chen', Status: 'ACTIVE', BankAccounts: [] }),
  full({ EmployeeID: 'e6', FirstName: 'Oscar', LastName: 'Smith', Status: 'TERMINATED', TerminationDate: ms('2026-09-24') }),
  full({ EmployeeID: 'e7', FirstName: 'Ivy', LastName: 'Lee', Status: 'ACTIVE', PayrollCalendarID: 'cal-m' }),
  full({ EmployeeID: 'e8', FirstName: 'Old', LastName: 'Hand', Status: 'TERMINATED', TerminationDate: ms('2025-06-30') })];
// list_employees is a summary: no address, tax, bank or leave balances (Xero's list); the calendar is on some rows only
const summary = (e, i) => ({ EmployeeID: e.EmployeeID, FirstName: e.FirstName, LastName: e.LastName, Status: e.Status, ...(i % 2 || e.EmployeeID === 'e7' ? { PayrollCalendarID: e.PayrollCalendarID } : {}) });
const SLIP = { // payslip → [employee, wages, tax, super, net, earnings lines, timesheet lines]
  'ps-1': ['e1', 1140, 220, 131.1, 920, [], [['ord', 38]]], 'ps-2': ['e2', 1065, 190, 122.48, 875, [], [['ord', 30], ['ot', 5.5]]],
  'ps-3': ['e3', 1140, 220, 131.1, 920, [], [['ord', 38]]], 'ps-5': ['e5', 1900, 410, 218.5, 1490, [['ord', 38, 0]], []], 'ps-6': ['e6', 240, 30, 27.6, 210, [], [['ord', 8]]] };
const TS = [ // [id, employee, start, end, status, lines [[rate, [daily…]]]]
  ['t1', 'e1', '2026-09-21', '2026-09-27', 'APPROVED', [['ord', [7.6, 7.6, 7.6, 7.6, 7.6, 0, 0]]]],
  ['t2', 'e2', '2026-09-21', '2026-09-27', 'DRAFT', [['ord', [6, 6, 6, 6, 6, 0, 0]], ['ot', [0, 0, 0, 0, 5.5, 0, 0]]]],
  ['t3', 'e3', '2026-09-21', '2026-09-27', 'APPROVED', [['ord', [7.6, 7.6, 7.6, 7.6, 7.6, 0, 0]], ['ot', [0, 0, 2, 0, 0, 0, 0]]]],
  ['t4', 'e4', '2026-09-21', '2026-09-27', 'APPROVED', [['ord', [4, 4, 4, 4, 4, 0, 0]]]],
  ['t6', 'e6', '2026-09-21', '2026-09-27', 'PROCESSED', [['ord', [4, 4, 0, 0, 0, 0, 0]]]],
  ['t7', 'e7', '2026-09-21', '2026-09-27', 'DRAFT', [['ord', [8, 8, 8, 8, 8, 0, 0]]]],
  ['t9', 'e1', '2026-09-14', '2026-09-20', 'DRAFT', [['ord', [7.6, 7.6, 7.6, 7.6, 7.6, 0, 0]]]]];
const LEAVE = [{ LeaveApplicationID: 'la1', EmployeeID: 'e1', LeaveTypeID: 'al', Title: 'Holiday', LeavePeriods: [{ NumberOfUnits: 16, LeavePeriodStatus: 'REQUESTED' }] },
  { LeaveApplicationID: 'la2', EmployeeID: 'e2', LeaveTypeID: 'al', Title: 'Trip', LeavePeriods: [{ NumberOfUnits: 38, LeavePeriodStatus: 'REQUESTED' }, { NumberOfUnits: 12, LeavePeriodStatus: 'REQUESTED' }] },
  { LeaveApplicationID: 'la3', EmployeeID: 'e3', LeaveTypeID: 'sl', Title: 'Sick', LeavePeriods: [{ NumberOfUnits: 7.6, LeavePeriodStatus: 'PROCESSED' }] }];
const sum = (ids, k) => r2(ids.reduce((s, id) => s + SLIP[id][k], 0));
const RUNS = [
  { PayRunID: 'pr-3', PayrollCalendarID: 'cal-w', PayRunPeriodStartDate: ms('2026-09-21'), PayRunPeriodEndDate: ms('2026-09-27'), PaymentDate: ms('2026-09-29'), PayRunStatus: 'DRAFT', slips: ['ps-1', 'ps-2', 'ps-3', 'ps-5', 'ps-6'] },
  { PayRunID: 'pr-2', PayrollCalendarID: 'cal-w', PayRunPeriodStartDate: ms('2026-09-14'), PayRunPeriodEndDate: ms('2026-09-20'), PaymentDate: ms('2026-09-22'), PayRunStatus: 'POSTED', slips: ['ps-1', 'ps-3'] },
  { PayRunID: 'pr-1', PayrollCalendarID: 'cal-w', PayRunPeriodStartDate: ms('2026-09-07'), PayRunPeriodEndDate: ms('2026-09-13'), PaymentDate: ms('2026-09-15'), PayRunStatus: 'POSTED', slips: ['ps-1'] },
  { PayRunID: 'pm-1', PayrollCalendarID: 'cal-m', PayRunPeriodStartDate: ms('2026-08-01'), PayRunPeriodEndDate: ms('2026-08-31'), PaymentDate: ms('2026-09-01'), PayRunStatus: 'POSTED', slips: [] }];
const head = (r) => ({ PayRunID: r.PayRunID, PayrollCalendarID: r.PayrollCalendarID, PayRunPeriodStartDate: r.PayRunPeriodStartDate, PayRunPeriodEndDate: r.PayRunPeriodEndDate, PaymentDate: r.PaymentDate, PayRunStatus: r.PayRunStatus,
  Wages: sum(r.slips, 1), Deductions: 0, Tax: sum(r.slips, 2), Super: sum(r.slips, 3), Reimbursement: 0, NetPay: sum(r.slips, 4) });
const pg = (list, p, key) => { const n = +(p.page || 1); return { [key]: JSON.parse(JSON.stringify(list.slice((n - 1) * 100, n * 100))) }; };
const nopay = (p) => { if (p.xero_tenant_id === T2) throw new Error('Xero API GET https://api.xero.com/payroll.xro/1.0/PayRuns 404: {"Message":"Payroll has not been provisioned"}'); };
const needId = (v, name) => { if (!v) throw new Error('"' + name + '" is not a valid path value'); };
const whereDates = (w) => { const m = /StartDate>=DateTime\((\d+),(\d+),(\d+)\)&&EndDate<=DateTime\((\d+),(\d+),(\d+)\)/.exec(w || ''); return m ? [m[1] + '-' + m[2] + '-' + m[3], m[4] + '-' + m[5] + '-' + m[6]] : null; };
const tsJson = ([TimesheetID, EmployeeID, a, b, Status, lines]) => ({ TimesheetID, EmployeeID, StartDate: ms(a), EndDate: ms(b), Status, Hours: r2(lines.reduce((s, l) => s + l[1].reduce((x, y) => x + y, 0), 0)), TimesheetLines: lines.map(([EarningsRateID, NumberOfUnits]) => ({ EarningsRateID, NumberOfUnits })) });
const FX = (over, data) => {
  const D = Object.assign({ runs: RUNS, ts: TS, emp: EMP, slip: SLIP }, data || {});
  return Object.assign({
    pay_runs: (p) => { nopay(p); return pg(D.runs.slice().sort((a, b) => (a.PaymentDate < b.PaymentDate ? 1 : -1)).map(head), p, 'PayRuns'); },
    pay_run: (p) => { nopay(p); needId(p.payRunId, 'payRunId'); const r = D.runs.find((x) => x.PayRunID === p.payRunId); if (!r) throw new Error('404'); return { PayRuns: [Object.assign(head(r), { Payslips: r.slips.map((id) => { const s = D.slip[id], e = D.emp.find((x) => x.EmployeeID === s[0]); return { EmployeeID: s[0], PayslipID: id, FirstName: e.FirstName, LastName: e.LastName, Wages: s[1], Deductions: 0, Tax: s[2], Super: s[3], Reimbursements: 0, NetPay: s[4] }; }) })] }; },
    payslip: (p) => { nopay(p); needId(p.payslipId, 'payslipId'); const s = D.slip[p.payslipId]; return { Payslip: { PayslipID: p.payslipId, EmployeeID: s[0], EarningsLines: s[5].map(([EarningsRateID, NumberOfUnits, RatePerUnit]) => ({ EarningsRateID, NumberOfUnits, RatePerUnit })), TimesheetEarningsLines: s[6].map(([EarningsRateID, NumberOfUnits]) => ({ EarningsRateID, NumberOfUnits, RatePerUnit: 30 })), LeaveEarningsLines: [] } }; },
    timesheets: (p) => { nopay(p); const w = whereDates(p.where); return pg(D.ts.filter((t) => !w || (t[2] >= w[0] && t[3] <= w[1])).map(tsJson), p, 'Timesheets'); },
    employees: (p) => { nopay(p); return pg(D.emp.map(summary), p, 'Employees'); },
    employee: (p) => { nopay(p); needId(p.employeeId, 'employeeId'); const e = D.emp.find((x) => x.EmployeeID === p.employeeId); if (!e) throw new Error('404'); return { Employees: [JSON.parse(JSON.stringify(e))] }; },
    leave: (p) => { nopay(p); return pg(LEAVE, p, 'LeaveApplications'); },
    pay_items: (p) => { nopay(p); return { PayItems: { EarningsRates: RATES, LeaveTypes: LTYPES, DeductionTypes: [], ReimbursementTypes: [] } }; },
    calendars: (p) => { nopay(p); return { PayrollCalendars: CAL }; },
    connections: () => [{ id: 'c1', tenantId: T1, tenantType: 'ORGANISATION', tenantName: 'Bondi Cafe Pty Ltd' }, { id: 'c2', tenantId: T2, tenantType: 'ORGANISATION', tenantName: 'No Payroll Pty Ltd' }]
  }, over || {});
};
const fast = (h) => h.replace('retryMs: 3000', 'retryMs: 1');
const go = async (over, opts, data) => { const t = await run('ps', man(), FX(over, data), Object.assign({ bundleInputs: true, htmlPatch: fast }, opts || {})); await wait(150); return t; };
const set = async (t, id, val) => { const el = t.doc.getElementById(id); el.value = val; el.dispatchEvent(new t.w.Event('change')); await wait(150); };
const paid = (t) => { const k = [...t.doc.querySelectorAll('#xk-body .xk-kpis .xk-kpi')].find((x) => x.querySelector('.lbl').textContent === 'Wages'); return k ? (k.querySelector('.sub') || { textContent: '' }).textContent : ''; };
const kpi = (t, label) => { const k = [...t.doc.querySelectorAll('#xk-body .xk-kpis .xk-kpi')].find((x) => x.querySelector('.lbl').textContent === label); return k ? k.querySelector('.val').textContent : null; };
const busy = (fn, n) => { let left = n; return (p) => { if (p.payslipId === 'ps-3' && left-- > 0) throw new Error('Xero API GET 429: Too Many Requests'); return fn(p); }; };

(async () => {
  const P3 = head(RUNS[0]), P2 = head(RUNS[1]);
  const t = await go();
  ok('ps: no script errors; the organisation is the payroll connection\'s first organisation; "Payroll Summary for Client" header', t.errs.length === 0 && text(t.doc, '#xk-head .co') === 'Bondi Cafe Pty Ltd' && /Payroll Summary for Client/.test(text(t.doc, '#xk-head')), [t.errs, text(t.doc, '#xk-head')]);
  ok('ps: opens on the next draft pay run (21 – 27 Sep 2026, paid Tue 29 Sep 2026, in 4 days) on the Weekly calendar', t.doc.getElementById('ps-run').value === 'pr-3' && /Draft pay run · pay period 21 – 27 Sep 2026 · payment date Tue 29 Sep 2026 \(in 4 days\) · Weekly \(weekly\) calendar/.test(body(t)), body(t).slice(0, 300));
  ok('ps: tiles = the pay run\'s own totals (wages, PAYG, super, net pay), 5 employees paid', kpi(t, 'Wages') === $(P3.Wages) && kpi(t, 'PAYG withheld') === $(P3.Tax) && kpi(t, 'Super') === $(P3.Super) && kpi(t, 'Net pay').startsWith($(P3.NetPay)) && paid(t) === '5 employees paid' && t.doc.querySelectorAll('#xk-body .xk-kpis .xk-kpi').length === 5, [kpi(t, 'Wages'), $(P3.Wages), kpi(t, 'Net pay'), paid(t)]);
  ok('ps: net pay change is on the last posted run on the same calendar (pr-2, paid 22 Sep), not the monthly run', new RegExp('▲ ' + Math.round((P3.NetPay - P2.NetPay) / P2.NetPay * 100) + '%').test(text(t.doc, '#xk-body .xk-kpis')) && /Last posted run \$1,840\.00 \(paid Tue 22 Sep 2026\)/.test(body(t)), text(t.doc, '#xk-body .xk-kpis'));
  ok('ps: the tie passes and every check is green, 6/6', green(t) && /6\/6 checks passed/.test(banner(t)) && new RegExp('✓ Pay run totals = Σ its payslips .* — Wages ' + $(P3.Wages).replace(/[$.()]/g, '\\$&') + ' vs ' + $(P3.Wages).replace(/[$.()]/g, '\\$&')).test(banner(t)), banner(t).slice(0, 900));
  const H = rows(t, '#ps-hours'), hr = (n) => H.find((r) => r[0] === n) || [];
  ok('ps: hours — approved timesheet = payslip → Matched (Mia 38 / 38)', hr('Mia Nguyen').join('|') === 'Mia Nguyen|Approved|38|38|0|Matched', hr('Mia Nguyen'));
  ok('ps: hours — a draft timesheet → Not approved (Liam 35.5 / 35.5)', hr('Liam Brown').join('|') === 'Liam Brown|Draft|35.5|35.5|0|Not approved', hr('Liam Brown'));
  ok('ps: hours — payslip 2 hours short of the timesheet → Hours differ (Ava 40 / 38, −2)', hr('Ava Singh').join('|') === 'Ava Singh|Approved|40|38|-2|Hours differ', hr('Ava Singh'));
  ok('ps: hours — an approved timesheet with no payslip → Timesheet, not in the pay run (Noah)', hr('Noah Patel')[5] === 'Timesheet, not in the pay run' && hr('Noah Patel')[2] === '20', hr('Noah Patel'));
  ok('ps: hours — salaried hours with no timesheet → Paid hours, no timesheet (Zoe 38)', hr('Zoe Chen')[5] === 'Paid hours, no timesheet' && hr('Zoe Chen')[3] === '38', hr('Zoe Chen'));
  ok('ps: hours — a terminated employee\'s final pay is checked (Oscar, processed timesheet 8 = payslip 8)', hr('Oscar Smith').join('|') === 'Oscar Smith|Processed|8|8|0|Matched', hr('Oscar Smith'));
  ok('ps: hours — the monthly calendar\'s employee and a timesheet outside the pay period are left out', !H.some((r) => r[0] === 'Ivy Lee') && !H.some((r) => r[0] === 'Old Hand') && hr('Mia Nguyen')[2] === '38', H.map((r) => r[0]));
  const RT = rows(t, '#ps-rates');
  ok('ps: hours by earnings rate — Ava\'s overtime: 2 on the timesheet, 0 on the payslip', RT.some((r) => r.join('|') === 'Ava Singh|Overtime Hours (1.5x)|2|0|-2') && RT.some((r) => r.join('|') === 'Liam Brown|Overtime Hours (1.5x)|5.5|5.5|0'), RT);
  const RD = rows(t, '#ps-ready'), rd = (n) => RD.find((r) => r[0] === n) || [];
  ok('ps: readiness — a missing bank account → Details missing', rd('Zoe Chen').join('|') === 'Zoe Chen|Details missing|Bank account|—', rd('Zoe Chen'));
  ok('ps: readiness — leave requested over the balance (50 h vs 20 h) → Leave over balance', rd('Liam Brown')[1] === 'Leave over balance' && /Annual Leave 50 h \(balance 20 h\)/.test(rd('Liam Brown')[3]), rd('Liam Brown'));
  ok('ps: readiness — leave within the balance → Leave awaiting approval; processed leave is not pending', rd('Mia Nguyen')[1] === 'Leave awaiting approval' && rd('Ava Singh')[1] === 'Ready', [rd('Mia Nguyen'), rd('Ava Singh')]);
  ok('ps: readiness — only this calendar\'s employees and whoever is paid (no Ivy, no long-gone Old Hand)', !RD.some((r) => r[0] === 'Ivy Lee' || r[0] === 'Old Hand') && RD.some((r) => r[0] === 'Oscar Smith'), RD.map((r) => r[0]));
  const todo = text(t.doc, '#xk-body');
  ok('ps: To clear before pay day — 5 Required (unapproved, hours differ, no payslip, details missing, leave over balance) and 2 Review', /To clear before pay day/.test(todo) && kpi(t, 'To clear') === '5' && ['Timesheets not approved', 'Payslip hours differ from the timesheet', 'Timesheet in the period but no payslip in this pay run', 'Employee details missing', 'Leave requested is more than the balance'].every((x) => new RegExp('Required ' + x.replace(/[()]/g, '\\$&')).test(todo)) && /Review Leave awaiting approval/.test(todo) && /Review Paid hours without a timesheet/.test(todo), todo.slice(0, 1200));
  ok('ps: calls — one pay run, its 5 payslips, the timesheets for the pay period only, and no employee record for the other calendar', t.calls.filter((x) => x.id === 'pay_run' && x.requery).length === 1 && t.calls.filter((x) => x.id === 'payslip' && x.requery).length === 5 &&
    t.calls.filter((x) => x.id === 'timesheets' && x.requery).every((x) => x.params.where === 'StartDate>=DateTime(2026,09,21)&&EndDate<=DateTime(2026,09,27)') && !t.calls.some((x) => x.id === 'employee' && x.params.employeeId === 'e7') && !t.calls.some((x) => x.id === 'employee' && x.params.employeeId === 'e8'), t.calls.filter((x) => x.requery).map((x) => x.id + ':' + JSON.stringify(x.params)));
  ok('ps: every payroll call names the organisation (xero_tenant_id) and goes to xero-payroll-au-api', man().bindings.every((b) => b.tool.mcp === 'xero-payroll-au-api') && t.calls.filter((x) => x.requery).every((x) => 'xero_tenant_id' in x.params));
  ok('ps: the opening call of each fan binding (no id yet) is never reported', !/payRunId|payslipId|employeeId/.test(banner(t) + text(t.doc, '#xk-sources')), banner(t).slice(0, 400));
  ok('ps: Sources name the connector and its extension', /Xero Payroll AU API connector \(xero-payroll-au-api, Xero Official extension\)/.test(text(t.doc, '#xk-sources')));

  // ---- the tie fails when the pay run header and its payslips disagree
  const bad = await go({ pay_runs: (p) => { const r = FX().pay_runs(p); r.PayRuns[0].Wages = r2(r.PayRuns[0].Wages + 100); return r; } });
  ok('ps: pay run wages ≠ Σ payslips → the tie fails, red', red(bad) && /✗ Pay run totals = Σ its payslips/.test(banner(bad)), banner(bad).slice(0, 500));

  // ---- the picker: a posted pay run
  await set(t, 'ps-run', 'pr-2');
  ok('ps: picking the posted pay run 14 – 20 Sep → its figures, "Found in this pay run", its timesheets and payslips load', /Found in this pay run/.test(body(t)) && kpi(t, 'Wages') === $(P2.Wages) && paid(t) === '2 employees paid' && t.calls.some((x) => x.id === 'timesheets' && x.params.where === 'StartDate>=DateTime(2026,09,14)&&EndDate<=DateTime(2026,09,20)') && /Posted pay run · pay period 14 – 20 Sep 2026/.test(body(t)), body(t).slice(0, 400));
  ok('ps: on the posted run, Mia\'s draft timesheet for 14 – 20 Sep is Not approved and the comparison is with pr-1', rows(t, '#ps-hours').some((r) => r[0] === 'Mia Nguyen' && r[5] === 'Not approved') && /paid Tue 15 Sep 2026/.test(body(t)), rows(t, '#ps-hours'));
  const before = t.calls.filter((x) => x.id === 'employee' && x.requery).length;
  await set(t, 'ps-run', 'pr-3');
  ok('ps: back to the draft run → employee records already loaded are not fetched again', t.calls.filter((x) => x.id === 'employee' && x.requery).length === before && paid(t) === '5 employees paid', [before, t.calls.filter((x) => x.id === 'employee' && x.requery).length]);

  // ---- timesheets over 100 in the pay period: page 2 is fetched once, page 1 is not fetched again
  const many = TS.slice(0, 6).concat(Array.from({ length: 140 }, (_, i) => ['tx' + i, 'e1', '2026-09-21', '2026-09-27', 'APPROVED', [['ord', [0.1, 0, 0, 0, 0, 0, 0]]]]));
  const pt = await go({}, {}, { ts: many }), tcalls = pt.calls.filter((x) => x.id === 'timesheets' && x.requery);
  ok('ps: 146 timesheets in the pay period → pages 1 and 2, each fetched once, all counted', tcalls.length === 2 && tcalls.map((x) => x.params.page).join(',') === '1,2' && rows(pt, '#ps-hours').find((r) => r[0] === 'Mia Nguyen')[2] === '52' && /✓ Timesheets in the pay period loaded — every page/.test(banner(pt)), [tcalls.map((x) => x.params.page), rows(pt, '#ps-hours').find((r) => r[0] === 'Mia Nguyen'), banner(pt).slice(0, 300)]);

  // ---- failures
  const np = await go({}, { bundleInputs: true, snapshotInputs: { org: T2 } });
  ok('ps: an organisation without Xero Payroll → "not set up", one N/A line, never red, no duplicate lines', !red(np) && /Xero Payroll \(Australia\) is not set up for this organisation/.test(body(np)) && (banner(np).match(/Payroll has not been provisioned/g) || []).length === 1 && !/Data loaded/.test(banner(np)), banner(np).slice(0, 600));
  const nc = await go({}, { fail: { pay_runs: { code: 'needs_connection', message: 'Connect xero-payroll-au-api to see this data' }, employees: { code: 'needs_connection', message: 'x' }, leave: { code: 'needs_connection', message: 'x' }, pay_items: { code: 'needs_connection', message: 'x' }, calendars: { code: 'needs_connection', message: 'x' }, connections: { code: 'needs_connection', message: 'x' } } });
  ok('ps: Xero Payroll AU API not connected → red, says to add Xero Official and connect Xero Payroll AU API, once; no "Connect Xero" banner', red(nc) && /Xero Payroll AU API is not connected — add the Xero Official extension and connect Xero Payroll AU API \(Settings → Connections\)/.test(body(nc)) && (banner(nc).match(/is not connected/g) || []).length === 1 && !/Connect Xero \(Settings/.test(body(nc)), banner(nc).slice(0, 600));
  const sf = await go({ payslip: (p) => { if (p.payslipId === 'ps-5') throw new Error('Xero API GET 500: boom'); return FX().payslip(p); } });
  ok('ps: a payslip that does not load → red "Every payslip loaded", that employee shows "Payslip did not load", not a false finding', red(sf) && /✗ Every payslip loaded — Zoe Chen: Xero API GET 500: boom/.test(banner(sf)) && rows(sf, '#ps-hours').find((r) => r[0] === 'Zoe Chen')[5] === 'Payslip did not load' && !/Paid hours without a timesheet/.test(body(sf)), [banner(sf).slice(0, 400), rows(sf, '#ps-hours').find((r) => r[0] === 'Zoe Chen')]);
  const tfail = await go({ timesheets: (p) => { if (p.where) throw new Error('Xero API GET 500: timesheets down'); return { Timesheets: [] }; } });
  ok('ps: timesheets that do not load → red, and no hours findings are made from missing timesheets', red(tfail) && /✗ Timesheets in the pay period loaded — Xero API GET 500: timesheets down/.test(banner(tfail)) && !/Paid hours without a timesheet|Timesheets not approved/.test(body(tfail)), banner(tfail).slice(0, 500));
  const b429 = await go({ payslip: busy(FX().payslip, 2) });
  ok('ps: HTTP 429 on a payslip → retried, the payslip loads, green', green(b429) && b429.calls.filter((x) => x.id === 'payslip' && (!x.params || x.params.payslipId === 'ps-3')).length >= 3 && rows(b429, '#ps-hours').find((r) => r[0] === 'Ava Singh')[3] === '38', banner(b429).slice(0, 300));
  const none = await go({}, {}, { runs: [] });
  ok('ps: no pay runs → says so, N/A, not red', !red(none) && /No pay runs yet/.test(body(none)));

  // ---- snapshot, persona, organisation switch, Excel
  const sn = await go({}, { mode: 'snapshot' });
  ok('ps: snapshot — pay run totals shown, employee sections say they load in the live report, no script errors', sn.errs.length === 0 && kpi(sn, 'Wages') === $(P3.Wages) && /N\/A in a snapshot — payslips and timesheets load in the live report/.test(body(sn)) && sn.doc.getElementById('ps-run').disabled, body(sn).slice(0, 500));
  const cl = await go({}, { bundleInputs: true, snapshotInputs: { persona: 'Client' } });
  ok('ps: Detail level = Summary (client) hides the employee tables, keeps the figures and the list to clear', cl.doc.body.classList.contains('persona-summary') && cl.doc.querySelectorAll('.detail-block').length === 2 && kpi(cl, 'Wages') === $(P3.Wages) && /To clear before pay day/.test(body(cl)));
  await set(t, 'xk-client', T2);
  ok('ps: switching to the organisation without payroll refetches for it and shows "not set up" (no mixing)', /not set up for this organisation/.test(body(t)) && t.calls.some((x) => x.requery && x.id === 'pay_runs' && x.params.xero_tenant_id === T2) && !rows(t, '#ps-hours').length, body(t).slice(0, 200));
  await set(t, 'xk-client', T1);
  t.doc.getElementById('xk-xlsx').click(); await t.settle();
  const xs = Buffer.from(await t.downloads.filter((d) => d.blob).pop().blob.arrayBuffer()).toString('utf8');
  ok('ps: Excel has the pay run, the list to clear, hours, readiness, Validation and Parameters', ['Pay run', 'To clear', 'Hours', 'Readiness', 'Validation', 'Parameters'].every((s) => xs.includes(s)) && xs.includes('Ava Singh'), xs.length);
  const dk = await go({}, { theme: 'dark' });
  ok('ps: dark theme renders the same figures, no script errors', dk.errs.length === 0 && kpi(dk, 'Wages') === $(P3.Wages));

  console.log(fails ? `\n${fails}/${total} checks FAILED` : `\nALL ${total} checks passed`);
  process.exit(fails ? 1 : 0);
})();
