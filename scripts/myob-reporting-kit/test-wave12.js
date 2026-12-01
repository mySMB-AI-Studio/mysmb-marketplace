// Unpaid & Aged Accounts (ua, an extra beside M32 / M40) against the ledger (ledger.js): receivables and payables side by side,
// aged by due date, each side tied to its Balance Sheet account; the review-only email draft per contact. node test-wave12.js
const { run } = require('./harness.js'); const L = require('./ledger.js'); const fs = require('fs'), path = require('path');
const man = (n) => JSON.parse(fs.readFileSync(path.join(process.env.KIT_DIR || __dirname, 'reports', n + '.manifest.json'), 'utf8'));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
let total = 0, fails = 0;
const ok = (name, cond, info) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  FAIL ' + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 700) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (t) => text(t.doc, '#mk-banner'), body = (t) => text(t.doc, '#mk-body');
const green = (t) => t.doc.querySelector('#mk-banner').className.includes('pass'), red = (t) => t.doc.querySelector('#mk-banner').className.includes('fail');
const fmt = (v) => (v < 0 ? '\\(\\$' : '\\$') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.') + (v < 0 ? '\\)' : '');
const TOOL = { get_balance_sheet: L.balanceSheet, list_accounts: L.listAccounts, list_company_files: L.companyFiles, list_invoices: L.listInvoices, list_bills: L.listBills };
const FX = (m, over) => { const f = {}; m.bindings.forEach((b) => { f[b.id] = TOOL[b.tool.name]; }); return Object.assign(f, over || {}); };
const onFile = (m, set) => { const c = JSON.parse(JSON.stringify(m)); c.inputs.find((i) => i.name === 'company_file').default = L.CF1; Object.keys(set || {}).forEach((k) => { c.inputs.find((i) => i.name === k).default = set[k]; }); return c; };
const go = async (over, opts, set) => { const m = onFile(man('ua'), set); const t = await run('ua', m, FX(m, over), Object.assign({ bundleInputs: true }, opts || {})); await wait(80); return t; };
const view = async (t, v) => { const el = t.doc.getElementById('mk-view'); el.value = v; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(30); };
const pick = async (t, label, v) => { const el = [...t.doc.querySelectorAll('#mk-controls label.ctl')].find((l) => l.childNodes[0].textContent === label).querySelector('select'); el.value = v; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(30); };
const tamperBs = (id, delta) => (p) => { const r = L.balanceSheet(p); r.AccountsBreakdown.forEach((x) => { if (x.Account.DisplayID === id) x.AccountTotal = Math.round((x.AccountTotal + delta) * 100) / 100; }); return r; };
const r2 = (v) => Math.round(v * 100) / 100;
const E = L.expect, T = L.TODAY;

(async () => {
  const bal = E.balances(T, L.CF1), ar = bal['1-1200'], ap = bal['2-1200'];
  const inv = L.listInvoices({ myob_company_file_id: L.CF1, status: 'Open' }).Items.filter((i) => i.BalanceDueAmount), bills = L.listBills({ myob_company_file_id: L.CF1, status: 'Open' }).Items.filter((i) => i.BalanceDueAmount);
  const cust = new Set(inv.map((i) => i.Customer.UID)), sup = new Set(bills.map((b) => b.Supplier.UID));

  const t = await go();
  ok('ua: both ties pass — receivables = the receivables account (1-1200), payables = the payables account (2-1200), green', green(t) && new RegExp('Receivables total = the receivables account on the Balance Sheet \\(1-1200\\) — ' + fmt(ar) + ' vs ' + fmt(ar)).test(banner(t)) && new RegExp('Payables total = the payables account on the Balance Sheet \\(2-1200\\) — ' + fmt(ap) + ' vs ' + fmt(ap)).test(banner(t)), banner(t).slice(0, 700));
  ok('ua: the Draft email buttons are styled from the first draw (its styles are in the page before any click)', !!t.doc.getElementById('ua-css') && !!t.doc.querySelector('.ua-draft') && t.doc.getElementById('ua-dlg') === null);
  ok('ua: the kit page — client selector, header with the company file, validation banner, sources', text(t.doc, 'header .co') === L.FILES[L.CF1].Name && /Unpaid & Aged Accounts/.test(text(t.doc, 'header')) && !!t.doc.getElementById('mk-client') && /Sources & limitations/.test(text(t.doc, '#mk-sources')) && t.errs.length === 0, t.errs);
  ok('ua: KPI tiles — owed to you, you owe, net position = the difference, overdue on each side', new RegExp('Owed to you' + fmt(ar)).test(body(t)) && new RegExp('You owe' + fmt(ap)).test(body(t)) && new RegExp('Net position' + fmt(r2(ar - ap))).test(body(t)) && /Overdue receivables/.test(body(t)) && /Overdue payables/.test(body(t)), body(t).slice(0, 400));
  ok('ua: one row per customer and per supplier, aged Not due | 1 - 30 | 31 - 60 | 61 - 90 | 90+', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === cust.size && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === sup.size && /Customer nameCustomer numberInvoicesNot due1 - 3031 - 6061 - 9090\+Total due \(\$\)Oldest overdue \(days\)Email/.test(body(t)), body(t).slice(0, 600));
  ok('ua: the ageing chart has a receivables and a payables series', t.doc.querySelectorAll('#ua-chart rect').length === 10 && /ReceivablesPayables/.test(text(t.doc, '#ua-chart .mk-legend')));
  const rows = [...t.doc.querySelectorAll('#ua-grid-ar tbody tr')].map((r) => +(r.children[9].textContent || 0));
  ok('ua: most overdue customer first', rows.every((v, i) => i === 0 || v <= rows[i - 1]), rows);

  await view(t, 'items');
  ok('ua: Invoices and bills view lists every open invoice and bill', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length === inv.length && t.doc.querySelectorAll('#ua-grid-ap tbody tr').length === bills.length && /Days overdueStatus/.test(body(t)));
  await view(t, 'contacts');

  // the email draft: review only, the contact's own items, no fixed sender
  const opened = []; t.w.open = (u) => { opened.push(u); };
  const btn = t.doc.querySelector('#ua-grid-ar .ua-draft'), who = btn.closest('tr').children[0].textContent;
  btn.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  const mine = inv.filter((i) => i.Customer.Name === who), msg = t.doc.getElementById('ua-body').value;
  ok('ua: Draft email opens a draft for that customer — every one of their invoices, their total, signed with the company file', !t.doc.getElementById('ua-dlg').hidden && msg.startsWith('Hi ' + who + ',') && mine.every((i) => msg.includes(i.Number)) && msg.includes('Total outstanding: $') && /Kind regards,\nmySMB\.com$/.test(msg) && !/Aidan|Kavanagh/.test(msg), msg);
  ok('ua: the subject names the customer and nothing is sent — the To field starts empty', t.doc.getElementById('ua-sub').value.includes(who) && t.doc.getElementById('ua-to').value === '' && /Nothing is sent/.test(text(t.doc, '#ua-note')));
  t.doc.getElementById('ua-to').value = 'accounts@example.com'; t.doc.getElementById('ua-open').click();
  ok('ua: Open in Outlook opens a compose link with the address, subject and message', opened.length === 1 && opened[0].startsWith('https://outlook.office.com/mail/deeplink/compose?to=accounts%40example.com&subject=') && decodeURIComponent(opened[0]).includes(mine[0].Number), opened[0]);
  t.doc.getElementById('ua-close').click();
  ok('ua: Close hides the draft', t.doc.getElementById('ua-dlg').hidden);
  const sb = t.doc.querySelector('#ua-grid-ap .ua-draft'); sb.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); await wait(10);
  ok('ua: a supplier\'s draft lists their bills', /^Hi .+,\n\nWe are processing the following bills? from you/.test(t.doc.getElementById('ua-body').value), t.doc.getElementById('ua-body').value.slice(0, 200));
  t.doc.getElementById('ua-close').click();
  // a very long list: the Outlook link carries the totals only and says so
  const many = (p) => { const r = L.listInvoices(p); const x = r.Items.find((i) => i.BalanceDueAmount); for (let n = 0; n < 160; n++) r.Items.push(Object.assign({}, x, { UID: 'x' + n, Number: 'LONG' + String(n).padStart(4, '0'), BalanceDueAmount: 1 })); return r; };
  const tl = await go({ invoices: many }), lo = []; tl.w.open = (u) => { lo.push(u); };
  const big = [...tl.doc.querySelectorAll('#ua-grid-ar tbody tr')].sort((a, b) => +b.children[2].textContent - +a.children[2].textContent)[0].querySelector('.ua-draft');
  big.dispatchEvent(new tl.w.MouseEvent('click', { bubbles: true })); await wait(10); tl.doc.getElementById('ua-open').click();
  ok('ua: a list too long for an Outlook link opens with the totals only, and says to paste the copied list', lo.length === 1 && lo[0].length <= 6500 && /Paste the list/.test(decodeURIComponent(lo[0])) && /too long for an Outlook link/.test(text(tl.doc, '#ua-note')), (lo[0] || '').length);

  // Show and Issued
  await pick(t, 'Show', 'Receivables');
  ok('ua: Show = Receivables — no payables table, tile or tie', !t.doc.getElementById('ua-grid-ap') && !/You owe/.test(body(t)) && !/Payables total/.test(banner(t)) && green(t), banner(t).slice(0, 300));
  await pick(t, 'Show', 'Receivables and payables');
  await pick(t, 'Issued', 'This month');
  const sep = inv.filter((i) => i.Date.slice(0, 7) === T.slice(0, 7)).length;
  ok('ua: Issued = This month keeps only invoices dated this month; the ties say N/A (not failed)', t.doc.querySelectorAll('#ua-grid-ar tbody tr').length <= cust.size && /– Receivables total = the receivables account on the Balance Sheet — N\/A — Issued = This month/.test(banner(t)) && !red(t) && new RegExp(sep + ' invoices?').test(body(t)), banner(t).slice(0, 600));

  // tampered sources fail
  const tt = await go({ bs: tamperBs('1-1200', 50) });
  ok('ua: receivables account $50 off → the receivables tie fails with the out-of-balance amount, red', /✗ Receivables total = the receivables account/.test(banner(tt)) && /out of balance \(\$50\.00\)/.test(banner(tt)) && red(tt), banner(tt).slice(0, 500));
  const tp = await go({ bs: tamperBs('2-1200', -20) });
  ok('ua: payables account $20 short → the payables tie fails, red', /✗ Payables total = the payables account/.test(banner(tp)) && /out of balance \$20\.00/.test(banner(tp)) && red(tp), banner(tp).slice(0, 500));
  const tf = await go({}, { fail: { bills: { code: 'tool_error', message: 'boom' } } });
  ok('ua: bills fail to load → receivables still shown, the payables table says why, red', /Receivables — who owes you/.test(body(tf)) && /Payables — who you owe/.test(body(tf)) && /MYOB returned an error/.test(body(tf)) && red(tf), body(tf).slice(0, 400));

  // Excel
  t.doc.getElementById('mk-xlsx').click(); await t.settle();
  const xs = Buffer.from(await t.downloads.filter((d) => d.blob).pop().blob.arrayBuffer()).toString('utf8');
  ok('ua: Excel has a sheet per side and one of every invoice and bill', /Receivables by contact/.test(xs) && /Payables by contact/.test(xs) && /Invoices and bills/.test(xs), xs.length);

  console.log(fails ? `\n${fails}/${total} checks FAILED` : `\nALL ${total} checks passed`);
  process.exit(fails ? 1 : 0);
})();
