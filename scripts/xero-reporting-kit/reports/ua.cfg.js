XK.app({
  title: 'Unpaid & Aged Accounts', primary: 'tb', org: 'org', conns: 'connections', noBasis: true,
  // Receivables and payables side by side, aged by days past the due date, with a review-only email draft per contact.
  // No as-at control: Xero's lists give today's amounts due, so the report is always as at today (as_at feeds the Trial Balance ties).
  inputs: { org: 'org', persona: 'persona', display: 'display' },
  defaults: { as_at: '2026-09-25', show: 'Receivables and payables', issued: 'Any date', org: '', page: 1, persona: 'Bookkeeper',
    display: '{"cents":1,"k":0,"zeros":0,"neg":"paren","red":1,"hdr":1,"ftr":1,"style":"xero","dens":"100","p":"custom","a":"today","c":"none","v":"contacts","o":""}' },
  uses: { ar_invoices: ['org'], ar_credit_notes: ['org'], ar_overpayments: ['org'], ar_prepayments: ['org'], ap_invoices: ['org'], ap_credit_notes: ['org'], ap_overpayments: ['org'], ap_prepayments: ['org'], tb: ['as_at', 'org'], org: ['org'], connections: [] },
  paged: { ar_invoices: { input: 'page', key: 'Invoices' }, ar_credit_notes: { input: 'page', key: 'CreditNotes' }, ar_overpayments: { input: 'page', key: 'Overpayments' }, ar_prepayments: { input: 'page', key: 'Prepayments' },
    ap_invoices: { input: 'page', key: 'Invoices' }, ap_credit_notes: { input: 'page', key: 'CreditNotes' }, ap_overpayments: { input: 'page', key: 'Overpayments' }, ap_prepayments: { input: 'page', key: 'Prepayments' } },
  tools: { ar_invoices: 'list_invoices (sales invoices awaiting payment)', ar_credit_notes: 'list_credit_notes (unallocated sales credit notes)', ar_overpayments: 'list_overpayments (unallocated, received)', ar_prepayments: 'list_prepayments (unallocated, received)',
    ap_invoices: 'list_invoices (bills awaiting payment)', ap_credit_notes: 'list_credit_notes (unallocated supplier credit notes)', ap_overpayments: 'list_overpayments (unallocated, spent)', ap_prepayments: 'list_prepayments (unallocated, spent)',
    tb: 'get_trial_balance (Accounts Receivable and Accounts Payable today, for the ties)', org: 'get_organisation', connections: 'list_connections' },
  enums: [{ input: 'show', label: 'Show', options: [['Receivables and payables', 'Receivables and payables'], ['Receivables', 'Receivables (customers)'], ['Payables', 'Payables (suppliers)']] },
    { input: 'issued', label: 'Issued', options: [['Any date', 'Any date'], ['This month', 'This month'], ['Last month', 'Last month'], ['This quarter', 'This quarter'], ['Last quarter', 'Last quarter'], ['This financial year', 'This financial year'], ['Last financial year', 'Last financial year']] }],
  roll: function () { return { as_at: XK.asAt('today') }; }, // Xero's lists give today's amounts due, so the report is always as at today
  views: [['contacts', 'By contact'], ['items', 'Invoices and bills']],
  render: function (c) {
    // this report's own styles (the Draft email buttons and dialog, in the kit's colours), added once before the first draw
    if (!document.getElementById('ua-css')) {
      var st = document.createElement('style'); st.id = 'ua-css';
      st.textContent = '.ua-draft{font:inherit;font-size:12px;font-weight:600;border-radius:4px;padding:3px 10px;cursor:pointer;border:1px solid var(--btn);background:var(--card);color:var(--btn);white-space:nowrap}' +
      '.ua-mask{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}.ua-mask[hidden]{display:none}' +
      '.ua-box{background:var(--card);color:var(--ink);border:1px solid var(--line);border-top:4px solid var(--accent);border-radius:8px;width:min(760px,100%);max-height:92vh;overflow:auto;padding:18px 20px}' +
      '.ua-box h3{margin:0 0 4px;font-size:16px}.ua-box label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin:10px 0 0}' +
      '.ua-box input,.ua-box textarea{display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit;font-size:13px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:4px;padding:6px 8px}' +
      '.ua-box textarea{font-family:ui-monospace,Consolas,monospace;font-size:12px;min-height:240px;resize:vertical}.ua-box .btns{display:flex;flex-wrap:wrap;margin-top:14px}' +
      '.ua-box .btns button.pri{background:var(--btn);color:var(--btn-ink)}@media print{.ua-draft,.ua-mask{display:none!important}}';
      document.head.appendChild(st);
    }
    var self = this, body = c.body, money = function (v) { return XK.money(v, c.currency, c.display); }, r2 = function (v) { return Math.round(v * 100) / 100; }, asAt = c.inputs.as_at;
    var show = c.inputs.show || 'Receivables and payables', COLS = ['Not due', '1 - 30', '31 - 60', '61 - 90', '90+'];
    var PRE = { 'This month': 'this_month', 'Last month': 'last_month', 'This quarter': 'this_quarter', 'Last quarter': 'last_quarter', 'This financial year': 'this_fy', 'Last financial year': 'last_fy' };
    var issued = PRE[c.inputs.issued] ? c.inputs.issued : 'Any date', rng = PRE[issued] ? XK.preset(PRE[issued], c.fy.month, asAt) : null;
    var SIDES = [{ key: 'ar', pre: 'ar_', party: 'Customer', noun: 'invoice', nouns: 'invoices', label: 'Receivables', head: 'Receivables — who owes you', bs: /^Accounts Receivable$/i, bsName: 'Accounts Receivable', sign: 1, recon: 'Aged Receivables',
        types: { invoices: 'ACCREC', credit_notes: 'ACCRECCREDIT', overpayments: 'RECEIVE-OVERPAYMENT', prepayments: 'RECEIVE-PREPAYMENT' } },
      { key: 'ap', pre: 'ap_', party: 'Supplier', noun: 'bill', nouns: 'bills', label: 'Payables', head: 'Payables — who you owe', bs: /^Accounts Payable$/i, bsName: 'Accounts Payable', sign: -1, recon: 'Aged Payables',
        types: { invoices: 'ACCPAY', credit_notes: 'ACCPAYCREDIT', overpayments: 'SPEND-OVERPAYMENT', prepayments: 'SPEND-PREPAYMENT' } }]
      .filter(function (s) { return show === 'Receivables and payables' || show === s.label; });
    if (SIDES.some(function (s) { return !c.errors[s.pre + 'invoices'] && !c.data[s.pre + 'invoices']; })) return {};
    var A = XK.parse(asAt), days = function (a) { return Math.round((A - XK.parse(a)) / 86400000); };
    var bucket = function (d) { return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4; };
    var tbT = c.data.tb ? XK.tbYtd(c.data.tb) : null, base = c.currency;
    SIDES.forEach(function (s) {
      var ids = ['invoices', 'credit_notes', 'overpayments', 'prepayments'].map(function (k) { return s.pre + k; });
      s.err = c.errors[s.pre + 'invoices'] ? c.err(s.pre + 'invoices') : null;
      s.failed = ids.filter(function (id) { return c.errors[id]; }); s.cut = ids.filter(function (id) { return c.truncated(id); });
      // open documents in base currency: unallocated credit notes, overpayments and prepayments are negative, as in Xero's aged reports
      var sets = { invoices: c.rows(s.pre + 'invoices'), credit_notes: c.rows(s.pre + 'credit_notes'), overpayments: c.rows(s.pre + 'overpayments'), prepayments: c.rows(s.pre + 'prepayments'), types: s.types };
      var docs = s.err ? [] : XK.openDocs(sets, base, asAt);
      s.later = s.err ? 0 : XK.openDocs(sets, base, null).length - docs.length; // dated after today: left out until their date, as in Xero's aged reports
      var all = docs.map(function (d) {
        var inv = d.kind === 'Invoice', dueRaw = inv ? XK.isoDate(d.raw.DueDateString || d.raw.DueDate) : d.date, due = d.due || d.date || asAt, age = days(due);
        return { kind: d.kind, number: d.number, date: d.date || '', due: due, name: d.contact, cid: d.cid, balance: d.amount, cur: d.cur, fx: d.fx, orig: d.fx ? XK.num(inv ? d.raw.AmountDue : d.raw.RemainingCredit) : null, inv: inv, age: age, b: bucket(age), noDue: inv && !dueRaw };
      });
      s.items = rng ? all.filter(function (x) { return x.date && x.date >= rng.start && x.date <= rng.end; }) : all;
      var byC = {};
      s.items.forEach(function (x) {
        var y = byC[x.cid] || (byC[x.cid] = { cid: x.cid, name: x.name, b: COLS.map(function () { return 0; }), total: 0, n: 0, oldest: null, items: [] });
        y.b[x.b] = r2(y.b[x.b] + x.balance); y.total = r2(y.total + x.balance); y.n++; y.items.push(x); if (x.inv && x.age > 0 && (y.oldest == null || x.age > y.oldest)) y.oldest = x.age;
      });
      // most overdue first, as a chase list reads
      s.contacts = Object.keys(byC).map(function (k) { return byC[k]; }).filter(function (y) { return Math.abs(y.total) >= 0.005 || y.b.some(function (v) { return Math.abs(v) >= 0.005; }); })
        .sort(function (a, b) { return ((b.oldest || 0) - (a.oldest || 0)) || a.name.localeCompare(b.name); });
      s.contacts.forEach(function (y) { y.items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; }); });
      s.tot = COLS.map(function (_, j) { return XK.sum(s.contacts.map(function (x) { return x.b[j]; })); });
      s.total = XK.sum(s.items.map(function (x) { return x.balance; }));
      s.late = s.items.filter(function (x) { return x.inv && x.age > 0; }); s.overdue = r2(s.total - s.tot[0]);
      s.fxN = s.items.filter(function (x) { return x.fx; }).length;
      var tbv = tbT ? tbT.named(s.bs) : null; s.control = tbv == null ? null : r2(s.sign * tbv);
    });
    var AR = SIDES.filter(function (s) { return s.key === 'ar'; })[0], AP = SIDES.filter(function (s) { return s.key === 'ap'; })[0], plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
    var k = [];
    if (AR) k.push({ label: 'Owed to you', value: AR.err ? null : AR.total, sub: AR.err ? 'Receivables did not load' : plural(AR.items.filter(function (x) { return x.inv; }).length, 'invoice') + ' · ' + plural(AR.contacts.length, 'customer') });
    if (AP) k.push({ label: 'You owe', value: AP.err ? null : AP.total, sub: AP.err ? 'Payables did not load' : plural(AP.items.filter(function (x) { return x.inv; }).length, 'bill') + ' · ' + plural(AP.contacts.length, 'supplier') });
    if (AR && AP) k.push({ label: 'Net position', value: AR.err || AP.err ? null : r2(AR.total - AP.total), sub: 'Owed to you less what you owe' });
    if (AR) k.push({ label: 'Overdue receivables', value: AR.err ? null : AR.overdue, red: !AR.err && AR.overdue > 0.005, sub: AR.err ? '' : plural(AR.late.length, 'invoice') + ' past the due date' });
    if (AP) k.push({ label: 'Overdue payables', value: AP.err ? null : AP.overdue, red: !AP.err && AP.overdue > 0.005, sub: AP.err ? '' : plural(AP.late.length, 'bill') + ' past the due date' });
    var view = c.view || 'contacts', on = XK.asOfLine(asAt).replace(/^As at /, '');
    body.innerHTML = XK.kpis(k, c) +
      '<div class="xk-card" style="margin-top:16px"><h3>Ageing — days past the due date, as at ' + XK.h(on) + (rng ? ' · issued ' + XK.h(XK.periodLine(rng.start, rng.end)) : '') + '</h3><div id="ua-chart"></div></div>' +
      SIDES.map(function (s) { return '<div class="xk-card" style="margin-top:16px"><h3>' + XK.h(s.head) + '</h3>' + (s.err ? '<p class="xk-err">' + XK.h(s.err) + '</p>' : '<div id="ua-grid-' + s.key + '"></div>') + '</div>'; }).join('');
    var colObjs = COLS.map(function (t, j) { return { key: 'b' + j, title: t, money: true }; });
    SIDES.forEach(function (s) {
      var el = document.getElementById('ua-grid-' + s.key); if (!el) return;
      if (view === 'items') XK.grid(el, { rows: s.items.map(function (x) { return Object.assign({}, x, { st: !x.inv ? 'Credit' : x.age > 0 ? plural(x.age, 'day') + ' overdue' : x.age === 0 ? 'Due today' : 'Not due' }); }).sort(function (a, b) { return b.age - a.age; }), filter: true,
        columns: [{ key: 'name', title: s.party }, { key: 'kind', title: 'Type' }, { key: 'number', title: 'Number' }, { key: 'date', title: 'Date' }, { key: 'due', title: 'Due date' }, { key: 'age', title: 'Days overdue', num: true, fmt: function (v, r) { return r.inv && v > 0 ? v : ''; } }, { key: 'st', title: 'Status' }, { key: 'balance', title: 'Total due (' + base + ')', money: true }, { key: 'cur', title: 'Currency' }],
        total: { name: 'Total', balance: s.total }, empty: 'No unpaid ' + s.nouns + '.' }, c);
      else XK.grid(el, { rows: s.contacts.map(function (x) { var o = { name: x.name, n: x.n, total: x.total, oldest: x.oldest, cid: x.cid }; x.b.forEach(function (v, j) { o['b' + j] = v; }); return o; }), filter: true,
        columns: [{ key: 'name', title: s.party }, { key: 'n', title: 'Items', num: true }].concat(colObjs).concat([{ key: 'total', title: 'Total due (' + base + ')', money: true },
          { key: 'oldest', title: 'Oldest overdue (days)', num: true, fmt: function (v) { return v == null ? '' : v; } },
          { key: 'cid', title: 'Email', html: true, fmt: function (v, r) { return v == null ? '' : '<button type="button" class="ua-draft" data-side="' + s.key + '" data-cid="' + XK.h(v) + '" aria-label="Draft an email to ' + XK.h(r.name) + '">Draft email</button>'; } }]),
        total: (function () { var o = { name: 'Total', n: s.items.length, total: s.total }; s.tot.forEach(function (v, j) { o['b' + j] = v; }); return o; })(), empty: 'No unpaid ' + s.nouns + '.' }, c);
    });
    var live = SIDES.filter(function (s) { return !s.err; });
    XK.bars(document.getElementById('ua-chart'), { title: 'Total due by age', labels: COLS, series: live.map(function (s) { return { name: s.label, values: s.tot }; }) }, c);
    self._x = { sides: SIDES, COLS: COLS, rng: rng };
    // Draft email: a review-only message for one contact, opened in Outlook or copied. Nothing is sent and nothing in Xero changes.
    body.onclick = function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.ua-draft') : null; if (!b) return;
      var s = SIDES.filter(function (x) { return x.key === b.getAttribute('data-side'); })[0], ct = s && s.contacts.filter(function (x) { return x.cid === b.getAttribute('data-cid'); })[0];
      if (ct) self.draft(c, s, ct);
    };
    var checks = [];
    SIDES.forEach(function (s) {
      if (s.err) { checks.push({ name: 'Open ' + s.nouns + ' loaded', pass: false, detail: s.err }); return; }
      var bad = s.contacts.filter(function (x) { return !XK.near(XK.sum(x.b), x.total); }), tie = s.label + ' total = ' + s.bsName + ' on the Trial Balance at ' + asAt;
      checks.push({ name: 'Each ' + s.party.toLowerCase() + '\'s total due = Σ its age buckets, and the ' + s.label.toLowerCase() + ' total = Σ the open documents', pass: bad.length === 0 && XK.near(XK.sum(s.tot), s.total), detail: bad.length ? bad.length + ' ' + s.party.toLowerCase() + '(s) differ' : money(s.total) + ' over ' + plural(s.items.length, 'document') });
      checks.push({ name: 'All open ' + s.nouns + ', credit notes, overpayments and prepayments loaded', pass: !s.failed.length && !s.cut.length, detail: s.failed.length ? 'Not loaded: ' + s.failed.map(function (id) { return c.err(id); }).join('; ') : s.cut.length ? 'May be truncated: ' + s.cut.join(', ') + (c.pageError(s.cut[0]) ? ' (' + c.pageError(s.cut[0]) + ')' : ' — over 20 pages') : plural(s.items.length, 'document') });
      if (rng) checks.push({ name: tie, pass: null, detail: 'N/A — Issued = ' + issued + ' leaves out documents dated outside it; choose Any date for the tie' });
      else if (c.errors.tb) checks.push({ name: tie, pass: null, detail: c.err('tb') });
      else if (s.control == null) checks.push({ name: tie, pass: null, detail: 'N/A — no ' + s.bsName + ' line on the Trial Balance' });
      else if (XK.near(s.total, s.control)) checks.push({ name: tie, pass: true, detail: money(s.total) + ' vs ' + money(s.control) });
      else if (s.fxN) checks.push({ name: s.label + ' total vs ' + s.bsName + ' on the Trial Balance (information)', pass: null, info: true, detail: 'Difference ' + money(r2(s.total - s.control)) + ' — ' + s.fxN + ' foreign-currency document(s) are converted at their own rates; Xero revalues them on the Balance Sheet' });
      else checks.push({ name: tie, pass: false, detail: money(s.total) + ' vs ' + money(s.control) + ' — out of balance ' + money(r2(s.total - s.control)) + ' (e.g. a manual journal to ' + s.bsName + '; see ' + s.recon + ')' });
      checks.push({ name: 'Every unpaid ' + s.noun + ' has a ' + s.party.toLowerCase() + ' and a due date', pass: s.items.every(function (x) { return x.cid && !x.noDue; }), detail: s.items.filter(function (x) { return !x.cid || x.noDue; }).length + ' without' });
    });
    var fxAll = SIDES.reduce(function (a, s) { return a + (s.fxN || 0); }, 0), later = SIDES.reduce(function (a, s) { return a + (s.later || 0); }, 0);
    return { checks: checks, notes: ['Open ' + SIDES.map(function (s) { return s.key === 'ar' ? 'sales invoices' : 'bills'; }).join(' and ') + ' with their amount due today, aged by days past the due date (Not due = not yet due). Unallocated credit notes, overpayments and prepayments are included as negative amounts, aged by their date, as Xero does.' + (rng ? ' Only documents dated ' + XK.periodLine(rng.start, rng.end) + ' (Issued = ' + issued + ').' : '')]
      .concat(later ? [later + ' document(s) dated after today are left out until their date, as in Xero\'s aged reports.'] : [])
      .concat(fxAll ? [fxAll + ' foreign-currency document(s) converted to ' + base + ' at each document\'s own rate.'] : [])
      .concat(['Draft email writes a message for one contact listing their open items, for you to review and send from Outlook. Nothing is sent from this report, and nothing in Xero changes.']),
      na: ['Unpaid invoices and bills at an earlier date (this report shows today\'s amounts due; Aged Receivables and Aged Payables rebuild an earlier date)', 'Contact email addresses (not read by this report: type the address in the draft)'], period: XK.asOfLine(asAt) + ' · Ageing by due date' };
  },
  draft: function (c, s, ct) {
    var LIMIT = 6500, ar = s.key === 'ar', co = c.company || 'our business', d2 = function (v) { var p = String(v || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
    var amt = function (v) { return (v < 0 ? '-' : '') + XK.symbol(c.currency) + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var today = d2(c.inputs.as_at), n = ct.items.filter(function (x) { return x.inv; }).length, nc = ct.items.length - n, what = ar ? (n === 1 ? 'invoice' : 'invoices') : (n === 1 ? 'bill' : 'bills'), less = nc ? ', less ' + nc + ' credit' + (nc === 1 ? '' : 's') : '';
    var table = function () {
      var head = ar ? ['Invoice', 'Date', 'Due date', 'Amount', 'Days overdue'] : ['Bill', 'Date', 'Due date', 'Amount'];
      var rows = ct.items.map(function (x) { var r = [x.inv ? x.number || '—' : x.number ? x.number + ' (' + x.kind.toLowerCase() + ')' : x.kind, d2(x.date), x.inv ? d2(x.due) : '—', amt(x.balance) + (x.fx && x.orig != null ? ' (' + x.cur + ' ' + Math.abs(x.orig).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ')' : '')]; if (ar) r.push(x.inv && x.age > 0 ? String(x.age) : '—'); return r; });
      var w = head.map(function (h, i) { return Math.max(h.length, Math.max.apply(null, rows.map(function (r) { return r[i].length; }).concat([0]))); });
      return [head].concat(rows).map(function (r) { return r.map(function (v, i) { return v + new Array(w[i] - v.length + 1).join(' '); }).join('  ').replace(/\s+$/, ''); }).join('\n');
    };
    var text = function (full) {
      var list = full ? table() : '[Paste the list of ' + what + ' here: press Copy email in the report. It was too long for an Outlook link.]';
      return (ar ? ['Hi ' + ct.name + ',', '', 'Our records show the following ' + what + ' from ' + co + ' unpaid as at ' + today + ':', '', list, '', 'Total outstanding: ' + amt(ct.total) + ' across ' + n + ' ' + what + less + '.', '',
        'Could you please arrange payment, or let us know when we can expect it? If you have already paid, please send the remittance details and we will update our records.']
        : ['Hi ' + ct.name + ',', '', 'We are processing the following ' + what + ' from you, unpaid as at ' + today + ':', '', list, '', 'Total: ' + amt(ct.total) + ' across ' + n + ' ' + what + less + '.', '',
        'Please let us know if anything here does not match your records.']).concat(['', 'Kind regards,', co]).join('\n');
    };
    var $ = function (id) { return document.getElementById(id); }, dlg = $('ua-dlg');
    if (!dlg) {
      dlg = document.createElement('div'); dlg.id = 'ua-dlg'; dlg.className = 'ua-mask no-print'; dlg.hidden = true;
      dlg.innerHTML = '<div class="ua-box" role="dialog" aria-modal="true" aria-labelledby="ua-dlg-t"><h3 id="ua-dlg-t"></h3><p class="muted" id="ua-dlg-s"></p>' +
        '<label>To<input type="email" id="ua-to" placeholder="Type the email address"></label><label>Subject<input type="text" id="ua-sub"></label><label>Message<textarea id="ua-body" spellcheck="true"></textarea></label>' +
        '<p class="muted" id="ua-note"></p><div class="btns"><button type="button" id="ua-copy">Copy email</button><button type="button" id="ua-close">Close</button><button type="button" id="ua-open" class="pri">Open in Outlook</button></div></div>';
      document.body.appendChild(dlg);
      var close = function () { dlg.hidden = true; var f = dlg._from; if (f && f.focus) f.focus(); };
      $('ua-close').addEventListener('click', close);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dlg.hidden) close(); });
      $('ua-copy').addEventListener('click', function () {
        var all = 'Subject: ' + $('ua-sub').value + '\n\n' + $('ua-body').value, done = function () { $('ua-note').textContent = 'Copied. Paste it into your email.'; };
        var fallback = function () { var t = $('ua-body'); t.focus(); t.select(); try { document.execCommand('copy'); done(); } catch (x) { $('ua-note').textContent = 'Select the message and copy it (Ctrl+C).'; } };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(all).then(done, fallback); else fallback();
      });
      $('ua-open').addEventListener('click', function () {
        var u = function (b) { var to = $('ua-to').value.trim(); return 'https://outlook.office.com/mail/deeplink/compose?' + (to ? 'to=' + encodeURIComponent(to) + '&' : '') + 'subject=' + encodeURIComponent($('ua-sub').value) + '&body=' + encodeURIComponent(b); };
        var url = u($('ua-body').value);
        if (url.length > LIMIT && dlg._short) { url = u(dlg._short()); $('ua-note').textContent = 'The list is too long for an Outlook link, so Outlook opens with the totals only. Press Copy email and paste the list into the draft.'; }
        window.open(url, '_blank', 'noopener');
      });
    }
    $('ua-dlg-t').textContent = 'Email draft for ' + ct.name + ' (not sent)';
    $('ua-dlg-s').textContent = n + ' ' + what + less + ' totalling ' + amt(ct.total) + ', as filtered in the report. Review it, then open it in Outlook or copy it.';
    $('ua-to').value = '';
    $('ua-sub').value = (ar ? 'Payment reminder: unpaid ' + what + ' – ' : 'Bills we are processing – ') + ct.name + ' – ' + today;
    $('ua-body').value = text(true);
    $('ua-note').textContent = 'Nothing is sent from this report. Outlook opens the draft so you can check and send it yourself.';
    dlg._short = function () { return text(false); }; dlg._from = document.activeElement; dlg.hidden = false; $('ua-to').focus();
  },
  excel: function (c) {
    var x = this._x; if (!x) return [];
    var sheets = [];
    x.sides.forEach(function (s) {
      if (s.err) return;
      var rows = [[{ v: c.company || 'N/A — not in source', s: 'title' }], [{ v: 'Unpaid & Aged Accounts · ' + s.label, s: 'bold' }], [XK.asOfLine(c.inputs.as_at) + ' · days past the due date' + (x.rng ? ' · issued ' + XK.periodLine(x.rng.start, x.rng.end) : '')], [],
        [s.party, 'Items'].concat(x.COLS).concat(['Total due (' + c.currency + ')', 'Oldest overdue (days)']).map(function (t) { return { v: t, s: 'bold' }; })]
        .concat(s.contacts.map(function (r) { return [r.name, r.n].concat(r.b.map(function (v) { return { v: v, s: 'money' }; })).concat([{ v: r.total, s: 'money' }, r.oldest == null ? '' : r.oldest]); }))
        .concat([[{ v: 'Total', s: 'bold' }, s.items.length].concat(s.tot.map(function (v) { return { v: v, s: 'moneyBold' }; })).concat([{ v: s.total, s: 'moneyBold' }, ''])]);
      sheets.push({ name: s.label + ' by contact', rows: rows, widths: [34, 8, 14, 14, 14, 14, 14, 16, 12] });
    });
    var items = [['Side', 'Contact', 'Type', 'Number', 'Date', 'Due date', 'Days overdue', 'Total due (' + c.currency + ')', 'Currency'].map(function (t) { return { v: t, s: 'bold' }; })];
    x.sides.forEach(function (s) { s.contacts.forEach(function (ct) { ct.items.forEach(function (r) { items.push([s.label, r.name, r.kind, r.number, r.date, r.inv ? r.due : '', r.inv && r.age > 0 ? r.age : '', { v: r.balance, s: 'money' }, r.cur]); }); }); });
    sheets.push({ name: 'Invoices and bills', rows: items, widths: [12, 32, 12, 14, 12, 12, 12, 16, 10] });
    return sheets;
  }
});
