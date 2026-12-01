// Unpaid & Aged Accounts (ua, an added report beside P08 / P09) against the ledger (ledger.js): receivables and payables side by
// side, aged by due date, each side tied to its control account on the Trial Balance; the review-only email draft per contact.
// node test-ua.js
const { run } = require('./harness.js'); const L = require('./ledger.js'); const fs = require('fs'), path = require('path');
const DIR = process.env.KIT_DIR || __dirname;
const man = (n) => JSON.parse(fs.readFileSync(path.join(DIR, 'reports', n + '.manifest.json'), 'utf8'));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
let total = 0, fails = 0;
const ok = (name, cond, info) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  FAIL ' + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 800) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (t) => text(t.doc, '#xk-banner'), body = (t) => text(t.doc, '#xk-body');
const green = (t) => t.doc.querySelector('#xk-banner').className.includes('pass'), red = (t) => t.doc.querySelector('#xk-banner').className.includes('fail');
const fmt = (v) => (v < 0 ? '\\(\\$' : '\\$') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.') + (v < 0 ? '\\)' : '');
const r2 = (v) => Math.round(v * 100) / 100;
const UA = (over) => Object.assign({ ar_invoices: L.listInvoices, ar_credit_notes: L.listCreditNotes, ar_overpayments: L.listOverpayments, ar_prepayments: L.listPrepayments, ap_invoices: L.listInvoices, ap_credit_notes: L.listCreditNotes, ap_overpayments: L.listOverpayments, ap_prepayments: L.listPrepayments, tb: L.trialBalance, org: L.organisation, connections: L.connections }, over || {});
const withDefaults = (set) => { const m = man('ua'); Object.keys(set || {}).forEach((k) => { m.inputs.find((i) => i.name === k).default = set[k]; }); return m; };
const go = async (over, opts, set) => { const t = await run('ua', withDefaults(set), UA(over), Object.assign({ bundleInputs: true }, opts || {})); await wait(120); return t; };
const set = async (t, id, val) => { const el = t.doc.getElementById(id); el.value = val; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await t.settle(); };
const pick = (t, label) => [...t.doc.querySelectorAll('#xk-controls label.ctl')].find((l) => l.childNodes[0].textContent === label).querySelector('select');
const tamper = (base, fn) => (q) => { const r = base(q); fn(r.Reports[0].Rows, r); return r; };
const tbLine = (rows, section, re) => rows.find((x) => x.Title === section).Rows.find((k) => re.test(k.Cells[0].Value));
const bump = (cell, d) => { cell.Value = (r2((+cell.Value || 0) + d)).toFixed(2); };
// the open documents the report should list, straight from the ledger (same filters as the manifest)
const open = (inv, cn, op, pp) => {
  const p = { statuses: 'AUTHORISED', xero_tenant_id: L.T1 };
  return L.listInvoices(Object.assign({}, p, { where: 'Type=="' + inv + '"' })).Invoices.filter((d) => +d.AmountDue)
    .concat(L.listCreditNotes({ where: 'Type=="' + cn + '" AND Status=="AUTHORISED"', xero_tenant_id: L.T1 }).CreditNotes.filter((d) => +d.RemainingCredit))
    .concat(L.listOverpayments({ where: 'Type=="' + op + '" AND Status=="AUTHORISED"', xero_tenant_id: L.T1 }).Overpayments.filter((d) => +d.RemainingCredit))
    .concat(L.listPrepayments({ where: 'Type=="' + pp + '" AND Status=="AUTHORISED"', xero_tenant_id: L.T1 }).Prepayments.filter((d) => +d.RemainingCredit))
    .filter((d) => String(d.DateString).slice(0, 10) <= '2026-09-25'); // documents dated after today are left out until their date, as in Xero's aged reports
};

(async () => {
  const T = '2026-09-25', bal = L.expect.balances(T), AR = bal['610'], AP = bal['800'], N1 = L.ORG[L.T1].Name;
  const arDocs = open('ACCREC', 'ACCRECCREDIT', 'RECEIVE-OVERPAYMENT', 'RECEIVE-PREPAYMENT'), apDocs = open('ACCPAY', 'ACCPAYCREDIT', 'SPEND-OVERPAYMENT', 'SPEND-PREPAYMENT');
  const cust = new Set(arDocs.map((d) => d.Contact.ContactID)), sup = new Set(apDocs.map((d) => d.Contact.ContactID));

  const t = await go();
  ok('ua: both ties pass — receivables = Accounts Receivable, payables = Accounts Payable on the Trial Balance today, green, 8/8', green(t) && /8\/8 checks passed/.test(banner(t)) && new RegExp('✓ Receivables total = Accounts Receivable on the Trial Balance at ' + T + ' — ' + fmt(AR) + ' vs ' + fmt(AR)).test(banner(t)) && new RegExp('✓ Payables total = Accounts Payable on the Trial Balance at ' + T + ' — ' + fmt(AP) + ' vs ' + fmt(AP)).test(banner(t)), banner(t).slice(0, 800));
  ok('ua: the Draft email buttons are styled from the first draw (its styles are in the page before any click)', !!t.doc.getElementById('ua-css') && !!t.doc.querySelector('.ua-draft') && t.doc.getElementById('ua-dlg') === null);
  ok('ua: the kit page — organisation picker, header with the organisation, as at today, validation banner, sources, no script errors', text(t.doc, '#xk-head .co') === N1 && /Unpaid & Aged Accounts/.test(text(t.doc, '#xk-head')) && /As at 25 September 2026/.test(text(t.doc, '#xk-head')) && !!t.doc.getElementById('xk-client') && /Sources & limitations/.test(text(t.doc, '#xk-sources')) && t.errs.length === 0, [text(t.doc, '#xk-head'), t.errs]);
  ok('ua: no As at or period control (always today); Show, Issued, Report and Detail level controls', ![...t.doc.querySelectorAll('#xk-controls label.ctl')].some((l) => /^(As at|Report period)$/.test(l.childNodes[0].textContent)) && ['Show', 'Issued', 'Report', 'Detail level'].every((n) => pick(t, n)));
  ok('ua: KPI tiles — owed to you, you owe, net position = the difference, overdue on each side', new RegExp('Owed to you' + fmt(AR)).test(body(t)) && new RegExp('You owe' + fmt(AP)).test(body(t)) && new RegExp('Net position' + fmt(r2(AR - AP))).test(body(t)) && /Overdue receivables/.test(body(t)) && /Overdue payables/.test(body(t)), body(t).slice(0, 400));
  const head = [...t.doc.querySelectorAll('#ua-grid-ar thead th')].map((x) => x.textContent.replace(/[▲▼]/g, '').trim()).join('|');
  ok('ua: one row per customer and per supplier, aged Not due | 1 - 30 | 31 - 60 | 61 - 90 | 90+', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === cust.size && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === sup.size && head === 'Customer|Items|Not due|1 - 30|31 - 60|61 - 90|90+|Total due (AUD)|Oldest overdue (days)|Email', [head, cust.size, sup.size]);
  ok('ua: the ageing chart has a receivables and a payables series', t.doc.querySelectorAll('#ua-chart rect').length === 10 && /ReceivablesPayables/.test(text(t.doc, '#ua-chart .xk-legend')));
  ok('ua: documents dated after today are left out until their date, and Sources says so', /document\(s\) dated after today are left out until their date/.test(text(t.doc, '#xk-sources')), text(t.doc, '#xk-sources').slice(0, 900));
  const oldest = [...t.doc.querySelectorAll('#ua-grid-ar tbody tr')].map((r) => +(r.children[8].textContent || 0));
  ok('ua: most overdue customer first', oldest.every((v, i) => i === 0 || v <= oldest[i - 1]), oldest);
  ok('ua: unallocated credits are negative, as in Xero (an overpayment reduces a customer\'s total)', arDocs.some((d) => d.OverpaymentID) ? /\(\$\d/.test(text(t.doc, '#ua-grid-ar')) : true);

  await set(t, 'xk-view', 'items');
  ok('ua: Invoices and bills view lists every open document', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === arDocs.length && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === apDocs.length && /Days overdueStatus/.test(body(t)), [t.doc.querySelectorAll('#ua-grid-ar tbody tr').length, arDocs.length]);
  await set(t, 'xk-view', 'contacts');

  // the email draft: review only, the contact's own items, signed with the organisation, no fixed sender
  const opened = []; t.w.open = (u) => { opened.push(u); };
  const btn = t.doc.querySelector('#ua-grid-ar .ua-draft'), who = btn.closest('tr').children[0].textContent;
  btn.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  const mine = arDocs.filter((d) => d.Contact.Name === who && d.InvoiceNumber), msg = t.doc.getElementById('ua-body').value;
  ok('ua: Draft email opens a draft for that customer — every one of their invoices, their total, signed with the organisation', !t.doc.getElementById('ua-dlg').hidden && msg.startsWith('Hi ' + who + ',') && mine.length > 0 && mine.every((d) => msg.includes(d.InvoiceNumber)) && /Total outstanding: \$/.test(msg) && msg.endsWith('Kind regards,\n' + N1) && !/Aidan|Kavanagh/.test(msg), msg);
  ok('ua: the subject names the customer, the To field starts empty and nothing is sent', t.doc.getElementById('ua-sub').value.includes(who) && t.doc.getElementById('ua-to').value === '' && /Nothing is sent/.test(text(t.doc, '#ua-note')));
  t.doc.getElementById('ua-to').value = 'accounts@example.com'; t.doc.getElementById('ua-open').click();
  ok('ua: Open in Outlook opens a compose link with the address, subject and message', opened.length === 1 && opened[0].startsWith('https://outlook.office.com/mail/deeplink/compose?to=accounts%40example.com&subject=') && decodeURIComponent(opened[0]).includes(mine[0].InvoiceNumber), opened[0]);
  t.doc.getElementById('ua-close').click();
  ok('ua: Close hides the draft', t.doc.getElementById('ua-dlg').hidden);
  const sb = t.doc.querySelector('#ua-grid-ap .ua-draft'); sb.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  ok('ua: a supplier\'s draft lists their bills', /^Hi .+,\n\nWe are processing the following bills? from you/.test(t.doc.getElementById('ua-body').value), t.doc.getElementById('ua-body').value.slice(0, 200));
  t.doc.getElementById('ua-close').click();
  // a very long list: the Outlook link carries the totals only and says so
  const many = (p) => { const r = L.listInvoices(p); if (!/ACCREC/.test(p.where || '')) return r; const x = r.Invoices.find((i) => +i.AmountDue); for (let n = 0; n < 90; n++) r.Invoices.push(Object.assign({}, x, { InvoiceID: 'x' + n, InvoiceNumber: 'LONG-' + String(n).padStart(4, '0'), AmountDue: 1, Total: 1 })); return r; };
  const tl = await go({ ar_invoices: many }), lo = []; tl.w.open = (u) => { lo.push(u); };
  const big = [...tl.doc.querySelectorAll('#ua-grid-ar tbody tr')].sort((a, b) => +b.children[1].textContent - +a.children[1].textContent)[0].querySelector('.ua-draft');
  big.dispatchEvent(new tl.w.MouseEvent('click', { bubbles: true })); await wait(10); tl.doc.getElementById('ua-open').click();
  ok('ua: a list too long for an Outlook link opens with the totals only, and says to paste the copied list', lo.length === 1 && lo[0].length <= 6500 && /Paste the list/.test(decodeURIComponent(lo[0])) && /too long for an Outlook link/.test(text(tl.doc, '#ua-note')), (lo[0] || '').length);

  // Show and Issued (display only: no refetch)
  const before = t.calls.length;
  pick(t, 'Show').value = 'Receivables'; pick(t, 'Show').dispatchEvent(new t.w.Event('change')); await t.settle(); await t.settle();
  ok('ua: Show = Receivables — no payables table, tile or tie, still green', !t.doc.getElementById('ua-grid-ap') && !/You owe/.test(body(t)) && !/Payables total/.test(banner(t)) && green(t), banner(t).slice(0, 300));
  pick(t, 'Show').value = 'Receivables and payables'; pick(t, 'Show').dispatchEvent(new t.w.Event('change')); await t.settle(); await t.settle();
  pick(t, 'Issued').value = 'This month'; pick(t, 'Issued').dispatchEvent(new t.w.Event('change')); await t.settle(); await t.settle();
  const sep = arDocs.filter((d) => String(d.DateString || '').slice(0, 7) === '2026-09').length;
  ok('ua: Issued = This month keeps only documents dated this month; the ties say N/A (not failed)', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length <= cust.size && /– Receivables total = Accounts Receivable on the Trial Balance at 2026-09-25 — N\/A — Issued = This month/.test(banner(t)) && !red(t) && new RegExp('over ' + sep + ' documents?').test(banner(t)), banner(t).slice(0, 600));
  ok('ua: Show and Issued never refetch', t.calls.slice(before).filter((x) => x.requery).length === 0, t.calls.slice(before).map((x) => x.id));

  // tampered and failed sources
  const ta = await go({ tb: tamper(L.trialBalance, (rows) => { bump(tbLine(rows, 'Assets', /^Accounts Receivable/).Cells[3], 50); }) });
  ok('ua: Accounts Receivable $50 off on the Trial Balance → the receivables tie fails with the out-of-balance amount, red', /✗ Receivables total = Accounts Receivable on the Trial Balance/.test(banner(ta)) && /out of balance \(\$50\.00\)/.test(banner(ta)) && red(ta), banner(ta).slice(0, 600));
  const tp = await go({ tb: tamper(L.trialBalance, (rows) => { bump(tbLine(rows, 'Liabilities', /^Accounts Payable/).Cells[4], 20); }) });
  ok('ua: Accounts Payable $20 more on the Trial Balance → the payables tie fails, red', /✗ Payables total = Accounts Payable on the Trial Balance/.test(banner(tp)) && /out of balance \(\$20\.00\)/.test(banner(tp)) && red(tp), banner(tp).slice(0, 600));
  if (arDocs.some((d) => d.OverpaymentID)) {
    const tn = await go({ ar_overpayments: (p) => Object.assign(L.listOverpayments(p), { Overpayments: [] }) });
    ok('ua: an unallocated overpayment left out → the receivables tie fails (credits count, as in Xero)', /✗ Receivables total = Accounts Receivable/.test(banner(tn)) && red(tn), banner(tn).slice(0, 400));
  }
  const tf = await go({}, { fail: { ap_invoices: { code: 'tool_error', message: 'Xero API GET https://api.xero.com/api.xro/2.0/Invoices 500' } } });
  ok('ua: bills fail to load → receivables still shown, the payables table says why, red, never $0 with a tick', /Receivables — who owes you/.test(body(tf)) && /Payables — who you owe/.test(body(tf)) && /Xero returned an error/.test(body(tf)) && red(tf) && !/✓ Payables total/.test(banner(tf)), body(tf).slice(0, 400));
  const tc = await go({}, { fail: { ar_credit_notes: { code: 'tool_error', message: 'boom' } } });
  ok('ua: credit notes fail to load → "All open … loaded" fails, red', /✗ All open invoices, credit notes, overpayments and prepayments loaded — Not loaded/.test(banner(tc)) && red(tc), banner(tc).slice(0, 500));

  // snapshot, branding, dark theme, Excel
  const sn = await go({}, { mode: 'snapshot' });
  ok('ua: snapshot — figures shown, the organisation picker disabled', new RegExp('Owed to you' + fmt(AR)).test(body(sn)) && (sn.doc.getElementById('xk-client').disabled === true || sn.doc.getElementById('xk-client').options.length === 1), body(sn).slice(0, 200));
  const dk = await go({}, { theme: 'dark' });
  ok('ua: dark theme renders the same figures, no script errors', new RegExp('Owed to you' + fmt(AR)).test(body(dk)) && dk.errs.length === 0);
  await set(t, 'xk-branding', 'mysmb');
  ok('ua: mySMB branding (display only) keeps the figures', t.w.document.documentElement.classList.contains('style-mysmb') && /Draft email/.test(body(t)));
  t.doc.getElementById('xk-xlsx').click(); await t.settle();
  const xs = Buffer.from(await t.downloads.filter((d) => d.blob).pop().blob.arrayBuffer()).toString('utf8');
  ok('ua: Excel has a sheet per side and one of every invoice and bill, plus Validation and Parameters', /Receivables by contact/.test(xs) && /Payables by contact/.test(xs) && /Invoices and bills/.test(xs) && /Validation/.test(xs) && /Parameters/.test(xs), xs.length);

  console.log(fails ? `\n${fails}/${total} checks FAILED` : `\nALL ${total} checks passed`);
  process.exit(fails ? 1 : 0);
})();
