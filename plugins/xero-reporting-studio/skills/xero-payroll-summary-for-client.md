---
name: xero-payroll-summary-for-client
description: Build a live Xero Payroll Summary for Client on the tested report kit — the next pay run's wages, PAYG withheld, super and net pay against the last posted run, what to clear before pay day (unapproved timesheets, payslip hours that differ from timesheets, missing employee details, leave over balance) and a tie of the pay run to its payslips. Use for "payroll summary", "pay run summary", "is payroll ready", "are timesheets approved".
---
# Payroll Summary for Client (PS)

Use when the user asks for a payroll summary, a pay run summary for a client, whether payroll is ready to run, whether timesheets are approved or match the pay run, or payroll readiness. Load `xero-report-foundation` first and follow its *Build a kit report* steps. Report title: **Xero Payroll Summary for Client**. Template: `xero-reporting-studio` / `xero-payroll-summary-for-client` (for `artifact_from_template`); without that tool, copy the blocks below — do not rewrite them. The report reads the `xero-payroll-au-api` connector (`list_pay_runs`, `list_payroll_calendars`, `list_employees`, `list_leave_applications`, `list_pay_items`, `get_pay_run`, `get_payslip`, `get_employee`, `list_timesheets`, `list_connections`).

Xero location: Not a single Xero report — Payroll → Pay runs, Timesheets, Leave and Employees together, for one pay run. Library: Xero Reports Prompt Library v1.2 → Prompts → PS. Delivery: Added skill (not in the P01–P15 library; moved from the Xero Payroll (Australia) extension on 2 Dec 2026).

## Before creating the report

Find the organisation as the foundation's step 1 says (`get_connected_tenants`), and call no other Xero tool: the report reads its own data through the Xero API connector when it opens. The report reads one connector, `xero-payroll-au-api` (Xero Payroll AU API, from the Xero Official extension), which has its own sign-in; Xero Payroll (Australia) organisations only. It reviews only: it never approves timesheets or leave, or posts a pay run.

## Date defaults

No dates: the report opens on the next draft pay run (earliest payment date), else the latest posted one, and the Pay run picker chooses another (display `o` = `run=<PayRunID>`). Leave `ts_where`, `pay_run_id`, `payslip_id` and `employee_id` empty: the report sets them as it loads each pay run, payslip, timesheet page and employee.

## Members

| Member / view | How |
|---|---|
| Pay run summary | Wages, PAYG withheld, super and net pay (with the change on the last posted run on the same payroll calendar), employees paid, and This pay run against the last posted run (wages, deductions, PAYG, super, reimbursements, net pay) |
| To clear before pay day | Required: timesheets not approved, payslip hours that differ from the timesheet, a timesheet with no payslip, missing employee details, leave requested over the balance. Review: leave awaiting approval, an hourly employee with no hours, paid hours without a timesheet (expected for salaried staff). A posted pay run shows the same list as Found in this pay run |
| Timesheets and hours | Each employee on the pay run's calendar: timesheet status, timesheet hours, payslip hours, variance and result, then the hours by earnings rate (Detail level = Detail) |
| Employee readiness | Each employee's missing details (home address, date of birth, TFN, employment basis, residency, bank account, ordinary earnings rate, payroll calendar) and leave awaiting approval against the balance (Detail level = Detail) |
| A summary for the client | Detail level = Summary keeps the pay run figures and the list to clear, and hides the employee tables |
| Another pay run | Pay run picker: any of the latest 100 pay runs (its payslips and timesheets load) |

## Validation checks (shown in the banner)

- **Independent tie:** the pay run's totals (`list_pay_runs`) = Σ its payslips (`get_pay_run`) for wages, tax, super and net pay
- Every payslip, timesheet page and employee record loaded
- Every timesheet: Hours = Σ its daily lines
- All employees and leave applications loaded (every page)
- An organisation without Xero Payroll (Xero answers 404 "Payroll has not been provisioned"): one N/A line, never red

## In the chat reply

- You have not read any figures, so state no amounts or counts: say the report shows the next pay run and what to clear before pay day when it opens.
- If the person has not connected Xero Payroll AU API, say the report needs it: add the Xero Official extension and connect Xero Payroll AU API (Settings → Connections).

## Save as

`fileName`: `xero-payroll-summary-for-client.html` · `tags`: ["xero","payroll","pay-run","timesheets","payroll-readiness"]

## QA test script (golden set)

1. On the golden-set organisation, ask for this report at the library's example period; confirm the report saved and opens on the right organisation.
2. Compare the headline figures: Not in the library, so no golden-set figures. On a Xero Payroll (Australia) organisation in QA (Xero's Demo Company (AU) has payroll), the tiles equal Xero → Payroll → Pay runs for the same pay run, the timesheet hours equal Xero → Payroll → Timesheets for its pay period, and every check passes.
3. Validation banner: every check passes (the independent tie included), or shows N/A / information with a stated reason.
4. Change every control and confirm the report refetches and still validates; switch Detail level to Summary, then Detail; toggle Branding and the dark theme.
5. Download PDF and Download Excel and confirm they match the screen (the Excel file has Validation and Parameters sheets).
6. Download or Share from the report window: the snapshot keeps the period and figures and disables the refetching controls.
7. Cross-client isolation (LIB-002): with several organisations on the connection, switch organisation — the report, its name and every export carry only that organisation's figures.

## dataBindings

```json
{
  "inputs": [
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
      "name": "ts_where",
      "label": "Timesheets filter",
      "type": "string",
      "maxLength": 200,
      "default": ""
    },
    {
      "name": "pay_run_id",
      "label": "Pay run",
      "type": "string",
      "maxLength": 64,
      "default": ""
    },
    {
      "name": "payslip_id",
      "label": "Payslip",
      "type": "string",
      "maxLength": 64,
      "default": ""
    },
    {
      "name": "employee_id",
      "label": "Employee",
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
      "default": "{\"cents\":1,\"k\":0,\"zeros\":0,\"neg\":\"paren\",\"red\":1,\"hdr\":1,\"ftr\":1,\"style\":\"xero\",\"dens\":\"100\",\"p\":\"custom\",\"a\":\"custom\",\"c\":\"none\",\"v\":\"\",\"o\":\"\"}"
    }
  ],
  "bindings": [
    {
      "id": "pay_runs",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_pay_runs"
      },
      "params": {
        "order": {
          "kind": "static",
          "value": "PaymentDate DESC"
        },
        "page": {
          "kind": "static",
          "value": 1
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "calendars",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_payroll_calendars"
      },
      "params": {
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "employees",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_employees"
      },
      "params": {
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
      "id": "leave",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_leave_applications"
      },
      "params": {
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
      "id": "pay_items",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_pay_items"
      },
      "params": {
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "pay_run",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "get_pay_run"
      },
      "params": {
        "payRunId": {
          "kind": "input",
          "input": "pay_run_id"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "payslip",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "get_payslip"
      },
      "params": {
        "payslipId": {
          "kind": "input",
          "input": "payslip_id"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "employee",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "get_employee"
      },
      "params": {
        "employeeId": {
          "kind": "input",
          "input": "employee_id"
        },
        "xero_tenant_id": {
          "kind": "input",
          "input": "org"
        }
      }
    },
    {
      "id": "timesheets",
      "tool": {
        "mcp": "xero-payroll-au-api",
        "name": "list_timesheets"
      },
      "params": {
        "where": {
          "kind": "input",
          "input": "ts_where"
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
      "id": "connections",
      "tool": {
        "mcp": "xero-payroll-au-api",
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
<title>Payroll Summary for Client</title>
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
v.Rows)?v:null}function orgOf(v){var o=v&&!errorOf(v)&&Array.isArray(v.Organisations)?v.Organisations[0]:null;return o?{name:o.Name||o.LegalName||null,currency:o.BaseCurrency||null,country:o.CountryCode||null,fyEndMonth:Number(o.FinancialYearEndMonth)||null,fyEndDay:Number(o.FinancialYearEndDay)||null,shortCode:o.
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
(cur?" \xB7 "+cur:""))+" | "+wd+", "+dm+" "+hm+" "+tz}var CRC=(function(){var t=[],c,n,k;for(n=0;n<256;n++){for(c=n,k=0;k<8;k++)c=c&1?3988292384^c>>>1:c>>>1;t[n]=c>>>0}return t})();function crc32(b){for(var c=4294967295,i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^c>>>8;return(c^4294967295)>>>0}function utf8(s){return new TextEncoder().encode(s)}function zip(files){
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
function(){var k=thEl.getAttribute("data-k");st.dir=st.key===k?-st.dir:1,st.key=k,draw()})});var f=el.querySelector(".xk-filter");f&&f.addEventListener("input",function(){st.q=f.value;var pos=f.selectionStart;draw();var g=el.querySelector(".xk-filter");g.focus(),g.setSelectionRange(pos,pos)})}draw()}function kpis(items,ctx){return'<div class="xk-kpis">'+items.map(function(k){var v=k.text!=null?h(k.text):k.money===!1?h(k.value==null?"N/A":k.value):k.value==null?"N/A \u2014 not in source":money(k.value,ctx.currency,ctx.display),chip=k.delta==null||!isFinite(k.delta)?"":'<span class="chip '+(k.delta>=
0?"up":"down")+'">'+(k.delta>=0?"\u25B2 ":"\u25BC ")+pct(Math.abs(k.delta),0)+"</span>";return'<div class="xk-kpi"><div class="lbl">'+h(k.label)+'</div><div class="val'+(k.red?" neg":negCls(k.value,ctx.display))+'">'+v+"</div>"+chip+(k.sub?'<div class="sub">'+h(k.sub)+"</div>":"")+"</div>"}).join("")+
"</div>"}var FRIENDLY={needs_connection:"Connect Xero (Settings \u2192 Connections) to see this data.",connection_unavailable:"Xero is temporarily unavailable \u2014 press Refresh to try again.",tool_not_found:"This Xero report is not available on the connected connector.",tool_error:"Xero returned \
an error for this section.",invalid_inputs:"One of the report controls has an invalid value."},MECHANISM="Xero API connector (xero-api) on the Xero Accounting API (AGT-001)";function app(cfg){var MH=window.MyHubReport,live=!!(MH&&MH.mode!=="snapshot"),I=cfg.inputs||{},S={inputs:Object.assign({},cfg.
defaults),data:{},errors:{},fetchedAt:null,first:!0,busy:0,pages:{},trunc:{}},$=function(id){return document.getElementById(id)};function disp(){return readDisplay(I.display?S.inputs[I.display]:"")}function setDisp(patch){if(I.display){var d=disp(),k;for(k in patch)d[k]=patch[k];S.inputs[I.display]=
writeDisplay(d)}}function co(){return companyOf(S.data[cfg.org],S.data[cfg.conns],I.org&&(S.inputs[I.org]||cfg.firstOrg&&(connections(S.data[cfg.conns]).list[0]||{}).id)||"",(reportOf(S.data[cfg.primary])||{}).ReportTitles)}function fy(){var e=+disp().fy;return e>=1&&e<=12?{month:e%12+1,source:"set \
in this report \u2014 year ends "+MONTHS[e-1],set:!0}:fiscalStart(co().org,cfg.fyMonth)}function absorb(id,v){var e=errorOf(v);S.pages[id]=null,S.trunc[id]=!1,e?(delete S.data[id],S.errors[id]={code:"tool_error",message:e}):(S.data[id]=v,delete S.errors[id])}function srcOf(id){return(cfg.sources||{})[id]||
null}function quiet(id){var sc=srcOf(id);return!!(sc&&sc.quiet&&sc.quiet(Object.assign({},S.inputs)))}function err(id){var e=S.errors[id],sc=srcOf(id);return e?e.code==="needs_connection"&&sc?sc.extension?sc.name+" is not connected \u2014 add the "+sc.extension+" extension and connect "+sc.name+" (S\
ettings \u2192 Connections) to include this.":sc.name+" is not connected \u2014 add the "+sc.name+" extension and connect it (Settings \u2192 Connections) to include this.":(FRIENDLY[e.code]||e.message||"Unavailable")+(e.code==="tool_error"&&e.message?" ("+e.message+")":""):null}function announce(){
MH&&live&&MH.setInputs(Object.assign({},S.inputs))}function status(t){var el=$("xk-status");el&&(el.textContent=t||"")}var RATE=/\b429\b|rate.?limit|too many requests/i;function limited(){return Object.keys(S.errors).filter(function(id){var e=S.errors[id];return e&&RATE.test(String(e.message||""))})}
function fetchOne(id,inputs){S.req=S.req||{};var tok=S.req[id]=(S.req[id]||0)+1,latest=function(){return S.req[id]===tok};return MH.getData(id,inputs).then(function(v){latest()&&absorb(id,v)},function(e){latest()&&(S.errors[id]={code:e&&e.code||"tool_error",message:e&&e.message||String(e)})})}function retryLimited(round){
var ids=limited();if(!MH||!live||!ids.length||round>3)return Promise.resolve(!1);S.busy++,status("Xero is busy \u2014 loading "+ids.length+" more section"+(ids.length>1?"s":"")+"\u2026");var inputs=Object.assign({},S.inputs),wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};return ids.
reduce(function(p,id){return p.then(function(){return wait(round*(cfg.retryMs==null?700:cfg.retryMs))}).then(function(){return fetchOne(id,inputs)})},Promise.resolve()).then(function(){return S.busy--,status(""),S.fetchedAt=new Date().toISOString(),render(),retryLimited(round+1)})}function pageAll(){
var P=cfg.paged||{},ids=Object.keys(P).filter(function(id){return S.data[id]&&!S.pages[id]});return!MH||!live||!ids.length?Promise.resolve(!1):(S.busy++,ids.reduce(function(p,id){return p.then(function(){return more(id)})},Promise.resolve()).then(function(){return S.busy--,status(""),render(),!0}))}
function more(id){var P=cfg.paged[id],size=P.size||100,max=P.max||20,got=S.pages[id]=[S.data[id]],first=S.data[id],tries=0,wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};function step(){if(S.data[id]!==first)return Promise.resolve();var rows2=(got[got.length-1]||{})[P.key]||[];
if(rows2.length<size)return Promise.resolve();if(got.length>=max)return S.trunc[id]=!0,Promise.resolve();var inp=Object.assign({},S.inputs);return inp[P.input]=got.length+1,status("Loading "+((cfg.tools||{})[id]||id)+" \u2014 page "+(got.length+1)+"\u2026"),MH.getData(id,inp).then(function(v){if(errorOf(
v))throw new Error(errorOf(v));return S.data[id]===first&&(got.push(v),tries=0),step()},function(e){var msg=e&&e.message||String(e);if(RATE.test(msg)&&tries++<3)return wait(tries*(cfg.retryMs==null?700:cfg.retryMs)).then(step);S.data[id]===first&&(S.trunc[id]=!0,S.pageError=S.pageError||{},S.pageError[id]=
msg)})}return step()}function fanAll(depth){var F=cfg.fan||{},ids=Object.keys(F);if(!MH||!live||!ids.length)return Promise.resolve(!1);S.fan=S.fan||{};var c=ctx(),jobs=[],moved=!1;if(ids.forEach(function(id){var list=cfg.fanChain?(function(){try{return F[id](Object.assign({},S.inputs),c)||[]}catch(e){
return[]}})():F[id](Object.assign({},S.inputs),c)||[],sig=JSON.stringify([S.inputs[I.org]||"",list]);if(!(S.fan[id]&&S.fan[id].sig===sig)){var org=S.inputs[I.org]||"",KP=S.fanKeep=S.fanKeep||{},keep=cfg.fanChain?KP[id]=KP[id]&&KP[id].org===org?KP[id]:{org,items:{}}:null;moved=!0;var st=S.fan[id]={sig,
items:list.map(function(x){return{key:x.key,value:null,error:null,done:!1}})};list.forEach(function(x,i){var is=JSON.stringify([x.key,x.inputs||{}]),o=keep&&keep.items[is];if(st.items[i].is=is,st.items[i].keep=keep,o){st.items[i].value=o.value,st.items[i].done=!0;return}jobs.push({id,st,i,inputs:Object.
assign({},S.inputs,x.inputs)})})}}),!jobs.length)return moved&&cfg.fanChain&&render(),Promise.resolve(!1);var conc=cfg.fanConc||2,next=0,wait=function(ms){return new Promise(function(r){setTimeout(r,ms)})};S.busy++,status("Loading "+jobs.length+" more figures from Xero\u2026");function run(j,tries){
return MH.getData(j.id,j.inputs).then(function(v){var e=errorOf(v);j.st.items[j.i].value=e?null:v,j.st.items[j.i].error=e,j.st.items[j.i].done=!0;var it=j.st.items[j.i];it.keep&&!e&&(it.keep.items[it.is]=it)},function(e){var msg=e&&e.message||String(e);if(RATE.test(msg)&&tries<(cfg.fanTries||3))return wait(
(tries+1)*(cfg.retryMs==null?700:cfg.retryMs)).then(function(){return run(j,tries+1)});j.st.items[j.i].error=msg,j.st.items[j.i].done=!0})}function worker(){if(next>=jobs.length)return Promise.resolve();var j=jobs[next++];return run(j,0).then(worker)}for(var ws=[],k=0;k<conc;k++)ws.push(worker());return Promise.
all(ws).then(function(){S.busy--,status(""),render();var dp=typeof depth=="number"?depth:0;return cfg.fanChain&&dp<12?fanAll(dp+1).then(function(){return!0}):!0})}function fan(id){var st=(S.fan||{})[id];return!st||!live?null:st.items.every(function(x){return x.done})?st.items:null}function rows(id){
var P=(cfg.paged||{})[id]||{},list=S.pages[id]||(S.data[id]?[S.data[id]]:[]),out=[];return list.forEach(function(v){(v&&v[P.key]||[]).forEach(function(r){out.push(r)})}),out}function truncated(id){var P=(cfg.paged||{})[id];return!P||!S.data[id]?!1:S.trunc[id]?!0:!live&&((S.data[id]||{})[P.key]||[]).
length>=(P.size||100)}function requery(changed){if(!MH||!live)return render(),Promise.resolve();var ids=Object.keys(cfg.uses||{}).filter(function(id){return!changed||(cfg.uses[id]||[]).some(function(n){return changed.indexOf(n)>=0})});if(!ids.length)return render(),Promise.resolve();S.busy++,status(
"Loading\u2026");var inputs=Object.assign({},S.inputs);return Promise.all(ids.map(function(id){return fetchOne(id,inputs)})).then(function(){S.fetchedAt=new Date().toISOString(),S.busy--,status("");var roll=rollPresets();if(roll)return change(roll);var hl=heal();return hl||(render(),retryLimited(1).
then(pageAll).then(fanAll))})}function change(patch,dispPatch){var changed=[],k;S.healed=!1;for(k in patch)k&&S.inputs[k]!==patch[k]&&(S.inputs[k]=patch[k],changed.push(k));if(dispPatch&&setDisp(dispPatch),cfg.derive){var dv=cfg.derive(Object.assign({},S.inputs),fy().month,disp())||{};for(k in dv)S.
inputs[k]!==dv[k]&&(S.inputs[k]=dv[k],changed.push(k))}var d=disp();if(cfg.compare&&d.c!=="none"&&d.c!=="periods"){if(I.cmpStart&&I.start){var c=compare(S.inputs[I.start],S.inputs[I.end],d.c,fy().month);(S.inputs[I.cmpStart]!==c.start||S.inputs[I.cmpEnd]!==c.end)&&(S.inputs[I.cmpStart]=c.start,S.inputs[I.
cmpEnd]=c.end,changed.push(I.cmpStart,I.cmpEnd))}if(I.cmpAsAt&&I.asAt){var ca=compareAsAt(S.inputs[I.asAt],d.c);S.inputs[I.cmpAsAt]!==ca&&(S.inputs[I.cmpAsAt]=ca,changed.push(I.cmpAsAt))}}return announce(),changed.length?requery(changed):(render(),fanAll())}function compareAsAt(asAtIso,mode){var x=parse(
asAtIso);return iso(mode==="prev_year"?D(x.getUTCFullYear()-1,x.getUTCMonth()+1,Math.min(x.getUTCDate(),eom(x.getUTCFullYear()-1,x.getUTCMonth()+1).getUTCDate())):eom(x.getUTCFullYear(),x.getUTCMonth()))}function rollPresets(){if(!live)return null;var d=disp(),p={},f=fy().month;if(I.start&&d.p&&d.p!==
"custom"){var r=preset(d.p,f);r&&(r.start!==S.inputs[I.start]||r.end!==S.inputs[I.end])&&(p[I.start]=r.start,p[I.end]=r.end)}if(I.asAt&&d.a&&d.a!=="custom"){var a=asAt(d.a,f);a&&a!==S.inputs[I.asAt]&&(p[I.asAt]=a)}if(cfg.roll){var cr=cfg.roll(Object.assign({},S.inputs),f,d)||{},k2;for(k2 in cr)cr[k2]!==
S.inputs[k2]&&(p[k2]=cr[k2])}if(cfg.derive){var dv=cfg.derive(Object.assign({},S.inputs,p),f,d)||{},k3;for(k3 in dv)dv[k3]!==S.inputs[k3]&&(p[k3]=dv[k3])}return Object.keys(p).length?p:null}function adoptHeader(){var r=reportOf(S.data[cfg.primary]);if(!(live||!r)){var ds=titleDates((r.ReportTitles||
[]).slice(2).join(" "));I.start&&ds.length>=2&&(S.inputs[I.start]=ds[0],I.end&&cfg.headerEnd!==!1&&(S.inputs[I.end]=ds[1])),I.asAt&&ds.length&&(S.inputs[I.asAt]=ds[ds.length-1])}}function stale(){var want=I.start?[S.inputs[I.start],S.inputs[I.end]]:I.asAt?[S.inputs[I.asAt]]:null;return want?(cfg.dated||
[cfg.primary]).filter(function(id){var r=reportOf(S.data[id]);if(!r)return!1;var ds=titleDates((r.ReportTitles||[]).slice(2).join(" "));return ds.length?want.length===2?ds.length>=2?!(ds[0]===want[0]&&ds[ds.length-1]===want[1]):ds[0]!==want[1]:ds[ds.length-1]!==want[0]:!1}).map(function(id){var r=reportOf(
S.data[id]);return{id,title:String((r.ReportTitles||[]).slice(2).join(" "))}}):[]}function dateKeys(){return Object.keys(S.inputs).filter(function(k){return k!==I.org&&k!==I.persona&&k!==I.display&&k!==I.basis})}function heal(){return!live||S.healed||!stale().length?null:(S.healed=!0,requery(dateKeys()))}
function optv(id){var o=(cfg.options||[]).filter(function(x){return x.id===id})[0],m=new RegExp("(?:^|;)"+id+"=([^;]*)").exec(disp().o||"");return m?m[1]:o?o.def:null}function setOpt(id,v){var kv={};return String(disp().o||"").split(";").forEach(function(p){var i=p.indexOf("=");i>0&&(kv[p.slice(0,i)]=
p.slice(i+1))}),kv[id]=v,Object.keys(kv).map(function(k){return k+"="+kv[k]}).join(";")}function opt(list,cur){return list.map(function(o){return'<option value="'+h(o[0])+'"'+(String(o[0])===String(cur)?" selected":"")+">"+h(o[1])+"</option>"}).join("")}function PV(p){return p==="Executive"?"Client":
p==="Practitioner"?"Bookkeeper":p}function controls(){var el=$("xk-controls");if(el){var d=disp(),c0=co(),dis=live?"":" disabled",x="";I.org&&c0.orgs.length>1?x+='<label class="ctl">Organisation<select id="xk-client"'+dis+' title="The Xero organisations this connection can access \u2014 one organisation \
per report.">'+opt(c0.orgs.map(function(f){return[f.id,f.name||f.id]}),S.inputs[I.org]||c0.active||"")+"</select></label>":x+='<label class="ctl">Organisation<select id="xk-client" title="The Xero organisation this connection uses."><option>'+h(c0.name||"Connected Xero organisation")+"</option></sel\
ect></label>",I.start&&(x+='<label class="ctl">Report period<select id="xk-preset"'+dis+">"+opt(cfg.presets||PRESETS,d.p)+'</select></label><label class="ctl">From<input type="date" id="xk-from" value="'+h(S.inputs[I.start])+'"'+dis+'></label><label class="ctl">To<input type="date" id="xk-to" value=\
"'+h(S.inputs[I.end])+'"'+dis+"></label>"),I.asAt&&(x+='<label class="ctl">As at<select id="xk-asat-preset"'+dis+">"+opt(cfg.asats||ASAT,d.a)+'</select></label><label class="ctl">Date<input type="date" id="xk-asat" value="'+h(S.inputs[I.asAt])+'"'+dis+"></label>"),I.basis&&(x+='<fieldset class="ctl \
seg"'+dis+"><legend>Accounting method</legend>"+["Cash","Accrual"].map(function(b){return'<label><input type="radio" name="xk-basis" value="'+b+'"'+(S.inputs[I.basis]===b?" checked":"")+dis+">"+b+"</label>"}).join("")+"</fieldset>"),I.columnsBy&&cfg.columnsBy&&(x+='<label class="ctl">Display columns\
 by<select id="xk-cols"'+dis+">"+opt(cfg.columnsBy,S.inputs[I.columnsBy])+"</select></label>");var xfy=fiscalStart(c0.org,cfg.fyMonth),xend=(xfy.month+10)%12+1;x+='<label class="ctl">Year end<select id="xk-fy"'+dis+` title="The month the financial year ends \u2014 from the organisation's Xero settings un\
less you change it">`+opt([["","Xero ("+MONTHS[xend-1]+")"]].concat(MONTHS.map(function(m,i){return[String(i+1),m]})),d.fy||"")+"</select></label>",cfg.compare&&(x+='<label class="ctl">Compare to<select id="xk-cmp"'+dis+">"+opt(cfg.compareModes||(I.asAt?[["none","None"],["prev_period","Previous mont\
h end"],["prev_year","Previous year"]]:[["none","None"],["prev_period","Previous period"],["prev_year","Previous year"],["ytd","Year-to-date"]]),d.c)+"</select></label>"),(cfg.enums||[]).forEach(function(e,i){var rq=Object.keys(cfg.uses||{}).some(function(id){return(cfg.uses[id]||[]).indexOf(e.input)>=
0});x+='<label class="ctl">'+h(e.label)+'<select id="xk-enum-'+i+'"'+(rq?dis:"")+">"+opt(e.options,S.inputs[e.input])+"</select></label>"}),cfg.views&&(x+='<label class="ctl">Report<select id="xk-view">'+opt(cfg.views,d.v||cfg.views[0][0])+"</select></label>"),(cfg.options||[]).forEach(function(o){o.
when&&!o.when(d)||(x+='<label class="ctl">'+h(o.label)+'<select id="xk-opt-'+h(o.id)+'"'+(o.title?' title="'+h(o.title)+'"':"")+">"+opt(o.options,optv(o.id))+"</select></label>")}),(I.persona||cfg.personaDisplay)&&(x+='<label class="ctl">Detail level<select id="xk-persona">'+opt([["Client","Summary \
(client, executive)"],["Bookkeeper","Detail (bookkeeper, practitioner)"]],PV(I.persona?S.inputs[I.persona]:d.pv||"Bookkeeper"))+"</select></label>"),x+='<details class="ctl customise"><summary>Customise</summary><div class="cz"><label><input type="checkbox" id="xk-cents"'+(d.cents?" checked":"")+'> \
Show cents</label><label><input type="checkbox" id="xk-k"'+(d.k?" checked":"")+'> Divide by 1000</label><label><input type="checkbox" id="xk-zeros"'+(d.zeros?"":" checked")+'> Except zero amounts</label><label>Negative numbers<select id="xk-neg">'+opt([["minus","-100"],["paren","(100)"],["trail","10\
0-"]],d.neg)+'</select></label><label><input type="checkbox" id="xk-red"'+(d.red?" checked":"")+'> Show in red</label><label><input type="checkbox" id="xk-hdr"'+(d.hdr?" checked":"")+'> Header</label><label><input type="checkbox" id="xk-ftr"'+(d.ftr?" checked":"")+'> Footer</label><label>View<select\
 id="xk-dens">'+opt([["compact","Compact"],["100","100%"]],d.dens)+'</select></label><label>Branding<select id="xk-branding" title="Xero branding (default) or the mySMB Reporting template \u2014 display only, the data does not change">'+opt([["xero","Xero"],["mysmb","mySMB"]],d.style==="mysmb"?"mysm\
b":"xero")+'</select></label><label>Brand colour<input type="color" id="xk-brand" value="'+h(HEX.test(d.b)?d.b:"#13b5ea")+'"></label><label>&nbsp;<button type="button" id="xk-brand-reset"'+(HEX.test(d.b)?"":" disabled")+">Use Xero branding</button></label></div></details>",x+='<div class="ctl btns">\
<button type="button" id="xk-pdf">Download PDF</button><button type="button" id="xk-xlsx">Download Excel</button></div>',el.innerHTML=x,wire()}}function on(id,ev,fn){var e=$(id);e&&e.addEventListener(ev,fn)}function wire(){on("xk-client","change",function(){if(I.org){var p={};p[I.org]=this.value,change(
p)}}),on("xk-preset","change",function(){var k=this.value,r=preset(k,fy().month),p={};r&&(p[I.start]=r.start,p[I.end]=r.end),change(p,{p:k})}),on("xk-from","change",function(){var p={};p[I.start]=this.value,change(p,{p:"custom"})}),on("xk-to","change",function(){var p={};p[I.end]=this.value,change(p,
{p:"custom"})}),on("xk-asat-preset","change",function(){var k=this.value,a=asAt(k,fy().month),p={};a&&(p[I.asAt]=a),change(p,{a:k})}),on("xk-asat","change",function(){var p={};p[I.asAt]=this.value,change(p,{a:"custom"})}),document.querySelectorAll('input[name="xk-basis"]').forEach(function(r){r.addEventListener(
"change",function(){var p={};p[I.basis]=this.value,change(p)})}),on("xk-cols","change",function(){var p={};p[I.columnsBy]=this.value,change(p)}),on("xk-cmp","change",function(){change({},{c:this.value})}),on("xk-fy","change",function(){setDisp({fy:this.value}),change(rollPresets()||{},{})}),(cfg.enums||
[]).forEach(function(e,i){on("xk-enum-"+i,"change",function(){var p={};p[e.input]=this.value,change(p)})}),on("xk-view","change",function(){change({},{v:this.value})}),(cfg.options||[]).forEach(function(o){on("xk-opt-"+o.id,"change",function(){change({},{o:setOpt(o.id,this.value)})})}),on("xk-person\
a","change",function(){if(!I.persona)return change({},{pv:this.value});var p={};p[I.persona]=this.value,change(p)}),[["xk-cents","cents"],["xk-k","k"],["xk-red","red"],["xk-hdr","hdr"],["xk-ftr","ftr"]].forEach(function(c){on(c[0],"change",function(){var p={};p[c[1]]=this.checked?1:0,change({},p)})}),
on("xk-zeros","change",function(){change({},{zeros:this.checked?0:1})}),on("xk-neg","change",function(){change({},{neg:this.value})}),on("xk-dens","change",function(){change({},{dens:this.value})}),on("xk-branding","change",function(){change({},{style:this.value})}),on("xk-brand","change",function(){
HEX.test(this.value)&&change({},{b:this.value.toLowerCase()})}),on("xk-brand-reset","click",function(){change({},{b:""})}),on("xk-pdf","click",function(){window.print()}),on("xk-xlsx","click",function(){exportXlsx()})}function ctx(){var d=disp(),c0=co(),f=fy();return{data:S.data,errors:S.errors,err,
inputs:S.inputs,I,display:d,view:d.v||(cfg.views?cfg.views[0][0]:""),compareMode:cfg.compare?d.c:"none",persona:I.persona?S.inputs[I.persona]:cfg.personaDisplay&&d.pv||"Bookkeeper",company:c0.name,organisation:c0,fy:f,currency:homeCurrency(c0.org),live,fetchedAt:S.fetchedAt,source:srcOf,body:$("xk-b\
ody"),change,disp,today:iso(today()),opt:optv,setOpt:function(id,v){return change({},{o:setOpt(id,v)})},rows,truncated,fan,pageError:function(id){return(S.pageError||{})[id]||null}}}var last={checks:[],na:[],notes:[]};function render(){var c=ctx(),d=c.display,root=document.documentElement;root.classList.
toggle("style-mysmb",d.style==="mysmb"),root.classList.toggle("dens-compact",d.dens==="compact"),root.classList.toggle("brand-custom",applyBrand(root,d.style==="mysmb"?"":d.b)),document.body.classList.toggle("persona-summary",c.persona==="Client"||c.persona==="Executive"),document.body.classList.toggle(
"persona-detail",!(c.persona==="Client"||c.persona==="Executive")),controls();var out={};try{out=cfg.render(c)||{}}catch(e){c.body&&(c.body.innerHTML='<p class="xk-err">This report could not render: '+h(e.message)+"</p>"),out={checks:[{name:"Report rendered",pass:!1,detail:e.message}]}}last={checks:out.
checks||[],na:out.na||[],notes:out.notes||[]},window.__xkIntegrity&&!window.__xkIntegrity.ok&&last.checks.unshift({name:"Report code = the tested version",pass:!1,detail:"This copy was damaged when it was created \u2014 create the report again from Reports \u2192 From your plugins"}),stale().forEach(
function(x){last.checks.unshift({name:"Xero report dates = the selected dates",pass:!1,detail:(cfg.tools||{})[x.id]+' returned "'+x.title+'" \u2014 press Refresh'})});var nc=Object.keys(S.errors).some(function(id){return S.errors[id]&&S.errors[id].code==="needs_connection"&&!srcOf(id)});if(nc&&c.body&&
c.body.textContent.indexOf(FRIENDLY.needs_connection)<0){var dv=document.createElement("div");dv.className="xk-banner fail",dv.textContent=FRIENDLY.needs_connection,c.body.insertBefore(dv,c.body.firstChild)}Object.keys(S.errors).forEach(function(id){if(!(id===cfg.conns&&S.data[cfg.org])&&!quiet(id)){
var msg=err(id);if(!last.checks.some(function(k){return k.pass===!1&&k.detail===msg})){var sc=srcOf(id);last.checks.unshift({name:"Data loaded: "+((cfg.tools||{})[id]||id),pass:sc&&sc.optional?null:!1,detail:msg})}}});var hd=$("xk-head");if(hd){hd.hidden=!d.hdr||!!cfg.noHead;var per=out.period||(I.start?
periodLine(S.inputs[I.start],S.inputs[I.end]):I.asAt?asOfLine(S.inputs[I.asAt]):"");hd.innerHTML='<div class="ti">'+h(out.title||cfg.title)+'</div><div class="co">'+h(c.company||"N/A \u2014 not in source")+'</div><div class="pe">'+h(per)+'</div><div class="xk-src">'+(d.style==="mysmb"?'<span class="\
xk-badge">mySMB</span>mySMB Reporting \xB7 data from Xero':'<span class="xk-badge">Xero</span>Prepared from Xero')+"</div>"}var ft=$("xk-foot");if(ft){ft.hidden=!d.ftr;var stamp=footerStamp(basisOf(),S.fetchedAt,c.currency);ft.textContent=d.style==="mysmb"?[c.company||"Xero organisation",out.title||
cfg.title,stamp].join(" | "):stamp}banner(c),sources(c)}function banner(c){var el=$("xk-banner");if(el){var ch=last.checks,isInfo=function(k){return!!k.info},fails=ch.filter(function(k){return k.pass===!1}),done=ch.filter(function(k){return k.pass===!0}),nInfo=ch.filter(isInfo).length,nNA=ch.filter(
function(k){return k.pass==null&&!isInfo(k)}).length,real=ch.length-nInfo,none=!fails.length&&!done.length&&ch.length>0,extra=(nNA?" \xB7 "+nNA+" N/A":"")+(nInfo?" \xB7 "+nInfo+" for information":"");el.className="xk-banner "+(fails.length?"fail":none?"na":"pass"),el.innerHTML="<strong>"+(fails.length?
"\u26A0 Validation: "+fails.length+" check"+(fails.length>1?"s":"")+" failed"+(done.length?" \xB7 "+done.length+" passed":"")+extra:none?real?"\u2013 Validation: no check could run ("+nNA+" N/A"+(nInfo?" \xB7 "+nInfo+" for information":"")+")":"\u2139 Validation: "+nInfo+" line"+(nInfo>1?"s":"")+" f\
or information":"\u2713 Validation: "+done.length+"/"+done.length+" check"+(done.length>1?"s":"")+" passed"+extra)+"</strong> \xB7 Data as of "+h(S.fetchedAt?new Date(S.fetchedAt).toLocaleString("en-AU"):"\u2014")+(live?"":" \xB7 Snapshot: figures frozen at capture time")+" \xB7 Financial year starts "+
h(MONTHS[c.fy.month-1])+" ("+h(c.fy.source)+")<ul>"+ch.map(function(k){return'<li class="'+(k.pass===!1?"bad":k.pass===!0?"ok":isInfo(k)?"na info":"na")+'">'+(k.pass===!1?"\u2717 ":k.pass===!0?"\u2713 ":isInfo(k)?"\u2139 ":"\u2013 ")+h(k.name)+(k.detail?" \u2014 "+h(k.detail):"")+"</li>"}).join("")+
"</ul>"}}function basisOf(){return I.basis?S.inputs[I.basis]:cfg.basisLabel||(cfg.noBasis?null:"Accrual")}function sources(c){var el=$("xk-sources");if(el){var t=cfg.tools||{},items=Object.keys(t).map(function(id){var sc=srcOf(id);return h(t[id])+(S.errors[id]&&!quiet(id)?' \u2014 <span class="'+(sc&&
sc.optional?"muted":"xk-err")+'">'+h(err(id))+"</span>":"")}),na=last.na.slice();c.company||na.unshift("Organisation name (Xero returned no organisation details)"),el.innerHTML="<h2>Sources &amp; limitations</h2><ul><li>Mechanism: "+h(cfg.mechanism||MECHANISM)+"</li><li>Tool calls: "+items.join(" \xB7 ")+
"</li><li>Basis: "+h(basisOf()||"n/a")+" \xB7 Currency: "+h(c.currency)+" (the organisation's base currency \u2014 Xero's reports have no other presentation currency) \xB7 Organisation: "+h(c.company||"N/A \u2014 not in source")+" (one Xero organisation per report)</li>"+(/^assumed/.test(c.fy.source)?
"<li>Financial year: "+h(c.fy.source)+" (starts "+h(MONTHS[c.fy.month-1])+"). Adjust the dates if this organisation uses a different year.</li>":"")+last.notes.map(function(n){return"<li>"+h(n)+"</li>"}).join("")+(na.length?"<li>N/A \u2014 not in source: "+na.map(h).join("; ")+"</li>":"")+"<li>Decis\
ion support only \u2014 not audit, tax or legal advice.</li></ul>"}}function exportXlsx(){var c=ctx(),sheets=[];try{sheets=cfg.excel&&cfg.excel(c)||[]}catch(e){sheets=[{name:"Error",rows:[["Excel export failed: "+e.message]]}]}var foot=[basisOf()?basisOf()+" basis":null,c.currency].filter(Boolean).join(
" \xB7 ");sheets.forEach(function(sh){var r=sh.rows||[],a=r[0]&&r[0][0],b=r[1]&&r[1][0];!a||!b||a.s!=="title"||b.s!=="bold"||(r[0]=[{v:b.v,s:"title"}],r[1]=[{v:a.v,s:"bold"}],r[3]&&!r[3].length&&(r[3]=[{v:foot,s:"muted"}]))}),sheets.push({name:"Validation",rows:[[{v:"Check",s:"bold"},{v:"Result",s:"\
bold"},{v:"Detail",s:"bold"}]].concat(last.checks.map(function(k){return[k.name,k.pass===!0?"Pass":k.pass===!1?"FAIL":"N/A",k.detail||""]})),widths:[60,10,60]});var pr=reportParams({start:I.start&&S.inputs[I.start],end:I.end&&S.inputs[I.end],asAt:I.asAt&&S.inputs[I.asAt],basis:I.basis&&S.inputs[I.basis],
org:I.org&&(S.inputs[I.org]||c.organisation.active||""),display:c.display});sheets.push({name:"Parameters",rows:[[{v:"Parameter",s:"bold"},{v:"Value",s:"bold"}]].concat(Object.keys(pr).map(function(k){return[k,String(pr[k])]})).concat([["basis",basisOf()||"n/a"],["currency",c.currency],[],["Data as \
of",S.fetchedAt||""],["Source",cfg.mechanism||MECHANISM]]),widths:[28,60]});var name=[c.company||"Xero",cfg.title,I.start?S.inputs[I.start]+" to "+S.inputs[I.end]:I.asAt?"as at "+S.inputs[I.asAt]:""].filter(Boolean).join(" - ").replace(/[\\\/:*?"<>|]+/g," ");download(xlsx(sheets,c.currency),name+".x\
lsx")}function boot(bundle){var bi=bundle.inputs,k0;if(bi&&typeof bi=="object")for(k0 in bi)Object.prototype.hasOwnProperty.call(S.inputs,k0)&&(S.inputs[k0]=bi[k0]);if(S.data={},S.errors=Object.assign({},bundle.errors||{}),S.fetchedAt=bundle.fetchedAt||null,cfg.fanChain&&(S.fan={},S.fanKeep={}),Object.
keys(bundle.data||{}).forEach(function(id){S.errors[id]||absorb(id,bundle.data[id])}),adoptHeader(),status(""),S.first){S.first=!1;var roll=rollPresets();if(roll){change(roll);return}if(announce(),heal())return}render(),retryLimited(1).then(pageAll).then(fanAll)}return MH?(MyHubReport.onData(function(bundle){
window.__reportStarted=!0,boot(bundle)}),MH.onRefresh&&MH.onRefresh(function(){status("Refreshing\u2026")}),MH.onThemeChange&&MH.onThemeChange(function(){render()}),{state:S,change,render,exportXlsx,ctx,retryLimited}):(status("Open this report in mySMB to load Xero data."),{state:S})}window.XK={MONTHS,
app,grid,h,isoDate,kpis,money,near,num,parse,pct,sum};})();</script>
<script>// The pay run (the next draft, else the latest posted; display o run=<PayRunID> picks another) and what the fans and the page share.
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
});</script>
<script data-xk-check>(function(){var s=document.scripts,k="",f="",i,t;for(i=0;i<s.length;i++){t=s[i].text;if(s[i].type||s[i].hasAttribute("data-xk-check"))continue;if(!k&&t.indexOf("window.XK")>=0)k=t;else if(t.indexOf("XK.app(")>=0)f=t}var r=f.indexOf("render: function"),x=(k+(r<0?f:f.slice(r))).replace(/\s+/g,""),h=2166136261;for(i=0;i<x.length;i++)h=Math.imul(h^x.charCodeAt(i),16777619)>>>0;window.__xkIntegrity={ok:h.toString(16)=="a6c57af2"};if(!window.__xkIntegrity.ok){var d=document.createElement("div");d.className="xk-banner fail";d.setAttribute("role","alert");d.textContent="This copy of the report is damaged (its code differs from the tested version), so its figures can't be trusted. Create it again from Reports → From your plugins.";document.body.prepend(d)}})()</script>
</body>
</html>
```
