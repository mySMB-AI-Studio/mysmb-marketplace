---
name: MYOB Unpaid & Aged Accounts
description: MYOB Unpaid & Aged Accounts (M32, M40) as a live, validated report in MYOB styling. Use when the user asks for unpaid and aged accounts, receivables and payables together, who owes them and who they owe, overdue invoices and bills by contact, or an email draft chasing a customer's unpaid invoices.
---
# Unpaid & Aged Accounts (M32, M40)

Use when the user asks for unpaid and aged accounts, receivables and payables together, who owes them and who they owe, overdue invoices and bills by contact, or an email draft chasing a customer's unpaid invoices. Load `myob-report-foundation` first and follow its *Build a kit report* steps. Report title: **MYOB Unpaid & Aged Accounts**. Template: `myob-reporting-studio` / `unpaid-aged-accounts-myob` (for `artifact_from_template`); without that tool, copy the blocks below — do not rewrite them. This skill needs the `myob-accounting` connector (`list_invoices`, `list_bills`, `get_balance_sheet`, `list_accounts`, `list_company_files`).

MYOB location: No single MYOB report: Reporting → Reports → Sales → Unpaid invoices and Purchases → Unpaid bills, both aged by due date, side by side. Library: MYOB Reports Prompt Library v1.2 → Prompts → M32, M40. Delivery: Extra (not a library row: first built by Neil Simon on 11 Nov 2026, rebuilt on the kit 1 Dec 2026).

## Discovery call

Call `list_invoices` and `list_bills` once each with `status` = `Open`, `get_balance_sheet` once with `date` = today, `list_accounts` once and `list_company_files` once. A `{"__error": …}` result is a failed call: report its message.

## Date defaults

Always as at today — MYOB's API gives today's open balances (the kit sets `as_at`; leave it). Ageing is days past the due date. `show` = `Receivables and payables` | `Receivables` | `Payables`; `issued` keeps only invoices and bills dated in a period (`Any date` — the default — for the Balance Sheet ties). The view is display `v` (`contacts` | `items`).

## Members

| Member / view | How |
|---|---|
| Receivables and payables by contact | Customer or supplier name | number | Invoices or Bills | Not due | 1 - 30 | 31 - 60 | 61 - 90 | 90+ | Total due | Oldest overdue | Draft email; one table per side with a totals row, most overdue first, KPI tiles and an ageing chart |
| Invoices and bills | Report = Invoices and bills (each open invoice and bill with its days overdue) |
| Email draft per contact | Draft email: a message listing that contact's open items, to review and open in Outlook or copy (nothing is sent from the report) |
| As at an earlier date | N/A — MYOB's API gives today's open balances |

## Validation checks (shown in the banner)

- Each contact's total due = Σ its age buckets, and each side's total = Σ its invoices or bills
- **Independent ties:** receivables total = the receivables account, payables total = the payables account, on the Balance Sheet (N/A when Issued is not Any date)
- Every unpaid invoice and bill has a contact and a due date

## Save as

`fileName`: `unpaid-aged-accounts-myob.html` · `tags`: ["myob","accounts-receivable","accounts-payable","ageing","unpaid"]

## QA test script (golden set)

1. On the golden-set file, ask for this report at the library's example period; confirm the discovery call succeeded and the report saved.
2. Compare the headline figures: Ledger (test-wave12.js) as at 28 Sep 2026: receivables total = the receivables account and payables total = the payables account; net position = the difference.
3. Validation banner: every check passes (the independent tie included), or shows N/A with a stated reason.
4. Change every control and confirm the report refetches and still validates; switch Detail level to Summary, then Detail; toggle Style and the dark theme.
5. Download PDF and Download Excel and confirm they match the screen (the Excel file has Validation and Parameters sheets).
6. Download or Share from the report window: the snapshot keeps the period and figures and disables the refetching controls.
7. Cross-client isolation (LIB-002): the saved report and every export carry only this company file's figures and name.

## dataBindings

```json
{
  "inputs": [
    {
      "name": "as_at",
      "label": "As at",
      "type": "date",
      "default": "today"
    },
    {
      "name": "show",
      "label": "Show",
      "type": "enum",
      "options": [
        "Receivables and payables",
        "Receivables",
        "Payables"
      ],
      "default": "Receivables and payables"
    },
    {
      "name": "issued",
      "label": "Issued",
      "type": "enum",
      "options": [
        "Any date",
        "This month",
        "Last month",
        "This quarter",
        "Last quarter",
        "This financial year",
        "Last financial year"
      ],
      "default": "Any date"
    },
    {
      "name": "company_file",
      "label": "Company file",
      "type": "string",
      "maxLength": 64,
      "default": ""
    },
    {
      "name": "persona",
      "label": "View as",
      "type": "enum",
      "options": [
        "Client",
        "Bookkeeper",
        "Practitioner",
        "Executive"
      ],
      "default": "Bookkeeper"
    },
    {
      "name": "display",
      "label": "Display settings",
      "type": "string",
      "maxLength": 300,
      "default": "{\"cents\":1,\"k\":0,\"zeros\":0,\"neg\":\"paren\",\"red\":0,\"hdr\":1,\"ftr\":1,\"style\":\"myob\",\"dens\":\"100\",\"p\":\"custom\",\"a\":\"today\",\"c\":\"none\",\"v\":\"contacts\"}"
    }
  ],
  "bindings": [
    {
      "id": "invoices",
      "tool": {
        "mcp": "myob-accounting",
        "name": "list_invoices"
      },
      "params": {
        "status": {
          "kind": "static",
          "value": "Open"
        },
        "myob_company_file_id": {
          "kind": "input",
          "input": "company_file"
        }
      }
    },
    {
      "id": "bills",
      "tool": {
        "mcp": "myob-accounting",
        "name": "list_bills"
      },
      "params": {
        "status": {
          "kind": "static",
          "value": "Open"
        },
        "myob_company_file_id": {
          "kind": "input",
          "input": "company_file"
        }
      }
    },
    {
      "id": "bs",
      "tool": {
        "mcp": "myob-accounting",
        "name": "get_balance_sheet"
      },
      "params": {
        "date": {
          "kind": "input",
          "input": "as_at"
        },
        "reporting_basis": {
          "kind": "static",
          "value": "Accrual"
        },
        "myob_company_file_id": {
          "kind": "input",
          "input": "company_file"
        }
      }
    },
    {
      "id": "accounts",
      "tool": {
        "mcp": "myob-accounting",
        "name": "list_accounts"
      },
      "params": {
        "myob_company_file_id": {
          "kind": "input",
          "input": "company_file"
        }
      }
    },
    {
      "id": "company_files",
      "tool": {
        "mcp": "myob-accounting",
        "name": "list_company_files"
      },
      "params": {}
    }
  ]
}
```

## Report config ({{CFG}})

```js
MK.app({
  title: 'Unpaid & Aged Accounts', primary: 'bs', files: 'company_files',
  // Receivables and payables side by side, aged by days past the due date, with a review-only email draft per contact.
  // No as-at control: MYOB's API gives today's open balances, so the report is always as at today (as_at feeds the Balance Sheet ties).
  inputs: { companyFile: 'company_file', persona: 'persona', display: 'display' },
  defaults: { as_at: '2026-09-28', show: 'Receivables and payables', issued: 'Any date', company_file: '', persona: 'Bookkeeper',
    display: '{"cents":1,"k":0,"zeros":0,"neg":"paren","red":0,"hdr":1,"ftr":1,"style":"myob","dens":"100","p":"custom","a":"today","c":"none","v":"contacts"}' },
  uses: { invoices: ['company_file'], bills: ['company_file'], bs: ['as_at', 'company_file'], accounts: ['company_file'], company_files: [] },
  tools: { invoices: 'list_invoices (open sales invoices — every page)', bills: 'list_bills (open purchase bills — every page)', bs: 'get_balance_sheet (the receivables and payables accounts today, for the ties)', accounts: 'list_accounts (which accounts are receivables and payables)', company_files: 'list_company_files' },
  enums: [{ input: 'show', label: 'Show', options: [['Receivables and payables', 'Receivables and payables'], ['Receivables', 'Receivables (customers)'], ['Payables', 'Payables (suppliers)']] },
    { input: 'issued', label: 'Issued', options: [['Any date', 'Any date'], ['This month', 'This month'], ['Last month', 'Last month'], ['This quarter', 'This quarter'], ['Last quarter', 'Last quarter'], ['This financial year', 'This financial year'], ['Last financial year', 'Last financial year']] }],
  roll: function () { return { as_at: MK.asAt('today') }; }, // MYOB's API gives today's open balances, so the report is always as at today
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
    var self = this, body = c.body, money = function (v) { return MK.money(v, c.currency, c.display); }, r2 = function (v) { return Math.round(v * 100) / 100; }, asAt = c.inputs.as_at;
    var show = c.inputs.show || 'Receivables and payables', COLS = ['Not due', '1 - 30', '31 - 60', '61 - 90', '90+'];
    var PRE = { 'This month': 'this_month', 'Last month': 'last_month', 'This quarter': 'this_quarter', 'Last quarter': 'last_quarter', 'This financial year': 'this_fy', 'Last financial year': 'last_fy' };
    var issued = PRE[c.inputs.issued] ? c.inputs.issued : 'Any date', rng = PRE[issued] ? MK.preset(PRE[issued], c.fy.month, asAt) : null;
    var SIDES = [{ key: 'ar', id: 'invoices', party: 'Customer', noun: 'invoice', nouns: 'invoices', label: 'Receivables', head: 'Receivables — who owes you', type: 'AccountReceivable', re: /receivable|debtors/i, acct: 'receivables account', recon: 'Receivables reconciliation' },
      { key: 'ap', id: 'bills', party: 'Supplier', noun: 'bill', nouns: 'bills', label: 'Payables', head: 'Payables — who you owe', type: 'AccountsPayable', re: /payable|creditors/i, acct: 'payables account', recon: 'Payables reconciliation' }]
      .filter(function (s) { return show === 'Receivables and payables' || show === s.label; });
    if (SIDES.some(function (s) { return !c.errors[s.id] && !c.data[s.id]; })) return {};
    var days = function (a) { return Math.round((MK.parse(asAt) - MK.parse(a)) / 86400000); };
    var bucket = function (d) { return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4; };
    var idx = MK.accounts(c.data.accounts), bsB = c.data.bs ? MK.breakdown([c.data.bs], idx, MK.BS_LAYOUT) : null;
    SIDES.forEach(function (s) {
      s.err = c.errors[s.id] ? c.err(s.id) : null;
      var all = s.err ? [] : MK.items(c.data[s.id]).filter(function (i) { return i && (MK.num(i.BalanceDueAmount) || 0) !== 0; }).map(function (i) {
        var date = MK.isoDate(i.Date), dueRaw = MK.isoDate((i.Terms || {}).DueDate), due = dueRaw || date || asAt, p = (s.key === 'ar' ? i.Customer : i.Supplier) || {}, age = days(due);
        return { number: i.Number || '', date: date || '', due: due, name: p.Name || '(no ' + s.party.toLowerCase() + ')', cid: p.UID || p.Name || '', no: MK.cardId(p.DisplayID), balance: r2(MK.num(i.BalanceDueAmount) || 0), age: age, b: bucket(age), noDue: !dueRaw };
      });
      s.items = rng ? all.filter(function (x) { return x.date && x.date >= rng.start && x.date <= rng.end; }) : all;
      var byC = {};
      s.items.forEach(function (x) {
        var y = byC[x.cid] || (byC[x.cid] = { cid: x.cid, name: x.name, no: x.no, b: COLS.map(function () { return 0; }), total: 0, n: 0, oldest: null, items: [] });
        y.b[x.b] = r2(y.b[x.b] + x.balance); y.total = r2(y.total + x.balance); y.n++; y.items.push(x); if (x.age > 0 && (y.oldest == null || x.age > y.oldest)) y.oldest = x.age;
      });
      // most overdue first, as a chase list reads
      s.contacts = Object.keys(byC).map(function (k) { return byC[k]; }).sort(function (a, b) { return ((b.oldest || 0) - (a.oldest || 0)) || a.name.localeCompare(b.name); });
      s.contacts.forEach(function (y) { y.items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; }); });
      s.tot = COLS.map(function (_, j) { return MK.sum(s.contacts.map(function (x) { return x.b[j]; })); });
      s.total = MK.sum(s.items.map(function (x) { return x.balance; }));
      s.late = s.items.filter(function (x) { return x.age > 0; }); s.overdue = MK.sum(s.late.map(function (x) { return x.balance; }));
      s.rows = bsB ? bsB.rows.filter(function (r) { return !r.header && (r.type === s.type || (!idx.loaded && s.re.test(r.name))); }) : [];
      s.control = s.rows.length ? MK.sum(s.rows.map(function (r) { return r.values[0]; })) : null;
    });
    var AR = SIDES.filter(function (s) { return s.key === 'ar'; })[0], AP = SIDES.filter(function (s) { return s.key === 'ap'; })[0], plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
    var k = [];
    if (AR) k.push({ label: 'Owed to you', value: AR.err ? null : AR.total, sub: AR.err ? 'Receivables did not load' : plural(AR.items.length, 'invoice') + ' · ' + plural(AR.contacts.length, 'customer') });
    if (AP) k.push({ label: 'You owe', value: AP.err ? null : AP.total, sub: AP.err ? 'Payables did not load' : plural(AP.items.length, 'bill') + ' · ' + plural(AP.contacts.length, 'supplier') });
    if (AR && AP) k.push({ label: 'Net position', value: AR.err || AP.err ? null : r2(AR.total - AP.total), sub: 'Owed to you less what you owe' });
    if (AR) k.push({ label: 'Overdue receivables', value: AR.err ? null : AR.overdue, sub: AR.err ? '' : plural(AR.late.length, 'invoice') + ' past the due date' });
    if (AP) k.push({ label: 'Overdue payables', value: AP.err ? null : AP.overdue, sub: AP.err ? '' : plural(AP.late.length, 'bill') + ' past the due date' });
    var view = c.view || 'contacts', on = MK.asOfLine(asAt).replace(/^As at /, '');
    body.innerHTML = MK.kpis(k, c) +
      '<div class="mk-card" style="margin-top:16px"><h3>Ageing — days past the due date, as at ' + MK.h(on) + (rng ? ' · issued ' + MK.h(MK.periodLine(rng.start, rng.end)) : '') + '</h3><div id="ua-chart"></div></div>' +
      SIDES.map(function (s) { return '<div class="mk-card" style="margin-top:16px"><h3>' + MK.h(s.head) + '</h3>' + (s.err ? '<p class="mk-err">' + MK.h(s.err) + '</p>' : '<div id="ua-grid-' + s.key + '"></div>') + '</div>'; }).join('');
    var colObjs = COLS.map(function (t, j) { return { key: 'b' + j, title: t, money: true }; });
    SIDES.forEach(function (s) {
      var el = document.getElementById('ua-grid-' + s.key); if (!el) return;
      if (view === 'items') MK.grid(el, { rows: s.items.map(function (x) { return Object.assign({}, x, { st: x.age > 0 ? plural(x.age, 'day') + ' overdue' : x.age === 0 ? 'Due today' : 'Not due' }); }).sort(function (a, b) { return b.age - a.age; }), filter: true,
        columns: [{ key: 'name', title: s.party + ' name' }, { key: 'number', title: s.label === 'Receivables' ? 'Invoice no.' : 'Bill no.' }, { key: 'date', title: 'Date' }, { key: 'due', title: 'Due date' }, { key: 'age', title: 'Days overdue', num: true, fmt: function (v) { return v > 0 ? v : ''; } }, { key: 'st', title: 'Status' }, { key: 'balance', title: 'Total due ($)', money: true }],
        total: { name: 'Total', balance: s.total }, empty: 'No unpaid ' + s.nouns + '.' }, c);
      else MK.grid(el, { rows: s.contacts.map(function (x) { var o = { name: x.name, no: x.no, n: x.n, total: x.total, oldest: x.oldest, cid: x.cid }; x.b.forEach(function (v, j) { o['b' + j] = v; }); return o; }), filter: true,
        columns: [{ key: 'name', title: s.party + ' name' }, { key: 'no', title: s.party + ' number' }, { key: 'n', title: s.label === 'Receivables' ? 'Invoices' : 'Bills', num: true }].concat(colObjs).concat([{ key: 'total', title: 'Total due ($)', money: true },
          { key: 'oldest', title: 'Oldest overdue (days)', num: true, fmt: function (v) { return v == null ? '' : v; } },
          { key: 'cid', title: 'Email', html: true, fmt: function (v, r) { return v == null ? '' : '<button type="button" class="ua-draft" data-side="' + s.key + '" data-cid="' + MK.h(v) + '" aria-label="Draft an email to ' + MK.h(r.name) + '">Draft email</button>'; } }]),
        total: (function () { var o = { name: 'Total', n: s.items.length, total: s.total }; s.tot.forEach(function (v, j) { o['b' + j] = v; }); return o; })(), empty: 'No unpaid ' + s.nouns + '.' }, c);
    });
    var live = SIDES.filter(function (s) { return !s.err; });
    MK.bars(document.getElementById('ua-chart'), { title: 'Total due by age', labels: COLS, series: live.map(function (s) { return { name: s.label, values: s.tot }; }) }, c);
    self._x = { sides: SIDES, COLS: COLS, on: on, rng: rng };
    // Draft email: a review-only message for one contact, opened in Outlook or copied. Nothing is sent and nothing in MYOB changes.
    body.onclick = function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.ua-draft') : null; if (!b) return;
      var s = SIDES.filter(function (x) { return x.key === b.getAttribute('data-side'); })[0], ct = s && s.contacts.filter(function (x) { return x.cid === b.getAttribute('data-cid'); })[0];
      if (ct) self.draft(c, s, ct);
    };
    var checks = [];
    SIDES.forEach(function (s) {
      if (s.err) { checks.push({ name: 'Open ' + s.nouns + ' loaded', pass: false, detail: s.err }); return; }
      var bad = s.contacts.filter(function (x) { return !MK.near(MK.sum(x.b), x.total); }), tie = s.label + ' total = the ' + s.acct + ' on the Balance Sheet';
      checks.push({ name: 'Each ' + s.party.toLowerCase() + '\'s total due = Σ its age buckets, and the ' + s.label.toLowerCase() + ' total = Σ the ' + s.nouns, pass: bad.length === 0 && MK.near(MK.sum(s.tot), s.total), detail: bad.length ? bad.length + ' ' + s.party.toLowerCase() + '(s) differ' : money(s.total) + ' over ' + plural(s.items.length, s.noun) });
      if (rng) checks.push({ name: tie, pass: null, detail: 'N/A — Issued = ' + issued + ' leaves out ' + s.nouns + ' dated outside it; choose Any date for the tie' });
      else if (s.control == null) checks.push({ name: tie, pass: null, detail: c.err('bs') || 'N/A — no ' + s.acct + ' found in the chart of accounts' });
      else checks.push({ name: tie + ' (' + s.rows.map(function (r) { return r.code || r.name; }).join(', ') + ')', pass: MK.near(s.total, s.control), detail: money(s.total) + ' vs ' + money(s.control) + (MK.near(s.total, s.control) ? '' : ' — out of balance ' + money(r2(s.total - s.control)) + ': see ' + s.recon) });
      checks.push({ name: 'Every unpaid ' + s.noun + ' has a ' + s.party.toLowerCase() + ' and a due date', pass: s.items.every(function (x) { return x.cid && !x.noDue; }), detail: s.items.filter(function (x) { return !x.cid || x.noDue; }).length + ' without' });
    });
    return { checks: checks, notes: ['Open ' + SIDES.map(function (s) { return s.key === 'ar' ? 'sales invoices' : 'purchase bills'; }).join(' and ') + ' with their balance due today, aged by days past the due date (Not due = not yet due).' + (rng ? ' Only those dated ' + MK.periodLine(rng.start, rng.end) + ' (Issued = ' + issued + ').' : ''),
      'Draft email writes a message for one contact listing their open items, for you to review and send from Outlook. Nothing is sent from this report, and nothing in MYOB changes.'],
      na: ['Unpaid invoices and bills as at an earlier date (MYOB\'s API gives today\'s open balances)', 'Contact email addresses (not in MYOB\'s invoice and bill lists: type the address in the draft)'], period: MK.asOfLine(asAt) };
  },
  draft: function (c, s, ct) {
    var LIMIT = 6500, ar = s.key === 'ar', co = c.company || 'our business', d2 = function (v) { var p = String(v || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
    var amt = function (v) { return (v < 0 ? '-' : '') + MK.symbol(c.currency) + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var today = d2(c.inputs.as_at), n = ct.items.length, what = ar ? (n === 1 ? 'invoice' : 'invoices') : (n === 1 ? 'bill' : 'bills');
    var table = function () {
      var head = ar ? ['Invoice', 'Date', 'Due date', 'Amount', 'Days overdue'] : ['Bill', 'Date', 'Due date', 'Amount'];
      var rows = ct.items.map(function (x) { var r = [x.number || '—', d2(x.date), d2(x.due), amt(x.balance)]; if (ar) r.push(x.age > 0 ? String(x.age) : '—'); return r; });
      var w = head.map(function (h, i) { return Math.max(h.length, Math.max.apply(null, rows.map(function (r) { return r[i].length; }).concat([0]))); });
      return [head].concat(rows).map(function (r) { return r.map(function (v, i) { return v + new Array(w[i] - v.length + 1).join(' '); }).join('  ').replace(/\s+$/, ''); }).join('\n');
    };
    var text = function (full) {
      var list = full ? table() : '[Paste the list of ' + what + ' here: press Copy email in the report. It was too long for an Outlook link.]';
      return (ar ? ['Hi ' + ct.name + ',', '', 'Our records show the following ' + what + ' from ' + co + ' unpaid as at ' + today + ':', '', list, '', 'Total outstanding: ' + amt(ct.total) + ' across ' + n + ' ' + what + '.', '',
        'Could you please arrange payment, or let us know when we can expect it? If you have already paid, please send the remittance details and we will update our records.']
        : ['Hi ' + ct.name + ',', '', 'We are processing the following ' + what + ' from you, unpaid as at ' + today + ':', '', list, '', 'Total: ' + amt(ct.total) + ' across ' + n + ' ' + what + '.', '',
        'Please let us know if anything here does not match your records.']).concat(['', 'Kind regards,', co]).join('\n');
    };
    var $ = function (id) { return document.getElementById(id); }, dlg = $('ua-dlg');
    if (!dlg) {
      dlg = document.createElement('div'); dlg.id = 'ua-dlg'; dlg.className = 'ua-mask noprint'; dlg.hidden = true;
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
    $('ua-dlg-s').textContent = n + ' ' + what + ' totalling ' + amt(ct.total) + ', as filtered in the report. Review it, then open it in Outlook or copy it.';
    $('ua-to').value = '';
    $('ua-sub').value = (ar ? 'Payment reminder: unpaid ' + what + ' – ' : 'Bills we are processing – ') + ct.name + ' – ' + today;
    $('ua-body').value = text(true);
    $('ua-note').textContent = 'Nothing is sent from this report. Outlook opens the draft so you can check and send it yourself.';
    dlg._short = function () { return text(false); }; dlg._from = document.activeElement; dlg.hidden = false; $('ua-to').focus();
  },
  excel: function (c) {
    var x = this._x; if (!x) return [];
    var head = [{ v: c.company || 'N/A — not in source', s: 'title' }], sheets = [];
    x.sides.forEach(function (s) {
      if (s.err) return;
      var rows = [head, [{ v: s.head, s: 'bold' }], [MK.asOfLine(c.inputs.as_at) + ' · days past the due date' + (x.rng ? ' · issued ' + MK.periodLine(x.rng.start, x.rng.end) : '')], [],
        [s.party + ' name', s.party + ' number', s.key === 'ar' ? 'Invoices' : 'Bills'].concat(x.COLS).concat(['Total due ($)', 'Oldest overdue (days)']).map(function (t) { return { v: t, s: 'bold' }; })]
        .concat(s.contacts.map(function (r) { return [r.name, r.no, r.n].concat(r.b.map(function (v) { return { v: v, s: 'money' }; })).concat([{ v: r.total, s: 'money' }, r.oldest == null ? '' : r.oldest]); }))
        .concat([[{ v: 'Total', s: 'bold' }, '', s.items.length].concat(s.tot.map(function (v) { return { v: v, s: 'moneyBold' }; })).concat([{ v: s.total, s: 'moneyBold' }, ''])]);
      sheets.push({ name: s.label + ' by contact', rows: rows, widths: [32, 16, 10, 14, 14, 14, 14, 14, 16, 12] });
    });
    var items = [['Type', 'Contact', 'Number', 'Date', 'Due date', 'Days overdue', 'Total due ($)'].map(function (t) { return { v: t, s: 'bold' }; })];
    x.sides.forEach(function (s) { s.contacts.forEach(function (ct) { ct.items.forEach(function (r) { items.push([s.key === 'ar' ? 'Invoice' : 'Bill', r.name, r.number, r.date, r.due, r.age > 0 ? r.age : '', { v: r.balance, s: 'money' }]); }); }); });
    sheets.push({ name: 'Invoices and bills', rows: items, widths: [10, 32, 14, 12, 12, 12, 16] });
    return sheets;
  }
});
```
