// The pay run (the next draft, else the latest posted; display o run=<PayRunID> picks another) and what the fans and the page share.
function XK_PS(c) {
  var up = function (s) { return String(s || '').toUpperCase(); };
  var runs = c.data.pay_runs && !c.errors.pay_runs ? (c.data.pay_runs.PayRuns || []).filter(function (r) { return r && r.PayRunID; }).map(function (r) {
    return { id: r.PayRunID, cal: r.PayrollCalendarID || '', start: XK.isoDate(r.PayRunPeriodStartDate), end: XK.isoDate(r.PayRunPeriodEndDate), pay: XK.isoDate(r.PaymentDate) || '', status: up(r.PayRunStatus),
      wages: XK.num(r.Wages), deductions: XK.num(r.Deductions), tax: XK.num(r.Tax), sup: XK.num(r.Super), reimb: XK.num(r.Reimbursement), net: XK.num(r.NetPay) };
  }) : [];
  var byPay = function (a, b) { return a.pay < b.pay ? -1 : a.pay > b.pay ? 1 : 0; };
  var drafts = runs.filter(function (r) { return r.status === 'DRAFT'; }).sort(byPay), posted = runs.filter(function (r) { return r.status === 'POSTED'; }).sort(byPay).reverse();
  var want = c.opt('run'), run = runs.filter(function (r) { return r.id === want; })[0] || drafts[0] || posted[0] || null;
  var prev = run ? posted.filter(function (r) { return r.id !== run.id && r.cal === run.cal && r.pay <= run.pay; })[0] || null : null;
  var dt = function (s) { return 'DateTime(' + s.replace(/-/g, ',') + ')'; };
  var where = run && run.start && run.end ? 'StartDate>=' + dt(run.start) + '&&EndDate<=' + dt(run.end) : '';
  var pf = run ? c.fan('pay_run') : null, it = pf && pf[0] && pf[0].key === run.id ? pf[0] : null, detail = it && it.value ? (it.value.PayRuns || [])[0] || null : null;
  return { runs: runs, run: run, prev: prev, where: where, runItem: it, detail: detail, slips: detail ? (detail.Payslips || []).filter(function (s) { return s && s.PayslipID; }) : null };
}
XK.app({
  title: 'Payroll Summary for Client', primary: 'pay_runs', conns: 'connections', noBasis: true, fyMonth: 7, firstOrg: true,
  mechanism: 'Xero Payroll AU API connector (xero-payroll-au-api, Xero Official extension) on the Xero Payroll AU API (AGT-001)',
  inputs: { org: 'org', persona: 'persona', display: 'display' },
  defaults: { org: '', page: 1, ts_where: '', pay_run_id: '', payslip_id: '', employee_id: '', persona: 'Bookkeeper',
    display: '{"cents":1,"k":0,"zeros":0,"neg":"paren","red":1,"hdr":1,"ftr":1,"style":"xero","dens":"100","p":"custom","a":"custom","c":"none","v":"","o":""}' },
  uses: { pay_runs: ['org'], calendars: ['org'], employees: ['org'], leave: ['org'], pay_items: ['org'], connections: [] },
  paged: { employees: { input: 'page', key: 'Employees' }, leave: { input: 'page', key: 'LeaveApplications' } },
  // one sign-in for all; a fan binding's empty-id call when the report opens is never reported
  sources: (function () {
    var s = function (q) { return { name: 'Xero Payroll AU API', extension: 'Xero Official', optional: true, quiet: q || function () { return !!this.off; } }; };
    return { pay_runs: s(), calendars: s(), employees: s(), leave: s(), pay_items: s(), connections: s(),
      pay_run: s(function (i) { return !i.pay_run_id; }), payslip: s(function (i) { return !i.payslip_id; }), employee: s(function (i) { return !i.employee_id; }), timesheets: s(function (i) { return !i.ts_where; }) };
  })(),
  tools: { pay_runs: 'list_pay_runs (latest 100)', pay_run: 'get_pay_run (payslips)', payslip: 'get_payslip (hours)', timesheets: 'list_timesheets (the pay period)', employees: 'list_employees',
    employee: 'get_employee (details, leave balances)', leave: 'list_leave_applications', pay_items: 'list_pay_items', calendars: 'list_payroll_calendars', connections: 'list_connections' },
  fanChain: true, fanConc: 3, fanTries: 6, retryMs: 3000,
  fan: {
    pay_run: function (inp, c) { var M = XK_PS(c); return M.run ? [{ key: M.run.id, inputs: { pay_run_id: M.run.id } }] : []; },
    // a page at a time, at most 10
    timesheets: function (inp, c) {
      var M = XK_PS(c); if (!M.where) return [];
      var prev = c.fan('timesheets') || [], n = 1, out = [];
      while (n < 10 && prev[n - 1] && prev[n - 1].key === M.where + '#' + n && prev[n - 1].value && (prev[n - 1].value.Timesheets || []).length >= 100) n++;
      for (var p = 1; p <= n; p++) out.push({ key: M.where + '#' + p, inputs: { ts_where: M.where, page: p } });
      return out;
    },
    // active employees on this calendar, and everyone paid (a final pay)
    employee: function (inp, c) {
      var M = XK_PS(c), ids = {}; if (!M.run) return [];
      c.rows('employees').forEach(function (e) { if (e && e.EmployeeID && !/TERMINATED/i.test(e.Status || '') && !(e.PayrollCalendarID && M.run.cal && e.PayrollCalendarID !== M.run.cal)) ids[e.EmployeeID] = 1; });
      (M.slips || []).forEach(function (s) { if (s.EmployeeID) ids[s.EmployeeID] = 1; });
      return Object.keys(ids).sort().slice(0, 150).map(function (id) { return { key: id, inputs: { employee_id: id } }; });
    },
    payslip: function (inp, c) { var M = XK_PS(c); return (M.slips || []).slice(0, 150).map(function (s) { return { key: s.PayslipID, inputs: { payslip_id: s.PayslipID } }; }); }
  },
  render: function (c) {
    var body = c.body, money = function (v) { return XK.money(v, c.currency, c.display); }, r2 = function (v) { return Math.round(v * 100) / 100; }, h = XK.h;
    var hrs = function (v) { return v == null ? '' : r2(v).toLocaleString('en-AU', { maximumFractionDigits: 2 }); };
    var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var day = function (s) { if (!s) return 'N/A'; var d = XK.parse(s); return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + XK.MONTHS[d.getUTCMonth()].slice(0, 3) + ' ' + d.getUTCFullYear(); };
    var range = function (a, b) { if (!a || !b) return 'N/A'; var x = XK.parse(a), y = XK.parse(b), m = function (d) { return XK.MONTHS[d.getUTCMonth()].slice(0, 3); }; return x.getUTCFullYear() === y.getUTCFullYear() && x.getUTCMonth() === y.getUTCMonth() ? x.getUTCDate() + ' – ' + y.getUTCDate() + ' ' + m(y) + ' ' + y.getUTCFullYear() : x.getUTCDate() + ' ' + m(x) + ' – ' + y.getUTCDate() + ' ' + m(y) + ' ' + y.getUTCFullYear(); };
    var plural = function (n, w, ws) { return n + ' ' + (n === 1 ? w : ws || w + 's'); };
    var name = function (o) { return [o && o.FirstName, o && o.LastName].filter(Boolean).join(' ').trim() || 'Unknown employee'; };
    var NOPAY = /not been provisioned|does not use australian payroll|\b404\b|\b403\b/i, secondary = ['calendars', 'employees', 'leave', 'pay_items', 'connections'];
    var M = XK_PS(c), run = M.run, notes = [], na = ['Approving timesheets, leave or pay runs — this report reviews only', 'Day-by-day hours on a payslip — Xero records payslip hours per earnings rate for the whole pay period'];
    ['pay_runs'].concat(secondary).forEach(function (id) { c.source(id).off = false; });
    if (!c.errors.pay_runs && !c.data.pay_runs) return {};
    if (c.errors.pay_runs) {
      var e = c.errors.pay_runs, msg = c.err('pay_runs'), none = e.code !== 'needs_connection' && NOPAY.test(String(e.message || ''));
      ['pay_runs'].concat(secondary).forEach(function (id) { c.source(id).off = true; }); // the same answer from every call: said once
      body.innerHTML = '<div class="xk-card"><h3>' + (none ? 'Xero Payroll (Australia) is not set up for this organisation' : 'Pay runs could not be loaded') + '</h3><p class="muted">' + h(none ? 'Xero answered: ' + (e.message || msg) + '. There are no pay runs to summarise — choose another organisation.' : msg) + '</p></div>';
      return { checks: [none ? { name: 'Xero Payroll (Australia) is set up for this organisation', pass: null, detail: e.message || msg } : { name: 'Pay runs loaded', pass: false, detail: msg }], na: na };
    }
    if (!run) {
      body.innerHTML = '<div class="xk-card"><h3>No pay runs yet</h3><p class="muted">Xero Payroll has no draft or posted pay run for this organisation.</p></div>';
      return { checks: [{ name: 'A pay run to summarise', pass: null, detail: 'No draft or posted pay run in Xero Payroll' }], na: na };
    }
    var cal = ((c.data.calendars || {}).PayrollCalendars || []).filter(function (k) { return k.PayrollCalendarID === run.cal; })[0] || null;
    var PI = (c.data.pay_items || {}).PayItems || {}, rateName = {}, leaveName = {};
    (PI.EarningsRates || []).forEach(function (r) { if (r.EarningsRateID) rateName[r.EarningsRateID] = r.Name || 'Unnamed rate'; });
    (PI.LeaveTypes || []).forEach(function (r) { if (r.LeaveTypeID) leaveName[r.LeaveTypeID] = r.Name || 'Leave'; });
    // ---- employees, payslips (hours), timesheets in the pay period
    var E = {}, emp = function (id) { return E[id] || (E[id] = { id: id, name: 'Unknown employee', status: '', cal: null, d: null, derr: null }); };
    c.rows('employees').forEach(function (x) { if (!x || !x.EmployeeID) return; var y = emp(x.EmployeeID); y.name = name(x); y.status = String(x.Status || '').toUpperCase(); y.cal = x.PayrollCalendarID || null; });
    var ef = c.fan('employee'); (ef || []).forEach(function (it) { var y = emp(it.key), d = it.value && (it.value.Employees || [])[0]; if (d) { y.d = d; y.name = name(d); y.cal = d.PayrollCalendarID || y.cal; y.status = String(d.Status || y.status).toUpperCase(); } else y.derr = it.error || 'No employee record returned'; });
    var live = c.live, slips = M.slips, pf = c.fan('payslip'), pfOk = !!(slips && pf && slips.every(function (s) { return pf.some(function (it) { return it.key === s.PayslipID; }); }));
    var PS = {}, slipErr = [];
    (slips || []).forEach(function (s) {
      var y = emp(s.EmployeeID || s.PayslipID); if (y.name === 'Unknown employee') y.name = name(s);
      var row = PS[y.id] = { name: name(s), slip: s, hours: 0, lines: {}, rate: false, loaded: false };
      var it = pfOk ? pf.filter(function (k) { return k.key === s.PayslipID; })[0] : null, p = it && it.value && it.value.Payslip;
      if (it && !p) slipErr.push(name(s) + ': ' + (it.error || 'no payslip returned'));
      if (!p) return; row.loaded = true;
      var el = p.EarningsLines || []; row.rate = el.some(function (l) { return XK.num(l.RatePerUnit) > 0; });
      el.concat(p.TimesheetEarningsLines || []).forEach(function (l) { var u = XK.num(l.NumberOfUnits); if (u == null) return; var k = l.EarningsRateID || '?'; row.hours = r2(row.hours + u); row.lines[k] = r2((row.lines[k] || 0) + u); });
    });
    var onCal = function (id) { return !!PS[id] || (!!run.cal && !!E[id] && E[id].cal === run.cal); };
    var tf = c.fan('timesheets'), tfOk = !!(tf && tf.length && tf.every(function (it) { return it.key.indexOf(M.where + '#') === 0; })), tsErr = tfOk ? tf.filter(function (it) { return it.error; }).map(function (it) { return it.error; }) : [];
    var tsCut = tfOk && tf.length >= 10 && ((tf[tf.length - 1].value || {}).Timesheets || []).length >= 100;
    var TS = {}, tsBad = [], tsAll = [];
    if (tfOk) tf.forEach(function (it) { ((it.value || {}).Timesheets || []).forEach(function (t) { if (t && t.EmployeeID) tsAll.push(t); }); });
    tsAll.forEach(function (t) {
      if (!onCal(t.EmployeeID) || XK.isoDate(t.StartDate) < run.start || XK.isoDate(t.EndDate) > run.end) return;
      var y = TS[t.EmployeeID] || (TS[t.EmployeeID] = { hours: 0, lines: {}, n: 0, notOk: 0, ok: 0, statuses: [] }), st = String(t.Status || '').toUpperCase(), sum = 0;
      (t.TimesheetLines || []).forEach(function (l) { var u = (l.NumberOfUnits || []).reduce(function (a, v) { return a + (XK.num(v) || 0); }, 0), k = l.EarningsRateID || '?'; sum += u; y.lines[k] = r2((y.lines[k] || 0) + u); });
      sum = r2(sum); y.hours = r2(y.hours + sum); y.n++; if (/^(APPROVED|PROCESSED)$/.test(st)) y.ok++; else y.notOk++; if (y.statuses.indexOf(st) < 0) y.statuses.push(st);
      if (t.Hours != null && !XK.near(XK.num(t.Hours), sum)) tsBad.push(name(emp(t.EmployeeID)) + ' ' + XK.isoDate(t.StartDate) + ': Hours ' + hrs(XK.num(t.Hours)) + ' vs lines ' + hrs(sum));
    });
    // ---- timesheet against payslip, per employee (was get_timesheet_approval_check / get_hours_reconciliation)
    var hoursReady = live && pfOk && tfOk && !tsErr.length, H = [];
    if (hoursReady) {
      var ids = {}; Object.keys(PS).forEach(function (k) { ids[k] = 1; }); Object.keys(TS).forEach(function (k) { ids[k] = 1; });
      Object.keys(E).forEach(function (k) { if (onCal(k) && E[k].status !== 'TERMINATED') ids[k] = 1; });
      Object.keys(ids).forEach(function (id) {
        var t = TS[id], p = PS[id], y = emp(id), cat = p && !p.loaded ? 'err' : t && p ? 'both' : t ? 'missing' : p && p.hours > 0 ? 'paid' : p && p.rate ? 'hourly' : 'none';
        var vari = r2((p ? p.hours : 0) - (t ? t.hours : 0)), notOk = cat === 'both' && t.notOk > 0, diff = cat === 'both' && Math.abs(vari) >= 0.01;
        var res = cat === 'both' ? (notOk && diff ? 'Not approved · hours differ' : notOk ? 'Not approved' : diff ? 'Hours differ' : 'Matched') : cat === 'missing' ? 'Timesheet, not in the pay run' : cat === 'paid' ? 'Paid hours, no timesheet' : cat === 'hourly' ? 'Hourly, no hours or timesheet' : cat === 'err' ? 'Payslip did not load' : 'No timesheet';
        var rates = {}; Object.keys((t || {}).lines || {}).forEach(function (k) { rates[k] = 1; }); Object.keys((p || {}).lines || {}).forEach(function (k) { rates[k] = 1; });
        H.push({ id: id, name: p ? p.name : y.name, cat: cat, notOk: notOk, diff: diff, res: res, status: t ? t.statuses.map(function (s) { return s.charAt(0) + s.slice(1).toLowerCase(); }).join(', ') : '—', ts: t ? t.hours : null, pay: p ? p.hours : null, vari: cat === 'both' ? vari : null,
          segs: Object.keys(rates).map(function (k) { var a = t && t.lines[k] || 0, b = p && p.lines[k] || 0; return { rate: rateName[k] || (k === '?' ? 'No earnings rate' : 'Unmapped rate'), ts: a, pay: b, vari: r2(b - a) }; }).sort(function (a, b) { return a.rate.localeCompare(b.rate); }) });
      });
      var rank = function (x) { return x.notOk || x.diff || x.cat === 'err' ? 0 : x.cat === 'missing' || x.cat === 'hourly' ? 1 : x.cat === 'paid' ? 2 : x.cat === 'both' ? 3 : 4; };
      H.sort(function (a, b) { return rank(a) - rank(b) || a.name.localeCompare(b.name); });
    }
    // ---- readiness (was get_payroll_readiness_check)
    var leaveOk = !c.errors.leave && !!c.data.leave, empReady = live && !!ef && !c.errors.employees, R = [];
    if (empReady) {
      var pend = {};
      if (leaveOk) c.rows('leave').forEach(function (a) {
        if (!a || !a.EmployeeID) return; var u = (a.LeavePeriods || []).filter(function (p) { return String(p.LeavePeriodStatus || '').toUpperCase() === 'REQUESTED'; }).reduce(function (s, p) { return s + (XK.num(p.NumberOfUnits) || 0); }, 0);
        if (u <= 0) return; var k = a.EmployeeID + '|' + (a.LeaveTypeID || ''), x = pend[k] || (pend[k] = { emp: a.EmployeeID, type: a.LeaveTypeID || '', title: leaveName[a.LeaveTypeID] || a.Title || 'Leave', units: 0 }); x.units = r2(x.units + u);
      });
      Object.keys(E).filter(function (id) { return onCal(id) && (E[id].status !== 'TERMINATED' || PS[id]) && (E[id].d || E[id].derr); }).forEach(function (id) {
        var y = E[id], d = y.d, miss = [];
        var a = (d || {}).HomeAddress || {}, t = (d || {}).TaxDeclaration;
        if (d) [[a.AddressLine1 && a.Region, 'Home address'], [d.DateOfBirth, 'Date of birth'], [t, 'Tax declaration'], [!t || t.TaxFileNumber || t.TFNExemptionType, 'TFN or exemption'], [!t || t.EmploymentBasis, 'Employment basis'],
          [!t || t.ResidencyStatus || t.AustralianResidentForTaxPurposes != null, 'Residency status'], [(d.BankAccounts || []).length, 'Bank account'], [d.OrdinaryEarningsRateID, 'Ordinary earnings rate'], [d.PayrollCalendarID, 'Payroll calendar']].forEach(function (q) { if (!q[0]) miss.push(q[1]); });
        var bal = {}; ((d || {}).LeaveBalances || []).forEach(function (b) { if (b.LeaveTypeID) bal[b.LeaveTypeID] = XK.num(b.NumberOfUnits) || 0; });
        var lv = Object.keys(pend).filter(function (k) { return pend[k].emp === id; }).map(function (k) { var x = pend[k], b = bal[x.type] || 0; return { title: x.title, units: x.units, bal: b, over: d ? x.units > b + 0.005 : false }; });
        var over = lv.some(function (x) { return x.over; });
        R.push({ name: y.name, err: d ? null : y.derr, miss: miss, lv: lv, over: over, st: !d ? 'Record did not load' : miss.length ? 'Details missing' : over ? 'Leave over balance' : lv.length ? 'Leave awaiting approval' : 'Ready' });
      });
      var rr = function (x) { return x.over ? 0 : x.miss.length || x.err ? 1 : x.lv.length ? 2 : 3; };
      R.sort(function (a, b) { return rr(a) - rr(b) || a.name.localeCompare(b.name); });
    }
    // ---- to clear: Required blocks a correct pay run, Review needs a look
    var T = [], task = function (cat, title, figure, items) { T.push({ cat: cat, title: title, figure: figure, items: items || [] }); };
    if (hoursReady) {
      var na1 = H.filter(function (x) { return x.notOk; }), df = H.filter(function (x) { return x.diff; }), mi = H.filter(function (x) { return x.cat === 'missing'; }), pd = H.filter(function (x) { return x.cat === 'paid'; }), hr = H.filter(function (x) { return x.cat === 'hourly'; });
      if (na1.length) task('Required', 'Timesheets not approved', plural(na1.length, 'employee') + ' · ' + hrs(XK.sum(na1.map(function (x) { return x.ts; }))) + ' hours', na1.map(function (x) { return x.name + ' — ' + x.status + ', ' + hrs(x.ts) + ' h'; }));
      if (df.length) task('Required', 'Payslip hours differ from the timesheet', plural(df.length, 'employee'), df.map(function (x) { return x.name + ' — timesheet ' + hrs(x.ts) + ' h, payslip ' + hrs(x.pay) + ' h (' + (x.vari > 0 ? '+' : '') + hrs(x.vari) + ')'; }));
      if (mi.length) task('Required', 'Timesheet in the period but no payslip in this pay run', plural(mi.length, 'employee'), mi.map(function (x) { return x.name + ' — ' + hrs(x.ts) + ' h (' + x.status + ')'; }));
      if (hr.length) task('Review', 'Hourly employee with no hours and no timesheet', plural(hr.length, 'employee'), hr.map(function (x) { return x.name; }));
      if (pd.length) task('Review', 'Paid hours without a timesheet (expected for salaried staff)', plural(pd.length, 'employee'), pd.map(function (x) { return x.name + ' — ' + hrs(x.pay) + ' h'; }));
    }
    if (empReady) {
      var ms = R.filter(function (x) { return x.miss.length; }), ov = R.filter(function (x) { return x.over; }), lw = R.filter(function (x) { return x.lv.length; });
      if (ms.length) task('Required', 'Employee details missing', plural(ms.length, 'employee'), ms.map(function (x) { return x.name + ' — ' + x.miss.join(', '); }));
      if (ov.length) task('Required', 'Leave requested is more than the balance', plural(ov.length, 'employee'), ov.map(function (x) { return x.name + ' — ' + x.lv.filter(function (l) { return l.over; }).map(function (l) { return l.title + ' ' + hrs(l.units) + ' h requested, ' + hrs(l.bal) + ' h balance'; }).join('; '); }));
      var lvN = lw.reduce(function (s, x) { return s + x.lv.length; }, 0);
      if (lw.length) task('Review', 'Leave awaiting approval', plural(lvN, 'request') + ' · ' + plural(lw.length, 'employee'), lw.map(function (x) { return x.name + ' — ' + x.lv.map(function (l) { return l.title + ' ' + hrs(l.units) + ' h'; }).join('; '); }));
    }
    var nReq = T.filter(function (t) { return t.cat === 'Required'; }).length;
    // ---- layout
    var stLabel = run.status === 'DRAFT' ? 'Draft' : run.status === 'POSTED' ? 'Posted' : run.status.charAt(0) + run.status.slice(1).toLowerCase();
    var dd = run.pay ? Math.round((XK.parse(run.pay) - XK.parse(c.today)) / 86400000) : null, rel = dd == null ? '' : dd === 0 ? 'today' : dd === 1 ? 'tomorrow' : dd === -1 ? 'yesterday' : dd > 0 ? 'in ' + dd + ' days' : dd < 0 ? -dd + ' days ago' : '';
    var nSlips = slips ? slips.length : null, waiting = live && (!M.detail || !pfOk || !tfOk || !ef) && !(M.runItem && M.runItem.error);
    var runOpts = M.runs.slice().sort(function (a, b) { return a.pay < b.pay ? 1 : a.pay > b.pay ? -1 : 0; }).map(function (r) { return '<option value="' + h(r.id) + '"' + (r.id === run.id ? ' selected' : '') + '>' + h('Paid ' + day(r.pay) + ' · ' + range(r.start, r.end) + ' · ' + (r.status === 'DRAFT' ? 'Draft' : r.status === 'POSTED' ? 'Posted' : r.status)) + '</option>'; }).join('');
    var k = [{ label: 'Wages', value: run.wages, sub: nSlips == null ? (live ? (M.runItem && M.runItem.error ? 'Gross earnings' : 'Loading payslips…') : 'Gross earnings') : plural(nSlips, 'employee') + ' paid' }, { label: 'PAYG withheld', value: run.tax }, { label: 'Super', value: run.sup },
      { label: 'Net pay', value: run.net, delta: M.prev && M.prev.net ? (run.net - M.prev.net) / Math.abs(M.prev.net) : null, sub: M.prev ? 'Last posted run ' + money(M.prev.net) + ' (paid ' + day(M.prev.pay) + ')' : 'No earlier posted run on this calendar' },
      { label: 'To clear', text: hoursReady || empReady ? String(nReq) : live ? '…' : 'N/A', red: nReq > 0, sub: T.length - nReq ? plural(T.length - nReq, 'item') + ' to review' : 'Required items' }];
    var lineOf = function (label, a, b) { return { item: label, cur: a, prev: M.prev ? b : null, chg: M.prev && a != null && b != null ? r2(a - b) : null, pct: M.prev && a != null && b ? (a - b) / Math.abs(b) : null }; };
    var cmp = [['Wages', 'wages'], ['Deductions', 'deductions'], ['PAYG withheld', 'tax'], ['Super', 'sup'], ['Reimbursements', 'reimb'], ['Net pay', 'net']].map(function (x) { return lineOf(x[0], run[x[1]], M.prev && M.prev[x[1]]); });
    var later = function (what) { return live ? (waiting && !tsErr.length ? 'Loading ' + what + ' from Xero…' : 'Not loaded — see the validation banner.') : 'N/A in a snapshot — ' + what + ' load in the live report (open it in mySMB).'; };
    var cls = { Required: 'xk-bad', Review: '' };
    body.innerHTML = '<div class="xk-card"><div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end"><label class="ctl">Pay run<select id="ps-run"' + (live ? '' : ' disabled') + '>' + runOpts + '</select></label>' +
        '<div class="muted">' + h([stLabel + ' pay run', 'pay period ' + range(run.start, run.end), 'payment date ' + day(run.pay) + (rel ? ' (' + rel + ')' : ''), cal ? cal.Name + (cal.CalendarType ? ' (' + String(cal.CalendarType).toLowerCase() + ')' : '') + ' calendar' : null].filter(Boolean).join(' · ')) + '</div></div></div>' +
      XK.kpis(k, c) +
      '<div class="xk-card"><h3>' + (run.status === 'DRAFT' ? 'To clear before pay day' : 'Found in this pay run') + '</h3>' + (!(hoursReady || empReady) ? '<p class="muted">' + h(later('payslips, timesheets and employee records')) + '</p>' :
        !T.length ? '<p>Nothing to clear: timesheets are approved, payslip hours match them and every employee\'s details are complete.</p>' :
        T.map(function (t) { return '<div class="xk-kpi" style="margin-bottom:8px"><div style="font-weight:600;margin:2px 0 4px"><span class="xk-chip ' + cls[t.cat] + '">' + t.cat + '</span> ' + h(t.title) + '</div><div class="sub">' + h(t.figure) + '</div>' +
          (t.items.length ? '<details><summary>' + plural(t.items.length, 'item') + '</summary><ul>' + t.items.map(function (i) { return '<li>' + h(i) + '</li>'; }).join('') + '</ul></details>' : '') + '</div>'; }).join('')) +
        '</div>' +
      '<div class="xk-card"><h3>This pay run against the last posted run</h3><div id="ps-cmp"></div></div>' +
      '<div class="xk-card detail-block"><h3>Timesheets and hours</h3>' + (hoursReady ? '<div id="ps-hours"></div><h3 style="margin-top:14px">Hours by earnings rate</h3><div id="ps-rates"></div>' : '<p class="muted">' + h(later('payslips and timesheets')) + '</p>') + '</div>' +
      '<div class="xk-card detail-block"><h3>Employee readiness</h3>' + (empReady ? '<div id="ps-ready"></div>' : '<p class="muted">' + h(c.errors.employees ? 'Employees could not be loaded — ' + c.err('employees') : later('employee records')) + '</p>') + '</div>';
    var sel = document.getElementById('ps-run'); if (sel) sel.addEventListener('change', function () { c.setOpt('run', sel.value); });
    var pctF = function (v) { return v == null || !isFinite(v) ? '' : (v >= 0 ? '+' : '') + XK.pct(v, 1); };
    XK.grid(document.getElementById('ps-cmp'), { columns: [{ key: 'item', title: '' }, { key: 'cur', title: 'This pay run', money: true }, { key: 'prev', title: M.prev ? 'Paid ' + day(M.prev.pay) : 'Last posted run', money: true }, { key: 'chg', title: 'Change', money: true }, { key: 'pct', title: 'Change %', num: true, fmt: pctF }], rows: cmp, empty: 'No pay run figures' }, c);
    if (hoursReady) {
      var hN = function (v) { return v == null ? '—' : hrs(v); }, hV = function (v) { return v == null ? '—' : (v > 0 ? '+' : '') + hrs(v); };
      XK.grid(document.getElementById('ps-hours'), { filter: true, columns: [{ key: 'name', title: 'Employee' }, { key: 'status', title: 'Timesheet' }, { key: 'ts', title: 'Timesheet hours', num: true, fmt: hN }, { key: 'pay', title: 'Payslip hours', num: true, fmt: hN }, { key: 'vari', title: 'Variance', num: true, fmt: hV }, { key: 'res', title: 'Result' }],
        rows: H, empty: 'No employees on this pay run\'s calendar', total: { name: 'Total', ts: XK.sum(H.map(function (x) { return x.ts; })), pay: XK.sum(H.map(function (x) { return x.pay; })) } }, c);
      var segRows = []; H.forEach(function (x) { x.segs.forEach(function (s) { segRows.push({ name: x.name, rate: s.rate, ts: s.ts, pay: s.pay, vari: s.vari }); }); });
      XK.grid(document.getElementById('ps-rates'), { filter: true, columns: [{ key: 'name', title: 'Employee' }, { key: 'rate', title: 'Earnings rate' }, { key: 'ts', title: 'Timesheet hours', num: true, fmt: hN }, { key: 'pay', title: 'Payslip hours', num: true, fmt: hN }, { key: 'vari', title: 'Variance', num: true, fmt: hV }], rows: segRows, empty: 'No hours on timesheets or payslips' }, c);
    }
    if (empReady) XK.grid(document.getElementById('ps-ready'), { filter: true, columns: [{ key: 'name', title: 'Employee' }, { key: 'st', title: 'Status' }, { key: 'missing', title: 'Missing details' }, { key: 'leave', title: 'Leave awaiting approval' }],
      rows: R.map(function (x) { return { name: x.name, st: x.st, missing: x.err ? x.err : x.miss.join(', ') || '—', leave: x.lv.map(function (l) { return l.title + ' ' + hrs(l.units) + ' h (balance ' + hrs(l.bal) + ' h)'; }).join('; ') || '—' }; }), empty: 'No employees on this pay run\'s calendar' }, c);
    // ---- checks (integrity and the tie; the items to clear are findings, not failures)
    var sumS = function (f) { return XK.sum((slips || []).map(function (s) { return XK.num(s[f]); })); };
    var tie = slips && slips.length ? [['wages', 'Wages', 'Wages'], ['tax', 'Tax', 'tax'], ['sup', 'Super', 'super'], ['net', 'NetPay', 'net pay']].map(function (x) { return { label: x[2], a: run[x[0]], b: sumS(x[1]) }; }) : null;
    var loadedNa = live ? (waiting ? 'Loading' : 'N/A') : 'N/A in a snapshot';
    var checks = [
      { name: 'Pay run totals = Σ its payslips (list_pay_runs against get_pay_run)', pass: tie ? tie.every(function (x) { return XK.near(x.a, x.b); }) : null,
        detail: tie ? tie.map(function (x) { return x.label + ' ' + money(x.a) + ' vs ' + money(x.b); }).join(' · ') + ' · ' + plural(slips.length, 'payslip') : M.runItem && M.runItem.error ? 'The pay run did not load: ' + M.runItem.error : slips ? 'No payslips in this pay run' : loadedNa },
      { name: 'Every payslip loaded', pass: pfOk ? !slipErr.length : null, detail: pfOk ? (slipErr.length ? slipErr.join('; ') : plural(slips.length, 'payslip')) : loadedNa },
      { name: 'Every timesheet: Hours = Σ its daily lines', pass: tfOk && !tsErr.length ? !tsBad.length : null, detail: tfOk ? (tsErr.length ? 'Timesheets did not load' : tsBad.length ? tsBad.join('; ') : plural(tsAll.length, 'timesheet') + ' in the pay period') : loadedNa },
      { name: 'Timesheets in the pay period loaded', pass: tfOk ? !tsErr.length && !tsCut : null, detail: tfOk ? (tsErr.length ? tsErr[0] : tsCut ? 'Over 1,000 — the first 1,000 compared' : 'every page') : loadedNa },
      { name: 'Every employee record loaded', pass: ef && live ? !Object.keys(E).some(function (id) { return E[id].derr; }) && (ef.length < 150) : null,
        detail: ef && live ? (Object.keys(E).filter(function (id) { return E[id].derr; }).map(function (id) { return E[id].name + ': ' + E[id].derr; }).join('; ') || plural(ef.length, 'employee record')) + (ef.length >= 150 ? ' — the first 150 only' : '') : loadedNa },
      { name: 'All employees and leave applications loaded', pass: c.errors.employees || c.errors.leave ? null : !(c.truncated('employees') || c.truncated('leave')), detail: c.errors.employees || c.errors.leave ? 'N/A — ' + (c.err('employees') || c.err('leave')) : ['employees', 'leave'].filter(function (id) { return c.truncated(id); }).join(', ') || 'every page' }
    ];
    if (slips && slips.length >= 150) checks.push({ name: 'Every payslip compared', pass: false, detail: slips.length + ' payslips — the first 150 only' });
    notes.push('Pay run: ' + (c.opt('run') === run.id ? 'chosen in the picker' : run.status === 'DRAFT' ? 'the next draft (earliest payment date)' : 'the latest posted (no draft)') + '; compared with the last posted pay run on the same calendar.');
    notes.push('Hours: payslip earnings lines (not leave) against timesheets inside the pay period, for employees on this pay run\'s calendar — in total and by earnings rate (Xero keeps payslip hours per period, not per day).');
    notes.push('This report reviews only: it never approves timesheets or leave, or posts the pay run.');
    notes.push('Payslips, timesheets and employee records load after the report opens, so a shared snapshot keeps the pay run totals only; Download PDF and Excel keep everything.');
    var per = 'Pay period ' + range(run.start, run.end) + ' · payment date ' + day(run.pay) + ' · ' + stLabel;
    this._x = { M: M, run: run, cmp: cmp, H: H, R: R, T: T, hoursReady: hoursReady, empReady: empReady, day: day, per: per };
    return { checks: checks, notes: notes, na: na, period: per };
  },
  excel: function (c) {
    var x = this._x, sh = function (n, t, hd, rows) { return { name: n, rows: [[{ v: c.company || 'N/A — not in source', s: 'title' }], [{ v: t, s: 'bold' }], [x && x.run ? x.per : 'No pay run'], []].concat(hd ? [hd.map(function (v) { return { v: v, s: 'bold' }; })] : [], rows || []) }; };
    if (!x || !x.run) return [sh('Pay run', 'Payroll summary')];
    var m = function (v) { return v == null ? null : { v: v, s: 'money' }; };
    var out = [sh('Pay run', 'Payroll summary', ['', 'This pay run', x.M.prev ? 'Paid ' + x.day(x.M.prev.pay) : 'Last posted run', 'Change', 'Change %'], x.cmp.map(function (r) { return [r.item, m(r.cur), m(r.prev), m(r.chg), r.pct == null || !isFinite(r.pct) ? null : XK.pct(r.pct, 1)]; })),
      sh('To clear', 'To clear', ['Category', 'Item', 'Figure', 'Detail'], x.T.map(function (t) { return [t.cat, t.title, t.figure, t.items.join('; ')]; }))];
    if (x.hoursReady) { var hr = []; x.H.forEach(function (r) { hr.push([r.name, 'All rates', r.status, r.ts, r.pay, r.vari, r.res]); r.segs.forEach(function (g) { hr.push([r.name, g.rate, null, g.ts, g.pay, g.vari, null]); }); }); out.push(sh('Hours', 'Timesheets and hours', ['Employee', 'Earnings rate', 'Timesheet', 'Timesheet hours', 'Payslip hours', 'Variance', 'Result'], hr)); }
    if (x.empReady) out.push(sh('Readiness', 'Employee readiness', ['Employee', 'Status', 'Missing details', 'Leave awaiting approval'], x.R.map(function (r) { return [r.name, r.st, r.err || r.miss.join(', '), r.lv.map(function (l) { return l.title + ' ' + l.units + ' h (balance ' + l.bal + ' h)'; }).join('; ')]; })));
    return out;
  }
});
