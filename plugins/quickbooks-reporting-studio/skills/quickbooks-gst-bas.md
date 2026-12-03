---
name: quickbooks-gst-bas
description: QuickBooks Online GST and PAYG family (BAS) (Q28) as a live, validated report in QuickBooks styling. Use when the user asks for GST, a GST summary, BAS, BAS labels (G1, 1A, 1B, 9), GST payable or refund, the activity statement, PAYG withholding, the GST overview, GST position, BAS centre, how much GST we owe or get back this quarter, or GST collected vs paid.
---

# GST and PAYG family (BAS) (Q28)

Use when the user asks for GST, a GST summary, BAS, BAS labels (G1, 1A, 1B, 9), GST payable or refund, the activity statement, PAYG withholding, the GST overview, GST position, BAS centre, how much GST we owe or get back this quarter, or GST collected vs paid. Load `quickbooks-report-foundation` first and follow its *Build a report* steps. Report title: **QuickBooks GST Summary (BAS)**. Template: `quickbooks-reporting-studio` / `quickbooks-gst-bas` (for `artifact_from_template`); without that tool, use the blocks below. This skill needs the `quickbooks-accounting` connector (`get_report_tax_summary`, `get_report_balance_sheet`, `list_tax_agency`, `qbo_query`, `get_preferences`, `list_companies`).

QuickBooks location: Reports › Standard reports › Manage Taxes › GST Summary. Library: QuickBooks Reports Prompt Library v1.1 → Prompts → Q28. Delivery: Wave 1.

## Discovery call

`get_report_tax_summary` with `start_date`, `end_date`, `accounting_method` — for an AU company expect rows labelled Net amount for G1 · Tax amount for G1 · GST-Free sales · G1 TOTAL SALES · 1A GST ON SALES · 1B GST ON PURCHASES · 8A · 8B · 9 REFUND OR PAYMENT DUE. QuickBooks returns BAS figures only when `agency_id` names the tax agency: call `list_tax_agency` too and set the `agency_id` default to the Australian Tax Office's `Id` (the report also finds the ATO itself on open). With the agency, NoReportData means no GST transactions in the period — a nil period, shown as A$0, but only when a history-wide Tax Summary for the agency (gst_probe) has data; if the agency has no GST at any time, say GST is unavailable (the connector may not be passing agency_id).

## Date defaults

Preset `this_quarter` (current BAS quarter) or `last_quarter` when the user is preparing the BAS just lodged; dates = that quarter.

## Members

| Member / view | How |
|---|---|
| GST Summary | Report = GST Summary |
| PAYG Withholding Summary / Details / Amendment | Report = PAYG Withholding Summary shows an explicit N/A — payroll lives in Employment Hero |
| GST Details, GST Liability, GST Amendment, TPAR, Transactions without GST, Transaction Detail by Tax Code | Wave 2 members |
| GST overview (Q15) | Use this report: 1A is GST collected, 1B GST paid and 9 the refund or payment due. For this period against the last, set Report period to each in turn |

## Validation checks (STEP 4 — shown in the banner)

- 1A − 1B = 9
- G1 = net amount + tax amount + GST-free sales
- GST Liabilities on the balance sheet at period end (information)
- QuickBooks returned the requested period

## Save as

`fileName`: `quickbooks-gst-summary.html` · `tags`: ["quickbooks","gst","bas","tax"]

## QA test script (golden set)

1. On the golden-set company, ask mySidekick for this report at the library's example period (below). Confirm the discovery call succeeded and the report saved.
2. Compare the headline figures with the library example (illustrative, from Enterprise AI Pty Ltd — recompute on the golden set): Jul–Sep 2026: G1 A$140,305.00 · 1A A$12,755.00 · 1B A$19,687.77 · 9 Refund or payment due A$−6,932.77.
3. Compare the layout with the Q28 screenshots (row order, "Total for" rows, header block, footer, number format).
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
      "name": "start_date",
      "label": "From",
      "type": "date",
      "default": "2026-07-01"
    },
    {
      "name": "end_date",
      "label": "To",
      "type": "date",
      "default": "2026-09-30"
    },
    {
      "name": "basis",
      "label": "Accounting method",
      "type": "enum",
      "options": [
        "Accrual",
        "Cash"
      ],
      "default": "Accrual"
    },
    {
      "name": "agency_id",
      "label": "Tax agency",
      "type": "string",
      "maxLength": 20,
      "default": ""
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
      "default": "{\"cents\":1,\"k\":0,\"zeros\":1,\"neg\":\"minus\",\"red\":0,\"hdr\":1,\"ftr\":1,\"style\":\"qbo\",\"dens\":\"100\",\"p\":\"this_quarter\",\"a\":\"custom\",\"c\":\"none\",\"v\":\"summary\",\"x\":\"\"}"
    }
  ],
  "bindings": [
    {
      "id": "gst_summary",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_report_tax_summary"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "start_date": {
          "kind": "input",
          "input": "start_date"
        },
        "end_date": {
          "kind": "input",
          "input": "end_date"
        },
        "accounting_method": {
          "kind": "input",
          "input": "basis"
        },
        "agency_id": {
          "kind": "input",
          "input": "agency_id"
        }
      }
    },
    {
      "id": "bs_end",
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
          "kind": "input",
          "input": "end_date"
        },
        "accounting_method": {
          "kind": "input",
          "input": "basis"
        }
      }
    },
    {
      "id": "tax_agencies",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "list_tax_agency"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "maxResults": {
          "kind": "static",
          "value": 100
        }
      }
    },
    {
      "id": "gst_probe",
      "tool": {
        "mcp": "quickbooks-accounting",
        "name": "get_report_tax_summary"
      },
      "params": {
        "qbo_realm_id": {
          "kind": "input",
          "input": "company"
        },
        "start_date": {
          "kind": "static",
          "value": "2000-01-01"
        },
        "end_date": {
          "kind": "context",
          "source": "now.date"
        },
        "accounting_method": {
          "kind": "input",
          "input": "basis"
        },
        "agency_id": {
          "kind": "input",
          "input": "agency_id"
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
  title: 'GST Summary Report', token: 'GTM_SUM', route: 'reportv2', primary: 'gst_summary', company: 'company_info', prefs: 'prefs',
  inputs: { company: 'company', start: 'start_date', end: 'end_date', basis: 'basis', persona: 'persona', display: 'display' },
  defaults: { company: '', start_date: '2026-07-01', end_date: '2026-09-30', basis: 'Accrual', agency_id: '', persona: 'Bookkeeper',
    display: '{"cents":1,"k":0,"zeros":1,"neg":"minus","red":0,"hdr":1,"ftr":1,"style":"qbo","dens":"100","p":"this_quarter","a":"custom","c":"none","v":"summary","x":""}' },
  uses: { gst_summary: ['start_date', 'end_date', 'basis', 'agency_id'], gst_probe: ['basis', 'agency_id'], bs_end: ['end_date', 'basis'], tax_agencies: [], company_info: [], prefs: [] },
  tools: { gst_summary: 'get_report_tax_summary (GST Summary, for the tax agency)', gst_probe: 'get_report_tax_summary (all history — confirms a nil period)', tax_agencies: 'list_tax_agency', bs_end: 'get_report_balance_sheet (GST Liabilities at period end)', company_info: 'qbo_query (CompanyInfo)', prefs: 'get_preferences' },
  views: [['summary', 'GST Summary'], ['payg', 'PAYG Withholding Summary']],
  render: function (c) {
    var body = c.body, rep = c.data.gst_summary, money = function (v) { return QB.money(v, c.currency, c.display); };
    if (c.view === 'payg') {
      body.innerHTML = '<div class="qb-banner na"><strong>PAYG withholding is not available from the connected QuickBooks tools.</strong> Payroll runs in Employment Hero (outside the QuickBooks Accounting API). Export QuickBooks › Reports › Manage Taxes › PAYG Withholding Summary to Excel and attach it to have it reproduced.</div>';
      return { checks: [{ name: 'PAYG Withholding data available', pass: null, detail: 'N/A — not in source (Employment Hero payroll)' }], na: ['PAYG Withholding Summary / Details / Amendment (payroll data lives in Employment Hero)'], title: 'PAYG Withholding Summary' };
    }
    var ag = QB.taxAgency(c, 'tax_agencies', 'agency_id');
    if (ag.pending) { body.innerHTML = '<p class="muted">Loading GST for ' + QB.h(ag.name) + '…</p>'; return {}; }
    var usNA = QB.gstUS(c, ['gst_summary', 'gst_probe']);
    if (usNA) { body.innerHTML = '<div class="qb-banner na"><strong>GST does not apply to this company.</strong> ' + QB.h(usNA) + '</div>'; this._x = null; return { checks: [{ name: 'GST Summary loaded', pass: null, detail: 'N/A — US company (sales tax, no GST)' }] }; }
    if (c.errors.gst_summary) { body.innerHTML = '<p class="qb-err">' + QB.h(c.err('gst_summary')) + '</p>'; return { checks: [{ name: 'GST Summary loaded', pass: false, detail: c.err('gst_summary') }] }; }
    if (!rep) return {};
    var bsl = c.data.bs_end ? QB.walk(c.data.bs_end) : [], gstRow = QB.find(bsl, null, QB.GST_LIAB_RE, 'row'), gstLiab = QB.val(gstRow), hd = QB.header(rep);
    var liabCheck = { name: 'GST Liabilities on the balance sheet at period end (information)', pass: null, info: true, detail: gstLiab == null ? (c.errors.bs_end ? c.err('bs_end') : 'N/A — not in source') : gstRow.label + ' ' + money(gstLiab) + ' — includes unpaid prior periods, so it need not equal label 9' };
    var periodCheck = { name: 'QuickBooks returned the requested period', pass: !c.live || !hd.StartPeriod ? null : hd.StartPeriod === c.inputs.start_date && hd.EndPeriod === c.inputs.end_date, detail: (hd.StartPeriod || '?') + ' to ' + (hd.EndPeriod || '?') + ', ' + (hd.ReportBasis || c.inputs.basis) + ' basis' };
    if (QB.noData(rep) && !ag.id) {
      body.innerHTML = '<div class="qb-banner na"><strong>No tax agency is set up in QuickBooks.</strong> The GST Summary needs one (QuickBooks › Taxes › GST). GST figures are unavailable — not zero.</div>';
      this._x = null; return { checks: [{ name: 'QuickBooks returned GST rows for the period', pass: null, detail: 'No tax agency in QuickBooks' }], na: ['All BAS labels for this period (no tax agency in QuickBooks)'] };
    }
    if (QB.noData(rep) && !QB.gstConfirmed(c, 'gst_probe')) { // no GST ever for this agency: could be a connector without agency_id
      body.innerHTML = '<div class="qb-banner na"><strong>No GST figures from QuickBooks for ' + QB.h(ag.name) + '.</strong> ' + QB.h(QB.GST_UNCONFIRMED) + '</div>';
      this._x = null; return { checks: [{ name: 'QuickBooks returned GST rows for the period', pass: null, detail: 'None for ' + ag.name + ' in this or any earlier period' }], na: ['All BAS labels for this period (no GST figures from QuickBooks)'] };
    }
    if (QB.noData(rep)) { // agency known and honoured: QuickBooks has no GST transactions for it in the period, i.e. a nil period
      var pl = QB.periodLine(c.inputs.start_date, c.inputs.end_date);
      body.innerHTML = QB.kpis([{ label: 'G1 Total sales', value: 0 }, { label: '1A GST on sales', value: 0 }, { label: '1B GST on purchases', value: 0 }, { label: '9 Payment due to the ATO', value: 0 }], c) +
        '<div class="qb-card detail-block" style="margin-top:16px"><h3>Nil period</h3><p>QuickBooks has no GST transactions for <strong>' + QB.h(ag.name) + '</strong> in <strong>' + QB.h(pl) + '</strong>, so every BAS label is ' + QB.h(money(0)) + '. Choose another period to see GST activity.</p></div>';
      this._x = null;
      return { checks: [{ name: 'GST activity in the period (information)', pass: null, info: true, detail: 'None — nil period for ' + ag.name }, liabCheck, periodCheck], notes: ['GST Agency: ' + ag.name + '. Decision support for BAS preparation — not lodgement advice.'],
        na: ['PAYG withholding labels W1/W2/4 (payroll data lives in Employment Hero)'] };
    }
    var b = QB.bas(rep), refund = b.nine != null && b.nine < 0;
    body.innerHTML = QB.kpis([{ label: 'G1 Total sales', value: b.g1 }, { label: '1A GST on sales', value: b.a1 }, { label: '1B GST on purchases', value: b.b1 },
      { label: refund ? '9 Refund due from the ATO' : '9 Payment due to the ATO', value: b.nine == null ? null : Math.abs(b.nine) }], c) +
      (b.found ? '' : '<p class="qb-err">The Tax Summary rows do not carry BAS labels (G1, 1A, 1B, 9); they are shown as returned — verify on first run.</p>') +
      '<div class="qb-scroll">' + QB.statement(b.lines, ['', 'TOTAL'], c) + '</div><div class="qb-card detail-block" style="margin-top:16px"><h3>GST collected vs paid</h3><div id="ch1"></div></div>';
    QB.bars(document.getElementById('ch1'), { title: 'GST collected vs paid', labels: ['1A GST on sales', '1B GST on purchases', '9 Net'], series: [{ name: 'This period', values: [b.a1, b.b1, b.nine] }] }, c);
    var checks = [
      { name: '1A − 1B = 9', pass: b.a1 == null || b.b1 == null || b.nine == null ? null : QB.near(b.a1 - b.b1, b.nine), detail: money(b.a1) + ' − ' + money(b.b1) + ' = ' + money(b.nine) },
      { name: 'G1 = net amount + tax amount + GST-free sales', pass: b.g1 == null || b.net == null || b.tax == null ? null : QB.near(b.g1, b.net + b.tax + (b.free || 0)), detail: money(b.g1) },
      liabCheck, periodCheck];
    this._x = b;
    return { checks: checks, notes: ['GST Agency: Australian Tax Office. Decision support for BAS preparation — not lodgement advice.'],
      na: ['PAYG withholding labels W1/W2/4 (payroll data lives in Employment Hero)', 'GST Details, GST Liability, GST Amendment, TPAR, Transactions without GST and Transaction Detail by Tax Code (Wave 2 members)'] };
  },
  excel: function (c) {
    var b = this._x; if (!b) return [];
    return [QB.sheetFromLines('GST Summary Report', c.company, QB.periodLine(c.inputs.start_date, c.inputs.end_date), ['', 'TOTAL'], b.lines, QB.footerStamp(c.inputs.basis, c.fetchedAt).replace('Accrual basis', 'Accruals basis'))];
  }
});
```
