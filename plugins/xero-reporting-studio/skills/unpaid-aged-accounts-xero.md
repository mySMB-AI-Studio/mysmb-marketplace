---
name: unpaid-aged-accounts-xero
description: Build a live, validated Xero Unpaid & Aged Accounts report on the tested report kit — receivables and payables side by side by contact, aged by days past the due date, tied to Accounts Receivable and Accounts Payable, with a review-only email draft per contact. Use for "unpaid and aged accounts", "who owes us and who we owe", "overdue invoices and bills", "chase a customer".
---
# Unpaid & Aged Accounts (UA)

Use when the user asks for unpaid and aged accounts, receivables and payables together, who owes them and who they owe, overdue invoices and bills by contact, or an email draft chasing a customer's unpaid invoices. Load `xero-report-foundation` first and follow its *Build a kit report* steps. Report title: **Xero Unpaid & Aged Accounts**. Template: `xero-reporting-studio` / `unpaid-aged-accounts-xero` (for `artifact_from_template`); without that tool, copy the blocks below — do not rewrite them. The report reads the `xero-api` connector (`list_invoices`, `list_credit_notes`, `list_overpayments`, `list_prepayments`, `get_trial_balance`, `get_organisation`, `list_connections`).

Xero location: Not a single Xero report — Aged Receivables Summary and Aged Payables Summary side by side, aged by due date. Library: Xero Reports Prompt Library v1.2 → Prompts → UA. Delivery: Added skill (not in the P01–P15 library; first built by hand on 19 Nov 2026, on the kit since 1 Dec 2026).

## Before creating the report

Find the organisation as the foundation's step 1 says (`get_connected_tenants`), and call no other Xero tool: the report reads its own data through the Xero API connector when it opens. The report shows today's amounts due (Xero's lists); for an ageing at an earlier date use Aged Receivables or Aged Payables.

## Date defaults

Always as at today — Xero's lists give today's amounts due (the kit sets `as_at`; leave it). Ageing is days past the due date (Not due, 1 - 30, 31 - 60, 61 - 90, 90+). `show` = `Receivables and payables` | `Receivables` | `Payables`; `issued` keeps only documents dated in a period (`Any date` — the default — for the Trial Balance ties). The view is display `v` (`contacts` | `items`).

## Members

| Member / view | How |
|---|---|
| Receivables and payables by contact | Customer or supplier | Items | Not due | 1 - 30 | 31 - 60 | 61 - 90 | 90+ | Total due | Oldest overdue | Draft email; one table per side with a totals row, most overdue first, KPI tiles and an ageing chart. Unallocated credit notes, overpayments and prepayments are negative, as in Xero |
| Invoices and bills | Report = Invoices and bills (each open document with its days overdue) |
| Email draft per contact | Draft email: a message listing that contact's open items, to review and open in Outlook or copy (nothing is sent from the report) |
| At an earlier date | N/A — today's amounts due; Aged Receivables and Aged Payables rebuild an earlier date |

## Validation checks (shown in the banner)

- Each contact's total due = Σ its age buckets, and each side's total = Σ its open documents
- All open invoices or bills, credit notes, overpayments and prepayments loaded (every page; fails if over 20 pages)
- **Independent ties:** receivables total = Accounts Receivable and payables total = Accounts Payable on the Trial Balance today (N/A when Issued is not Any date; information when foreign-currency documents explain a difference)
- Every unpaid invoice and bill has a contact and a due date

## Save as

`fileName`: `unpaid-aged-accounts-xero.html` · `tags`: ["xero","accounts-receivable","accounts-payable","ageing","unpaid"]

## QA test script (golden set)

1. On the golden-set organisation, ask for this report at the library's example period; confirm the report saved and opens on the right organisation.
2. Compare the headline figures: Not in the library, so no golden-set figures. On the ledger (test-dash.js `ua`) the receivables total equals Accounts Receivable and the payables total equals Accounts Payable; in QA the totals equal Xero → Reporting → Aged Receivables / Aged Payables Summary by due date for today.
3. Validation banner: every check passes (the independent tie included), or shows N/A / information with a stated reason.
4. Change every control and confirm the report refetches and still validates; switch Detail level to Summary, then Detail; switch every tab / Report view; toggle Branding and the dark theme.
5. Download PDF and Download Excel and confirm they match the screen (the Excel file has Validation and Parameters sheets).
6. Download or Share from the report window: the snapshot keeps the period and figures and disables the refetching controls.
7. Cross-client isolation (LIB-002): with several organisations on the connection, switch organisation — the report, its name and every export carry only that organisation's figures.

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
      "name": "org",
      "label": "Organisation",
      "type": "string",
      "maxLength": 64,
      "default": ""
    },
    {
      "name": "page",
      "label": "Page",
      "type": "number",
      "min": 1,
      "max": 20,
      "default": 1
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
      "default": "{\"cents\":1,\"k\":0,\"zeros\":0,\"neg\":\"paren\",\"red\":1,\"hdr\":1,\"ftr\":1,\"style\":\"xero\",\"dens\":\"100\",\"p\":\"custom\",\"a\":\"today\",\"c\":\"none\",\"v\":\"contacts\",\"o\":\"\"}"
    }
  ],
  "bindings": [
    {
      "id": "ar_invoices",
      "tool": {
        "mcp": "xero-api",
        "name": "list_invoices"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"ACCREC\""
        },
        "statuses": {
          "kind": "static",
          "value": "AUTHORISED"
        },
        "order": {
          "kind": "static",
          "value": "DueDate ASC"
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ar_credit_notes",
      "tool": {
        "mcp": "xero-api",
        "name": "list_credit_notes"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"ACCRECCREDIT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ar_overpayments",
      "tool": {
        "mcp": "xero-api",
        "name": "list_overpayments"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"RECEIVE-OVERPAYMENT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ar_prepayments",
      "tool": {
        "mcp": "xero-api",
        "name": "list_prepayments"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"RECEIVE-PREPAYMENT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ap_invoices",
      "tool": {
        "mcp": "xero-api",
        "name": "list_invoices"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"ACCPAY\""
        },
        "statuses": {
          "kind": "static",
          "value": "AUTHORISED"
        },
        "order": {
          "kind": "static",
          "value": "DueDate ASC"
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ap_credit_notes",
      "tool": {
        "mcp": "xero-api",
        "name": "list_credit_notes"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"ACCPAYCREDIT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ap_overpayments",
      "tool": {
        "mcp": "xero-api",
        "name": "list_overpayments"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"SPEND-OVERPAYMENT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "ap_prepayments",
      "tool": {
        "mcp": "xero-api",
        "name": "list_prepayments"
      },
      "params": {
        "where": {
          "kind": "static",
          "value": "Type==\"SPEND-PREPAYMENT\" AND Status==\"AUTHORISED\""
        },
        "page": {
          "kind": "input",
          "input": "page"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "tb",
      "tool": {
        "mcp": "xero-api",
        "name": "get_trial_balance"
      },
      "params": {
        "date": {
          "kind": "input",
          "input": "as_at"
        },
        "paymentsOnly": {
          "kind": "static",
          "value": false
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "org",
      "tool": {
        "mcp": "xero-api",
        "name": "get_organisation"
      },
      "params": {
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "connections",
      "tool": {
        "mcp": "xero-api",
        "name": "list_connections"
      },
      "params": {}
    }
  ]
}
```

## Report document (copy path only — copy verbatim, change only the config's `defaults`)

```html
<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unpaid & Aged Accounts</title>
<style>:root{--accent:#13B5EA;--btn:#0078C8;--btn-ink:#FFFFFF;--ink:#393A3D;--muted:#6B6C72;--line:#E3E5E8;--canvas:#F4F5F8;--card:#FFFFFF;--th:#6B6C72;--zebra:transparent;--neg:#D52B1E;--pos:#1B7F4B;--pass-bg:#EAF6E8;--fail-bg:#FDECEA;--band:#FFFFFF;--band-ink:#393A3D;--cover:#1B2A4A;--cover-ink:#FFFFFF;--c1:#13B5EA;--c2:#9E9E9E;--c3:#172B4D;--c4:#00B0A0;--c5:#E0457B;--c6:#6F2CBA;--d1:#13B5EA;--d2:#172B4D;--d3:#00B0A0;--d4:#E0457B;--d5:#6F2CBA;--d6:#9E9E9E}
:root[data-myhub-theme='dark']{--accent:#3CC4F0;--btn:#1590D4;--btn-ink:#FFFFFF;--ink:#E6E8EB;--muted:#A3A7AE;--line:#33363C;--canvas:#16181B;--card:#1F2226;--th:#A3A7AE;--neg:#FF6B5E;--pos:#4CC38A;--pass-bg:#18301A;--fail-bg:#3A1B19;--band:#1F2226;--band-ink:#E6E8EB;--cover:#22324F;--cover-ink:#FFFFFF;--c1:#3CC4F0;--c2:#80858D;--c3:#9FB3D1;--c4:#2BC4B3;--c5:#F06A96;--c6:#A77BE8;--d1:#3CC4F0;--d2:#9FB3D1;--d3:#2BC4B3;--d4:#F06A96;--d5:#A77BE8;--d6:#80858D}
:root.style-mysmb{--accent:#00B0A0;--btn:#007A6E;--zebra:#E6F7F5;--band:#007A6E;--band-ink:#FFFFFF;--cover:#007A6E;--th-bg:#007A6E;--th-ink:#FFFFFF;--c1:#007A6E;--c2:#00B0A0;--c3:#6F2CBA;--c4:#9E9E9E;--c5:#1B7F4B;--c6:#C8102E;--d1:#007A6E;--d2:#00B0A0;--d3:#6F2CBA;--d4:#9E9E9E;--d5:#1B7F4B;--d6:#C8102E;--pos:#1B7F4B;--neg:#C8102E}
:root[data-myhub-theme='dark'].style-mysmb{--accent:#2BC4B3;--btn:#138A7D;--zebra:#15302D;--band:#0E5A52;--band-ink:#FFFFFF;--cover:#0E5A52;--th-bg:#0E5A52;--th-ink:#FFFFFF;--c1:#2BB3A3;--c2:#3CCFBF;--c3:#A77BE8;--c4:#80858D;--c5:#4CC38A;--c6:#FF6B5E;--d1:#2BB3A3;--d2:#3CCFBF;--d3:#A77BE8;--d4:#80858D;--d5:#4CC38A;--d6:#FF6B5E;--pos:#4CC38A;--neg:#FF6B5E}
*{box-sizing:border-box}
body{margin:0;padding:16px;background:var(--canvas);color:var(--ink);font:14px/1.45 "Avenir Next","Segoe UI",system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums}
a{color:var(--accent)}
#xk-controls{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin-bottom:12px}
.ctl{display:flex;flex-direction:column;font-size:12px;color:var(--muted);gap:4px}
.ctl select,.ctl input[type=date],.xk-filter{font:inherit;font-size:13px;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:4px;padding:6px 8px}
.ctl select:disabled,.ctl input:disabled{opacity:.6}
.seg{border:0;padding:0;margin:0;flex-direction:row;gap:0}
.seg legend{font-size:12px;color:var(--muted);padding:0 0 4px}
.seg label{border:1px solid var(--line);padding:6px 12px;color:var(--ink);cursor:pointer;font-size:13px}
.seg label:first-of-type{border-radius:4px 0 0 4px}.seg label:last-of-type{border-radius:0 4px 4px 0;border-left:0}
.seg input{position:absolute;opacity:0;pointer-events:none}
.seg label:has(input:checked){background:var(--card);box-shadow:inset 0 0 0 2px var(--accent);font-weight:600}
.customise summary{cursor:pointer;color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:6px 10px;font-size:13px}
.cz{display:grid;grid-template-columns:repeat(2,minmax(160px,1fr));gap:6px 16px;padding:8px 0;font-size:13px;color:var(--ink)}
.btns{flex-direction:row;gap:8px;margin-left:auto}
.btns button,.btns a{font:inherit;font-size:13px;font-weight:600;border-radius:4px;padding:7px 14px;cursor:pointer;text-decoration:none;border:1px solid var(--btn);background:var(--card);color:var(--btn)}
.btns button#xk-xlsx{background:var(--btn);color:var(--btn-ink)}
#xk-status{font-size:12px;color:var(--muted);min-height:16px;margin:0 0 6px}
.xk-banner{border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:13px;border:1px solid var(--line)}
.xk-banner.pass{background:var(--pass-bg)}.xk-banner.na{border-color:var(--muted)}.xk-banner.fail{background:var(--fail-bg);border-color:var(--neg)}
.xk-banner ul{margin:6px 0 0;padding-left:18px}.xk-banner li.bad{color:var(--neg);font-weight:600}.xk-banner li.na{color:var(--muted)}
.xk-card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:20px 24px;margin-bottom:12px}
#xk-head{text-align:center;padding:8px 0 16px;background:var(--band);color:var(--band-ink);border-radius:6px}
:root.style-mysmb #xk-head{text-align:left;padding:14px 18px;margin-bottom:12px}
#xk-head .ti{font-size:18px;font-weight:700}#xk-head .co{font-size:14px}#xk-head .pe{font-size:14px;font-weight:600}
table{border-collapse:collapse;width:100%}
th{font-size:11px;font-variant:small-caps;letter-spacing:.04em;text-transform:lowercase;color:var(--th);font-weight:600;text-align:left;padding:8px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--card)}
.xk-grid th{cursor:pointer;user-select:none}
td{padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
tbody tr:nth-child(even) td{background:var(--zebra)}
.num{text-align:right;white-space:nowrap}
.k-header td{font-weight:600;border-bottom:0}.k-total td{font-weight:700;border-top:1px solid var(--ink)}
.neg{color:var(--neg)}
.muted{color:var(--muted)}.xk-err{color:var(--neg)}
.xk-scroll{overflow-x:auto}
.xk-filter{margin:0 0 8px;min-width:220px}
:root.dens-compact td{padding:3px 8px}:root.dens-compact body{font-size:12.5px}
.xk-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:0 0 16px}
.xk-kpi{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 14px}
.xk-kpi .lbl{font-size:11px;font-variant:small-caps;text-transform:lowercase;letter-spacing:.04em;color:var(--muted);font-weight:600}
.xk-kpi .val{font-size:22px;font-weight:700;margin-top:2px}.xk-kpi .sub{font-size:12px;color:var(--muted)}
.chip{display:inline-block;font-size:11px;font-weight:700;border-radius:10px;padding:1px 8px;margin-top:4px}
.chip.up{background:var(--pass-bg);color:var(--pos)}.chip.down{background:var(--fail-bg);color:var(--neg)}
.xk-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
.xk-card h2,.xk-card h3{font-size:15px;margin:0 0 10px}
svg{width:100%;height:auto;max-height:300px;display:block;margin:0 auto}svg .axis{stroke:var(--line);stroke-width:1}svg .tick{fill:var(--muted);font-size:11px}
svg .donut-c{fill:var(--ink);font-size:15px;font-weight:700}
.xk-legend{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--muted);margin-top:6px}
.xk-legend i,.xk-donut li i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
.xk-donut{display:flex;gap:16px;align-items:center}.xk-donut svg{max-width:180px}.xk-donut ul{list-style:none;padding:0;margin:0;font-size:13px}.xk-donut li{margin:3px 0}
#xk-foot{color:var(--muted);font-size:12px;text-align:center;padding:12px 0 4px}
#xk-sources{font-size:12.5px;color:var(--muted)}#xk-sources h2{font-size:13px;color:var(--ink)}
.persona-summary .detail-block{display:none}
.persona-summary .keep-detail tr.detail-block{display:table-row}
.skel{height:14px;border-radius:4px;background:var(--line);margin:8px 0;opacity:.6}
.page{break-after:page}
@media (max-width:720px){.btns{margin-left:0}.cz{grid-template-columns:1fr}}
.xk-av{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--accent);color:#fff;font-size:10px;font-weight:700;margin-right:6px;vertical-align:middle}
.xk-tabs{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 12px;border-bottom:1px solid var(--line)}
.xk-tab{background:none;border:0;border-bottom:3px solid transparent;padding:8px 12px;font:inherit;color:var(--muted);cursor:pointer}
.xk-tab.on{color:var(--ink);border-bottom-color:var(--accent);font-weight:600}
.xk-link{background:none;border:0;padding:6px 0;color:var(--btn);cursor:pointer;font:inherit;text-decoration:underline}
.xk-grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.xk-widget .cur{font-size:22px;font-weight:700}.xk-widget .pri{color:var(--muted);font-size:12px}.xk-widget .insight{font-size:12px;color:var(--muted);margin-top:8px;border-top:1px dashed var(--line);padding-top:6px}
.xk-chip{display:inline-block;border:1px solid var(--line);border-radius:14px;padding:3px 10px;margin:2px;font-size:12px;background:var(--card);cursor:pointer}
.xk-chip.on{border-color:var(--accent);color:var(--ink);font-weight:600}
.xk-ok{color:var(--pos)}.xk-bad{color:var(--neg)}
.print-only{display:none}
@media print{.print-only{display:inline!important}body{background:var(--card);padding:0}#xk-controls,#xk-status,.no-print,.xk-filter{display:none!important}.xk-card{border:0;padding:0 0 12px}th{position:static}@page{size:A4 landscape;margin:12mm}}
/* QuickBooks branding accents (the accent follows the house-style toggle and the optional brand colour) */
#xk-controls{border-top:3px solid var(--accent)}
main.xk-card{border-top:4px solid var(--accent)}
.xk-kpi{border-left:4px solid var(--accent)}
.xk-stmt thead th,.xk-grid thead th{border-bottom:2px solid var(--accent)}
.xk-stmt tr.k-row td:first-child{color:var(--btn)}:root.style-mysmb .xk-stmt tr.k-row td:first-child{color:inherit}
.xk-src{font-size:12px;color:var(--muted);margin-top:4px}.xk-src i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-right:6px;vertical-align:middle}
:root.style-mysmb #xk-head .xk-src{color:var(--band-ink);opacity:.85}:root.style-mysmb #xk-head .xk-src i{background:var(--band-ink)}
/* keep the right-hand amounts clear of the workspace's floating chat button */
@media (min-width:900px){body{padding-right:64px}}
@media print{body{padding-right:0}}
.xk-badge{display:inline-block;font-size:10px;font-weight:800;letter-spacing:.06em;border-radius:10px;padding:1px 8px;margin-right:6px;vertical-align:middle;background:var(--accent);color:#FFFFFF}.xk-src .xk-badge+*{vertical-align:middle}
:root.style-mysmb .xk-stmt thead th,:root.style-mysmb .xk-grid thead th{background:var(--th-bg);color:var(--th-ink);border-bottom:0}
:root.style-mysmb #xk-head .ti{font-size:18px;font-weight:700}:root.style-mysmb #xk-head .co{font-size:14px}:root.style-mysmb .xk-badge{background:var(--band-ink);color:var(--band)}:root.style-mysmb .xk-kpi{border-left-color:var(--band)}</style>
</head>
<body class="persona-detail">
<div id="xk-controls" aria-label="Report controls"></div>
<div id="xk-status" role="status" aria-live="polite">Loading Xero data…</div>
<div id="xk-banner" class="xk-banner" role="region" aria-label="Validation"></div>
<main class="xk-card">
<header id="xk-head"></header>
<div id="xk-body"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>
<footer id="xk-foot"></footer>
</main>
<section id="xk-sources" class="xk-card" aria-label="Sources and limitations"></section>
<script>setTimeout(function () { if (!window.__reportStarted) { var s = document.getElementById("xk-status"); if (s) s.textContent = "This report failed to start. Press Refresh; if it keeps happening, ask for the report to be regenerated."; } }, 20000);</script>
<script>"use strict";(()=>{function num(v){if(v==null||v==="")return null;var n=Number(String(v).replace(/,/g,""));return isFinite(n)?n:null}function near(a,b,tol){return a!=null&&b!=null&&Math.abs(a-b)<=(tol==null?.01:tol)}function sum(arr){var s=0;return arr.forEach(function(v){v!=null&&(s+=v)}),Math.round(s*100)/100}function errorOf(v){return v&&typeof v=="object"&&!Array.isArray(v)&&v.__error!=null?String(v.__error):null}function isoDate(v){
if(v==null||v==="")return null;var m=/\/Date\((-?\d+)/.exec(String(v));if(m){var d=new Date(+m[1]);return iso(D(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate()))}return String(v).slice(0,10)}function reportOf(v){return!v||errorOf(v)?null:Array.isArray(v.Reports)?v.Reports[0]||null:Array.isArray(
v.Rows)?v:null}function attr(cell,id){var a=(cell&&cell.Attributes||[]).filter(function(x){return x&&(x.Id===id||id==="account"&&/^accountid$/i.test(x.Id||""))})[0];return a?a.Value:null}function walk(v){var rep=reportOf(v),out={lines:[],columns:[],titles:[],date:null,name:null,sections:[]};if(!rep)return out;out.titles=rep.ReportTitles||[],out.date=rep.ReportDate||null,out.name=rep.ReportName||null;var parent=null,vals=function(c){return c.slice(1).map(function(x){return num(x&&x.Value)})},
lbl=function(c){return String((c[0]||{}).Value||"")};return(rep.Rows||[]).forEach(function(r){if(r){var c=r.Cells||[];if(r.RowType==="Header"){out.columns=c.slice(1).map(function(x){return x&&x.Value||""});return}if(r.RowType!=="Section"){c.length&&out.lines.push({kind:"total",depth:0,label:lbl(c),group:lbl(
c),parent:null,calc:!0,fixed:!0,values:vals(c),path:[]});return}var title=String(r.Title||"").trim(),kids=r.Rows||[];if(title&&!kids.length){parent=title,out.lines.push({kind:"header",depth:0,label:title,group:title,parent:null,values:[],path:[]});return}var hasRow=kids.some(function(k){return k&&k.
RowType==="Row"}),real=kids.some(function(k){return k&&k.RowType==="Row"&&attr((k.Cells||[])[0],"account")})||hasRow&&kids.some(function(k){return k&&k.RowType==="SummaryRow"});if(!title&&!real){kids.forEach(function(k){var kc=k.Cells||[],label=lbl(kc),closes=parent&&label.toLowerCase()===("total "+
parent).toLowerCase()?parent:null;out.lines.push({kind:"total",depth:0,label,group:closes||label,parent:null,calc:!closes,closes,fixed:!0,values:vals(kc),path:[]}),closes&&(parent=null)});return}var d=parent?1:0,shown=title.replace(/^Less\s+/i,""),sec={title,label:shown,parent,rows:[],summary:null};
title&&out.lines.push({kind:"header",depth:d,label:shown,group:title,parent,values:[],path:parent?[parent]:[]}),kids.forEach(function(k){var kc=k.Cells||[],label=lbl(kc),line;k.RowType==="SummaryRow"?(line={kind:"total",depth:d,label,group:title,parent,fixed:!0,values:vals(kc),path:[]},sec.summary=line):
(line={kind:"row",depth:d+1,label,id:attr(kc[0],"account")||attr(kc[1],"account"),group:title,parent,values:vals(kc),path:(parent?[parent]:[]).concat([shown])},sec.rows.push(line)),out.lines.push(line)}),out.sections.push(sec)}}),out}function tbYtd(v){var w=walk(v),cols=w.columns,d=-1,cr=-1,y=function(re){var i=-1;return cols.forEach(function(x,k){var s=String(x).toLowerCase();i<0&&re.test(s)&&/ytd|year/.test(s)&&(i=k)}),i<0&&cols.forEach(function(x,k){i<0&&re.test(String(x).toLowerCase())&&(i=k)}),i};if(d=y(/debit/),cr=y(/credit/),
d<0||cr<0)return null;var dr=function(l){return(l.values[d]||0)-(l.values[cr]||0)},rows=w.lines.filter(function(l){return l.kind==="row"}),by={},inS=function(re){return sum(w.sections.filter(function(s){return re.test(s.title)}).reduce(function(a,s){return a.concat(s.rows)},[]).map(dr))};rows.forEach(
function(l){l.id&&(by[l.id]=Math.round(((by[l.id]||0)+dr(l))*100)/100)});var named=function(re){var l=rows.filter(function(x){return re.test(String(x.label).replace(/\s*\([^()]*\)\s*$/,""))})[0];return l?Math.round(dr(l)*100)/100:null};return{net:Math.round((-inS(/revenue|income/i)-inS(/expense|cost/i))*
100)/100,bal:function(id){return by[id]==null?null:by[id]},named,rows}}function orgOf(v){var o=v&&!errorOf(v)&&Array.isArray(v.Organisations)?v.Organisations[0]:null;return o?{name:o.Name||o.LegalName||null,currency:o.BaseCurrency||null,country:o.CountryCode||null,fyEndMonth:Number(o.FinancialYearEndMonth)||null,fyEndDay:Number(o.FinancialYearEndDay)||null,shortCode:o.
ShortCode||null,id:o.OrganisationID||null}:null}function connections(v){var t=!v||errorOf(v)?[]:Array.isArray(v.tenants)?v.tenants:Array.isArray(v)?v:[];return{active:v&&v.activeTenantId||null,list:t.map(function(x){return{id:String(x.tenantId||""),name:x.tenantName||"",type:x.tenantType||""}}).filter(
function(x){return x.id})}}function companyOf(orgResp,connResp,chosenId,titles){var o=orgOf(orgResp),cn=connections(connResp),id=chosenId||cn.active||null,t=cn.list.filter(function(x){return x.id===id})[0],fromTitle=titles&&titles[1]?String(titles[1]):null;return{name:o&&o.name||t&&t.name||fromTitle,
id,currency:o?o.currency:null,country:o?o.country:null,org:o,orgs:cn.list,active:cn.active,source:o?"get_organisation":t?"list_connections":fromTitle?"report title":null}}var MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];function fiscalStart(org,fyMonth){
return fyMonth?{month:fyMonth,source:"report setting"}:org&&org.fyEndMonth>=1&&org.fyEndMonth<=12?{month:org.fyEndMonth%12+1,source:"Xero organisation settings \u2014 year ends "+(org.fyEndDay||eom(2026,org.fyEndMonth).getUTCDate())+" "+MONTHS[org.fyEndMonth-1]}:org&&/^nz/i.test(org.country||"")?{month:4,
source:"assumed \u2014 NZ default; Xero did not return the organisation's financial year"}:{month:7,source:"assumed \u2014 AU default; Xero did not return the organisation's financial year"}}function homeCurrency(org){return org&&org.currency||(org&&/^nz/i.test(org.country||"")?"NZD":"AUD")}function titleDates(s){
for(var out=[],re=/(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/g,m;m=re.exec(String(s||""));)out.push(iso(D(+m[3],MONTHS.indexOf(m[2])+1,+m[1])));return out}var SYM={AUD:"$",NZD:"$",USD:"US$",CAD:"C$",GBP:"\xA3",EUR:"\u20AC",PHP:"\u20B1",
SGD:"S$",HKD:"HK$",JPY:"\xA5",INR:"\u20B9"};function symbol(code){return SYM[code]||(code?code+" ":"")}var DISPLAY_DEFAULT={cents:1,k:0,zeros:1,neg:"minus",red:0,hdr:1,ftr:1,style:"xero",dens:"100",p:"custom",a:"custom",c:"none",v:"",x:"",b:"",o:"",pv:"",fy:""},HEX=/^#[0-9a-f]{6}$/i;function shade(hex,f){
var n=parseInt(hex.slice(1),16),r=n>>16,g=n>>8&255,b=n&255,t=function(c){return Math.max(0,Math.min(255,Math.round(f<0?c*(1+f):c+(255-c)*f)))};return"#"+[t(r),t(g),t(b)].map(function(x){return x.toString(16).padStart(2,"0")}).join("")}function applyBrand(root,hex){var props=["--accent","--btn","--c1",
"--d1","--pos"];if(!HEX.test(hex||""))return props.forEach(function(p){root.style.removeProperty(p)}),!1;var dark=root.getAttribute("data-myhub-theme")==="dark",a=dark?shade(hex,.25):hex;return root.style.setProperty("--accent",a),root.style.setProperty("--btn",dark?hex:shade(hex,-.2)),root.style.setProperty(
"--c1",a),root.style.setProperty("--d1",a),root.style.setProperty("--pos",a),!0}function readDisplay(str){var d={},k,src={};try{src=JSON.parse(str||"{}")||{}}catch(e){src={}}for(k in DISPLAY_DEFAULT)d[k]=src[k]!=null?src[k]:DISPLAY_DEFAULT[k];return d}function writeDisplay(d){var o={},k;for(k in DISPLAY_DEFAULT)
o[k]=d[k];return JSON.stringify(o)}function money(v,cur,d){if(v==null||v==="")return"";d=d||DISPLAY_DEFAULT;var n=Number(v);if(!isFinite(n))return String(v);d.k&&(n=n/1e3);var dp=d.cents&&!d.k?2:d.k?1:0,abs=Math.abs(n).toLocaleString("en-AU",{minimumFractionDigits:dp,maximumFractionDigits:dp}),s=symbol(
cur)+abs+(d.k?"k":"");return n<0&&Number(abs.replace(/,/g,""))!==0&&(s=d.neg==="paren"?"("+s+")":d.neg==="trail"?s+"-":"-"+s),s}function pct(v,dp){return v==null||!isFinite(v)?"":(v*100).toFixed(dp==null?1:dp)+"%"}function isNeg(v){return v!=null&&Number(v)<0}function iso(dt){return dt.getUTCFullYear()+
"-"+String(dt.getUTCMonth()+1).padStart(2,"0")+"-"+String(dt.getUTCDate()).padStart(2,"0")}function D(y,m,d){return new Date(Date.UTC(y,m-1,d))}function parse(s){var p=String(s).split("-");return D(+p[0],+p[1],+p[2])}function addDays(dt,n){return new Date(dt.getTime()+n*864e5)}function eom(y,m){return D(
y,m+1,0)}function today(){var t=new Date;return D(t.getFullYear(),t.getMonth()+1,t.getDate())}function fyStartOf(dt,fyMonth){var y=dt.getUTCFullYear();return dt.getUTCMonth()+1<fyMonth&&(y-=1),D(y,fyMonth,1)}var PRESETS=[["today","Today"],["this_week","This week"],["this_week_td","This week to date"],
["this_month","This month"],["this_month_td","This month to date"],["this_quarter","This quarter"],["this_quarter_td","This quarter to date"],["this_fy","This financial year"],["this_fy_td","This financial year to date"],["last_week","Last week"],["last_month","Last month"],["last_quarter","Last qua\
rter"],["last_fy","Last financial year"],["last_30","Last 30 days"],["since_60","Since 60 days ago"],["since_90","Since 90 days ago"],["since_365","Since 365 days ago"],["custom","Custom"]];function preset(key,fyMonth,now){var t=now?parse(now):today(),y=t.getUTCFullYear(),m=t.getUTCMonth()+1,dow=(t.
getUTCDay()+6)%7,qs=Math.floor((m-1)/3)*3+1,fs=fyStartOf(t,fyMonth||7),r;switch(key){case"today":r=[t,t];break;case"this_week":r=[addDays(t,-dow),addDays(t,6-dow)];break;case"this_week_td":r=[addDays(t,-dow),t];break;case"this_month":r=[D(y,m,1),eom(y,m)];break;case"this_month_td":r=[D(y,m,1),t];break;case"\
this_quarter":r=[D(y,qs,1),eom(y,qs+2)];break;case"this_quarter_td":r=[D(y,qs,1),t];break;case"this_fy":r=[fs,addDays(D(fs.getUTCFullYear()+1,fs.getUTCMonth()+1,1),-1)];break;case"this_fy_td":r=[fs,t];break;case"last_week":r=[addDays(t,-dow-7),addDays(t,-dow-1)];break;case"last_month":r=[D(y,m-1,1),
eom(y,m-1)];break;case"last_quarter":r=[D(y,qs-3,1),eom(y,qs-1)];break;case"last_fy":r=[D(fs.getUTCFullYear()-1,fs.getUTCMonth()+1,1),addDays(fs,-1)];break;case"last_30":r=[addDays(t,-29),t];break;case"since_60":r=[addDays(t,-60),t];break;case"since_90":r=[addDays(t,-90),t];break;case"since_365":r=[
addDays(t,-365),t];break;case"last_12m":r=[D(y,m-12,1),eom(y,m-1)];break;case"last_24m":r=[D(y,m-24,1),eom(y,m-1)];break;default:return null}return{start:iso(r[0]),end:iso(r[1])}}var ASAT=[["today","Today"],["end_this_month","End of this month"],["end_last_month","End of last month"],["end_last_quar\
ter","End of last quarter"],["end_last_fy","End of last financial year"],["custom","Custom"]];function asAt(key,fyMonth,now){var t=now?parse(now):today(),y=t.getUTCFullYear(),m=t.getUTCMonth()+1,qs=Math.floor((m-1)/3)*3+1;switch(key){case"today":return iso(t);case"end_this_month":return iso(eom(y,m));case"\
end_last_month":return iso(eom(y,m-1));case"end_last_quarter":return iso(eom(y,qs-1));case"end_last_fy":return iso(addDays(fyStartOf(t,fyMonth||7),-1));default:return null}}function compare(start,end,mode,fyMonth){var s=parse(start),e=parse(end),len;if(mode==="prev_year")return{start:iso(D(s.getUTCFullYear()-
1,s.getUTCMonth()+1,Math.min(s.getUTCDate(),eom(s.getUTCFullYear()-1,s.getUTCMonth()+1).getUTCDate()))),end:iso(D(e.getUTCFullYear()-1,e.getUTCMonth()+1,Math.min(e.getUTCDate(),eom(e.getUTCFullYear()-1,e.getUTCMonth()+1).getUTCDate())))};if(mode==="ytd")return{start:iso(fyStartOf(e,fyMonth||7)),end};
if(s.getUTCDate()===1&&iso(e)===iso(eom(e.getUTCFullYear(),e.getUTCMonth()+1))){var months=(e.getUTCFullYear()-s.getUTCFullYear())*12+(e.getUTCMonth()-s.getUTCMonth())+1;return{start:iso(D(s.getUTCFullYear(),s.getUTCMonth()+1-months,1)),end:iso(addDays(s,-1))}}return len=Math.round((e-s)/864e5),{start:iso(
addDays(s,-len-1)),end:iso(addDays(s,-1))}}var MON=["January","February","March","April","May","June","July","August","September","October","November","December"];function longDate(x){return x.getUTCDate()+" "+MON[x.getUTCMonth()]+" "+x.getUTCFullYear()}function periodLine(start,end){var s=parse(start),e=parse(end),ey=e.getUTCFullYear();if(s.getUTCDate()===1&&iso(e)===iso(eom(ey,e.getUTCMonth()+1))){var months=(ey-s.getUTCFullYear())*12+(e.getUTCMonth()-s.getUTCMonth())+
1;if(months===1)return"For the month ended "+longDate(e);if(months===12)return"For the year ended "+longDate(e);if(months>1)return"For the "+months+" months ended "+longDate(e)}return"For the period "+longDate(s)+" to "+longDate(e)}function asOfLine(d){var x=parse(d);return"As at "+x.getUTCDate()+" "+MON[x.getUTCMonth()]+" "+x.getUTCFullYear()}function footerStamp(basis,fetchedAt,cur){var t=fetchedAt?new Date(fetchedAt):new Date,wd=t.toLocaleDateString("en-AU",{weekday:"long"}),dm=t.getDate()+" "+MON[t.getMonth()]+", "+t.getFullYear(),
hm=t.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",hour12:!0}),off=-t.getTimezoneOffset(),sign=off>=0?"+":"-",a=Math.abs(off),tz="GMT"+sign+String(Math.floor(a/60)).padStart(2,"0")+":"+String(a%60).padStart(2,"0");return(basis==null?cur||"":(basis==="Cash"?"Cash basis":"Accrual basis")+
(cur?" \xB7 "+cur:""))+" | "+wd+", "+dm+" "+hm+" "+tz}function doc(d,kind,base){var cn=kind!=="Invoice",cur=d.CurrencyCode||base,fx=!!(base&&cur!==base),rate=num(d.CurrencyRate)||1,conv=function(v){return v==null?null:Math.round((fx?v/rate:v)*100)/100},date=isoDate(d.DateString||d.Date),due=cn?date:isoDate(d.DueDateString||d.DueDate)||date,sg=cn?-1:1;return{
kind,type:d.Type||"",number:d.InvoiceNumber||d.CreditNoteNumber||d.Reference||"",contact:(d.Contact||{}).Name||"(no contact)",cid:String((d.Contact||{}).ContactID||(d.Contact||{}).Name||""),date,due,status:d.Status||"",total:conv(sg*(num(d.Total)||0)),amount:conv(sg*(num(cn?d.RemainingCredit:d.AmountDue)||
0)),cur,fx,id:d.InvoiceID||d.CreditNoteID||d.OverpaymentID||d.PrepaymentID||"",raw:d}}function openDocs(sets,base,asAt2){var out=[];return[["invoices","Invoice"],["credit_notes","Credit note"],["overpayments","Overpayment"],["prepayments","Prepayment"]].forEach(function(k){(sets[k[0]]||[]).forEach(function(d){
if(!(!d||sets.types&&sets.types[k[0]]&&d.Type!==sets.types[k[0]]||d.Status&&d.Status!=="AUTHORISED")){var x=doc(d,k[1],base);!x.amount||asAt2&&x.date&&x.date>asAt2||out.push(x)}})}),out}var CRC=(function(){var t=[],c,n,k;for(n=0;n<256;n++){for(c=n,k=0;k<8;k++)c=c&1?3988292384^c>>>1:c>>>1;t[n]=c>>>0}return t})();function crc32(b){for(var c=4294967295,i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^c>>>8;return(c^4294967295)>>>0}function utf8(s){return new TextEncoder().encode(s)}function zip(files){
var parts=[],central=[],off=0;function u16(v){return[v&255,v>>>8&255]}function u32(v){return[v&255,v>>>8&255,v>>>16&255,v>>>24&255]}files.forEach(function(f){var name=utf8(f.name),data=utf8(f.data),crc=crc32(data),head=[].concat([80,75,3,4],u16(20),u16(2048),u16(0),u16(0),u16(33),u32(crc),u32(data.length),
u32(data.length),u16(name.length),u16(0));parts.push(new Uint8Array(head),name,data),central.push(new Uint8Array([].concat([80,75,1,2],u16(20),u16(20),u16(2048),u16(0),u16(0),u16(33),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(off))),name),off+=
head.length+name.length+data.length});var csize=0;central.forEach(function(p){csize+=p.length});var end=new Uint8Array([].concat([80,75,5,6],u16(0),u16(0),u16(files.length),u16(files.length),u32(csize),u32(off),u16(0))),all=parts.concat(central,[end]),total=0;all.forEach(function(p){total+=p.length});
var out=new Uint8Array(total),pos=0;return all.forEach(function(p){out.set(p,pos),pos+=p.length}),out}function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function colName(i){var s="";for(i++;i>0;){var m=(i-1)%26;s=String.fromCharCode(
65+m)+s,i=Math.floor((i-1)/26)}return s}function xlsx(sheets,cur){var sym=esc(symbol(cur||"AUD").trim()).replace(/"/g,""),moneyFmt="#,##0.00;(#,##0.00)",STY={none:0,bold:1,money:2,moneyBold:3,title:4,pct:5,muted:6},styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="htt\
p://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="'+moneyFmt+'"/></numFmts><fonts count="4"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font><f\
ont><sz val="9"/><color rgb="FF6B6C72"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count\
="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNu\
mberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId\
="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',files=[],wbSheets="",wbRels="",ct="",used={};sheets.forEach(function(sh,si){for(var n=si+1,rowsXml="",nm=String(sh.name||"Sheet"+n).replace(
/[\\\/\?\*\[\]:]/g," ").slice(0,31)||"Sheet"+n;used[nm.toLowerCase()];)nm=nm.slice(0,28)+" "+n;used[nm.toLowerCase()]=1,(sh.rows||[]).forEach(function(row,ri){var cells="";(row||[]).forEach(function(c,ci){if(!(c==null||c==="")){var o=typeof c=="object"?c:{v:c},ref=colName(ci)+(ri+1),s=STY[o.s||(typeof o.
v=="number"?"money":"none")]||0;o.f?cells+='<c r="'+ref+'" s="'+s+'"><f>'+esc(o.f)+"</f>"+(typeof o.v=="number"?"<v>"+o.v+"</v>":"")+"</c>":typeof o.v=="number"&&isFinite(o.v)?cells+='<c r="'+ref+'" s="'+s+'"><v>'+o.v+"</v></c>":cells+='<c r="'+ref+'" s="'+s+'" t="inlineStr"><is><t xml:space="preser\
ve">'+esc(new Array((o.indent||0)+1).join("   ")+(o.v==null?"":o.v))+"</t></is></c>"}}),rowsXml+='<row r="'+(ri+1)+'">'+cells+"</row>"});var colsXml=sh.widths?"<cols>"+sh.widths.map(function(w,i){return'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>'}).join("")+"</cols>":"";files.
push({name:"xl/worksheets/sheet"+n+".xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+colsXml+"<sheetData>"+rowsXml+"</sheetData></worksheet>"}),wbSheets+='<sheet name="'+esc(nm)+'" sheetId="'+n+'" r:id="\
rId'+n+'"/>',wbRels+='<Relationship Id="rId'+n+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+n+'.xml"/>',ct+='<Override PartName="/xl/worksheets/sheet'+n+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetm\
l.worksheet+xml"/>'});var k=sheets.length+1;return wbRels+='<Relationship Id="rId'+k+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',files.unshift({name:"[Content_Types].xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Typ\
es xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxml\
formats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+ct+"</Types>"},{name:"_rels/.rels",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http\
://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},{name:"xl/workbook.xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"\
?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+wbSheets+"</sheets></workbook>"},{name:"xl/_rels/workbook.xml.rels",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Rela\
tionships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+wbRels+"</Relationships>"},{name:"xl/styles.xml",data:styles}),zip(files)}function download(bytes,name,mime){var blob=new Blob([bytes],{type:mime||"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),a=document.createElement("a");a.href=URL.createObjectURL(blob),a.download=name,document.body.appendChild(a),a.click(),setTimeout(function(){URL.revokeObjectURL(
a.href),a.remove()},1500)}function reportParams(v){var d=v.display||DISPLAY_DEFAULT,p={from_date:v.start||null,to_date:v.end||null,as_at:v.asAt||null,accounting_basis:v.basis||null,xero_tenant_id:v.org||null,cents:d.cents?"shown":"hidden",divide_by_1000:d.k?"yes":"no",zero_rows:d.zeros?"shown":"hidd\
en",negatives:d.neg,negatives_in_red:d.red?"yes":"no",header:d.hdr?"shown":"hidden",footer:d.ftr?"shown":"hidden"};return Object.keys(p).forEach(function(k){p[k]==null&&delete p[k]}),p}function h(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,
"&quot;")}function negCls(v,d){return d&&d.red&&isNeg(v)?" neg":""}function grid(el,spec,ctx){var st={key:null,dir:1,q:""};function draw(){var rows=spec.rows.filter(function(r){if(!st.q)return!0;var q=st.q.toLowerCase();return spec.columns.some(function(c){return String(r[c.key]==null?"":r[c.key]).toLowerCase().indexOf(q)>=0})});st.key&&(rows=rows.slice().sort(function(a,b){
var x=a[st.key],y=b[st.key];return x==null?1:y==null?-1:(typeof x=="number"&&typeof y=="number"?x-y:String(x).localeCompare(String(y)))*st.dir}));function cell(c,r,tag){var v=r[c.key],txt=c.fmt?c.fmt(v,r):c.money?money(v,ctx.currency,ctx.display):v==null?"":v;return"<"+tag+' class="'+(c.num||c.money?
"num":"")+(c.money?negCls(v,ctx.display):"")+'">'+(c.html?txt:h(txt))+"</"+tag+">"}var html=(spec.filter&&spec.rows.length>8?'<input class="xk-filter" type="search" placeholder="Filter\u2026" aria-label="Filter rows" value="'+h(st.q)+'">':"")+'<div class="xk-scroll"><table class="xk-grid"><thead><tr\
>'+spec.columns.map(function(c){return'<th scope="col" data-k="'+h(c.key)+'" class="'+(c.num||c.money?"num":"")+'" aria-sort="'+(st.key===c.key?st.dir>0?"ascending":"descending":"none")+'">'+h(c.title)+(st.key===c.key?st.dir>0?" \u25B2":" \u25BC":"")+"</th>"}).join("")+"</tr></thead><tbody>"+(rows.length?
rows.map(function(r){return"<tr>"+spec.columns.map(function(c){return cell(c,r,"td")}).join("")+"</tr>"}).join(""):'<tr><td colspan="'+spec.columns.length+'" class="muted">'+h(spec.empty||"Data appears once it's available.")+"</td></tr>")+"</tbody>"+((spec.foot||(spec.total?[spec.total]:[])).length?
"<tfoot>"+(spec.foot||[spec.total]).map(function(f2){return'<tr class="k-total">'+spec.columns.map(function(c){return cell(c,f2,"td")}).join("")+"</tr>"}).join("")+"</tfoot>":"")+"</table></div>";el.innerHTML=html,el.querySelectorAll("th[data-k]").forEach(function(thEl){thEl.addEventListener("click",
function(){var k=thEl.getAttribute("data-k");st.dir=st.key===k?-st.dir:1,st.key=k,draw()})});var f=el.querySelector(".xk-filter");f&&f.addEventListener("input",function(){st.q=f.value;var pos=f.selectionStart;draw();var g=el.querySelector(".xk-filter");g.focus(),g.setSelectionRange(pos,pos)})}draw()}
function scale(vals){var mn=Math.min(0,Math.min.apply(null,vals)),mx=Math.max(0,Math.max.apply(null,vals));return mn===mx&&(mx=mn+1),{mn,mx}}function legend(series){return'<div class="xk-legend">'+series.map(function(s,i){return'<span><i style="background:'+(s.color||"var(--c"+(i+1)+")")+'"></i>'+h(
s.name)+"</span>"}).join("")+"</div>"}function bars(el,o,ctx){var W=640,H=220,P=28,all=[],fmt=o.fmt||function(v){return money(v,ctx.currency,ctx.display)};if(o.stacked?o.labels.forEach(function(_,i){var pos=0,neg=0;o.series.forEach(function(s){var v=s.values[i]||0;v>=0?pos+=v:neg+=v}),all.push(pos,neg)}):
o.series.forEach(function(s){all=all.concat(s.values.filter(function(v){return v!=null}))}),!all.length){el.innerHTML=`<p class="muted">Data appears once it's available.</p>`;return}var sc=scale(all),n=o.labels.length,gw=(W-P*2)/Math.max(n,1),bw=Math.max(2,gw*.7/(o.stacked?1:o.series.length)),stackP=[],
stackN=[];function y(v){return P+(H-P*2)*(1-(v-sc.mn)/(sc.mx-sc.mn))}var svg='<svg viewBox="0 0 '+W+" "+H+'" role="img" aria-label="'+h(o.title||"Bar chart")+'"><line x1="'+P+'" x2="'+(W-P)+'" y1="'+y(0)+'" y2="'+y(0)+'" class="axis"/>';if(o.labels.forEach(function(lb,i){o.series.forEach(function(s,j){
var v=s.values[i];if(v!=null){var base0=0;if(o.stacked){var k=v>=0?stackP:stackN;base0=k[i]||0,k[i]=base0+v}var x=P+gw*i+gw*.15+(o.stacked?0:bw*j),y0=y(base0),y1=y(base0+v),fill=s.colors&&s.colors[i]||s.color||"var(--c"+(j+1)+")";svg+='<rect x="'+x.toFixed(1)+'" y="'+Math.min(y0,y1).toFixed(1)+'" wi\
dth="'+bw.toFixed(1)+'" height="'+Math.max(1,Math.abs(y1-y0)).toFixed(1)+'" fill="'+fill+'"'+(o.fadeFrom!=null&&i>o.fadeFrom?' fill-opacity="0.45" class="proj"':"")+"><title>"+h(s.name+" \xB7 "+lb+": "+fmt(v)+(s.tips&&s.tips[i]?`
`+s.tips[i]:""))+"</title></rect>"}});var nearMark=o.mark&&i!==o.mark.at&&Math.abs(i-o.mark.at)<(o.every||1)/2;!nearMark&&(n<=16||o.every&&i%o.every===0||o.mark&&i===o.mark.at)&&(svg+='<text x="'+(P+gw*i+gw/2).toFixed(1)+'" y="'+(H-8)+'" class="tick" text-anchor="middle">'+h(lb)+"</text>")}),o.mark){
var mx=(P+gw*o.mark.at+gw/2).toFixed(1);svg+='<line x1="'+mx+'" x2="'+mx+'" y1="'+(P-6)+'" y2="'+(H-P+4)+'" class="xk-mark" stroke="var(--ink)" stroke-dasharray="4 3" stroke-width="1"/><text x="'+mx+'" y="'+(P-10)+'" class="tick" text-anchor="middle" font-weight="600">'+h(o.mark.label||"")+"</text>"}
el.innerHTML=svg+"</svg>"+legend(o.series)}function kpis(items,ctx){return'<div class="xk-kpis">'+items.map(function(k){var v=k.text!=null?h(k.text):k.money===!1?h(k.value==null?"N/A":k.value):k.value==null?"N/A \u2014 not in source":money(k.value,ctx.currency,ctx.display),chip=k.delta==null||!isFinite(k.delta)?"":'<span class="chip '+(k.delta>=
0?"up":"down")+'">'+(k.delta>=0?"\u25B2 ":"\u25BC ")+pct(Math.abs(k.delta),0)+"</span>";return'<div class="xk-kpi"><div class="lbl">'+h(k.label)+'</div><div class="val'+(k.red?" neg":negCls(k.value,ctx.display))+'">'+v+"</div>"+chip+(k.sub?'<div class="sub">'+h(k.sub)+"</div>":"")+"</div>"}).join("")+
"</div>"}var FRIENDLY={needs_connection:"Connect Xero (Settings \u2192 Connections) to see this data.",connection_unavailable:"Xero is temporarily unavailable \u2014 press Refresh to try again.",tool_not_found:"This Xero report is not available on the connected connector.",tool_error:"Xero returned \
an error for this section.",invalid_inputs:"One of the report controls has an invalid value."},MECHANISM="Xero API connector (xero-api) on the Xero Accounting API (AGT-001)";function app(cfg){var MH=window.MyHubReport,live=!!(MH&&MH.mode!=="snapshot"),I=cfg.inputs||{},S={inputs:Object.assign({},cfg.
defaults),data:{},errors:{},fetchedAt:null,first:!0,busy:0,pages:{},trunc:{}},$=function(id){return document.getElementById(id)};function disp(){return readDisplay(I.display?S.inputs[I.display]:"")}function setDisp(patch){if(I.display){var d=disp(),k;for(k in patch)d[k]=patch[k];S.inputs[I.display]=
writeDisplay(d)}}function co(){return companyOf(S.data[cfg.org],S.data[cfg.conns],I.org?S.inputs[I.org]:"",(reportOf(S.data[cfg.primary])||{}).ReportTitles)}function fy(){var e=+disp().fy;return e>=1&&e<=12?{month:e%12+1,source:"set in this report \u2014 year ends "+MONTHS[e-1],set:!0}:fiscalStart(co().
org,cfg.fyMonth)}function absorb(id,v){var e=errorOf(v);S.pages[id]=null,S.trunc[id]=!1,e?(delete S.data[id],S.errors[id]={code:"tool_error",message:e}):(S.data[id]=v,delete S.errors[id])}function srcOf(id){return(cfg.sources||{})[id]||null}function quiet(id){var sc=srcOf(id);return!!(sc&&sc.quiet&&
sc.quiet(Object.assign({},S.inputs)))}function err(id){var e=S.errors[id],sc=srcOf(id);return e?e.code==="needs_connection"&&sc?sc.name+" is not connected \u2014 add the "+sc.name+" extension and connect it (Settings \u2192 Connections) to include this.":(FRIENDLY[e.code]||e.message||"Unavailable")+
(e.code==="tool_error"&&e.message?" ("+e.message+")":""):null}function announce(){MH&&live&&MH.setInputs(Object.assign({},S.inputs))}function status(t){var el=$("xk-status");el&&(el.textContent=t||"")}var RATE=/\b429\b|rate.?limit|too many requests/i;function limited(){return Object.keys(S.errors).filter(
function(id){var e=S.errors[id];return e&&RATE.test(String(e.message||""))})}function fetchOne(id,inputs){S.req=S.req||{};var tok=S.req[id]=(S.req[id]||0)+1,latest=function(){return S.req[id]===tok};return MH.getData(id,inputs).then(function(v){latest()&&absorb(id,v)},function(e){latest()&&(S.errors[id]=
{code:e&&e.code||"tool_error",message:e&&e.message||String(e)})})}function retryLimited(round){var ids=limited();if(!MH||!live||!ids.length||round>3)return Promise.resolve(!1);S.busy++,status("Xero is busy \u2014 loading "+ids.length+" more section"+(ids.length>1?"s":"")+"\u2026");var inputs=Object.
assign({},S.inputs),wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};return ids.reduce(function(p,id){return p.then(function(){return wait(round*(cfg.retryMs==null?700:cfg.retryMs))}).then(function(){return fetchOne(id,inputs)})},Promise.resolve()).then(function(){return S.busy--,
status(""),S.fetchedAt=new Date().toISOString(),render(),retryLimited(round+1)})}function pageAll(){var P=cfg.paged||{},ids=Object.keys(P).filter(function(id){return S.data[id]&&!S.pages[id]});return!MH||!live||!ids.length?Promise.resolve(!1):(S.busy++,ids.reduce(function(p,id){return p.then(function(){
return more(id)})},Promise.resolve()).then(function(){return S.busy--,status(""),render(),!0}))}function more(id){var P=cfg.paged[id],size=P.size||100,max=P.max||20,got=S.pages[id]=[S.data[id]],first=S.data[id],tries=0,wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};function step(){
if(S.data[id]!==first)return Promise.resolve();var rows2=(got[got.length-1]||{})[P.key]||[];if(rows2.length<size)return Promise.resolve();if(got.length>=max)return S.trunc[id]=!0,Promise.resolve();var inp=Object.assign({},S.inputs);return inp[P.input]=got.length+1,status("Loading "+((cfg.tools||{})[id]||
id)+" \u2014 page "+(got.length+1)+"\u2026"),MH.getData(id,inp).then(function(v){if(errorOf(v))throw new Error(errorOf(v));return S.data[id]===first&&(got.push(v),tries=0),step()},function(e){var msg=e&&e.message||String(e);if(RATE.test(msg)&&tries++<3)return wait(tries*(cfg.retryMs==null?700:cfg.retryMs)).
then(step);S.data[id]===first&&(S.trunc[id]=!0,S.pageError=S.pageError||{},S.pageError[id]=msg)})}return step()}function fanAll(){var F=cfg.fan||{},ids=Object.keys(F);if(!MH||!live||!ids.length)return Promise.resolve(!1);S.fan=S.fan||{};var c=ctx(),jobs=[];if(ids.forEach(function(id){var list=F[id](
Object.assign({},S.inputs),c)||[],sig=JSON.stringify([S.inputs[I.org]||"",list]);if(!(S.fan[id]&&S.fan[id].sig===sig)){var st=S.fan[id]={sig,items:list.map(function(x){return{key:x.key,value:null,error:null,done:!1}})};list.forEach(function(x,i){jobs.push({id,st,i,inputs:Object.assign({},S.inputs,x.
inputs)})})}}),!jobs.length)return Promise.resolve(!1);var conc=cfg.fanConc||2,next=0,wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};S.busy++,status("Loading "+jobs.length+" more figures from Xero\u2026");function run(j,tries){return MH.getData(j.id,j.inputs).then(function(v){var e=errorOf(
v);j.st.items[j.i].value=e?null:v,j.st.items[j.i].error=e,j.st.items[j.i].done=!0},function(e){var msg=e&&e.message||String(e);if(RATE.test(msg)&&tries<3)return wait((tries+1)*(cfg.retryMs==null?700:cfg.retryMs)).then(function(){return run(j,tries+1)});j.st.items[j.i].error=msg,j.st.items[j.i].done=
!0})}function worker(){if(next>=jobs.length)return Promise.resolve();var j=jobs[next++];return run(j,0).then(worker)}for(var ws=[],k=0;k<conc;k++)ws.push(worker());return Promise.all(ws).then(function(){return S.busy--,status(""),render(),!0})}function fan(id){var st=(S.fan||{})[id];return!st||!live?
null:st.items.every(function(x){return x.done})?st.items:null}function rows(id){var P=(cfg.paged||{})[id]||{},list=S.pages[id]||(S.data[id]?[S.data[id]]:[]),out=[];return list.forEach(function(v){(v&&v[P.key]||[]).forEach(function(r){out.push(r)})}),out}function truncated(id){var P=(cfg.paged||{})[id];
return!P||!S.data[id]?!1:S.trunc[id]?!0:!live&&((S.data[id]||{})[P.key]||[]).length>=(P.size||100)}function requery(changed){if(!MH||!live)return render(),Promise.resolve();var ids=Object.keys(cfg.uses||{}).filter(function(id){return!changed||(cfg.uses[id]||[]).some(function(n){return changed.indexOf(
n)>=0})});if(!ids.length)return render(),Promise.resolve();S.busy++,status("Loading\u2026");var inputs=Object.assign({},S.inputs);return Promise.all(ids.map(function(id){return fetchOne(id,inputs)})).then(function(){S.fetchedAt=new Date().toISOString(),S.busy--,status("");var roll=rollPresets();if(roll)
return change(roll);var hl=heal();return hl||(render(),retryLimited(1).then(pageAll).then(fanAll))})}function change(patch,dispPatch){var changed=[],k;S.healed=!1;for(k in patch)k&&S.inputs[k]!==patch[k]&&(S.inputs[k]=patch[k],changed.push(k));if(dispPatch&&setDisp(dispPatch),cfg.derive){var dv=cfg.
derive(Object.assign({},S.inputs),fy().month,disp())||{};for(k in dv)S.inputs[k]!==dv[k]&&(S.inputs[k]=dv[k],changed.push(k))}var d=disp();if(cfg.compare&&d.c!=="none"&&d.c!=="periods"){if(I.cmpStart&&I.start){var c=compare(S.inputs[I.start],S.inputs[I.end],d.c,fy().month);(S.inputs[I.cmpStart]!==c.
start||S.inputs[I.cmpEnd]!==c.end)&&(S.inputs[I.cmpStart]=c.start,S.inputs[I.cmpEnd]=c.end,changed.push(I.cmpStart,I.cmpEnd))}if(I.cmpAsAt&&I.asAt){var ca=compareAsAt(S.inputs[I.asAt],d.c);S.inputs[I.cmpAsAt]!==ca&&(S.inputs[I.cmpAsAt]=ca,changed.push(I.cmpAsAt))}}return announce(),changed.length?requery(
changed):(render(),fanAll())}function compareAsAt(asAtIso,mode){var x=parse(asAtIso);return iso(mode==="prev_year"?D(x.getUTCFullYear()-1,x.getUTCMonth()+1,Math.min(x.getUTCDate(),eom(x.getUTCFullYear()-1,x.getUTCMonth()+1).getUTCDate())):eom(x.getUTCFullYear(),x.getUTCMonth()))}function rollPresets(){
if(!live)return null;var d=disp(),p={},f=fy().month;if(I.start&&d.p&&d.p!=="custom"){var r=preset(d.p,f);r&&(r.start!==S.inputs[I.start]||r.end!==S.inputs[I.end])&&(p[I.start]=r.start,p[I.end]=r.end)}if(I.asAt&&d.a&&d.a!=="custom"){var a=asAt(d.a,f);a&&a!==S.inputs[I.asAt]&&(p[I.asAt]=a)}if(cfg.roll){
var cr=cfg.roll(Object.assign({},S.inputs),f,d)||{},k2;for(k2 in cr)cr[k2]!==S.inputs[k2]&&(p[k2]=cr[k2])}if(cfg.derive){var dv=cfg.derive(Object.assign({},S.inputs,p),f,d)||{},k3;for(k3 in dv)dv[k3]!==S.inputs[k3]&&(p[k3]=dv[k3])}return Object.keys(p).length?p:null}function adoptHeader(){var r=reportOf(
S.data[cfg.primary]);if(!(live||!r)){var ds=titleDates((r.ReportTitles||[]).slice(2).join(" "));I.start&&ds.length>=2&&(S.inputs[I.start]=ds[0],I.end&&cfg.headerEnd!==!1&&(S.inputs[I.end]=ds[1])),I.asAt&&ds.length&&(S.inputs[I.asAt]=ds[ds.length-1])}}function stale(){var want=I.start?[S.inputs[I.start],
S.inputs[I.end]]:I.asAt?[S.inputs[I.asAt]]:null;return want?(cfg.dated||[cfg.primary]).filter(function(id){var r=reportOf(S.data[id]);if(!r)return!1;var ds=titleDates((r.ReportTitles||[]).slice(2).join(" "));return ds.length?want.length===2?ds.length>=2?!(ds[0]===want[0]&&ds[ds.length-1]===want[1]):
ds[0]!==want[1]:ds[ds.length-1]!==want[0]:!1}).map(function(id){var r=reportOf(S.data[id]);return{id,title:String((r.ReportTitles||[]).slice(2).join(" "))}}):[]}function dateKeys(){return Object.keys(S.inputs).filter(function(k){return k!==I.org&&k!==I.persona&&k!==I.display&&k!==I.basis})}function heal(){
return!live||S.healed||!stale().length?null:(S.healed=!0,requery(dateKeys()))}function optv(id){var o=(cfg.options||[]).filter(function(x){return x.id===id})[0],m=new RegExp("(?:^|;)"+id+"=([^;]*)").exec(disp().o||"");return m?m[1]:o?o.def:null}function setOpt(id,v){var kv={};return String(disp().o||
"").split(";").forEach(function(p){var i=p.indexOf("=");i>0&&(kv[p.slice(0,i)]=p.slice(i+1))}),kv[id]=v,Object.keys(kv).map(function(k){return k+"="+kv[k]}).join(";")}function opt(list,cur){return list.map(function(o){return'<option value="'+h(o[0])+'"'+(String(o[0])===String(cur)?" selected":"")+">"+
h(o[1])+"</option>"}).join("")}function PV(p){return p==="Executive"?"Client":p==="Practitioner"?"Bookkeeper":p}function controls(){var el=$("xk-controls");if(el){var d=disp(),c0=co(),dis=live?"":" disabled",x="";I.org&&c0.orgs.length>1?x+='<label class="ctl">Organisation<select id="xk-client"'+dis+
' title="The Xero organisations this connection can access \u2014 one organisation per report.">'+opt(c0.orgs.map(function(f){return[f.id,f.name||f.id]}),S.inputs[I.org]||c0.active||"")+"</select></label>":x+='<label class="ctl">Organisation<select id="xk-client" title="The Xero organisation this co\
nnection uses."><option>'+h(c0.name||"Connected Xero organisation")+"</option></select></label>",I.start&&(x+='<label class="ctl">Report period<select id="xk-preset"'+dis+">"+opt(cfg.presets||PRESETS,d.p)+'</select></label><label class="ctl">From<input type="date" id="xk-from" value="'+h(S.inputs[I.
start])+'"'+dis+'></label><label class="ctl">To<input type="date" id="xk-to" value="'+h(S.inputs[I.end])+'"'+dis+"></label>"),I.asAt&&(x+='<label class="ctl">As at<select id="xk-asat-preset"'+dis+">"+opt(cfg.asats||ASAT,d.a)+'</select></label><label class="ctl">Date<input type="date" id="xk-asat" va\
lue="'+h(S.inputs[I.asAt])+'"'+dis+"></label>"),I.basis&&(x+='<fieldset class="ctl seg"'+dis+"><legend>Accounting method</legend>"+["Cash","Accrual"].map(function(b){return'<label><input type="radio" name="xk-basis" value="'+b+'"'+(S.inputs[I.basis]===b?" checked":"")+dis+">"+b+"</label>"}).join("")+
"</fieldset>"),I.columnsBy&&cfg.columnsBy&&(x+='<label class="ctl">Display columns by<select id="xk-cols"'+dis+">"+opt(cfg.columnsBy,S.inputs[I.columnsBy])+"</select></label>");var xfy=fiscalStart(c0.org,cfg.fyMonth),xend=(xfy.month+10)%12+1;x+='<label class="ctl">Year end<select id="xk-fy"'+dis+` t\
itle="The month the financial year ends \u2014 from the organisation's Xero settings unless you change it">`+opt([["","Xero ("+MONTHS[xend-1]+")"]].concat(MONTHS.map(function(m,i){return[String(i+1),m]})),d.fy||"")+"</select></label>",cfg.compare&&(x+='<label class="ctl">Compare to<select id="xk-cmp\
"'+dis+">"+opt(cfg.compareModes||(I.asAt?[["none","None"],["prev_period","Previous month end"],["prev_year","Previous year"]]:[["none","None"],["prev_period","Previous period"],["prev_year","Previous year"],["ytd","Year-to-date"]]),d.c)+"</select></label>"),(cfg.enums||[]).forEach(function(e,i){var rq=Object.
keys(cfg.uses||{}).some(function(id){return(cfg.uses[id]||[]).indexOf(e.input)>=0});x+='<label class="ctl">'+h(e.label)+'<select id="xk-enum-'+i+'"'+(rq?dis:"")+">"+opt(e.options,S.inputs[e.input])+"</select></label>"}),cfg.views&&(x+='<label class="ctl">Report<select id="xk-view">'+opt(cfg.views,d.
v||cfg.views[0][0])+"</select></label>"),(cfg.options||[]).forEach(function(o){o.when&&!o.when(d)||(x+='<label class="ctl">'+h(o.label)+'<select id="xk-opt-'+h(o.id)+'"'+(o.title?' title="'+h(o.title)+'"':"")+">"+opt(o.options,optv(o.id))+"</select></label>")}),(I.persona||cfg.personaDisplay)&&(x+='\
<label class="ctl">Detail level<select id="xk-persona">'+opt([["Client","Summary (client, executive)"],["Bookkeeper","Detail (bookkeeper, practitioner)"]],PV(I.persona?S.inputs[I.persona]:d.pv||"Bookkeeper"))+"</select></label>"),x+='<details class="ctl customise"><summary>Customise</summary><div cl\
ass="cz"><label><input type="checkbox" id="xk-cents"'+(d.cents?" checked":"")+'> Show cents</label><label><input type="checkbox" id="xk-k"'+(d.k?" checked":"")+'> Divide by 1000</label><label><input type="checkbox" id="xk-zeros"'+(d.zeros?"":" checked")+'> Except zero amounts</label><label>Negative \
numbers<select id="xk-neg">'+opt([["minus","-100"],["paren","(100)"],["trail","100-"]],d.neg)+'</select></label><label><input type="checkbox" id="xk-red"'+(d.red?" checked":"")+'> Show in red</label><label><input type="checkbox" id="xk-hdr"'+(d.hdr?" checked":"")+'> Header</label><label><input type=\
"checkbox" id="xk-ftr"'+(d.ftr?" checked":"")+'> Footer</label><label>View<select id="xk-dens">'+opt([["compact","Compact"],["100","100%"]],d.dens)+'</select></label><label>Branding<select id="xk-branding" title="Xero branding (default) or the mySMB Reporting template \u2014 display only, the data does n\
ot change">'+opt([["xero","Xero"],["mysmb","mySMB"]],d.style==="mysmb"?"mysmb":"xero")+'</select></label><label>Brand colour<input type="color" id="xk-brand" value="'+h(HEX.test(d.b)?d.b:"#13b5ea")+'"></label><label>&nbsp;<button type="button" id="xk-brand-reset"'+(HEX.test(d.b)?"":" disabled")+">Us\
e Xero branding</button></label></div></details>",x+='<div class="ctl btns"><button type="button" id="xk-pdf">Download PDF</button><button type="button" id="xk-xlsx">Download Excel</button></div>',el.innerHTML=x,wire()}}function on(id,ev,fn){var e=$(id);e&&e.addEventListener(ev,fn)}function wire(){on(
"xk-client","change",function(){if(I.org){var p={};p[I.org]=this.value,change(p)}}),on("xk-preset","change",function(){var k=this.value,r=preset(k,fy().month),p={};r&&(p[I.start]=r.start,p[I.end]=r.end),change(p,{p:k})}),on("xk-from","change",function(){var p={};p[I.start]=this.value,change(p,{p:"cu\
stom"})}),on("xk-to","change",function(){var p={};p[I.end]=this.value,change(p,{p:"custom"})}),on("xk-asat-preset","change",function(){var k=this.value,a=asAt(k,fy().month),p={};a&&(p[I.asAt]=a),change(p,{a:k})}),on("xk-asat","change",function(){var p={};p[I.asAt]=this.value,change(p,{a:"custom"})}),
document.querySelectorAll('input[name="xk-basis"]').forEach(function(r){r.addEventListener("change",function(){var p={};p[I.basis]=this.value,change(p)})}),on("xk-cols","change",function(){var p={};p[I.columnsBy]=this.value,change(p)}),on("xk-cmp","change",function(){change({},{c:this.value})}),on("\
xk-fy","change",function(){setDisp({fy:this.value}),change(rollPresets()||{},{})}),(cfg.enums||[]).forEach(function(e,i){on("xk-enum-"+i,"change",function(){var p={};p[e.input]=this.value,change(p)})}),on("xk-view","change",function(){change({},{v:this.value})}),(cfg.options||[]).forEach(function(o){
on("xk-opt-"+o.id,"change",function(){change({},{o:setOpt(o.id,this.value)})})}),on("xk-persona","change",function(){if(!I.persona)return change({},{pv:this.value});var p={};p[I.persona]=this.value,change(p)}),[["xk-cents","cents"],["xk-k","k"],["xk-red","red"],["xk-hdr","hdr"],["xk-ftr","ftr"]].forEach(
function(c){on(c[0],"change",function(){var p={};p[c[1]]=this.checked?1:0,change({},p)})}),on("xk-zeros","change",function(){change({},{zeros:this.checked?0:1})}),on("xk-neg","change",function(){change({},{neg:this.value})}),on("xk-dens","change",function(){change({},{dens:this.value})}),on("xk-bran\
ding","change",function(){change({},{style:this.value})}),on("xk-brand","change",function(){HEX.test(this.value)&&change({},{b:this.value.toLowerCase()})}),on("xk-brand-reset","click",function(){change({},{b:""})}),on("xk-pdf","click",function(){window.print()}),on("xk-xlsx","click",function(){exportXlsx()})}
function ctx(){var d=disp(),c0=co(),f=fy();return{data:S.data,errors:S.errors,err,inputs:S.inputs,I,display:d,view:d.v||(cfg.views?cfg.views[0][0]:""),compareMode:cfg.compare?d.c:"none",persona:I.persona?S.inputs[I.persona]:cfg.personaDisplay&&d.pv||"Bookkeeper",company:c0.name,organisation:c0,fy:f,
currency:homeCurrency(c0.org),live,fetchedAt:S.fetchedAt,source:srcOf,body:$("xk-body"),change,disp,today:iso(today()),opt:optv,setOpt:function(id,v){return change({},{o:setOpt(id,v)})},rows,truncated,fan,pageError:function(id){return(S.pageError||{})[id]||null}}}var last={checks:[],na:[],notes:[]};
function render(){var c=ctx(),d=c.display,root=document.documentElement;root.classList.toggle("style-mysmb",d.style==="mysmb"),root.classList.toggle("dens-compact",d.dens==="compact"),root.classList.toggle("brand-custom",applyBrand(root,d.style==="mysmb"?"":d.b)),document.body.classList.toggle("pers\
ona-summary",c.persona==="Client"||c.persona==="Executive"),document.body.classList.toggle("persona-detail",!(c.persona==="Client"||c.persona==="Executive")),controls();var out={};try{out=cfg.render(c)||{}}catch(e){c.body&&(c.body.innerHTML='<p class="xk-err">This report could not render: '+h(e.message)+
"</p>"),out={checks:[{name:"Report rendered",pass:!1,detail:e.message}]}}last={checks:out.checks||[],na:out.na||[],notes:out.notes||[]},window.__xkIntegrity&&!window.__xkIntegrity.ok&&last.checks.unshift({name:"Report code = the tested version",pass:!1,detail:"This copy was damaged when it was creat\
ed \u2014 create the report again from Reports \u2192 From your plugins"}),stale().forEach(function(x){last.checks.unshift({name:"Xero report dates = the selected dates",pass:!1,detail:(cfg.tools||{})[x.id]+' returned "'+x.title+'" \u2014 press Refresh'})});var nc=Object.keys(S.errors).some(function(id){
return S.errors[id]&&S.errors[id].code==="needs_connection"&&!srcOf(id)});if(nc&&c.body&&c.body.textContent.indexOf(FRIENDLY.needs_connection)<0){var dv=document.createElement("div");dv.className="xk-banner fail",dv.textContent=FRIENDLY.needs_connection,c.body.insertBefore(dv,c.body.firstChild)}Object.
keys(S.errors).forEach(function(id){if(!(id===cfg.conns&&S.data[cfg.org])&&!quiet(id)){var msg=err(id);if(!last.checks.some(function(k){return k.pass===!1&&k.detail===msg})){var sc=srcOf(id);last.checks.unshift({name:"Data loaded: "+((cfg.tools||{})[id]||id),pass:sc&&sc.optional?null:!1,detail:msg})}}});
var hd=$("xk-head");if(hd){hd.hidden=!d.hdr||!!cfg.noHead;var per=out.period||(I.start?periodLine(S.inputs[I.start],S.inputs[I.end]):I.asAt?asOfLine(S.inputs[I.asAt]):"");hd.innerHTML='<div class="ti">'+h(out.title||cfg.title)+'</div><div class="co">'+h(c.company||"N/A \u2014 not in source")+'</div>\
<div class="pe">'+h(per)+'</div><div class="xk-src">'+(d.style==="mysmb"?'<span class="xk-badge">mySMB</span>mySMB Reporting \xB7 data from Xero':'<span class="xk-badge">Xero</span>Prepared from Xero')+"</div>"}var ft=$("xk-foot");if(ft){ft.hidden=!d.ftr;var stamp=footerStamp(basisOf(),S.fetchedAt,c.
currency);ft.textContent=d.style==="mysmb"?[c.company||"Xero organisation",out.title||cfg.title,stamp].join(" | "):stamp}banner(c),sources(c)}function banner(c){var el=$("xk-banner");if(el){var ch=last.checks,isInfo=function(k){return!!k.info},fails=ch.filter(function(k){return k.pass===!1}),done=ch.
filter(function(k){return k.pass===!0}),nInfo=ch.filter(isInfo).length,nNA=ch.filter(function(k){return k.pass==null&&!isInfo(k)}).length,real=ch.length-nInfo,none=!fails.length&&!done.length&&ch.length>0,extra=(nNA?" \xB7 "+nNA+" N/A":"")+(nInfo?" \xB7 "+nInfo+" for information":"");el.className="x\
k-banner "+(fails.length?"fail":none?"na":"pass"),el.innerHTML="<strong>"+(fails.length?"\u26A0 Validation: "+fails.length+" check"+(fails.length>1?"s":"")+" failed"+(done.length?" \xB7 "+done.length+" passed":"")+extra:none?real?"\u2013 Validation: no check could run ("+nNA+" N/A"+(nInfo?" \xB7 "+nInfo+
" for information":"")+")":"\u2139 Validation: "+nInfo+" line"+(nInfo>1?"s":"")+" for information":"\u2713 Validation: "+done.length+"/"+done.length+" check"+(done.length>1?"s":"")+" passed"+extra)+"</strong> \xB7 Data as of "+h(S.fetchedAt?new Date(S.fetchedAt).toLocaleString("en-AU"):"\u2014")+(live?
"":" \xB7 Snapshot: figures frozen at capture time")+" \xB7 Financial year starts "+h(MONTHS[c.fy.month-1])+" ("+h(c.fy.source)+")<ul>"+ch.map(function(k){return'<li class="'+(k.pass===!1?"bad":k.pass===!0?"ok":isInfo(k)?"na info":"na")+'">'+(k.pass===!1?"\u2717 ":k.pass===!0?"\u2713 ":isInfo(k)?"\u2139 ":
"\u2013 ")+h(k.name)+(k.detail?" \u2014 "+h(k.detail):"")+"</li>"}).join("")+"</ul>"}}function basisOf(){return I.basis?S.inputs[I.basis]:cfg.basisLabel||(cfg.noBasis?null:"Accrual")}function sources(c){var el=$("xk-sources");if(el){var t=cfg.tools||{},items=Object.keys(t).map(function(id){var sc=srcOf(
id);return h(t[id])+(S.errors[id]&&!quiet(id)?' \u2014 <span class="'+(sc&&sc.optional?"muted":"xk-err")+'">'+h(err(id))+"</span>":"")}),na=last.na.slice();c.company||na.unshift("Organisation name (Xero returned no organisation details)"),el.innerHTML="<h2>Sources &amp; limitations</h2><ul><li>Mecha\
nism: "+h(cfg.mechanism||MECHANISM)+"</li><li>Tool calls: "+items.join(" \xB7 ")+"</li><li>Basis: "+h(basisOf()||"n/a")+" \xB7 Currency: "+h(c.currency)+" (the organisation's base currency \u2014 Xero's reports have no other presentation currency) \xB7 Organisation: "+h(c.company||"N/A \u2014 not in sour\
ce")+" (one Xero organisation per report)</li>"+(/^assumed/.test(c.fy.source)?"<li>Financial year: "+h(c.fy.source)+" (starts "+h(MONTHS[c.fy.month-1])+"). Adjust the dates if this organisation uses a different year.</li>":"")+last.notes.map(function(n){return"<li>"+h(n)+"</li>"}).join("")+(na.length?
"<li>N/A \u2014 not in source: "+na.map(h).join("; ")+"</li>":"")+"<li>Decision support only \u2014 not audit, tax or legal advice.</li></ul>"}}function exportXlsx(){var c=ctx(),sheets=[];try{sheets=cfg.excel&&cfg.excel(c)||[]}catch(e){sheets=[{name:"Error",rows:[["Excel export failed: "+e.message]]}]}
var foot=[basisOf()?basisOf()+" basis":null,c.currency].filter(Boolean).join(" \xB7 ");sheets.forEach(function(sh){var r=sh.rows||[],a=r[0]&&r[0][0],b=r[1]&&r[1][0];!a||!b||a.s!=="title"||b.s!=="bold"||(r[0]=[{v:b.v,s:"title"}],r[1]=[{v:a.v,s:"bold"}],r[3]&&!r[3].length&&(r[3]=[{v:foot,s:"muted"}]))}),
sheets.push({name:"Validation",rows:[[{v:"Check",s:"bold"},{v:"Result",s:"bold"},{v:"Detail",s:"bold"}]].concat(last.checks.map(function(k){return[k.name,k.pass===!0?"Pass":k.pass===!1?"FAIL":"N/A",k.detail||""]})),widths:[60,10,60]});var pr=reportParams({start:I.start&&S.inputs[I.start],end:I.end&&
S.inputs[I.end],asAt:I.asAt&&S.inputs[I.asAt],basis:I.basis&&S.inputs[I.basis],org:I.org&&(S.inputs[I.org]||c.organisation.active||""),display:c.display});sheets.push({name:"Parameters",rows:[[{v:"Parameter",s:"bold"},{v:"Value",s:"bold"}]].concat(Object.keys(pr).map(function(k){return[k,String(pr[k])]})).
concat([["basis",basisOf()||"n/a"],["currency",c.currency],[],["Data as of",S.fetchedAt||""],["Source",cfg.mechanism||MECHANISM]]),widths:[28,60]});var name=[c.company||"Xero",cfg.title,I.start?S.inputs[I.start]+" to "+S.inputs[I.end]:I.asAt?"as at "+S.inputs[I.asAt]:""].filter(Boolean).join(" - ").
replace(/[\\\/:*?"<>|]+/g," ");download(xlsx(sheets,c.currency),name+".xlsx")}function boot(bundle){var bi=bundle.inputs,k0;if(bi&&typeof bi=="object")for(k0 in bi)Object.prototype.hasOwnProperty.call(S.inputs,k0)&&(S.inputs[k0]=bi[k0]);if(S.data={},S.errors=Object.assign({},bundle.errors||{}),S.fetchedAt=
bundle.fetchedAt||null,Object.keys(bundle.data||{}).forEach(function(id){S.errors[id]||absorb(id,bundle.data[id])}),adoptHeader(),status(""),S.first){S.first=!1;var roll=rollPresets();if(roll){change(roll);return}if(announce(),heal())return}render(),retryLimited(1).then(pageAll).then(fanAll)}return MH?
(MyHubReport.onData(function(bundle){window.__reportStarted=!0,boot(bundle)}),MH.onRefresh&&MH.onRefresh(function(){status("Refreshing\u2026")}),MH.onThemeChange&&MH.onThemeChange(function(){render()}),{state:S,change,render,exportXlsx,ctx,retryLimited}):(status("Open this report in mySMB to load Xe\
ro data."),{state:S})}window.XK={app,asAt,asOfLine,bars,grid,h,isoDate,kpis,money,near,num,openDocs,parse,periodLine,preset,sum,symbol,tbYtd};})();</script>
<script>XK.app({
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
});</script>
<script data-xk-check>(function(){var s=document.scripts,k="",f="",i,t;for(i=0;i<s.length;i++){t=s[i].text;if(s[i].type||s[i].hasAttribute("data-xk-check"))continue;if(!k&&t.indexOf("window.XK")>=0)k=t;else if(t.indexOf("XK.app(")>=0)f=t}var r=f.indexOf("render: function"),x=(k+(r<0?f:f.slice(r))).replace(/\s+/g,""),h=2166136261;for(i=0;i<x.length;i++)h=Math.imul(h^x.charCodeAt(i),16777619)>>>0;window.__xkIntegrity={ok:h.toString(16)=="b6a311e8"};if(!window.__xkIntegrity.ok){var d=document.createElement("div");d.className="xk-banner fail";d.setAttribute("role","alert");d.textContent="This copy of the report is damaged (its code differs from the tested version), so its figures can't be trusted. Create it again from Reports → From your plugins.";document.body.prepend(d)}})()</script>
</body>
</html>
```
