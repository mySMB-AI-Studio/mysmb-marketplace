var QB = (function () {
  'use strict';
  // ---------- numbers & labels ----------
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }
  function cd(node) { return ((node && node.ColData) || []).map(function (c) { return c && c.value != null ? c.value : ''; }); }
  function totalFor(label) { return /^Total\s+(?!for\s)/i.test(label) ? label.replace(/^Total\s+/i, 'Total for ') : label; }
  function near(a, b, tol) { return a != null && b != null && Math.abs(a - b) <= (tol == null ? 0.01 : tol); }
  function sum(arr) { var s = 0; arr.forEach(function (v) { if (v != null) s += v; }); return Math.round(s * 100) / 100; }

  // ---------- QBO report tree (Header / Columns / Rows) ----------
  // A column can nest sub-columns (ItemSales: "Total" › Quantity, Amount, % of Sales, Avg Price, COGS, Gross Margin…) while
  // each row's ColData is flat — one value per leaf. So the leaves are the columns; group = the parent's title (live QA, 4 Oct 2026).
  function cols(rep) {
    var out = [];
    (function add(list, group) {
      (list || []).forEach(function (c) {
        var sub = c.Columns && c.Columns.Column; if (sub && sub.length) { add(sub, c.ColTitle || ''); return; }
        var key = null, sd = null, ed = null;
        (c.MetaData || []).forEach(function (m) { if (m.Name === 'ColKey') key = m.Value; if (m.Name === 'StartDate') sd = m.Value; if (m.Name === 'EndDate') ed = m.Value; });
        out.push({ i: out.length, title: c.ColTitle || '', type: c.ColType || '', key: key, start: sd, end: ed, group: group });
      });
    })(rep && rep.Columns && rep.Columns.Column, null);
    return out;
  }
  // Flattens the nested report. kind: 'header' | 'row' | 'total'. values = numeric columns 1..n (col 0 is the label).
  function walk(rep) {
    var out = [];
    function rec(rows, depth, path) {
      (rows || []).forEach(function (r) {
        var group = r.group || '';
        if (r.Header || (r.Rows && r.Rows.Row)) {
          var h = cd(r.Header), label = h[0] || '';
          out.push({ kind: 'header', depth: depth, label: label, group: group, path: path.slice(), values: h.slice(1).map(num), raw: h.slice(1) });
          rec(r.Rows && r.Rows.Row, depth + 1, path.concat(label));
          if (r.Summary) { var s = cd(r.Summary); out.push({ kind: 'total', depth: depth, label: s[0] || '', group: group, path: path.slice(), values: s.slice(1).map(num), raw: s.slice(1) }); }
        } else if (r.ColData) {
          var d = cd(r), c0 = r.ColData[0] || {};
          out.push({ kind: 'row', depth: depth, label: d[0] || '', id: c0.id || null, group: group, path: path.slice(), values: d.slice(1).map(num), raw: d.slice(1) });
        } else if (r.Summary) {
          var t = cd(r.Summary);
          out.push({ kind: 'total', depth: depth, label: t[0] || '', group: group, path: path.slice(), values: t.slice(1).map(num), raw: t.slice(1) });
        }
      });
    }
    rec(rep && rep.Rows && rep.Rows.Row, 0, []);
    return out;
  }
  // Find a line: by QBO group first (stable: Income, COGS, GrossProfit, Expenses, OtherIncome, OtherExpenses, NetIncome, TotalAssets...), else by label regex.
  // With no kind given, a total is preferred, then a Data row, then a header that carries amounts (QuickBooks puts some
  // summary lines — e.g. Cash at end of period — in different shapes per company).
  function find(rows, group, labelRe, kind) {
    var kinds = kind ? [kind] : ['total', 'row', 'header'], i, j, k, ok = function (l) { return kind || l.kind !== 'header' || l.values.some(function (v) { return v != null; }); }; // fallback headers only when they carry amounts
    for (j = 0; j < kinds.length; j++) { k = kinds[j];
      if (group) for (i = 0; i < rows.length; i++) if (rows[i].group === group && rows[i].kind === k && ok(rows[i])) return rows[i];
      if (labelRe) for (i = 0; i < rows.length; i++) if (rows[i].kind === k && labelRe.test(rows[i].label) && ok(rows[i])) return rows[i];
    }
    return null;
  }
  // Statement of Cash Flows summary lines (US and AU / IFRS wording)
  var CF_END_RE = /^(cash( and cash equivalents)? at (the )?end of (the )?(period|year|month)|closing cash( balance)?)$/i,
    CF_BEG_RE = /^(cash( and cash equivalents)? at (the )?beginning of (the )?(period|year|month)|opening cash( balance)?)$/i,
    CF_INC_RE = /^net (cash )?(increase|decrease|change)( \(decrease\))?( in cash( and cash equivalents)?)?( for (the )?(period|year))?$/i;
  // Closing cash by month. US reports carry a "Cash at end of period" line; AU / IFRS reports carry only the net increase,
  // so month-ends are worked back from a known closing balance (bank accounts today, or on the balance sheet at the end date).
  function cashEnd(lines, idx, closing) {
    var endL = find(lines, 'EndingCash', CF_END_RE); if (endL) return endL;
    var incL = find(lines, 'CashIncrease', CF_INC_RE); if (!incL || closing == null || !idx.length) return null;
    var vals = incL.values.map(function () { return null; }), run = closing, r2 = function (v) { return Math.round(v * 100) / 100; };
    for (var j = idx.length - 1; j >= 0; j--) { vals[idx[j]] = r2(run); run -= incL.values[idx[j]] || 0; }
    if (idx.indexOf(vals.length - 1) < 0) vals[vals.length - 1] = r2(closing); // Total column = closing cash
    return { kind: 'row', label: 'Cash at end of period', values: vals, derived: true, open: r2(run) };
  }
  // Cash on a balance sheet = the rows for bank accounts (matched by account Id from list_account)
  function bankCash(bsRep, accounts) {
    var ids = {}, hit = false, tot = 0; (accounts || []).forEach(function (a) { if (a.AccountType === 'Bank') ids[String(a.Id)] = 1; });
    if (!bsRep) return null; walk(bsRep).forEach(function (l) { if (l.kind === 'row' && l.id && ids[String(l.id)]) { hit = true; tot += val(l) || 0; } });
    return hit ? Math.round(tot * 100) / 100 : null;
  }
  // A period with no Tax Summary rows is a nil period only if QuickBooks returns GST for the agency over the company's
  // history (gst_probe). Otherwise the connector may not be passing agency_id, so GST is unavailable, not zero.
  function gstConfirmed(ctx, probeId) { var p = ctx.data[probeId]; return !!(p && !ctx.errors[probeId] && !noData(p)); }
  // A US company's Tax Summary answers 400 Permission Denied (5020): no GST there, so N/A, not a failure (live QA, 4 Oct 2026)
  function gstUS(ctx, ids) {
    var hit = ids.some(function (id) { var e = ctx.errors[id]; return e && /permission denied|\b5020\b/i.test(e.message || ''); });
    return hit && /^(us|usa|united states)$/i.test(ctx.country || '') ? GST_US : null;
  }
  var GST_US = 'This is a US company: it collects sales tax, not GST, so QuickBooks has no GST Tax Summary for it.', GST_US_NA = 'GST (US company: sales tax, no GST)';
  var GST_UNCONFIRMED = 'QuickBooks returned no GST figures for this tax agency in this period or at any time before it, so GST is unavailable, not zero. If this company records GST, the QuickBooks connector may not be passing the tax agency (agency_id).';
  // GST liability account on the balance sheet ("GST Liabilities Payable", "BAS Liabilities Payable", "GST Payable", "GST Control")
  var GST_LIAB_RE = /^(gst|bas)\b.*\b(liabilit(y|ies)|payable|control)\b|^tax (payable|control)$/i;
  // Tax agency for the TaxSummary report: QuickBooks returns BAS figures only when agency_id names the agency. Keeps the
  // declared input's agency when it exists, else the ATO, else the company's only agency; when that differs from the input
  // (e.g. first open with no id) it sets the input, which refetches. Returns {id, name, all, pending}.
  var ATO_RE = /australian tax(ation)? office|^ato$/i;
  function taxAgency(ctx, listId, input) {
    var all = ((ctx.data[listId] || {}).QueryResponse || {}).TaxAgency || [], cur = ctx.inputs[input], pick = null;
    all.forEach(function (a) { if (String(a.Id) === String(cur)) pick = a; });
    if (!pick) pick = all.filter(function (a) { return ATO_RE.test(a.DisplayName || a.Name || ''); })[0] || (all.length === 1 ? all[0] : null);
    var pending = !!(pick && String(pick.Id) !== String(cur) && ctx.live);
    if (pending) setTimeout(function () { var p = {}; p[input] = String(pick.Id); ctx.change(p); }, 0);
    return { id: pick ? String(pick.Id) : null, name: pick ? (pick.DisplayName || pick.Name || 'Tax agency ' + pick.Id) : null, all: all, pending: pending };
  }
  // Profit line names: US 'Net Income', AU/UK 'Profit for the year', 'Net Earnings', 'Current Year Earnings'.
  var NI_RE = /^(net (income|earnings|profit)|profit (\(loss\) )?for the (year|period)|current year (earnings|profit))$/i;
  // Balance Sheet totals by structure, not wording. AU companies can have no 'Total liabilities' line and call equity
  // 'Total shareholders' equity'. Returns lines (or null) for A, L, E, LE, CA, CL and the current-year profit row (ni).
  // When QuickBooks has no liabilities total, L is the sum of the liabilities-and-equity sections other than equity (L.derived).
  function bsParts(lines) {
    var A = find(lines, 'TotalAssets', /^total assets$/i), LE = find(lines, 'TotalLiabilitiesAndEquity', /^total liabilities and .*equity$/i);
    var E = find(lines, 'Equity', /^total ([a-z]+['\u2019]?s?['\u2019]?\s)?equity$/i), L = find(lines, 'Liabilities', /^total liabilities$/i);
    var CA = find(lines, 'CurrentAssets', /^total current assets:?$/i), CL = find(lines, 'CurrentLiabilities', /^total current liabilities:?$/i);
    if (LE) {
      var i = lines.indexOf(LE), hdr = null, j;
      for (j = i - 1; j >= 0; j--) if (lines[j].kind === 'header' && lines[j].depth === LE.depth) { hdr = lines[j]; break; }
      if (hdr) {
        var kids = lines.filter(function (l) { return l.kind !== 'header' && l.depth === LE.depth + 1 && l.path.length === LE.depth + 1 && l.path[LE.depth] === hdr.label; });
        if (!E) E = kids.filter(function (l) { return l.kind === 'total' && /equity/i.test(l.label); })[0] || null;
        if (!L && E) { var rest = kids.filter(function (l) { return l !== E; });
          if (rest.length) L = { kind: 'total', derived: true, depth: LE.depth + 1, path: LE.path.concat(hdr.label), label: 'Total liabilities', group: '', values: E.values.map(function (_, k) { return sum(rest.map(function (l) { return l.values[k]; })); }) }; }
      }
    }
    var ni = find(lines, null, NI_RE, 'row');
    if (!ni) ni = lines.filter(function (l) { return l.kind === 'row' && !l.id && l.path.some(function (p) { return /equity/i.test(p); }) && /profit|income|earnings/i.test(l.label) && !/retained/i.test(l.label); })[0] || null;
    return { A: A, L: L, E: E, LE: LE, CA: CA, CL: CL, ni: ni };
  }
  function val(line, col) { return line ? line.values[col == null ? line.values.length - 1 : col] : null; }
  function header(rep) { return (rep && rep.Header) || {}; }
  function noData(rep) {
    var o = header(rep).Option || [];
    for (var i = 0; i < o.length; i++) if (o[i].Name === 'NoReportData' && String(o[i].Value) === 'true') return true;
    return !(rep && rep.Rows && rep.Rows.Row && rep.Rows.Row.length);
  }

  // ---------- company, fiscal year, currency ----------
  function companyInfo(q) {
    var list = q && q.QueryResponse && q.QueryResponse.CompanyInfo;
    var ci = (list && list[0]) || (q && q.CompanyInfo) || null;
    return ci ? { name: ci.CompanyName || ci.LegalName || null, legal: ci.LegalName || null, country: ci.Country || null, fyMonth: ci.FiscalYearStartMonth || null } : null;
  }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function monthIdx(m) {
    if (m == null) return null;
    if (typeof m === 'number') return m >= 1 && m <= 12 ? m : null;
    var i = MONTHS.map(function (x) { return x.toLowerCase(); }).indexOf(String(m).toLowerCase());
    return i >= 0 ? i + 1 : null;
  }
  // Returns {month:1-12, source:'CompanyInfo'|'Preferences'|'Fallback (1 July)'}
  function fiscalStart(ciResp, prefsResp) {
    var ci = companyInfo(ciResp), m = ci && monthIdx(ci.fyMonth);
    if (m) return { month: m, source: 'CompanyInfo' };
    var p = prefsResp && (prefsResp.Preferences || prefsResp);
    m = p && p.AccountingInfoPrefs && monthIdx(p.AccountingInfoPrefs.FirstMonthOfFiscalYear);
    if (m) return { month: m, source: 'Preferences' };
    return { month: 7, source: 'Fallback (1 July)' };
  }
  function homeCurrency(prefsResp, rep) {
    var h = header(rep).Currency;
    if (h) return h;
    var p = prefsResp && (prefsResp.Preferences || prefsResp);
    return (p && p.CurrencyPrefs && p.CurrencyPrefs.HomeCurrency && p.CurrencyPrefs.HomeCurrency.value) || 'AUD';
  }
  var SYM = { AUD: 'A$', NZD: 'NZ$', USD: 'US$', CAD: 'C$', GBP: '£', EUR: '€', PHP: '₱', SGD: 'S$', HKD: 'HK$', JPY: '¥', INR: '₹' };
  function symbol(code) { return SYM[code] || (code ? code + ' ' : ''); }

  // ---------- display preferences (one declared string input "display") ----------
  // p = period preset key, a = as-at preset key, c = compare mode (none|prev_period|prev_year|ytd), v = report view / member
  // b = brand colour (#rrggbb) — empty means the connector's own branding (QuickBooks green)
  // w = Detail level (persona) for a report whose 8 inputs are all taken (cfg.personaInDisplay): Client | Executive | Bookkeeper | Practitioner, '' = Bookkeeper
  var DISPLAY_DEFAULT = { cents: 1, k: 0, zeros: 1, neg: 'minus', red: 0, hdr: 1, ftr: 1, style: 'qbo', dens: '100', p: 'custom', a: 'custom', c: 'none', v: '', x: '', b: '', w: '' };
  var HEX = /^#[0-9a-f]{6}$/i;
  // Brand colour → accent palette (darker shade for buttons, lighter for dark theme), applied as CSS custom properties.
  function shade(hex, f) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; var t = function (c) { return Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f))); }; return '#' + [t(r), t(g), t(b)].map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  function applyBrand(root, hex) {
    var props = ['--accent', '--btn', '--c1', '--d1', '--pos'];
    if (!HEX.test(hex || '')) { props.forEach(function (p) { root.style.removeProperty(p); }); return false; }
    var dark = root.getAttribute('data-myhub-theme') === 'dark', a = dark ? shade(hex, 0.25) : hex;
    root.style.setProperty('--accent', a); root.style.setProperty('--btn', dark ? hex : shade(hex, -0.2)); root.style.setProperty('--c1', a); root.style.setProperty('--d1', a); root.style.setProperty('--pos', a);
    return true;
  }
  function readDisplay(str) {
    var d = {}, k, src = {};
    try { src = JSON.parse(str || '{}') || {}; } catch (e) { src = {}; }
    for (k in DISPLAY_DEFAULT) d[k] = src[k] != null ? src[k] : DISPLAY_DEFAULT[k];
    return d;
  }
  function writeDisplay(d) { var o = {}, k; for (k in DISPLAY_DEFAULT) o[k] = d[k]; return JSON.stringify(o); }

  // QuickBooks money: A$1,234.56 / -A$1,234.56. neg: 'minus' (-100) | 'paren' ((100)) | 'trail' (100-)
  function money(v, cur, d) {
    if (v === null || v === undefined || v === '') return '';
    d = d || DISPLAY_DEFAULT;
    var n = Number(v); if (!isFinite(n)) return String(v);
    if (d.k) n = n / 1000;
    var dp = d.cents && !d.k ? 2 : (d.k ? 1 : 0);
    var abs = Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    var s = symbol(cur) + abs + (d.k ? 'k' : '');
    if (n < 0 && Number(abs.replace(/,/g, '')) !== 0) s = d.neg === 'paren' ? '(' + s + ')' : d.neg === 'trail' ? s + '-' : '-' + s;
    return s;
  }
  function pct(v, dp) { return v == null || !isFinite(v) ? '' : (v * 100).toFixed(dp == null ? 1 : dp) + '%'; }
  function isNeg(v) { return v != null && Number(v) < 0; }

  // ---------- dates (UTC-safe ISO strings) ----------
  function iso(dt) { return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0'); }
  function D(y, m, d) { return new Date(Date.UTC(y, m - 1, d)); }
  function parse(s) { var p = String(s).split('-'); return D(+p[0], +p[1], +p[2]); }
  function addDays(dt, n) { return new Date(dt.getTime() + n * 86400000); }
  function eom(y, m) { return D(y, m + 1, 0); }
  function today() { var t = new Date(); return D(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  function fyStartOf(dt, fyMonth) {
    var y = dt.getUTCFullYear(); if (dt.getUTCMonth() + 1 < fyMonth) y -= 1;
    return D(y, fyMonth, 1);
  }
  // Period presets per the library Controls tab. Returns {start,end} ISO or null for 'custom'.
  var PRESETS = [
    ['today', 'Today'], ['this_week', 'This week'], ['this_week_td', 'This week to date'],
    ['this_month', 'This month'], ['this_month_td', 'This month to date'],
    ['this_quarter', 'This quarter'], ['this_quarter_td', 'This quarter to date'],
    ['this_fy', 'This financial year'], ['this_fy_td', 'This financial year to date'],
    ['last_week', 'Last week'], ['last_month', 'Last month'], ['last_quarter', 'Last quarter'], ['last_fy', 'Last financial year'],
    ['last_30', 'Last 30 days'], ['since_60', 'Since 60 days ago'], ['since_90', 'Since 90 days ago'], ['since_365', 'Since 365 days ago'],
    ['custom', 'Custom']
  ];
  function preset(key, fyMonth, now) {
    var t = now ? parse(now) : today(), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, dow = (t.getUTCDay() + 6) % 7;
    var qs = Math.floor((m - 1) / 3) * 3 + 1, fs = fyStartOf(t, fyMonth || 7), r;
    switch (key) {
      case 'today': r = [t, t]; break;
      case 'this_week': r = [addDays(t, -dow), addDays(t, 6 - dow)]; break;
      case 'this_week_td': r = [addDays(t, -dow), t]; break;
      case 'this_month': r = [D(y, m, 1), eom(y, m)]; break;
      case 'this_month_td': r = [D(y, m, 1), t]; break;
      case 'this_quarter': r = [D(y, qs, 1), eom(y, qs + 2)]; break;
      case 'this_quarter_td': r = [D(y, qs, 1), t]; break;
      case 'this_fy': r = [fs, addDays(D(fs.getUTCFullYear() + 1, fs.getUTCMonth() + 1, 1), -1)]; break;
      case 'this_fy_td': r = [fs, t]; break;
      case 'last_week': r = [addDays(t, -dow - 7), addDays(t, -dow - 1)]; break;
      case 'last_month': r = [D(y, m - 1, 1), eom(y, m - 1)]; break;
      case 'last_quarter': r = [D(y, qs - 3, 1), eom(y, qs - 1)]; break;
      case 'last_fy': r = [D(fs.getUTCFullYear() - 1, fs.getUTCMonth() + 1, 1), addDays(fs, -1)]; break;
      case 'last_30': r = [addDays(t, -29), t]; break;
      case 'since_60': r = [addDays(t, -60), t]; break;
      case 'since_90': r = [addDays(t, -90), t]; break;
      case 'since_365': r = [addDays(t, -365), t]; break;
      case 'last_12m': r = [D(y, m - 12, 1), eom(y, m - 1)]; break;
      case 'last_24m': r = [D(y, m - 24, 1), eom(y, m - 1)]; break;
      default: return null;
    }
    return { start: iso(r[0]), end: iso(r[1]) };
  }
  var ASAT = [['today', 'Today'], ['end_last_month', 'End of last month'], ['end_last_quarter', 'End of last quarter'], ['end_last_fy', 'End of last financial year'], ['custom', 'Custom']];
  function asAt(key, fyMonth, now) {
    var t = now ? parse(now) : today(), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, qs = Math.floor((m - 1) / 3) * 3 + 1;
    switch (key) {
      case 'today': return iso(t);
      case 'end_last_month': return iso(eom(y, m - 1));
      case 'end_last_quarter': return iso(eom(y, qs - 1));
      case 'end_last_fy': return iso(addDays(fyStartOf(t, fyMonth || 7), -1));
      default: return null;
    }
  }
  // Compare-to: 'prev_period' (same length, immediately before) | 'prev_year' (same dates -1y) | 'ytd' (FY start -> end)
  function compare(start, end, mode, fyMonth) {
    var s = parse(start), e = parse(end), len;
    if (mode === 'prev_year') return { start: iso(D(s.getUTCFullYear() - 1, s.getUTCMonth() + 1, Math.min(s.getUTCDate(), eom(s.getUTCFullYear() - 1, s.getUTCMonth() + 1).getUTCDate()))), end: iso(D(e.getUTCFullYear() - 1, e.getUTCMonth() + 1, Math.min(e.getUTCDate(), eom(e.getUTCFullYear() - 1, e.getUTCMonth() + 1).getUTCDate()))) };
    if (mode === 'ytd') return { start: iso(fyStartOf(e, fyMonth || 7)), end: end };
    // prev_period: if the range is whole calendar months, step back the same number of whole months
    if (s.getUTCDate() === 1 && iso(e) === iso(eom(e.getUTCFullYear(), e.getUTCMonth() + 1))) {
      var months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth()) + 1;
      return { start: iso(D(s.getUTCFullYear(), s.getUTCMonth() + 1 - months, 1)), end: iso(addDays(s, -1)) };
    }
    len = Math.round((e - s) / 86400000);
    return { start: iso(addDays(s, -len - 1)), end: iso(addDays(s, -1)) };
  }
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // QuickBooks period line: 'August 2026' | 'July - September, 2026' | '1 July 2026 - 17 September 2026' | 'As of August 31, 2026'
  function periodLine(start, end) {
    var s = parse(start), e = parse(end), sy = s.getUTCFullYear(), ey = e.getUTCFullYear();
    var wholeStart = s.getUTCDate() === 1, wholeEnd = iso(e) === iso(eom(ey, e.getUTCMonth() + 1));
    if (wholeStart && wholeEnd) {
      if (sy === ey && s.getUTCMonth() === e.getUTCMonth()) return MON[s.getUTCMonth()] + ' ' + sy;
      if (sy === ey) return MON[s.getUTCMonth()] + ' - ' + MON[e.getUTCMonth()] + ', ' + sy;
      return MON[s.getUTCMonth()] + ' ' + sy + ' - ' + MON[e.getUTCMonth()] + ' ' + ey;
    }
    return s.getUTCDate() + ' ' + MON[s.getUTCMonth()] + ' ' + sy + ' - ' + e.getUTCDate() + ' ' + MON[e.getUTCMonth()] + ' ' + ey;
  }
  function asOfLine(d) { var x = parse(d); return 'As of ' + MON[x.getUTCMonth()] + ' ' + x.getUTCDate() + ', ' + x.getUTCFullYear(); }
  // Footer: 'Accrual basis | Thursday, 10 September, 2026 10:52 AM GMT+08:00'
  function footerStamp(basis, fetchedAt) {
    var t = fetchedAt ? new Date(fetchedAt) : new Date();
    var wd = t.toLocaleDateString('en-AU', { weekday: 'long' });
    var dm = t.getDate() + ' ' + MON[t.getMonth()] + ', ' + t.getFullYear();
    var hm = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    var off = -t.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    var tz = 'GMT' + sign + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
    return (basis === 'Cash' ? 'Cash basis' : 'Accrual basis') + ' | ' + wd + ', ' + dm + ' ' + hm + ' ' + tz;
  }
  function freshest(bundle) {
    var f = bundle && bundle.fetchedAt;
    if (f && typeof f === 'object') { var best = null, k; for (k in f) if (f[k] && (!best || f[k] > best)) best = f[k]; return best; }
    return f || null;
  }

  // ---------- Excel (.xlsx) writer: no external library ----------
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function zip(files) {
    var parts = [], central = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = utf8(f.name), data = utf8(f.data), crc = crc32(data);
      var head = [].concat([0x50, 0x4b, 0x03, 0x04], u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, data);
      central.push(new Uint8Array([].concat([0x50, 0x4b, 0x01, 0x02], u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += head.length + name.length + data.length;
    });
    var csize = 0; central.forEach(function (p) { csize += p.length; });
    var end = new Uint8Array([].concat([0x50, 0x4b, 0x05, 0x06], u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0)));
    var all = parts.concat(central, [end]), total = 0; all.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), pos = 0; all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  // sheets: [{name, rows:[[cell]], widths:[chars]}]; cell = string | number | null | {v, s:'bold'|'money'|'moneyBold'|'title'|'pct'|'muted', f:'SUM(B2:B9)', indent:n}
  // cur = currency code for the money format (A$ for AUD).
  function xlsx(sheets, cur) {
    var sym = esc(symbol(cur || 'AUD').trim()).replace(/"/g, '');
    var moneyFmt = '&quot;' + sym + '&quot;#,##0.00;-&quot;' + sym + '&quot;#,##0.00';
    var STY = { none: 0, bold: 1, money: 2, moneyBold: 3, title: 4, pct: 5, muted: 6 };
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="' + moneyFmt + '"/></numFmts>' +
      '<fonts count="4"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF6B6C72"/><name val="Arial"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var files = [], wbSheets = '', wbRels = '', ct = '';
    var used = {};
    sheets.forEach(function (sh, si) {
      var n = si + 1, rowsXml = '';
      var nm = String(sh.name || ('Sheet' + n)).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31) || ('Sheet' + n);
      while (used[nm.toLowerCase()]) nm = nm.slice(0, 28) + ' ' + n;
      used[nm.toLowerCase()] = 1;
      (sh.rows || []).forEach(function (row, ri) {
        var cells = '';
        (row || []).forEach(function (c, ci) {
          if (c === null || c === undefined || c === '') return;
          var o = typeof c === 'object' ? c : { v: c }, ref = colName(ci) + (ri + 1), s = STY[o.s || (typeof o.v === 'number' ? 'money' : 'none')] || 0;
          if (o.f) cells += '<c r="' + ref + '" s="' + s + '"><f>' + esc(o.f) + '</f>' + (typeof o.v === 'number' ? '<v>' + o.v + '</v>' : '') + '</c>';
          else if (typeof o.v === 'number' && isFinite(o.v)) cells += '<c r="' + ref + '" s="' + s + '"><v>' + o.v + '</v></c>';
          else cells += '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(new Array((o.indent || 0) + 1).join('   ') + (o.v == null ? '' : o.v)) + '</t></is></c>';
        });
        rowsXml += '<row r="' + (ri + 1) + '">' + cells + '</row>';
      });
      var colsXml = sh.widths ? '<cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
      files.push({ name: 'xl/worksheets/sheet' + n + '.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + colsXml + '<sheetData>' + rowsXml + '</sheetData></worksheet>' });
      wbSheets += '<sheet name="' + esc(nm) + '" sheetId="' + n + '" r:id="rId' + n + '"/>';
      wbRels += '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/>';
      ct += '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    });
    var k = sheets.length + 1;
    wbRels += '<Relationship Id="rId' + k + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
    files.unshift(
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + ct + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + wbSheets + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + wbRels + '</Relationships>' },
      { name: 'xl/styles.xml', data: styles }
    );
    return zip(files);
  }
  // Report lines -> Excel rows with QuickBooks header block, indentation, bold 'Total for' rows and money format.
  // fmts: optional per value-column format list ('money' | 'pct'), default money.
  function sheetFromLines(title, company, period, colTitles, lines, footer, fmts) {
    var rows = [[{ v: company || 'N/A — not in source', s: 'title' }], [{ v: title, s: 'bold' }], [period], [], colTitles.map(function (t) { return { v: t, s: 'bold' }; })];
    lines.forEach(function (l) {
      var bold = l.kind === 'total' || l.kind === 'header';
      var r = [{ v: l.label, s: bold ? 'bold' : 'none', indent: l.depth }];
      (l.values || []).forEach(function (v, i) { var f = fmts && fmts[i]; r.push(v == null ? null : { v: v, s: f === 'pct' ? 'pct' : bold ? 'moneyBold' : 'money' }); });
      rows.push(r);
    });
    if (footer) { rows.push([]); rows.push([{ v: footer, s: 'muted' }]); }
    var widths = [48]; colTitles.slice(1).forEach(function () { widths.push(18); });
    return { name: title, rows: rows, widths: widths };
  }
  function download(bytes, name, mime) {
    var blob = new Blob([bytes], { type: mime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  // ---------- Q38: classic reportv2 parameter contract + deep link ----------
  // Mirrors QuickBooks' classic URL parameter names so a view can round-trip with a QuickBooks deep link.
  function reportv2Params(v) {
    var d = v.display || DISPLAY_DEFAULT;
    var p = { token: v.token, date_macro: v.dateMacro || null, low_date: v.start || null, high_date: v.end || v.asAt || null, cash_basis: v.basis === 'Cash' ? 'yes' : 'no',
      divideby1000: d.k ? 'true' : 'false', hidecents: d.cents ? 'false' : 'true', exceptzeros: d.zeros ? 'false' : 'true',
      negativenums: d.neg === 'paren' ? '2' : d.neg === 'trail' ? '3' : '1', negativered: d.red ? 'true' : 'false',
      show_header_title: d.hdr ? 'true' : 'false', show_header_range: d.hdr ? 'true' : 'false', show_header_company: d.hdr ? 'true' : 'false' };
    Object.keys(p).forEach(function (k) { if (p[k] == null) delete p[k]; });
    return p;
  }
  var MACRO = { today: 'Today', this_week: 'This Week', this_week_td: 'This Week-to-date', this_month: 'This Month', this_month_td: 'This Month-to-date', this_quarter: 'This Quarter', this_quarter_td: 'This Quarter-to-date', this_fy: 'This Fiscal Year', this_fy_td: 'This Fiscal Year-to-date', last_week: 'Last Week', last_month: 'Last Month', last_quarter: 'Last Quarter', last_fy: 'Last Fiscal Year' };
  function deepLink(token, route, presetKey) {
    if (!token) return null;
    var base = 'https://qbo.intuit.com/app/' + (route || 'reportv2') + '?token=' + encodeURIComponent(token);
    return MACRO[presetKey] ? base + '&date_macro=' + encodeURIComponent(MACRO[presetKey]) : base;
  }

  // ---------- HTML helpers ----------
  function h(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function negCls(v, d) { return d && d.red && isNeg(v) ? ' neg' : ''; }
  function isZeroLine(l) { return l.kind === 'row' && !(l.values || []).some(function (v) { return v != null && Math.abs(v) >= 0.005; }); }
  // QuickBooks statement grammar: row order exactly as returned, sub-accounts indented, bold 'Total for' rows.
  // extraCols: optional [{title, value:function(line)->number|null, fmt:'money'|'pct'}] appended (e.g. $ change, % change, % of income).
  function statement(lines, colTitles, ctx, extraCols) {
    var d = ctx.display, cur = ctx.currency, ex = extraCols || [];
    var th = colTitles.concat(ex.map(function (e) { return e.title; }));
    var out = '<table class="qb-stmt"><thead><tr>' + th.map(function (t, i) { return '<th' + (i ? ' class="num"' : '') + ' scope="col">' + h(t) + '</th>'; }).join('') + '</tr></thead><tbody>';
    lines.forEach(function (l) {
      if (!d.zeros && isZeroLine(l)) return;
      var label = l.kind === 'total' ? totalFor(l.label) : l.label;
      out += '<tr class="k-' + l.kind + (l.kind === 'row' ? ' detail-block' : '') + '"><td style="padding-left:' + (8 + l.depth * 18) + 'px">' + h(label) + '</td>';
      for (var i = 0; i < colTitles.length - 1; i++) { var v = (l.values || [])[i]; out += '<td class="num' + negCls(v, d) + '">' + (l.kind === 'header' ? '' : money(v, cur, d)) + '</td>'; }
      ex.forEach(function (e) { var v = l.kind === 'header' ? null : e.value(l); out += '<td class="num' + negCls(v, d) + '">' + (v == null ? '' : e.fmt === 'pct' ? pct(v) : money(v, cur, d)) + '</td>'; });
      out += '</tr>';
    });
    return out + '</tbody></table>';
  }
  // Sortable + filterable list table. spec: {columns:[{key,title,num,money,fmt}], rows:[{}], total:{}|null, filter:bool, empty:string}
  function grid(el, spec, ctx) {
    var st = { key: null, dir: 1, q: '' };
    function draw() {
      var rows = spec.rows.filter(function (r) { if (!st.q) return true; var q = st.q.toLowerCase(); return spec.columns.some(function (c) { return String(r[c.key] == null ? '' : r[c.key]).toLowerCase().indexOf(q) >= 0; }); });
      if (st.key) rows = rows.slice().sort(function (a, b) { var x = a[st.key], y = b[st.key]; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * st.dir; });
      function cell(c, r, tag) {
        var v = r[c.key], txt = c.fmt ? c.fmt(v, r) : c.money ? money(v, ctx.currency, ctx.display) : (v == null ? '' : v);
        return '<' + tag + ' class="' + (c.num || c.money ? 'num' : '') + (c.money ? negCls(v, ctx.display) : '') + '">' + (c.html ? txt : h(txt)) + '</' + tag + '>';
      }
      var html = (spec.filter && spec.rows.length > 8 ? '<input class="qb-filter" type="search" placeholder="Filter…" aria-label="Filter rows" value="' + h(st.q) + '">' : '') +
        '<div class="qb-scroll"><table class="qb-grid"><thead><tr>' + spec.columns.map(function (c) { return '<th scope="col" data-k="' + h(c.key) + '" class="' + (c.num || c.money ? 'num' : '') + '" aria-sort="' + (st.key === c.key ? (st.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' + h(c.title) + (st.key === c.key ? (st.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) { return '<tr>' + spec.columns.map(function (c) { return cell(c, r, 'td'); }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + spec.columns.length + '" class="muted">' + h(spec.empty || "Data appears once it's available.") + '</td></tr>') +
        '</tbody>' + (spec.total ? '<tfoot><tr class="k-total">' + spec.columns.map(function (c) { return cell(c, spec.total, 'td'); }).join('') + '</tr></tfoot>' : '') + '</table></div>';
      el.innerHTML = html;
      el.querySelectorAll('th[data-k]').forEach(function (thEl) { thEl.addEventListener('click', function () { var k = thEl.getAttribute('data-k'); st.dir = st.key === k ? -st.dir : 1; st.key = k; draw(); }); });
      var f = el.querySelector('.qb-filter'); if (f) f.addEventListener('input', function () { st.q = f.value; var pos = f.selectionStart; draw(); var g = el.querySelector('.qb-filter'); g.focus(); g.setSelectionRange(pos, pos); });
    }
    draw();
  }
  // ---------- SVG charts (no libraries; colours from CSS custom properties) ----------
  function scale(vals) { var mn = Math.min(0, Math.min.apply(null, vals)), mx = Math.max(0, Math.max.apply(null, vals)); if (mn === mx) mx = mn + 1; return { mn: mn, mx: mx }; }
  function legend(series) { return '<div class="qb-legend">' + series.map(function (s, i) { return '<span><i style="background:var(--c' + (i + 1) + ')"></i>' + h(s.name) + '</span>'; }).join('') + '</div>'; }
  // bars(el, {labels:[], series:[{name, values:[]}], title}) — grouped bars, negatives below the zero line
  function bars(el, o, ctx) {
    var W = 640, H = 220, P = 28, all = []; o.series.forEach(function (s) { all = all.concat(s.values.filter(function (v) { return v != null; })); });
    if (!all.length) { el.innerHTML = '<p class="muted">Data appears once it\'s available.</p>'; return; }
    var sc = scale(all), n = o.labels.length, gw = (W - P * 2) / Math.max(n, 1), bw = Math.max(2, (gw * 0.7) / o.series.length);
    function y(v) { return P + (H - P * 2) * (1 - (v - sc.mn) / (sc.mx - sc.mn)); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h(o.title || 'Bar chart') + '"><line x1="' + P + '" x2="' + (W - P) + '" y1="' + y(0) + '" y2="' + y(0) + '" class="axis"/>';
    o.labels.forEach(function (lb, i) {
      o.series.forEach(function (s, j) { var v = s.values[i]; if (v == null) return; var x = P + gw * i + gw * 0.15 + bw * j, y0 = y(0), y1 = y(v);
        svg += '<rect x="' + x.toFixed(1) + '" y="' + Math.min(y0, y1).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '" fill="var(--c' + (j + 1) + ')"><title>' + h(s.name + ' · ' + lb + ': ' + money(v, ctx.currency, ctx.display)) + '</title></rect>'; });
      if (n <= 16) svg += '<text x="' + (P + gw * i + gw / 2).toFixed(1) + '" y="' + (H - 8) + '" class="tick" text-anchor="middle">' + h(lb) + '</text>';
    });
    el.innerHTML = svg + '</svg>' + legend(o.series);
  }
  // line(el, {labels, series:[{name, values}], area:bool, band:{low:[], high:[], name}, title})
  function line(el, o, ctx) {
    var W = 640, H = 220, P = 28, all = []; o.series.forEach(function (s) { all = all.concat(s.values.filter(function (v) { return v != null; })); });
    if (o.band) all = all.concat(o.band.low.filter(function (v) { return v != null; }), o.band.high.filter(function (v) { return v != null; }));
    if (!all.length) { el.innerHTML = '<p class="muted">Data appears once it\'s available.</p>'; return; }
    var sc = scale(all), n = o.labels.length, step = (W - P * 2) / Math.max(n - 1, 1);
    function y(v) { return P + (H - P * 2) * (1 - (v - sc.mn) / (sc.mx - sc.mn)); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h(o.title || 'Line chart') + '"><line x1="' + P + '" x2="' + (W - P) + '" y1="' + y(0) + '" y2="' + y(0) + '" class="axis"/>';
    o.series.forEach(function (s, j) {
      var pts = s.values.map(function (v, i) { return v == null ? null : (P + step * i).toFixed(1) + ',' + y(v).toFixed(1); }).filter(Boolean);
      if (j === 0 && o.band) { var up = [], dn = []; o.band.high.forEach(function (v, i) { if (v != null && o.band.low[i] != null) { up.push((P + step * i).toFixed(1) + ',' + y(v).toFixed(1)); dn.unshift((P + step * i).toFixed(1) + ',' + y(o.band.low[i]).toFixed(1)); } }); if (up.length) svg += '<polygon points="' + up.concat(dn).join(' ') + '" fill="var(--c2)" opacity=".16"><title>' + h(o.band.name || 'Range') + '</title></polygon>'; }
      if (o.area && j === 0 && pts.length) svg += '<polygon points="' + (P).toFixed(1) + ',' + y(0).toFixed(1) + ' ' + pts.join(' ') + ' ' + (P + step * (n - 1)).toFixed(1) + ',' + y(0).toFixed(1) + '" fill="var(--c1)" opacity=".18"/>';
      svg += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--c' + (j + 1) + ')" stroke-width="2.5"' + (j ? ' stroke-dasharray="5 4"' : '') + '/>';
      s.values.forEach(function (v, i) { if (v != null) svg += '<circle cx="' + (P + step * i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3" fill="var(--c' + (j + 1) + ')"><title>' + h(s.name + ' · ' + o.labels[i] + ': ' + money(v, ctx.currency, ctx.display)) + '</title></circle>'; });
    });
    o.labels.forEach(function (lb, i) { if (n <= 13 || i % Math.ceil(n / 12) === 0) svg += '<text x="' + (P + step * i).toFixed(1) + '" y="' + (H - 8) + '" class="tick" text-anchor="middle">' + h(lb) + '</text>'; });
    el.innerHTML = svg + '</svg>' + legend(o.series) + (o.band ? '<div class="qb-legend"><span><i style="background:var(--c2);opacity:.3"></i>' + h(o.band.name || 'Range') + '</span></div>' : '');
  }
  // donut(el, {items:[{label,value}], centre:'A$72,532', title}) — top 6 + 'Other'
  function donut(el, o, ctx) {
    var items = o.items.filter(function (i) { return i.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    if (!items.length) { el.innerHTML = '<p class="muted">Data appears once it\'s available.</p>'; return; }
    if (items.length > 6) { var rest = items.slice(5); items = items.slice(0, 5).concat([{ label: '+' + rest.length + ' more', value: sum(rest.map(function (r) { return r.value; })) }]); }
    var tot = sum(items.map(function (i) { return i.value; })), a0 = -Math.PI / 2, R = 80, r = 50, cx = 100, cy = 100, svg = '<svg viewBox="0 0 200 200" role="img" aria-label="' + h(o.title || 'Donut chart') + '">';
    items.forEach(function (it, i) {
      if (it.value / tot > 0.9999) { // one slice: a full-circle arc starts and ends at the same point and draws nothing — draw a ring
        svg += '<path fill-rule="evenodd" d="M' + cx + ' ' + (cy - R) + ' A' + R + ' ' + R + ' 0 1 1 ' + cx + ' ' + (cy + R) + ' A' + R + ' ' + R + ' 0 1 1 ' + cx + ' ' + (cy - R) + 'Z M' + cx + ' ' + (cy - r) + ' A' + r + ' ' + r + ' 0 1 0 ' + cx + ' ' + (cy + r) + ' A' + r + ' ' + r + ' 0 1 0 ' + cx + ' ' + (cy - r) + 'Z" fill="var(--d' + (i + 1) + ')"><title>' + h(it.label + ': ' + money(it.value, ctx.currency, ctx.display)) + '</title></path>'; return;
      }
      var a1 = a0 + (it.value / tot) * Math.PI * 2 - 1e-6, lg = a1 - a0 > Math.PI ? 1 : 0;
      var p = [cx + R * Math.cos(a0), cy + R * Math.sin(a0), cx + R * Math.cos(a1), cy + R * Math.sin(a1), cx + r * Math.cos(a1), cy + r * Math.sin(a1), cx + r * Math.cos(a0), cy + r * Math.sin(a0)].map(function (v) { return v.toFixed(2); });
      svg += '<path d="M' + p[0] + ' ' + p[1] + ' A' + R + ' ' + R + ' 0 ' + lg + ' 1 ' + p[2] + ' ' + p[3] + ' L' + p[4] + ' ' + p[5] + ' A' + r + ' ' + r + ' 0 ' + lg + ' 0 ' + p[6] + ' ' + p[7] + 'Z" fill="var(--d' + (i + 1) + ')"><title>' + h(it.label + ': ' + money(it.value, ctx.currency, ctx.display)) + '</title></path>';
      a0 = a1 + 1e-6;
    });
    el.innerHTML = '<div class="qb-donut">' + svg + '<text x="100" y="106" text-anchor="middle" class="donut-c">' + h(o.centre || '') + '</text></svg><ul>' +
      items.map(function (it, i) { return '<li><i style="background:var(--d' + (i + 1) + ')"></i>' + h(it.label) + ': ' + money(it.value, ctx.currency, Object.assign({}, ctx.display, { cents: 0 })) + '</li>'; }).join('') + '</ul></div>';
  }
  // waterfall(el, {steps:[{label, value, total:bool}], title}) — opening -> deltas -> closing
  function waterfall(el, o, ctx) {
    var run = 0, bars2 = o.steps.map(function (s) { var from = s.total ? 0 : run, to = s.total ? s.value : run + s.value; run = to; return { label: s.label, from: from, to: to, total: s.total, v: s.value }; });
    var vals = []; bars2.forEach(function (b) { vals.push(b.from, b.to); });
    if (!vals.length) { el.innerHTML = '<p class="muted">Data appears once it\'s available.</p>'; return; }
    var W = 640, H = 220, P = 28, sc = scale(vals), gw = (W - P * 2) / bars2.length;
    function y(v) { return P + (H - P * 2) * (1 - (v - sc.mn) / (sc.mx - sc.mn)); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h(o.title || 'Waterfall') + '"><line x1="' + P + '" x2="' + (W - P) + '" y1="' + y(0) + '" y2="' + y(0) + '" class="axis"/>';
    bars2.forEach(function (b, i) { var x = P + gw * i + gw * 0.2, y0 = y(b.from), y1 = y(b.to), c = b.total ? (b.v < 0 ? 'var(--neg)' : 'var(--c1)') : b.v < 0 ? 'var(--neg)' : 'var(--c2)';
      svg += '<rect x="' + x.toFixed(1) + '" y="' + Math.min(y0, y1).toFixed(1) + '" width="' + (gw * 0.6).toFixed(1) + '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '" fill="' + c + '"><title>' + h(b.label + ': ' + money(b.v, ctx.currency, ctx.display)) + '</title></rect><text x="' + (x + gw * 0.3).toFixed(1) + '" y="' + (H - 8) + '" class="tick" text-anchor="middle">' + h(b.label) + '</text>'; });
    el.innerHTML = svg + '</svg>';
  }
  // Attach the comparison-period value to each line (matched by section path + label). Accounts with no activity in the
  // comparison period are absent from QuickBooks' response, so a missing match is 0 for rows. Returns {lines, onlyInCompare:[labels]}.
  function mergeCompare(mainRep, cmpRep) {
    var a = walk(mainRep), b = cmpRep ? walk(cmpRep) : [], key = function (l) { return l.kind + '|' + l.path.join('>') + '|' + l.label; }, map = {}, seen = {};
    b.forEach(function (l) { map[key(l)] = l; });
    var lines = a.map(function (l) { var k = key(l), c = map[k]; seen[k] = 1; return Object.assign({}, l, { cmp: l.kind === 'header' ? null : c ? val(c) : 0 }); });
    return { lines: lines, onlyInCompare: b.filter(function (l) { return l.kind === 'row' && !seen[key(l)] && val(l); }).map(function (l) { return l.label; }) };
  }
  function compareCols(title) {
    return [{ title: title || 'Comparison', value: function (l) { return l.cmp; } },
      { title: '$ Change', value: function (l) { return l.cmp == null ? null : Math.round((val(l) - l.cmp) * 100) / 100; } },
      { title: '% Change', fmt: 'pct', value: function (l) { return l.cmp ? (val(l) - l.cmp) / Math.abs(l.cmp) : null; } }];
  }
  // Every section total equals the sum of its direct children (Data rows + nested section totals), per numeric column.
  // Returns {checked, failed:[label]} — QuickBooks 'Total for X = Σ rows' check for any statement.
  function sectionTies(rep, tol) {
    var res = { checked: 0, failed: [] };
    function rec(rows) {
      (rows || []).forEach(function (r) {
        if (!(r.Rows && r.Rows.Row)) return;
        rec(r.Rows.Row);
        if (!r.Summary) return;
        var tot = cd(r.Summary).slice(1).map(num), acc = tot.map(function () { return 0; }), any = false;
        r.Rows.Row.forEach(function (c) { var v = c.ColData ? cd(c).slice(1).map(num) : c.Summary ? cd(c.Summary).slice(1).map(num) : null; if (!v) return; any = true; v.forEach(function (x, i) { if (x != null) acc[i] += x; }); });
        if (!any) return;
        var hdr = cd(r.Header)[0] || cd(r.Summary)[0] || 'section';
        if (r.Header) { var own = cd(r.Header).slice(1).map(num); own.forEach(function (x, i) { if (x != null) acc[i] += x; }); }
        res.checked++;
        tot.forEach(function (t, i) { if (t != null && !near(t, Math.round(acc[i] * 100) / 100, tol == null ? 0.05 : tol)) { if (res.failed.indexOf(hdr) < 0) res.failed.push(hdr); } });
      });
    }
    rec(rep && rep.Rows && rep.Rows.Row);
    return res;
  }
  // BAS labels from the AU GST Summary (TaxSummary). Label text per QuickBooks' classic GST Summary Report.
  // Returns null values when a label is not present — never derived from other reports.
  function bas(rep) {
    var lines = walk(rep), pick = function (re) { for (var i = 0; i < lines.length; i++) if (re.test(lines[i].label) && lines[i].kind !== 'header') return val(lines[i]); return null; };
    return { lines: lines, net: pick(/^net amount for g1/i), tax: pick(/^tax amount for g1/i), free: pick(/^gst[- ]?free sales/i), g1: pick(/^g1 /i),
      a1: pick(/^1a /i), b1: pick(/^1b /i), a8: pick(/^8a /i), b8: pick(/^8b /i), nine: pick(/^9 /i),
      found: lines.some(function (l) { return /^(g1|1a|1b|9) /i.test(l.label); }) };
  }
  function kpis(items, ctx) { // [{label, value, delta:number|null (fraction), money:true|false, text}]
    return '<div class="qb-kpis">' + items.map(function (k) {
      var v = k.text != null ? h(k.text) : k.money === false ? h(k.value == null ? 'N/A' : k.value) : (k.value == null ? 'N/A — not in source' : money(k.value, ctx.currency, ctx.display));
      var chip = k.delta == null || !isFinite(k.delta) ? '' : '<span class="chip ' + (k.delta >= 0 ? 'up' : 'down') + '">' + (k.delta >= 0 ? '▲ ' : '▼ ') + pct(Math.abs(k.delta), 0) + '</span>';
      return '<div class="qb-kpi"><div class="lbl">' + h(k.label) + '</div><div class="val' + negCls(k.value, ctx.display) + '">' + v + '</div>' + chip + (k.sub ? '<div class="sub">' + h(k.sub) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  // ---------- the report controller ----------
  // cfg: {title, token, route, kind:'period'|'asat', inputs:{start,end,asAt,basis,columnsBy,cmpStart,cmpEnd,cmpAsAt,persona,display}, defaults:{<declared>:value},
  //       uses:{bindingId:[declared input names]}, primary:'bindingId', company:'company_info', prefs:'prefs', tools:{bindingId:'tool name'},
  //       columnsBy:[[value,label]], compare:true, enums:[{input,label,options:[[v,l]] or function(inputs),num,disp}], views:[[key,label]], render(ctx)->{checks,na,notes,title,period}, excel(ctx)->[sheets]}
  // A report on another connector (Employment Hero Payroll) also sets: friendly:{code:message}, mechanism, prepared, footer, fy:{month,source},
  //       clients(data)->[[id,name]] with inputs.client (the client selector lists them and refetches), clientTitle, clientNote, noCompany, country,
  //       period(data)->{start,end} (a snapshot's period, read from the data).
  // Company picker (LIB-002): inputs.company names the input every QuickBooks binding sends as qbo_realm_id ('' = the connection's
  //       default company), and companies (default 'companies') the list_companies binding that fills the Client box.
  // personaInDisplay: Detail level is kept in display.w, for a report whose 8 inputs are all taken (no persona input).
  var FRIENDLY = { needs_connection: 'Connect QuickBooks (Settings → Connections) to see this data.', connection_unavailable: 'QuickBooks is temporarily unavailable — press Refresh to try again.', tool_not_found: 'This QuickBooks report is not available on the connected connector.', tool_error: 'QuickBooks returned an error for this section.', invalid_inputs: 'One of the report controls has an invalid value.' };
  var MECHANISM = 'quickbooks-accounting connector — mySMB custom MCP on the QuickBooks Online Accounting API v3 (AGT-003)';
  function app(cfg) {
    var MH = window.MyHubReport, live = !!(MH && MH.mode !== 'snapshot');
    var I = cfg.inputs || {}, S = { inputs: Object.assign({}, cfg.defaults), data: {}, errors: {}, fetchedAt: null, first: true, busy: 0 };
    var FR = Object.assign({}, FRIENDLY, cfg.friendly || {}), MECH = cfg.mechanism || MECHANISM;
    var $ = function (id) { return document.getElementById(id); };
    function disp() { return readDisplay(I.display ? S.inputs[I.display] : ''); }
    function setDisp(patch) { if (!I.display) return; var d = disp(), k; for (k in patch) d[k] = patch[k]; S.inputs[I.display] = writeDisplay(d); }
    function fy() { return cfg.fy || fiscalStart(S.data[cfg.company], S.data[cfg.prefs]); }
    // Client selector: QuickBooks gives one company (CompanyInfo); cfg.clients lists several (payroll businesses), chosen by inputs.client ('' = the first).
    function clients() { return cfg.clients ? cfg.clients(S.data) || [] : null; }
    function client() {
      var cl = clients(); if (!cl) return companyInfo(S.data[cfg.company]);
      var cur = I.client ? S.inputs[I.client] : '', m = cl.filter(function (x) { return String(x[0]) === String(cur); })[0] || (!cur && cl[0]);
      return m ? { name: m[1], country: cfg.country || null } : null;
    }
    // The companies this QuickBooks connection reaches (list_companies), when the report has a company input. null = the one
    // company of the connection, named by CompanyInfo (a connection made before multi-company support, or the list failed).
    var CO = I.company && (cfg.companies || 'companies');
    function cos() {
      var v = CO && S.data[CO], l = v && v.companies, cur = S.inputs[I.company] || v && v.defaultRealmId;
      if (!l || !l.length) return null;
      // a saved report's company that this connection no longer reaches: name it, never silently show another company
      if (!l.some(function (c) { return c.realmId == cur; })) l = [{ realmId: cur, status: 'missing' }].concat(l);
      return { l: l, cur: cur };
    }
    function persona() { return I.persona ? S.inputs[I.persona] : cfg.personaInDisplay ? disp().w || 'Bookkeeper' : 'Bookkeeper'; }
    function err(id) { var e = S.errors[id]; return e ? (FR[e.code] || e.message || 'Unavailable') + (e.code === 'tool_error' && e.message ? ' (' + e.message + ')' : '') : null; }
    function announce() { if (MH && live) MH.setInputs(Object.assign({}, S.inputs)); }
    function status(t) { var el = $('qb-status'); if (el) el.textContent = t || ''; }
    function requery(changed) {
      if (!MH || !live) { render(); return Promise.resolve(); } // snapshot: display-only inputs still redraw
      // Another company: every binding but the company list reloads, for that company only.
      var other = CO && changed && changed.indexOf(I.company) >= 0;
      var ids = other ? Object.keys(Object.assign({}, cfg.tools, S.data, S.errors)).filter(function (id) { return id != CO; })
        : Object.keys(cfg.uses || {}).filter(function (id) { return !changed || (cfg.uses[id] || []).some(function (n) { return changed.indexOf(n) >= 0; }); });
      if (!ids.length) { render(); return Promise.resolve(); }
      S.busy++; status('Loading…'); var inputs = Object.assign({}, S.inputs); S.req = S.req || {};
      return Promise.all(ids.map(function (id) {
        var tok = S.req[id] = (S.req[id] || 0) + 1, latest = function () { return S.req[id] === tok; }; // a slower, older reload never overwrites a newer one
        return MH.getData(id, inputs).then(function (v) { if (latest()) { S.data[id] = v; delete S.errors[id]; } }, function (e) { if (latest()) S.errors[id] = { code: (e && e.code) || 'tool_error', message: (e && e.message) || String(e) }; });
      })).then(function () {
        S.fetchedAt = new Date().toISOString(); S.busy--; status('');
        // its financial year may differ: relative presets ("This financial year to date") roll to the new company's year
        var roll = other && rollPresets(); if (roll) return change(roll);
        render();
      });
    }
    function change(patch, dispPatch) {
      var changed = [], k;
      for (k in patch) if (k && S.inputs[k] !== patch[k]) { S.inputs[k] = patch[k]; changed.push(k); }
      if (dispPatch) setDisp(dispPatch);
      if (cfg.derive) { var dv = cfg.derive(Object.assign({}, S.inputs), fy().month, disp()) || {}; for (k in dv) if (S.inputs[k] !== dv[k]) { S.inputs[k] = dv[k]; changed.push(k); } }
      var d = disp();
      if (cfg.compare && d.c !== 'none') { // keep the comparison window aligned with the main window
        if (I.cmpStart && I.start && d.c !== 'custom') { var c = compare(S.inputs[I.start], S.inputs[I.end], d.c, fy().month); if (S.inputs[I.cmpStart] !== c.start || S.inputs[I.cmpEnd] !== c.end) { S.inputs[I.cmpStart] = c.start; S.inputs[I.cmpEnd] = c.end; changed.push(I.cmpStart, I.cmpEnd); } }
        if (I.cmpAsAt && I.asAt && d.c !== 'custom') { var ca = compareAsAt(S.inputs[I.asAt], d.c); if (S.inputs[I.cmpAsAt] !== ca) { S.inputs[I.cmpAsAt] = ca; changed.push(I.cmpAsAt); } }
      }
      announce();
      if (changed.length) return requery(changed);
      render(); return Promise.resolve();
    }
    function compareAsAt(asAtIso, mode) { var x = parse(asAtIso); return mode === 'prev_year' ? iso(D(x.getUTCFullYear() - 1, x.getUTCMonth() + 1, Math.min(x.getUTCDate(), eom(x.getUTCFullYear() - 1, x.getUTCMonth() + 1).getUTCDate()))) : iso(eom(x.getUTCFullYear(), x.getUTCMonth())); }
    // Rolling presets: a saved 'This financial year to date' report must mean today's FY-to-date when reopened.
    function rollPresets() {
      if (!live) return null; var d = disp(), p = {}, f = fy().month;
      if (I.start && d.p && d.p !== 'custom') { var r = preset(d.p, f); if (r && (r.start !== S.inputs[I.start] || r.end !== S.inputs[I.end])) { p[I.start] = r.start; p[I.end] = r.end; } }
      if (I.asAt && d.a && d.a !== 'custom') { var a = asAt(d.a, f); if (a && a !== S.inputs[I.asAt]) p[I.asAt] = a; }
      if (cfg.roll) { var cr = cfg.roll(Object.assign({}, S.inputs), f, d) || {}, k2; for (k2 in cr) if (cr[k2] !== S.inputs[k2]) p[k2] = cr[k2]; }
      return Object.keys(p).length ? p : null;
    }
    // In snapshot mode the embedded data carries its own period: read it from the primary report Header.
    function adoptHeader() {
      if (!live && cfg.period) { var pr = cfg.period(S.data) || {}; if (I.start && pr.start) S.inputs[I.start] = pr.start; if (I.end && pr.end) S.inputs[I.end] = pr.end; } // non-QuickBooks data: cfg.period reads it
      var hd = header(S.data[cfg.primary]); if (!hd || !hd.ReportName) return;
      if (!live) {
        if (I.start && hd.StartPeriod) S.inputs[I.start] = hd.StartPeriod;
        if (I.end && hd.EndPeriod && cfg.headerEnd !== false) S.inputs[I.end] = hd.EndPeriod;
        if (I.asAt && hd.EndPeriod) S.inputs[I.asAt] = hd.EndPeriod;
        if (I.basis && (hd.ReportBasis === 'Cash' || hd.ReportBasis === 'Accrual')) S.inputs[I.basis] = hd.ReportBasis;
      }
    }
    function opt(list, cur) { return list.map(function (o) { return '<option value="' + h(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + h(o[1]) + '</option>'; }).join(''); }
    function PV(p) { return p === 'Executive' ? 'Client' : p === 'Practitioner' ? 'Bookkeeper' : p; }
    // the comparison column's label for Custom dates: the exact days typed in
    function cmpLabel() { var dl = function (v) { var x = parse(v); return x.getUTCDate() + ' ' + MON[x.getUTCMonth()].slice(0, 3) + ' ' + x.getUTCFullYear(); }; return I.cmpStart ? dl(S.inputs[I.cmpStart]) + ' – ' + dl(S.inputs[I.cmpEnd]) : I.cmpAsAt ? dl(S.inputs[I.cmpAsAt]) : null; }
    function controls() {
      var el = $('qb-controls'); if (!el) return; var d = disp(), ci = client(), cl = clients(), co = cos(), dis = live ? '' : ' disabled', x = '';
      if (cl && cl.length) x += '<label class="ctl">Client<select id="qb-client" title="' + h(cfg.clientTitle || '') + '"' + (live && I.client && cl.length > 1 ? '' : ' disabled') + '>' + opt(cl, (I.client && S.inputs[I.client]) || cl[0][0]) + '</select></label>';
      else if (co) x += '<label class="ctl">Client<select id="qb-client" title="Companies on this QuickBooks connection"' + (live && co.l.length > 1 ? '' : ' disabled') + '>' + opt(co.l.map(function (c) {
        return [c.realmId, (c.realmId == co.cur && ci && ci.name || c.name || 'QuickBooks company ' + c.realmId) + ({ missing: ' (not on this connection)', reconnect_required: ' (reconnect needed)' }[c.status] || '')];
      }), co.cur) + '</select></label>';
      else x += '<label class="ctl">Client<select id="qb-client"><option>' + h((ci && ci.name) || 'Connected QuickBooks company') + '</option></select></label>';
      if (I.start) x += '<label class="ctl">Report period<select id="qb-preset"' + dis + '>' + opt(cfg.presets || PRESETS, d.p) + '</select></label><label class="ctl">From<input type="date" id="qb-from" value="' + h(S.inputs[I.start]) + '"' + dis + '></label><label class="ctl">To<input type="date" id="qb-to" value="' + h(S.inputs[I.end]) + '"' + dis + '></label>';
      if (I.asAt) x += '<label class="ctl">As of<select id="qb-asat-preset"' + dis + '>' + opt(ASAT, d.a) + '</select></label><label class="ctl">Date<input type="date" id="qb-asat" value="' + h(S.inputs[I.asAt]) + '"' + dis + '></label>';
      if (I.basis) x += '<fieldset class="ctl seg"' + dis + '><legend>Accounting method</legend>' + ['Cash', 'Accrual'].map(function (b) { return '<label><input type="radio" name="qb-basis" value="' + b + '"' + (S.inputs[I.basis] === b ? ' checked' : '') + dis + '>' + b + '</label>'; }).join('') + '</fieldset>';
      if (I.columnsBy && cfg.columnsBy) x += '<label class="ctl">Display columns by<select id="qb-cols"' + dis + '>' + opt(cfg.columnsBy, S.inputs[I.columnsBy]) + '</select></label>';
      if (cfg.compare) x += '<label class="ctl">Compare to<select id="qb-cmp"' + dis + '>' + opt((I.asAt ? [['none', 'None'], ['prev_period', 'Previous month end'], ['prev_year', 'Previous year']] : [['none', 'None'], ['prev_period', 'Previous period'], ['prev_year', 'Previous year'], ['ytd', 'Year-to-date']]).concat(I.cmpStart || I.cmpAsAt ? [['custom', 'Custom dates']] : []), d.c) + '</select></label>';
      // Custom dates: the comparison period is typed in (decision D15), not derived from the report period
      if (cfg.compare && d.c === 'custom') x += I.cmpStart ? '<label class="ctl">Compare from<input type="date" id="qb-cmp-from" value="' + h(S.inputs[I.cmpStart]) + '"' + dis + '></label><label class="ctl">to<input type="date" id="qb-cmp-to" value="' + h(S.inputs[I.cmpEnd]) + '"' + dis + '></label>'
        : I.cmpAsAt ? '<label class="ctl">Compare with<input type="date" id="qb-cmp-asat" value="' + h(S.inputs[I.cmpAsAt]) + '"' + dis + '></label>' : '';
      (cfg.enums || []).forEach(function (e, i) { var rq = Object.keys(cfg.uses || {}).some(function (id) { return (cfg.uses[id] || []).indexOf(e.input) >= 0; }); x += '<label class="ctl">' + h(e.label) + '<select id="qb-enum-' + i + '"' + (rq ? dis : '') + '>' + opt(typeof e.options === 'function' ? e.options(S.inputs) : e.options, S.inputs[e.input]) + '</select></label>'; });
      if (cfg.views) x += '<label class="ctl">Report<select id="qb-view">' + opt(cfg.views, d.v || cfg.views[0][0]) + '</select></label>';
      // Two views (Reporting Library decision D1): Summary for clients and executives, Detail for bookkeepers and practitioners.
      // The stored value keeps the persona names (Executive shows as Summary, Practitioner as Detail).
      if (I.persona || cfg.personaInDisplay) x += '<label class="ctl">Detail level<select id="qb-persona">' + opt([['Client', 'Summary (client, executive)'], ['Bookkeeper', 'Detail (bookkeeper, practitioner)']], PV(persona())) + '</select></label>';
      x += '<details class="ctl customise"><summary>Customise</summary><div class="cz">' +
        '<label><input type="checkbox" id="qb-cents"' + (d.cents ? ' checked' : '') + '> Show cents</label><label><input type="checkbox" id="qb-k"' + (d.k ? ' checked' : '') + '> Divide by 1000</label>' +
        '<label><input type="checkbox" id="qb-zeros"' + (d.zeros ? '' : ' checked') + '> Except zero amounts</label><label>Negative numbers<select id="qb-neg">' + opt([['minus', '-100'], ['paren', '(100)'], ['trail', '100-']], d.neg) + '</select></label>' +
        '<label><input type="checkbox" id="qb-red"' + (d.red ? ' checked' : '') + '> Show in red</label><label><input type="checkbox" id="qb-hdr"' + (d.hdr ? ' checked' : '') + '> Header</label><label><input type="checkbox" id="qb-ftr"' + (d.ftr ? ' checked' : '') + '> Footer</label>' +
        '<label>View<select id="qb-dens">' + opt([['compact', 'Compact'], ['100', '100%']], d.dens) + '</select></label><label>Style<select id="qb-style">' + opt([['qbo', 'QuickBooks look'], ['mysmb', 'mySMB house style']], d.style) + '</select></label>' +
        '<label>Brand colour<input type="color" id="qb-brand" value="' + h(HEX.test(d.b) ? d.b : '#2ca01c') + '"></label><label>&nbsp;<button type="button" id="qb-brand-reset"' + (HEX.test(d.b) ? '' : ' disabled') + '>Use QuickBooks branding</button></label></div></details>';
      x += '<div class="ctl btns"><button type="button" id="qb-pdf">Download PDF</button><button type="button" id="qb-xlsx">Download Excel</button>' + (cfg.token ? '<a id="qb-open" target="_blank" rel="noopener" href="' + h(deepLink(cfg.token, cfg.route, d.p)) + '">Open in QuickBooks</a>' : '') + '</div>';
      el.innerHTML = x; wire();
    }
    function on(id, ev, fn) { var e = $(id); if (e) e.addEventListener(ev, fn); }
    function wire() {
      on('qb-preset', 'change', function () { var k = this.value, r = preset(k, fy().month), p = {}; if (r) { p[I.start] = r.start; p[I.end] = r.end; } change(p, { p: k }); });
      on('qb-from', 'change', function () { var p = {}; p[I.start] = this.value; change(p, { p: 'custom' }); });
      on('qb-to', 'change', function () { var p = {}; p[I.end] = this.value; change(p, { p: 'custom' }); });
      on('qb-asat-preset', 'change', function () { var k = this.value, a = asAt(k, fy().month), p = {}; if (a) p[I.asAt] = a; change(p, { a: k }); });
      on('qb-asat', 'change', function () { var p = {}; p[I.asAt] = this.value; change(p, { a: 'custom' }); });
      document.querySelectorAll('input[name="qb-basis"]').forEach(function (r) { r.addEventListener('change', function () { var p = {}; p[I.basis] = this.value; change(p); }); });
      on('qb-cols', 'change', function () { var p = {}; p[I.columnsBy] = this.value; change(p); });
      on('qb-cmp', 'change', function () { change({}, { c: this.value }); });
      on('qb-cmp-from', 'change', function () { var p = {}; p[I.cmpStart] = this.value; change(p); });
      on('qb-cmp-to', 'change', function () { var p = {}; p[I.cmpEnd] = this.value; change(p); });
      on('qb-cmp-asat', 'change', function () { var p = {}; p[I.cmpAsAt] = this.value; change(p); });
      // another client: its own employees; another QuickBooks company: every binding reloads for it
      on('qb-client', 'change', function () { var p = {}, k = I.client || CO && I.company; if (k) { p[k] = this.value; change(p, { x: '' }); } });
      (cfg.enums || []).forEach(function (e, i) { on('qb-enum-' + i, 'change', function () { var p = {}; p[e.input] = e.num ? Number(this.value) : this.value; change(p, e.disp); }); });
      on('qb-view', 'change', function () { change({}, { v: this.value }); });
      on('qb-persona', 'change', function () { var p = {}; if (I.persona) { p[I.persona] = this.value; change(p); } else change({}, { w: this.value }); });
      [['qb-cents', 'cents'], ['qb-k', 'k'], ['qb-red', 'red'], ['qb-hdr', 'hdr'], ['qb-ftr', 'ftr']].forEach(function (c) { on(c[0], 'change', function () { var p = {}; p[c[1]] = this.checked ? 1 : 0; change({}, p); }); });
      on('qb-zeros', 'change', function () { change({}, { zeros: this.checked ? 0 : 1 }); });
      on('qb-neg', 'change', function () { change({}, { neg: this.value }); });
      on('qb-dens', 'change', function () { change({}, { dens: this.value }); });
      on('qb-style', 'change', function () { change({}, { style: this.value }); });
      on('qb-brand', 'change', function () { if (HEX.test(this.value)) change({}, { b: this.value.toLowerCase() }); });
      on('qb-brand-reset', 'click', function () { change({}, { b: '' }); });
      on('qb-pdf', 'click', function () { window.print(); });
      on('qb-xlsx', 'click', function () { exportXlsx(); });
    }
    function ctx() {
      var d = disp(), ci = client(), f = fy();
      return { data: S.data, errors: S.errors, err: err, inputs: S.inputs, I: I, display: d, view: d.v || (cfg.views ? cfg.views[0][0] : ''), compareMode: cfg.compare ? d.c : 'none', compareLabel: cfg.compare && d.c === 'custom' ? cmpLabel() : null,
        persona: persona(), company: ci && ci.name, country: ci && ci.country, fy: f, currency: homeCurrency(S.data[cfg.prefs], S.data[cfg.primary]), live: live,
        fetchedAt: S.fetchedAt, lines: function (id) { return walk(S.data[id]); }, body: $('qb-body'), change: change, disp: disp, today: iso(today()) };
    }
    var last = { checks: [], na: [], notes: [] };
    function render() {
      var c = ctx(), d = c.display, root = document.documentElement;
      root.classList.toggle('style-mysmb', d.style === 'mysmb'); root.classList.toggle('dens-compact', d.dens === 'compact');
      root.classList.toggle('brand-custom', applyBrand(root, d.style === 'mysmb' ? '' : d.b));
      document.body.classList.toggle('persona-summary', c.persona === 'Client' || c.persona === 'Executive');
      document.body.classList.toggle('persona-detail', !(c.persona === 'Client' || c.persona === 'Executive'));
      controls();
      var out = {};
      try { out = cfg.render(c) || {}; } catch (e) { if (c.body) c.body.innerHTML = '<p class="qb-err">This report could not render: ' + h(e.message) + '</p>'; out = { checks: [{ name: 'Report rendered', pass: false, detail: e.message }] }; }
      last = { checks: out.checks || [], na: out.na || [], notes: out.notes || [] };
      // Not connected: always say so at the top of the report, whichever view is showing.
      var nc = Object.keys(S.errors).some(function (id) { return S.errors[id] && S.errors[id].code === 'needs_connection'; });
      if (nc && c.body && c.body.textContent.indexOf(FR.needs_connection) < 0) { var dv = document.createElement('div'); dv.className = 'qb-banner fail'; dv.textContent = FR.needs_connection; c.body.insertBefore(dv, c.body.firstChild); }
      // A failed data source is never silent: it turns the banner red even when the report's own checks still pass.
      Object.keys(S.errors).forEach(function (id) {
        if (id === cfg.company || id === cfg.prefs || id === CO) return; // no company list: the Client box names the one company
        if (/tax_summary/.test((cfg.tools || {})[id] || '') && gstUS(c, [id])) { if (last.na.indexOf(GST_US_NA) < 0) last.na.push(GST_US_NA); return; } // US company: N/A, not red
        var msg = err(id);
        if (last.checks.some(function (k) { return k.pass === false && k.detail === msg; })) return;
        last.checks.unshift({ name: 'Data loaded: ' + ((cfg.tools || {})[id] || id), pass: false, detail: msg });
      });
      // no company list: the figures are still this company's, so say so without turning the banner red
      if (CO && S.errors[CO]) last.checks.push({ name: 'Company list (list_companies)', info: true, detail: err(CO) });
      var hd = $('qb-head');
      if (hd) { hd.hidden = !d.hdr || !!cfg.noHead; var per = out.period || (I.start ? periodLine(S.inputs[I.start], S.inputs[I.end]) : I.asAt ? asOfLine(S.inputs[I.asAt]) : ''); hd.innerHTML = '<div class="co">' + h(c.company || 'N/A — not in source') + '</div><div class="ti">' + h(out.title || cfg.title) + '</div><div class="pe">' + h(per) + '</div><div class="qb-src"><i aria-hidden="true"></i>' + h(cfg.prepared || 'Prepared from QuickBooks Online') + '</div>'; }
      var ft = $('qb-foot'), fs = footerStamp(I.basis ? S.inputs[I.basis] : (header(S.data[cfg.primary]).ReportBasis || 'Accrual'), S.fetchedAt);
      if (ft) { ft.hidden = !d.ftr; ft.textContent = cfg.footer ? cfg.footer + fs.slice(fs.indexOf(' | ')) : fs; }
      banner(c); sources(c);
    }
    function banner(c) {
      var el = $('qb-banner'); if (!el) return; var ch = last.checks, isInfo = function (k) { return !!k.info; }, fails = ch.filter(function (k) { return k.pass === false; }), done = ch.filter(function (k) { return k.pass === true; });
      var nInfo = ch.filter(isInfo).length, nNA = ch.filter(function (k) { return k.pass == null && !isInfo(k); }).length, real = ch.length - nInfo;
      var none = !fails.length && !done.length && ch.length > 0; // nothing could be checked: say so, never a green tick
      // information lines and N/A checks are listed but not counted in 'x/y passed', so a clean report never reads as a failure
      var extra = (nNA ? ' · ' + nNA + ' N/A' : '') + (nInfo ? ' · ' + nInfo + ' for information' : '');
      el.className = 'qb-banner ' + (fails.length ? 'fail' : none ? 'na' : 'pass');
      el.innerHTML = '<strong>' + (fails.length ? '⚠ Validation: ' + fails.length + ' check' + (fails.length > 1 ? 's' : '') + ' failed' + (done.length ? ' · ' + done.length + ' passed' : '') + extra :
        none ? (real ? '– Validation: no check could run (' + nNA + ' N/A' + (nInfo ? ' · ' + nInfo + ' for information' : '') + ')' : 'ℹ Validation: ' + nInfo + ' line' + (nInfo > 1 ? 's' : '') + ' for information') :
        '✓ Validation: ' + done.length + '/' + done.length + ' check' + (done.length > 1 ? 's' : '') + ' passed' + extra) + '</strong>' +
        ' · Data as of ' + h(S.fetchedAt ? new Date(S.fetchedAt).toLocaleString('en-AU') : '—') + (live ? '' : ' · Snapshot: figures frozen at capture time') +
        ' · Financial year starts ' + h(MONTHS[c.fy.month - 1]) + ' (' + h(c.fy.source) + ')' +
        '<ul>' + ch.map(function (k) { return '<li class="' + (k.pass === false ? 'bad' : k.pass === true ? 'ok' : isInfo(k) ? 'na info' : 'na') + '">' + (k.pass === false ? '✗ ' : k.pass === true ? '✓ ' : isInfo(k) ? 'ℹ ' : '– ') + h(k.name) + (k.detail ? ' — ' + h(k.detail) : '') + '</li>'; }).join('') + '</ul>';
    }
    function sources(c) {
      var el = $('qb-sources'); if (!el) return; var t = Object.assign({}, cfg.tools), co = cos(); if (CO) t[CO] = 'list_companies';
      var items = Object.keys(t).map(function (id) { return h(t[id]) + (!S.errors[id] ? '' : /tax_summary/.test(t[id]) && gstUS(c, [id]) ? ' — N/A (US company: sales tax, no GST)' : ' — <span class="qb-err">' + h(err(id)) + '</span>'); });
      var na = last.na.slice(); if (!c.company) na.unshift(cfg.noCompany || 'Company name (CompanyInfo returned no name)');
      el.innerHTML = '<h2>Sources &amp; limitations</h2><ul><li>Mechanism: ' + h(MECH) + '</li><li>Tool calls: ' + items.join(' · ') + '</li>' +
        '<li>Basis: ' + h(I.basis ? S.inputs[I.basis] : 'n/a') + ' · Currency: ' + h(c.currency) + ' · Client: ' + h(c.company || 'N/A — not in source') + ' ' + h(cfg.clientNote || (co ? '(QuickBooks company ' + co.cur + ')' : '(the connection\'s default company)')) + '</li>' +
        (c.fy.source.indexOf('Fallback') === 0 ? '<li class="qb-err">Financial-year start could not be read from QuickBooks; assumed 1 July (Australia). Adjust the dates if this is wrong.</li>' : '') +
        last.notes.map(function (n) { return '<li>' + h(n) + '</li>'; }).join('') +
        (na.length ? '<li>N/A — not in source: ' + na.map(h).join('; ') + '</li>' : '') + '<li>Decision support only — not audit, tax or legal advice.</li></ul>';
    }
    function exportXlsx() {
      var c = ctx(), sheets = [];
      try { sheets = (cfg.excel && cfg.excel(c)) || []; } catch (e) { sheets = [{ name: 'Error', rows: [['Excel export failed: ' + e.message]] }]; }
      sheets.push({ name: 'Validation', rows: [[{ v: 'Check', s: 'bold' }, { v: 'Result', s: 'bold' }, { v: 'Detail', s: 'bold' }]].concat(last.checks.map(function (k) { return [k.name, k.pass === true ? 'Pass' : k.pass === false ? 'FAIL' : 'N/A', k.detail || '']; })), widths: [60, 10, 60] });
      var pr = reportv2Params({ token: cfg.token, start: I.start && S.inputs[I.start], end: I.end && S.inputs[I.end], asAt: I.asAt && S.inputs[I.asAt], basis: I.basis && S.inputs[I.basis], display: c.display });
      sheets.push({ name: 'Parameters', rows: [[{ v: 'Parameter', s: 'bold' }, { v: 'Value', s: 'bold' }]].concat(Object.keys(pr).map(function (k) { return [k, String(pr[k])]; })).concat([[], ['Data as of', S.fetchedAt || ''], ['Source', MECH]]), widths: [28, 60] });
      var name = [(c.company || 'QuickBooks'), cfg.title, (I.start ? S.inputs[I.start] + ' to ' + S.inputs[I.end] : I.asAt ? 'as of ' + S.inputs[I.asAt] : '')].join(' - ').replace(/[\\\/:*?"<>|]+/g, ' ');
      download(xlsx(sheets, c.currency), name + '.xlsx');
    }
    function boot(bundle) {
      // The platform says which input values this bundle ran at (a template copy whose manifest defaults differ from this
      // config's, a snapshot captured at the reader's inputs): take them, so the controls and header match the figures.
      var bi = bundle.inputs, k0; if (bi && typeof bi === 'object') for (k0 in bi) if (Object.prototype.hasOwnProperty.call(S.inputs, k0)) S.inputs[k0] = bi[k0];
      S.data = Object.assign({}, bundle.data || {}); S.errors = Object.assign({}, bundle.errors || {}); S.fetchedAt = bundle.fetchedAt || null;
      adoptHeader(); status('');
      if (S.first) { S.first = false; var roll = rollPresets(); if (roll) { change(roll); return; } announce(); }
      render();
    }
    if (!MH) { status('Open this report in mySMB to load QuickBooks data.'); return { state: S }; }
    MyHubReport.onData(boot);
    if (MH.onRefresh) MH.onRefresh(function () { status('Refreshing…'); });
    if (MH.onThemeChange) MH.onThemeChange(function () { render(); });
    return { state: S, change: change, render: render, exportXlsx: exportXlsx, ctx: ctx };
  }

  return { gstConfirmed: gstConfirmed, gstUS: gstUS, GST_UNCONFIRMED: GST_UNCONFIRMED, cashEnd: cashEnd, bankCash: bankCash, GST_LIAB_RE: GST_LIAB_RE, taxAgency: taxAgency, CF_END_RE: CF_END_RE, CF_BEG_RE: CF_BEG_RE, CF_INC_RE: CF_INC_RE, NI_RE: NI_RE, bsParts: bsParts, applyBrand: applyBrand, bas: bas, sectionTies: sectionTies, fyStartOf: function (isoDate, m) { return iso(fyStartOf(parse(isoDate), m)); }, mergeCompare: mergeCompare, compareCols: compareCols, h: h, statement: statement, grid: grid, bars: bars, line: line, donut: donut, waterfall: waterfall, kpis: kpis, app: app, MONTHS: MONTHS, iso: iso, parse: parse, eom: eom, addDays: addDays,
    num: num, cols: cols, walk: walk, find: find, val: val, header: header, noData: noData, totalFor: totalFor, near: near, sum: sum,
    companyInfo: companyInfo, fiscalStart: fiscalStart, homeCurrency: homeCurrency, symbol: symbol,
    DISPLAY_DEFAULT: DISPLAY_DEFAULT, readDisplay: readDisplay, writeDisplay: writeDisplay, money: money, pct: pct, isNeg: isNeg,
    PRESETS: PRESETS, preset: preset, ASAT: ASAT, asAt: asAt, compare: compare, periodLine: periodLine, asOfLine: asOfLine, footerStamp: footerStamp, freshest: freshest,
    xlsx: xlsx, sheetFromLines: sheetFromLines, download: download, reportv2Params: reportv2Params, deepLink: deepLink, MACRO: MACRO };
})();
if (typeof module !== 'undefined') module.exports = QB;
