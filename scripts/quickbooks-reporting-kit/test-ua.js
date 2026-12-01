// Unpaid & Aged Accounts (ua, an extra beside Q24 / Q26) on the fixtures: receivables and payables side by side from the open
// invoices and bills, aged by due date, each side tied to A/R or A/P on the balance sheet; the review-only email draft per contact.
// node test-ua.js
const { run } = require('./harness.js'); const F = require('./fixtures.js'); const fs = require('fs'), path = require('path');
const man = () => JSON.parse(fs.readFileSync(path.join(process.env.KIT_DIR || __dirname, 'reports', 'ua.manifest.json'), 'utf8'));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
let total = 0, fails = 0;
const ok = (name, cond, info) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  FAIL ' + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 700) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (t) => text(t.doc, '#qb-banner'), body = (t) => text(t.doc, '#qb-body');
const green = (t) => t.doc.querySelector('#qb-banner').className.includes('pass'), red = (t) => t.doc.querySelector('#qb-banner').className.includes('fail');
const fmt = (v) => (v < 0 ? '-' : '') + 'A\\$' + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.');
const FX = (over) => Object.assign({ open_invoices: F.invoices, open_bills: F.billsTied, ar_detail: F.arDetail, ap_detail: F.apDetail, bs_today: F.bs, company_info: () => F.companyInfo, prefs: () => F.prefs }, over || {});
const go = async (over, opts, set) => { const m = man(); Object.keys(set || {}).forEach((k) => { m.inputs.find((i) => i.name === k).default = set[k]; }); const t = await run('ua', m, FX(over), Object.assign({ bundleInputs: true }, opts || {})); await wait(60); return t; };
const view = async (t, v) => { const el = t.doc.getElementById('qb-view'); el.value = v; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(20); };
const pick = async (t, label, v) => { const el = [...t.doc.querySelectorAll('#qb-controls label.ctl')].find((l) => l.childNodes[0].textContent === label).querySelector('select'); el.value = v; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(20); };
const docs = (r, e) => r.QueryResponse[e];
const QB = require('./qb-kit.js'), bsl = QB.walk(F.bs({ end_date: '2026-09-25' })), AR = QB.val(QB.find(bsl, 'AR', /^total accounts receivable/i)), AP = QB.val(QB.find(bsl, 'AP', /^total accounts payable/i));
const tamperBs = (re, delta) => (p) => { const r = JSON.parse(JSON.stringify(F.bs(p))); const walkRows = (rows) => (rows || []).forEach((x) => { if (x.Summary && x.Summary.ColData && re.test(x.Summary.ColData[0].value)) { const c = x.Summary.ColData[x.Summary.ColData.length - 1]; c.value = String(Math.round((+c.value + delta) * 100) / 100); } walkRows(x.Rows && x.Rows.Row); }); walkRows(r.Rows.Row); return r; };
const r2 = (v) => Math.round(v * 100) / 100;

(async () => {
  const inv = docs(F.invoices({}), 'Invoice'), bills = docs(F.billsTied({}), 'Bill');
  const vendors = new Set(bills.map((b) => b.VendorRef.value)), cust = new Set(inv.map((i) => i.CustomerRef.value));

  const t = await go();
  ok('ua: both ties pass — receivables = A/R, payables = A/P on the balance sheet (today), green', green(t) && new RegExp('Receivables total = A/R on the balance sheet \\(today\\) — ' + fmt(AR) + ' vs balance sheet ' + fmt(AR)).test(banner(t)) && new RegExp('Payables total = A/P on the balance sheet \\(today\\) — ' + fmt(AP) + ' vs balance sheet ' + fmt(AP)).test(banner(t)), banner(t).slice(0, 700));
  ok('ua: the Draft email buttons are styled from the first draw (its styles are in the page before any click)', !!t.doc.getElementById('ua-css') && !!t.doc.querySelector('.ua-draft') && t.doc.getElementById('ua-dlg') === null);
  ok('ua: the kit page — company in the header, client selector, validation banner, sources', text(t.doc, '#qb-head .co') === 'Enterprise AI Pty Ltd' && /Unpaid & Aged Accounts/.test(text(t.doc, '#qb-head')) && !!t.doc.getElementById('qb-client') && /Sources & limitations/.test(text(t.doc, '#qb-sources')) && t.errs.length === 0, t.errs);
  ok('ua: KPI tiles — owed to you, you owe, net position = the difference, overdue on each side', new RegExp('Owed to you' + fmt(AR)).test(body(t)) && new RegExp('You owe' + fmt(AP)).test(body(t)) && new RegExp('Net position' + fmt(r2(AR - AP))).test(body(t)) && /Overdue receivables/.test(body(t)) && /Overdue payables/.test(body(t)), body(t).slice(0, 400));
  ok('ua: one row per customer and per supplier, in QuickBooks\' ageing bands', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === cust.size && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === vendors.size && /CustomerInvoicesCurrent1 - 3031 - 6061 - 9091 and overTotalOldest overdue \(days\)Email/.test(body(t)), body(t).slice(0, 600));
  // the bands match QuickBooks' own A/P ageing summary (fixtures.ap): Current 68,299.44 · 1-30 17,233.37 · 31-60 63,062.81 · 61-90 48,324.50 · 91+ 68,259.67
  const apTot = [...t.doc.querySelectorAll('#ua-grid-ap tfoot td')].map((x) => x.textContent);
  ok('ua: the payables bands equal QuickBooks\' A/P ageing summary', apTot.slice(2, 8).join('|') === 'A$68,299.44|A$17,233.37|A$63,062.81|A$48,324.50|A$68,259.67|A$265,179.79', apTot);
  ok('ua: the ageing chart has a receivables and a payables series', t.doc.querySelectorAll('#ua-chart rect').length === 10 && /ReceivablesPayables/.test(text(t.doc, '#ua-chart .qb-legend')));
  const oldest = [...t.doc.querySelectorAll('#ua-grid-ap tbody tr')].map((r) => +(r.children[8].textContent || 0));
  ok('ua: most overdue supplier first', oldest.every((v, i) => i === 0 || v <= oldest[i - 1]), oldest);

  await view(t, 'items');
  ok('ua: Invoices and bills view lists every open invoice and bill', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === inv.length && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === bills.length && /Days past dueStatus/.test(body(t)));
  await view(t, 'contacts');

  // the email draft: review only, the contact's own items, no fixed sender
  const opened = []; t.w.open = (u) => { opened.push(u); };
  const sb = t.doc.querySelector('#ua-grid-ap .ua-draft'), who = sb.closest('tr').children[0].textContent;
  sb.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  const mine = bills.filter((b) => b.VendorRef.name === who), msg = t.doc.getElementById('ua-body').value;
  ok('ua: Draft email opens a draft for that supplier — every one of their bills, their total, signed with the company', !t.doc.getElementById('ua-dlg').hidden && msg.startsWith('Hi ' + who + ',') && mine.every((b) => msg.includes(b.DocNumber)) && /\nTotal: A\$[\d,.]+ across \d+ bills?\./.test(msg) && /Kind regards,\nEnterprise AI Pty Ltd$/.test(msg) && !/Aidan|Kavanagh/.test(msg), msg);
  ok('ua: the subject names the contact and nothing is sent — the To field starts empty for a supplier', t.doc.getElementById('ua-sub').value.includes(who) && t.doc.getElementById('ua-to').value === '' && /Nothing is sent/.test(text(t.doc, '#ua-note')));
  t.doc.getElementById('ua-to').value = 'accounts@example.com'; t.doc.getElementById('ua-open').click();
  ok('ua: Open in Outlook opens a compose link with the address, subject and message', opened.length === 1 && opened[0].startsWith('https://outlook.office.com/mail/deeplink/compose?to=accounts%40example.com&subject=') && decodeURIComponent(opened[0]).includes(mine[0].DocNumber), opened[0]);
  t.doc.getElementById('ua-close').click();
  ok('ua: Close hides the draft', t.doc.getElementById('ua-dlg').hidden);
  const cb = t.doc.querySelector('#ua-grid-ar .ua-draft'); cb.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  ok('ua: a customer\'s draft is a payment reminder for their invoices', /^Hi Civica Pty Ltd,\n\nOur records show the following invoice from Enterprise AI Pty Ltd unpaid as at 25\/09\/2026:/.test(t.doc.getElementById('ua-body').value) && /Total outstanding: A\$39,105\.00 across 1 invoice\./.test(t.doc.getElementById('ua-body').value), t.doc.getElementById('ua-body').value.slice(0, 300));
  t.doc.getElementById('ua-close').click();

  // the customer's billing email on the invoice (BillEmail) prefills To
  const withEmail = (p) => { const r = JSON.parse(JSON.stringify(F.invoices(p))); r.QueryResponse.Invoice[0].BillEmail = { Address: 'ap@civica.example' }; return r; };
  const te = await go({ open_invoices: withEmail });
  te.doc.querySelector('#ua-grid-ar .ua-draft').dispatchEvent(new te.w.MouseEvent('click', { bubbles: true })); await wait(10);
  ok('ua: the invoice\'s BillEmail prefills To', te.doc.getElementById('ua-to').value === 'ap@civica.example');

  // a very long list: the Outlook link carries the totals only and says so
  const many = (p) => { const r = JSON.parse(JSON.stringify(F.invoices(p))); const x = r.QueryResponse.Invoice[0]; for (let n = 0; n < 160; n++) r.QueryResponse.Invoice.push(Object.assign({}, x, { Id: 'L' + n, DocNumber: 'LONG' + String(n).padStart(4, '0'), Balance: 1 })); return r; };
  const tl = await go({ open_invoices: many }), lo = []; tl.w.open = (u) => { lo.push(u); };
  tl.doc.querySelector('#ua-grid-ar .ua-draft').dispatchEvent(new tl.w.MouseEvent('click', { bubbles: true })); await wait(10); tl.doc.getElementById('ua-open').click();
  ok('ua: a list too long for an Outlook link opens with the totals only, and says to paste the copied list', lo.length === 1 && lo[0].length <= 6500 && /Paste the list/.test(decodeURIComponent(lo[0])) && /too long for an Outlook link/.test(text(tl.doc, '#ua-note')), (lo[0] || '').length);

  // another currency: totals in A$ at the document's rate, the draft in the customer's own currency
  const tf = await go({ open_invoices: F.fxInvoices, open_bills: F.fxBills });
  const fi = docs(F.fxInvoices({}), 'Invoice')[0];
  ok('ua: a USD invoice counts at its exchange rate in A$ and the sources say so', new RegExp('Owed to you' + fmt(r2(fi.Balance * fi.ExchangeRate))).test(body(tf)) && /in another currency: amounts are in AUD/.test(text(tf.doc, '#qb-sources')), body(tf).slice(0, 200));
  tf.doc.querySelector('#ua-grid-ar .ua-draft').dispatchEvent(new tf.w.MouseEvent('click', { bubbles: true })); await wait(10);
  ok('ua: the USD customer\'s draft asks for US$', /US\$20,000\.00/.test(tf.doc.getElementById('ua-body').value) && /Total outstanding: US\$20,000\.00/.test(tf.doc.getElementById('ua-body').value), tf.doc.getElementById('ua-body').value.slice(0, 400));

  // Show and Issued
  await pick(t, 'Show', 'Receivables');
  ok('ua: Show = Receivables — no payables table, tile or tie', !t.doc.getElementById('ua-grid-ap') && !/You owe/.test(body(t)) && !/Payables total/.test(banner(t)) && green(t), banner(t).slice(0, 300));
  await pick(t, 'Show', 'Receivables and payables');
  await pick(t, 'Issued', 'This month');
  const sep = bills.filter((b) => b.TxnDate.slice(0, 7) === '2026-09').length;
  ok('ua: Issued = This month keeps only invoices and bills dated this month; the ties say N/A (not failed)', t.doc.querySelectorAll('#ua-grid-ap tbody tr').length <= vendors.size && /– Payables total = A\/P on the balance sheet \(today\) — N\/A — Issued = This month/.test(banner(t)) && !red(t) && new RegExp('You owe.*' + sep + ' bills?').test(body(t)), banner(t).slice(0, 600));

  // tampered or failed sources
  const tt = await go({ bs_today: tamperBs(/^total accounts receivable/i, 50) });
  ok('ua: A/R on the balance sheet $50 off → the receivables tie fails with the out-of-balance amount, red', /✗ Receivables total = A\/R on the balance sheet/.test(banner(tt)) && /out of balance -A\$50\.00/.test(banner(tt)) && red(tt), banner(tt).slice(0, 500));

  // Sandbox Company AU (QA, 1 Dec 2026): receivables were A$200.00 more than A/R, because a credit isn't an invoice. QuickBooks' A/R ageing detail
  // lists every open A/R item; the report takes the credit memos, unapplied payments and journal entries from it, so the totals tie.
  const civ = inv[0], dRow = (d) => ({ type: 'Data', ColData: d.map((v) => (v && typeof v === 'object' ? v : { value: v })) });
  const detail = (rows) => () => ({ Header: { ReportName: 'AgedReceivableDetail' }, Columns: { Column: ['Date', 'Transaction Type', 'Num', 'Customer', 'Due Date', 'Amount', 'Open Balance'].map((t, i) => ({ ColTitle: t, ColType: i >= 5 ? 'Money' : 'String' })) },
    Rows: { Row: [{ type: 'Section', Header: { ColData: [{ value: 'Current' }] }, Rows: { Row: rows.map(dRow) }, Summary: { ColData: [{ value: 'Total for Current' }] } }] } });
  const credits = detail([
    [civ.TxnDate, { value: 'Invoice', id: civ.Id }, civ.DocNumber, { value: civ.CustomerRef.name, id: civ.CustomerRef.value }, civ.DueDate, String(civ.TotalAmt), String(civ.Balance)],
    ['2026-09-20', { value: 'Credit Memo', id: '501' }, 'CM-7', { value: civ.CustomerRef.name, id: civ.CustomerRef.value }, '2026-09-20', '-200.00', '-200.00'],
    ['2026-09-22', { value: 'Payment', id: '502' }, '', { value: 'Walk-in Pty Ltd', id: '990' }, '', '-50.00', '-50.00']]);
  const tc = await go({ ar_detail: credits, bs_today: tamperBs(/^total accounts receivable/i, -250) });
  ok('ua: a credit memo and an unapplied payment from the A/R ageing detail count as credits — the receivables tie passes, green', green(tc) && new RegExp('Receivables total = A/R on the balance sheet \\(today\\) — ' + fmt(r2(AR - 250)) + ' vs balance sheet ' + fmt(r2(AR - 250))).test(banner(tc)), banner(tc).slice(0, 700));
  ok('ua: the invoice in the ageing detail is not counted twice; the tiles count invoices and credits apart', new RegExp('Owed to you' + fmt(r2(AR - 250))).test(body(tc)) && new RegExp(inv.length + ' invoices? · 2 credits').test(body(tc)) && /and 2 credits/.test(banner(tc)), body(tc).slice(0, 300));
  ok('ua: a customer with only an unapplied payment gets a row', [...tc.doc.querySelectorAll('#ua-grid-ar tbody tr')].some((r) => /Walk-in Pty Ltd/.test(r.textContent) && /-A\$50\.00/.test(r.textContent)));
  await view(tc, 'items');
  ok('ua: the Invoices and bills view names each credit by its QuickBooks type', /CM-7.*Credit Memo/.test(text(tc.doc, '#ua-grid-ar')) && /Payment/.test(text(tc.doc, '#ua-grid-ar')), text(tc.doc, '#ua-grid-ar').slice(0, 400));
  await view(tc, 'contacts');
  const cmb = [...tc.doc.querySelectorAll('#ua-grid-ar .ua-draft')].find((b) => b.closest('tr').textContent.includes(civ.CustomerRef.name));
  cmb.dispatchEvent(new tc.w.MouseEvent('click', { bubbles: true })); await wait(10);
  const cm = tc.doc.getElementById('ua-body').value;
  ok('ua: the email draft lists the credit memo as its own line and says "less 1 credit"', /CM-7 \(Credit Memo\)/.test(cm) && /across 1 invoice, less 1 credit\./.test(cm), cm);
  tc.doc.getElementById('ua-close').click();
  const tn = await go({ bs_today: tamperBs(/^total accounts receivable/i, -200) });
  ok('ua: a credit QuickBooks does not list leaves the tie out of balance by its amount (the Sandbox Company AU case), red', /✗ Receivables total = A\/R on the balance sheet/.test(banner(tn)) && /out of balance A\$200\.00/.test(banner(tn)) && red(tn), banner(tn).slice(0, 500));
  const tfd = await go({}, { fail: { ar_detail: { code: 'tool_error', message: 'boom' } } });
  ok('ua: the A/R ageing detail fails to load → the invoices still show and the banner says what is missing, red', /Receivables — who owes you/.test(body(tfd)) && /get_report_aged_receivable_detail/.test(banner(tfd)) && red(tfd), banner(tfd).slice(0, 500));
  const tp = await go({ bs_today: tamperBs(/^total accounts payable/i, -20) });
  ok('ua: A/P on the balance sheet $20 short → the payables tie fails, red', /✗ Payables total = A\/P on the balance sheet/.test(banner(tp)) && /out of balance A\$20\.00/.test(banner(tp)) && red(tp), banner(tp).slice(0, 500));
  const tb = await go({}, { fail: { open_bills: { code: 'tool_error', message: 'boom' } } });
  ok('ua: bills fail to load → receivables still shown, the payables table says why, red', /Receivables — who owes you/.test(body(tb)) && /Payables — who you owe/.test(body(tb)) && /QuickBooks returned an error/.test(body(tb)) && red(tb), body(tb).slice(0, 400));

  // Excel
  t.doc.getElementById('qb-xlsx').click(); await t.settle();
  const xs = Buffer.from(await t.downloads.filter((d) => d.blob).pop().blob.arrayBuffer()).toString('utf8');
  ok('ua: Excel has a sheet per side and one of every invoice and bill', /Receivables by contact/.test(xs) && /Payables by contact/.test(xs) && /Invoices and bills/.test(xs), xs.length);

  console.log(fails ? `\n${fails}/${total} checks FAILED` : `\nALL ${total} checks passed`);
  process.exit(fails ? 1 : 0);
})();
