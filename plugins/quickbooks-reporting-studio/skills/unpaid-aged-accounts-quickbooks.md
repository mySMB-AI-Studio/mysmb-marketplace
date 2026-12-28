---
name: unpaid-aged-accounts-quickbooks
description: QuickBooks Online Unpaid & Aged Accounts (Q24, Q26) as a live, validated report in QuickBooks styling. Use when the user asks for unpaid and aged accounts, receivables and payables together, who owes them and who they owe, overdue invoices and bills by contact, or an email draft chasing a customer's unpaid invoices.
---

# Unpaid & Aged Accounts (Q24, Q26)

Use when the user asks for unpaid and aged accounts, receivables and payables together, who owes them and who they owe, overdue invoices and bills by contact, or an email draft chasing a customer's unpaid invoices. Load `quickbooks-report-foundation` first and follow its *Build a report* steps. Report title: **QuickBooks Unpaid & Aged Accounts**. Template: `quickbooks-reporting-studio` / `unpaid-aged-accounts-quickbooks` (for `artifact_from_template`); without that tool, use the blocks below. This skill needs the `quickbooks-accounting` connector (`list_invoice`, `list_bill`, `get_report_aged_receivable_detail`, `get_report_aged_payable_detail`, `get_report_balance_sheet`, `qbo_query`, `get_preferences`, `list_companies`).

QuickBooks location: No single QuickBooks report: Reports › Standard reports › Who owes you and What you owe, from the open invoices and bills, side by side. Library: QuickBooks Reports Prompt Library v1.1 → Prompts → Q24, Q26. Delivery: Extra (not a library row: first built by Neil Simon on 19 Nov 2026, rebuilt on the kit 1 Dec 2026).

Receivables and payables in one report: the open invoices and bills aged by days past the due date, with a review-only email draft per contact. It reads the invoice and bill lists, so a contact's draft can list each document, and takes every other open item (credit memos, unapplied payments, supplier credits) from QuickBooks' ageing detail, so the totals tie to A/R and A/P.

## Discovery call

`list_invoice` and `list_bill`, each with `where` = `Balance > '0'`, `orderBy` = `DueDate`, `maxResults` = 1000 — expect `QueryResponse.Invoice[]` / `QueryResponse.Bill[]` with `DocNumber`, `TxnDate`, `DueDate`, `Balance`, `CustomerRef` / `VendorRef` {value, name}, and for another currency `CurrencyRef`, `ExchangeRate` (and `HomeBalance`); invoices may carry `BillEmail.Address`. `get_report_aged_receivable_detail` and `get_report_aged_payable_detail` (no parameters) for the open items that aren't invoices or bills (`Transaction Type` such as Credit Memo, Payment, Vendor Credit, Journal Entry; `Open Balance` negative for a credit). `get_report_balance_sheet` with `end_date` = today for the A/R and A/P totals.

## Date defaults

No date inputs: the open balances are today's. Ageing is days past the due date (Current = not yet due). `show` = `Receivables and payables` | `Receivables` | `Payables`; `issued` keeps only invoices and bills dated in a period (`Any date` — the default — for the balance sheet ties). The view is display `v` (`contacts` | `items`).

## Members

| Member / view | How |
|---|---|
| Receivables and payables by contact | Customer or supplier | Invoices or Bills | Current | 1 - 30 | 31 - 60 | 61 - 90 | 91 and over | Total | Oldest overdue | Draft email; one table per side with a TOTAL row, most overdue first, KPI tiles and an ageing chart |
| Invoices and bills | Report = Invoices and bills (each open invoice and bill with its days past due) |
| Email draft per contact | Draft email: a message listing that contact's open items, to review and open in Outlook or copy (nothing is sent from the report); the customer's billing email when the invoice has one |
| As of an earlier date | N/A — the connector lists today's open balances |

## Validation checks (STEP 4 — shown in the banner)

- Each contact's total = Σ its ageing bands, and each side's total = Σ its invoices or bills and credits (credit memos, unapplied payments and supplier credits from the ageing detail)
- Receivables total = A/R on the balance sheet (today); payables total = A/P on the balance sheet (today) — N/A when Issued is not Any date
- Every unpaid invoice and bill has a contact and a due date

## Save as

`fileName`: `unpaid-aged-accounts-quickbooks.html` · `tags`: ["quickbooks","accounts-receivable","accounts-payable","ageing","unpaid"]

## QA test script (golden set)

1. On the golden-set company, ask mySidekick for this report at the library's example period (below). Confirm the discovery call succeeded and the report saved.
2. Compare the headline figures with the library example (illustrative, from Enterprise AI Pty Ltd — recompute on the golden set): Fixtures as of 25 Sep 2026: receivables A$39,105.00 (Civica Pty Ltd) = A/R; payables A$265,179.79 over 19 bills = A/P; net position −A$226,074.79.
3. Compare the layout with the Q24, Q26 screenshots (row order, "Total for" rows, header block, footer, number format).
4. Validation banner: every check passes, or shows N/A with a stated reason.
5. Change every control in the control row, and confirm the report refetches and still validates. Switch Detail level to Summary, then Detail.
6. Toggle Style to the mySMB house style and back, then switch the workspace to the dark theme.
7. Download PDF and Download Excel. Confirm they match the screen (the Excel file has Validation and Parameters sheets).
8. Use Download or Share from the report window, open the snapshot and confirm the period and figures are frozen and the controls that refetch are disabled.
9. Cross-client isolation (LIB-002): confirm that the saved report and every export carry only this company's figures and name.

## dataBindings

```json
{
  "inputs": [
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
      "name": "company",
      "label": "Company",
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
      "default": "{\"cents\":1,\"k\":0,\"zeros\":1,\"neg\":\"minus\",\"red\":0,\"hdr\":1,\"ftr\":1,\"style\":\"qbo\",\"dens\":\"100\",\"p\":\"custom\",\"a\":\"custom\",\"c\":\"none\",\"v\":\"contacts\"}"
    }
  ],
  "bindings": [
    {
      "id": "open_invoices",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "list_invoice"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "where": {
          "kind": "static",
          "value": "Balance > '0'"
        },
        "orderBy": {
          "kind": "static",
          "value": "DueDate"
        },
        "maxResults": {
          "kind": "static",
          "value": 1000
        }
      }
    },
    {
      "id": "open_bills",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "list_bill"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "where": {
          "kind": "static",
          "value": "Balance > '0'"
        },
        "orderBy": {
          "kind": "static",
          "value": "DueDate"
        },
        "maxResults": {
          "kind": "static",
          "value": 1000
        }
      }
    },
    {
      "id": "ar_detail",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_report_aged_receivable_detail"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        }
      }
    },
    {
      "id": "ap_detail",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_report_aged_payable_detail"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        }
      }
    },
    {
      "id": "bs_today",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_report_balance_sheet"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "end_date": {
          "kind": "context",
          "source": "now.date"
        },
        "accounting_method": {
          "kind": "static",
          "value": "Accrual"
        }
      }
    },
    {
      "id": "company_info",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "qbo_query"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "query": {
          "kind": "static",
          "value": "SELECT * FROM CompanyInfo"
        }
      }
    },
    {
      "id": "prefs",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_preferences"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        }
      }
    },
    {
      "id": "companies",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "list_companies"
      },
      "params": {}
    }
  ]
}
```

## Report config ({{CFG}})

```js
QB.app({
  title: 'Unpaid & Aged Accounts', primary: 'bs_today', company: 'company_info', prefs: 'prefs',
  // Receivables and payables side by side, aged by days past the due date, with a review-only email draft per contact.
  // No date inputs: the open invoices and bills are today's, so the report is always as of today (bs_today feeds the A/R and A/P ties).
  inputs: { company: 'company', persona: 'persona', display: 'display' },
  defaults: { company: '', show: 'Receivables and payables', issued: 'Any date', persona: 'Bookkeeper',
    display: '{"cents":1,"k":0,"zeros":1,"neg":"minus","red":0,"hdr":1,"ftr":1,"style":"qbo","dens":"100","p":"custom","a":"custom","c":"none","v":"contacts"}' },
  uses: {},
  tools: { open_invoices: "list_invoice (Balance > '0')", open_bills: "list_bill (Balance > '0')", ar_detail: 'get_report_aged_receivable_detail (credit memos, unapplied payments and other open A/R items)', ap_detail: 'get_report_aged_payable_detail (supplier credits, bill payments and other open A/P items)', bs_today: 'get_report_balance_sheet (today, for the A/R and A/P ties)', company_info: 'qbo_query (CompanyInfo)', prefs: 'get_preferences' },
  enums: [{ input: 'show', label: 'Show', options: [['Receivables and payables', 'Receivables and payables'], ['Receivables', 'Receivables (customers)'], ['Payables', 'Payables (suppliers)']] },
    { input: 'issued', label: 'Issued', options: [['Any date', 'Any date'], ['This month', 'This month'], ['Last month', 'Last month'], ['This quarter', 'This quarter'], ['Last quarter', 'Last quarter'], ['This financial year', 'This financial year'], ['Last financial year', 'Last financial year']] }],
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
    var self = this, body = c.body, money = function (v) { return QB.money(v, c.currency, c.display); }, r2 = function (v) { return Math.round(v * 100) / 100; };
    // the date the open balances are as of: the balance sheet's own date (a snapshot keeps the day it was captured), else today
    var asAt = QB.header(c.data.bs_today).EndPeriod || c.today, home = c.currency;
    var show = c.inputs.show || 'Receivables and payables', COLS = ['Current', '1 - 30', '31 - 60', '61 - 90', '91 and over'];
    var PRE = { 'This month': 'this_month', 'Last month': 'last_month', 'This quarter': 'this_quarter', 'Last quarter': 'last_quarter', 'This financial year': 'this_fy', 'Last financial year': 'last_fy' };
    var issued = PRE[c.inputs.issued] ? c.inputs.issued : 'Any date', rng = PRE[issued] ? QB.preset(PRE[issued], c.fy.month, asAt) : null;
    var SIDES = [{ key: 'ar', id: 'open_invoices', entity: 'Invoice', ref: 'CustomerRef', party: 'Customer', noun: 'invoice', nouns: 'invoices', label: 'Receivables', head: 'Receivables — who owes you', detail: 'ar_detail', docType: /^invoice$/i, bsGroup: 'AR', bsRe: /^total accounts receivable/i, acct: 'A/R' },
      { key: 'ap', id: 'open_bills', entity: 'Bill', ref: 'VendorRef', party: 'Supplier', noun: 'bill', nouns: 'bills', label: 'Payables', head: 'Payables — who you owe', detail: 'ap_detail', docType: /^bill$/i, bsGroup: 'AP', bsRe: /^total accounts payable/i, acct: 'A/P' }]
      .filter(function (s) { return show === 'Receivables and payables' || show === s.label; });
    if (SIDES.some(function (s) { return !c.errors[s.id] && !c.data[s.id]; })) return {};
    var days = function (a) { return Math.round((QB.parse(asAt) - QB.parse(a)) / 86400000); };
    var bucket = function (d) { return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4; };
    var bsl = c.data.bs_today ? QB.walk(c.data.bs_today) : [];
    SIDES.forEach(function (s) {
      s.err = c.errors[s.id] ? c.err(s.id) : null;
      var raw = s.err ? [] : ((c.data[s.id] && c.data[s.id].QueryResponse && c.data[s.id].QueryResponse[s.entity]) || []);
      s.capped = raw.length >= 1000;
      var all = raw.filter(function (d) { return d && (Number(d.Balance) || 0) !== 0; }).map(function (d) {
        var p = d[s.ref] || {}, cur = (d.CurrencyRef || {}).value || home, own = r2(Number(d.Balance) || 0), rate = Number(d.ExchangeRate) || null;
        // amounts in the home currency, as the A/R and A/P accounts carry them: QuickBooks' HomeBalance, else the balance at the document's own rate
        var bal = d.HomeBalance != null ? r2(Number(d.HomeBalance) || 0) : cur !== home && rate ? r2(own * rate) : own;
        var due = d.DueDate || d.TxnDate || asAt, age = days(due);
        return { number: d.DocNumber || d.Id || '', date: d.TxnDate || '', due: due, name: p.name || '(no ' + s.party.toLowerCase() + ')', cid: p.value || p.name || '', balance: bal, own: own, cur: cur,
          email: ((d.BillEmail || {}).Address || '').trim(), age: age, b: bucket(age), noDue: !d.DueDate };
      });
      // QuickBooks' own ageing detail lists every open A/R or A/P item. Invoices and bills come from the lists above (for the billing email and each
      // document's currency); every other open item (credit memos, unapplied payments, supplier credits, bill payments, journal entries) comes from
      // here, so the totals are what A/R and A/P carry. Those are in the home currency, aged by their due date (else their date), as QuickBooks ages them.
      if (!s.err && !c.errors[s.detail] && c.data[s.detail]) {
        var dc = QB.cols(c.data[s.detail]), at = function (re, d) { for (var i = 0; i < dc.length; i++) if (re.test(dc[i].title)) return i; return d; };
        var iT = at(/transaction type/i, 1), iN = at(/^num/i, 2), iP = at(/customer|vendor|supplier/i, 3), iDue = at(/due date/i, 4), iD = at(/^date$/i, 0), iB = at(/open balance/i, dc.length - 1), ids = {};
        all.forEach(function (x) { ids[x.name] = x.cid; });
        (function rec(rows) { (rows || []).forEach(function (r) {
          if (r.Rows && r.Rows.Row) rec(r.Rows.Row);
          var cd = !r.Header && r.ColData; if (!cd) return;
          var v = function (i) { return String((cd[i] || {}).value || '').trim(); }, type = v(iT), bal = r2(Number(v(iB).replace(/,/g, '')) || 0);
          if (!type || s.docType.test(type) || !bal) return;
          var name = v(iP) || '(no ' + s.party.toLowerCase() + ')', due = v(iDue) || v(iD) || asAt, age = days(due);
          all.push({ number: v(iN) || type, kind: type, credit: true, date: v(iD), due: due, name: name, cid: (cd[iP] || {}).id || ids[name] || name, balance: bal, own: bal, cur: home, email: '', age: age, b: bucket(age), noDue: false });
        }); })(c.data[s.detail].Rows && c.data[s.detail].Rows.Row);
      }
      s.items = rng ? all.filter(function (x) { return x.date && x.date >= rng.start && x.date <= rng.end; }) : all;
      var byC = {};
      s.items.forEach(function (x) {
        var y = byC[x.cid] || (byC[x.cid] = { cid: x.cid, name: x.name, b: COLS.map(function () { return 0; }), total: 0, n: 0, oldest: null, items: [], email: '' });
        y.b[x.b] = r2(y.b[x.b] + x.balance); y.total = r2(y.total + x.balance); if (x.credit) y.nc = (y.nc || 0) + 1; else y.n++; y.items.push(x); if (!x.credit && x.age > 0 && (y.oldest == null || x.age > y.oldest)) y.oldest = x.age; if (!y.email && x.email) y.email = x.email;
      });
      // most overdue first, as a chase list reads
      s.contacts = Object.keys(byC).map(function (k) { return byC[k]; }).sort(function (a, b) { return ((b.oldest || 0) - (a.oldest || 0)) || a.name.localeCompare(b.name); });
      s.contacts.forEach(function (y) { y.items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; }); });
      s.tot = COLS.map(function (_, j) { return QB.sum(s.contacts.map(function (x) { return x.b[j]; })); });
      s.total = QB.sum(s.items.map(function (x) { return x.balance; }));
      s.late = s.items.filter(function (x) { return x.age > 0 && !x.credit; }); s.nDoc = s.items.length - s.items.filter(function (x) { return x.credit; }).length; s.nCr = s.items.length - s.nDoc; s.overdue = QB.sum(s.late.map(function (x) { return x.balance; }));
      s.fx = s.items.filter(function (x) { return x.cur !== home; }).length;
      s.control = QB.val(QB.find(bsl, s.bsGroup, s.bsRe));
    });
    var AR = SIDES.filter(function (s) { return s.key === 'ar'; })[0], AP = SIDES.filter(function (s) { return s.key === 'ap'; })[0], plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
    var k = [];
    if (AR) k.push({ label: 'Owed to you', value: AR.err ? null : AR.total, sub: AR.err ? 'Receivables did not load' : plural(AR.nDoc, 'invoice') + (AR.nCr ? ' · ' + plural(AR.nCr, 'credit') : '') + ' · ' + plural(AR.contacts.length, 'customer') });
    if (AP) k.push({ label: 'You owe', value: AP.err ? null : AP.total, sub: AP.err ? 'Payables did not load' : plural(AP.nDoc, 'bill') + (AP.nCr ? ' · ' + plural(AP.nCr, 'credit') : '') + ' · ' + plural(AP.contacts.length, 'supplier') });
    if (AR && AP) k.push({ label: 'Net position', value: AR.err || AP.err ? null : r2(AR.total - AP.total), sub: 'Owed to you less what you owe' });
    if (AR) k.push({ label: 'Overdue receivables', value: AR.err ? null : AR.overdue, sub: AR.err ? '' : plural(AR.late.length, 'invoice') + ' past the due date' });
    if (AP) k.push({ label: 'Overdue payables', value: AP.err ? null : AP.overdue, sub: AP.err ? '' : plural(AP.late.length, 'bill') + ' past the due date' });
    var view = c.view || 'contacts', on = QB.asOfLine(asAt).replace(/^As of /, '');
    body.innerHTML = QB.kpis(k, c) +
      '<div class="qb-card" style="margin-top:16px"><h3>Ageing — days past the due date, as of ' + QB.h(on) + (rng ? ' · issued ' + QB.h(QB.periodLine(rng.start, rng.end)) : '') + '</h3><div id="ua-chart"></div></div>' +
      SIDES.map(function (s) { return '<div class="qb-card" style="margin-top:16px"><h3>' + QB.h(s.head) + '</h3>' + (s.err ? '<p class="qb-err">' + QB.h(s.err) + '</p>' : '<div id="ua-grid-' + s.key + '"></div>') + '</div>'; }).join('');
    var colObjs = COLS.map(function (t, j) { return { key: 'b' + j, title: t, money: true }; });
    SIDES.forEach(function (s) {
      var el = document.getElementById('ua-grid-' + s.key); if (!el) return;
      if (view === 'items') QB.grid(el, { rows: s.items.map(function (x) { return Object.assign({}, x, { st: x.credit ? x.kind : x.age > 0 ? plural(x.age, 'day') + ' overdue' : x.age === 0 ? 'Due today' : 'Current' }); }).sort(function (a, b) { return b.age - a.age; }), filter: true,
        columns: [{ key: 'name', title: s.party }, { key: 'number', title: 'Num' }, { key: 'date', title: 'Date' }, { key: 'due', title: 'Due date' }, { key: 'age', title: 'Days past due', num: true, fmt: function (v) { return v > 0 ? v : ''; } }, { key: 'st', title: 'Status' }, { key: 'balance', title: 'Open balance', money: true }],
        total: { name: 'TOTAL', balance: s.total }, empty: 'No unpaid ' + s.nouns + '.' }, c);
      else QB.grid(el, { rows: s.contacts.map(function (x) { var o = { name: x.name, n: x.n, total: x.total, oldest: x.oldest, cid: x.cid }; x.b.forEach(function (v, j) { o['b' + j] = v; }); return o; }), filter: true,
        columns: [{ key: 'name', title: s.party }, { key: 'n', title: s.key === 'ar' ? 'Invoices' : 'Bills', num: true }].concat(colObjs).concat([{ key: 'total', title: 'Total', money: true },
          { key: 'oldest', title: 'Oldest overdue (days)', num: true, fmt: function (v) { return v == null ? '' : v; } },
          { key: 'cid', title: 'Email', html: true, fmt: function (v, r) { return v == null ? '' : '<button type="button" class="ua-draft" data-side="' + s.key + '" data-cid="' + QB.h(v) + '" aria-label="Draft an email to ' + QB.h(r.name) + '">Draft email</button>'; } }]),
        total: (function () { var o = { name: 'TOTAL', n: s.items.length, total: s.total }; s.tot.forEach(function (v, j) { o['b' + j] = v; }); return o; })(), empty: 'No unpaid ' + s.nouns + '.' }, c);
    });
    var loaded = SIDES.filter(function (s) { return !s.err; });
    QB.bars(document.getElementById('ua-chart'), { title: 'Total due by age', labels: COLS, series: loaded.map(function (s) { return { name: s.label, values: s.tot }; }) }, c);
    self._x = { sides: SIDES, COLS: COLS, asAt: asAt, rng: rng };
    // Draft email: a review-only message for one contact, opened in Outlook or copied. Nothing is sent and nothing in QuickBooks changes.
    body.onclick = function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.ua-draft') : null; if (!b) return;
      var s = SIDES.filter(function (x) { return x.key === b.getAttribute('data-side'); })[0], ct = s && s.contacts.filter(function (x) { return x.cid === b.getAttribute('data-cid'); })[0];
      if (ct) self.draft(c, s, ct, asAt);
    };
    var checks = [];
    SIDES.forEach(function (s) {
      if (s.err) { checks.push({ name: 'Open ' + s.nouns + ' loaded', pass: false, detail: s.err }); return; }
      var bad = s.contacts.filter(function (x) { return !QB.near(QB.sum(x.b), x.total); }), tie = s.label + ' total = ' + s.acct + ' on the balance sheet (today)';
      checks.push({ name: 'Each ' + s.party.toLowerCase() + '\'s total = Σ its ageing bands, and the ' + s.label.toLowerCase() + ' total = Σ the ' + s.nouns + ' and credits', pass: bad.length === 0 && QB.near(QB.sum(s.tot), s.total), detail: bad.length ? bad.length + ' ' + s.party.toLowerCase() + '(s) differ' : money(s.total) + ' over ' + plural(s.nDoc, s.noun) + (s.nCr ? ' and ' + plural(s.nCr, 'credit') : '') });
      if (rng) checks.push({ name: tie, pass: null, detail: 'N/A — Issued = ' + issued + ' leaves out ' + s.nouns + ' dated outside it; choose Any date for the tie' });
      else if (s.control == null) checks.push({ name: tie, pass: null, detail: c.errors.bs_today ? c.err('bs_today') : 'N/A — no ' + s.acct + ' total on the balance sheet' });
      else checks.push({ name: tie, pass: QB.near(s.total, s.control), detail: money(s.total) + ' vs balance sheet ' + money(s.control) + (QB.near(s.total, s.control) ? '' : ' — out of balance ' + money(r2(s.total - s.control)) + (s.capped ? ': QuickBooks returned the first 1,000 open ' + s.nouns + ' only' : '')) });
      checks.push({ name: 'Every unpaid ' + s.noun + ' has a ' + s.party.toLowerCase() + ' and a due date', pass: s.items.every(function (x) { return x.cid && !x.noDue; }), detail: s.items.filter(function (x) { return !x.cid || x.noDue; }).length + ' without' });
    });
    var notes = ['Open ' + SIDES.map(function (s) { return s.key === 'ar' ? 'invoices' : 'bills'; }).join(' and ') + ' with their open balance, aged by days past the due date (Current = not yet due).' + (rng ? ' Only those dated ' + QB.periodLine(rng.start, rng.end) + ' (Issued = ' + issued + ').' : ''),
      'Credit memos, unapplied payments, supplier credits and other open items that aren\'t invoices or bills come from QuickBooks\' A/R and A/P ageing detail, in ' + home + ', so the totals are what A/R and A/P carry.',
      'Draft email writes a message for one contact listing their open items, for you to review and send from Outlook. Nothing is sent from this report, and nothing in QuickBooks changes.'];
    var fx = QB.sum(SIDES.map(function (s) { return s.fx || 0; }));
    if (fx) notes.push(plural(fx, 'invoice or bill') + ' in another currency: amounts are in ' + home + ' (QuickBooks\' home balance, or the open balance at the document\'s exchange rate); the email draft shows each one in its own currency.');
    SIDES.forEach(function (s) { if (s.capped) notes.push('QuickBooks returned 1,000 open ' + s.nouns + ', the most one request reads: there may be more.'); });
    return { checks: checks, notes: notes, period: QB.asOfLine(asAt),
      na: ['Unpaid invoices and bills as of an earlier date (the connector lists today\'s open balances)'].concat(AP ? ['Supplier email addresses (not on QuickBooks bills: type the address in the draft)'] : []) };
  },
  draft: function (c, s, ct, asAt) {
    var LIMIT = 6500, ar = s.key === 'ar', co = c.company || 'our business', d2 = function (v) { var p = String(v || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
    var amt = function (v, cur) { return (v < 0 ? '-' : '') + QB.symbol(cur || c.currency) + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    // the contact's own currency when every item is in it (a USD customer is asked for USD); otherwise the home currency
    var one = ct.items.every(function (x) { return x.cur === ct.items[0].cur; }) ? ct.items[0].cur : null, cur = one || c.currency;
    var each = function (x) { return one ? amt(x.own, x.cur) : amt(x.balance, c.currency); }, total = one && one !== c.currency ? amt(QB.sum(ct.items.map(function (x) { return x.own; })), one) : amt(ct.total, c.currency);
    var today = d2(asAt), nc = ct.items.filter(function (x) { return x.credit; }).length, n = ct.items.length - nc, less = nc ? ', less ' + nc + ' credit' + (nc === 1 ? '' : 's') : '', what = ar ? (n === 1 ? 'invoice' : 'invoices') : (n === 1 ? 'bill' : 'bills');
    var table = function () {
      var head = ar ? ['Invoice', 'Date', 'Due date', 'Amount', 'Days overdue'] : ['Bill', 'Date', 'Due date', 'Amount'];
      var rows = ct.items.map(function (x) { var r = [(x.number || '—') + (x.credit ? ' (' + x.kind + ')' : ''), d2(x.date), d2(x.due), each(x)]; if (ar) r.push(!x.credit && x.age > 0 ? String(x.age) : '—'); return r; });
      var w = head.map(function (h, i) { return Math.max(h.length, Math.max.apply(null, rows.map(function (r) { return r[i].length; }).concat([0]))); });
      return [head].concat(rows).map(function (r) { return r.map(function (v, i) { return v + new Array(w[i] - v.length + 1).join(' '); }).join('  ').replace(/\s+$/, ''); }).join('\n');
    };
    var text = function (full) {
      var list = full ? table() : '[Paste the list of ' + what + ' here: press Copy email in the report. It was too long for an Outlook link.]';
      return (ar ? ['Hi ' + ct.name + ',', '', 'Our records show the following ' + what + ' from ' + co + ' unpaid as at ' + today + ':', '', list, '', 'Total outstanding: ' + total + ' across ' + n + ' ' + what + less + '.', '',
        'Could you please arrange payment, or let us know when we can expect it? If you have already paid, please send the remittance details and we will update our records.']
        : ['Hi ' + ct.name + ',', '', 'We are processing the following ' + what + ' from you, unpaid as at ' + today + ':', '', list, '', 'Total: ' + total + ' across ' + n + ' ' + what + less + '.', '',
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
    $('ua-dlg-s').textContent = n + ' ' + what + less + ' totalling ' + total + ', as filtered in the report. Review it, then open it in Outlook or copy it.';
    // QuickBooks keeps the customer's billing email on each invoice (BillEmail): use it when there is one; bills carry none
    $('ua-to').value = ct.email || '';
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
      var rows = [head, [{ v: s.head, s: 'bold' }], [QB.asOfLine(x.asAt) + ' · days past the due date' + (x.rng ? ' · issued ' + QB.periodLine(x.rng.start, x.rng.end) : '')], [],
        [s.party, s.key === 'ar' ? 'Invoices' : 'Bills'].concat(x.COLS).concat(['Total', 'Oldest overdue (days)']).map(function (t) { return { v: t, s: 'bold' }; })]
        .concat(s.contacts.map(function (r) { return [r.name, r.n].concat(r.b.map(function (v) { return { v: v, s: 'money' }; })).concat([{ v: r.total, s: 'money' }, r.oldest == null ? '' : r.oldest]); }))
        .concat([[{ v: 'TOTAL', s: 'bold' }, s.items.length].concat(s.tot.map(function (v) { return { v: v, s: 'moneyBold' }; })).concat([{ v: s.total, s: 'moneyBold' }, ''])]);
      sheets.push({ name: s.label + ' by contact', rows: rows, widths: [36, 10, 14, 14, 14, 14, 14, 16, 12] });
    });
    var items = [['Type', 'Contact', 'Num', 'Date', 'Due date', 'Days past due', 'Open balance', 'Currency', 'Balance in currency'].map(function (t) { return { v: t, s: 'bold' }; })];
    x.sides.forEach(function (s) { s.contacts.forEach(function (ct) { ct.items.forEach(function (r) { items.push([r.kind || (s.key === 'ar' ? 'Invoice' : 'Bill'), r.name, r.number, r.date, r.due, r.age > 0 ? r.age : '', { v: r.balance, s: 'money' }, r.cur, { v: r.own, s: 'money' }]); }); }); });
    sheets.push({ name: 'Invoices and bills', rows: items, widths: [10, 36, 12, 12, 12, 12, 16, 10, 16] });
    return sheets;
  }
});
```
