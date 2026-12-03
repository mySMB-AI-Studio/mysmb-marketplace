// Wave 1 MYOB kit reports against the ledger (ledger.js): every response comes from one set of books, so each report's ties must
// pass, and a tampered source must fail. node test-wave1.js [report]
const { run } = require('./harness.js'); const L = require('./ledger.js'); const fs = require('fs'), path = require('path');
// a retired template (retired.js) is tested as the report that kept it, opened the way the retired one opened
const RT = require('./retired.js'), man = (n) => RT.manifest(n, (x) => JSON.parse(fs.readFileSync(path.join(process.env.KIT_DIR || __dirname, 'reports', x + '.manifest.json'), 'utf8')));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
let total = 0, fails = 0; const only = process.argv[2];
const ok = (name, cond, info) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  FAIL ' + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 700) : '')); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (t) => text(t.doc, '#mk-banner'), body = (t) => text(t.doc, '#mk-body');
const green = (t) => t.doc.querySelector('#mk-banner').className.includes('pass'), red = (t) => t.doc.querySelector('#mk-banner').className.includes('fail');
const fmt = (v) => (v < 0 ? '\\(\\$' : '\\$') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.') + (v < 0 ? '\\)' : '');
const TOOL = { get_profit_and_loss_3m: L.profitAndLoss, get_balance_sheet: L.balanceSheet, list_accounts: L.listAccounts, list_company_files: L.companyFiles, list_invoices: L.listInvoices, list_bills: L.listBills, list_tax_codes: L.listTaxCodes, list_journal_transactions: L.listJournalTransactions };
const FX = (m, over) => { const f = {}; m.bindings.forEach((b) => { f[b.id] = TOOL[b.tool.name]; }); return Object.assign(f, over || {}); };
const onFile = (m) => { const c = JSON.parse(JSON.stringify(m)); c.inputs.find((i) => i.name === 'company_file').default = L.CF1; return c; };
const go = async (r, over, opts) => { const m = onFile(man(r)); const t = await run(RT.kept(r), m, FX(m, over), Object.assign({ bundleInputs: true }, opts || {})); await wait(80); return t; };
const view = async (t, v) => { const el = t.doc.getElementById('mk-view'); el.value = v; el.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(30); };
const tamperBs = (id, delta, onDate) => (p) => { const r = L.balanceSheet(p); if (!onDate || p.date === onDate) r.AccountsBreakdown.forEach((x) => { if (x.Account.DisplayID === id) x.AccountTotal = Math.round((x.AccountTotal + delta) * 100) / 100; }); return r; };
const E = L.expect, T = L.TODAY, FY = '2026-07-01';

(async () => {
  if (!only || only === 'tb') {
    const t = await go('tb'), bal = E.balances(T, L.CF1), np = E.netProfit(FY, T, false, L.CF1);
    ok('tb: debits = credits, CYE = profit year to date, green', green(t) && /3\/3 checks passed/.test(banner(t)) && new RegExp('Current Year Earnings.*' + fmt(np) + ' vs ' + fmt(np)).test(banner(t)), banner(t).slice(0, 500));
    ok('tb: Current Year Earnings is left out (its detail is the income and expense accounts)', !/3-9000/.test(body(t)) && /4-1400/.test(body(t)) && /6-5130/.test(body(t)));
    const bankRow = [...t.doc.querySelectorAll('#tb-grid tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())).find((r) => r[0] === '1-1110');
    ok('tb: the bank (an asset with a debit balance) is in the Debit column at its Balance Sheet value', bankRow && new RegExp('^' + fmt(bal['1-1110']) + '$').test(bankRow[3]) && bankRow[4] === '', bankRow);
    const od = await go('tb', { bs: tamperBs('1-1110', -2 * bal['1-1110'] - 100) }), odRow = [...od.doc.querySelectorAll('#tb-grid tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())).find((r) => r[0] === '1-1110');
    ok('tb: an overdrawn bank moves to the Credit column (and the trial balance no longer balances on the tampered data)', odRow && odRow[3] === '' && /\$/.test(odRow[4]) && /✗ Total debits = total credits/.test(banner(od)), odRow);
    const tt = await go('tb', { bs: tamperBs('3-9000', 100) });
    ok('tb: Current Year Earnings ≠ the year\'s profit → that check fails, red', /✗ Current Year Earnings/.test(banner(tt)) && red(tt), banner(tt).slice(0, 400));
    // a file not rolled over: Retained Earnings still lacks last year's profit → debits ≠ credits by exactly that profit → its own line
    const last = E.netProfit('2025-07-01', '2026-06-30', false, L.CF1), tu = await go('tb', { bs: tamperBs('3-8000', -last) });
    ok('tb: last year\'s profit not closed → shown as its own line and the trial balance still balances', /Prior year earnings not yet closed/.test(body(tu)) && /✓ Total debits = total credits/.test(banner(tu)), banner(tu).slice(0, 400));
  }
  if (!only || only === 'ar') {
    const t = await go('ar'), ar = E.balances(T, L.CF1)['1-1200'];
    ok('ar: total due = the receivables account (1-1200), green', green(t) && new RegExp('Total due = the receivables account on the Balance Sheet \\(1-1200\\) — ' + fmt(ar) + ' vs ' + fmt(ar)).test(banner(t)), banner(t).slice(0, 500));
    ok('ar: MYOB\'s columns, ageing by invoice date by default', /Customer nameCustomer number0 - 3031 - 6061 - 9090\+Total due \(\$\)/.test(body(t)), body(t).slice(0, 300));
    const n0 = t.calls.length, sel = t.doc.getElementById('mk-enum-0'); sel.value = 'Due date'; sel.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(30);
    ok('ar: ageing by due date → a Not due column, the same total, no refetch', /Not due1 - 30/.test(body(t)) && new RegExp('Total due' + fmt(ar)).test(body(t)) && t.calls.slice(n0).filter((c) => c.requery).length === 0, body(t).slice(0, 300));
    const ta = await go('ar', { bs: tamperBs('1-1200', 50) });
    ok('ar: a receivables account $50 off → the tie fails with the out-of-balance amount', /✗ Total due = the receivables account/.test(banner(ta)) && /out of balance \(\$50\.00\)/.test(banner(ta)) && red(ta), banner(ta).slice(0, 400));
    const ag = await go('ag');
    ok('ag (Aged receivables): opens aged by due date, same total', /Aged Receivables/.test(text(ag.doc, 'header')) && /Not due/.test(body(ag)) && green(ag), text(ag.doc, 'header'));
    // live QA: MYOB returns "*None" as the card ID of a customer without one — shown blank, as on MYOB's reports
    const nc = await go('ar', { invoices: (p) => { const r = L.listInvoices(p); r.Items.forEach((i) => { i.Customer.DisplayID = '*None'; }); return r; } });
    ok('ar: a customer without a card ID ("*None") shows a blank customer number', !/\*None/.test(body(nc)) && green(nc), body(nc).slice(0, 300));
  }
  if (!only || only === 'rr') {
    // retired 3 Dec 2026: now the Exceptions Dashboard opened on Report = Receivables reconciliation with tax
    const t = await go('rr');
    ok('rr: Exceptions Dashboard, Receivables reconciliation with tax — out of balance 0.00, in balance, green, titled as before', green(t) && /Out of balance\$0\.00/.test(body(t)) && /In balance/.test(body(t)) && !!t.doc.querySelector('#ex-rg') && text(t.doc, 'header .ti') === 'Receivables Reconciliation', banner(t).slice(0, 400));
    ok('rr: one row per customer with amount and tax outstanding, and the total', t.doc.querySelectorAll('#ex-rg tbody tr').length === new Set(L.listInvoices({ myob_company_file_id: L.CF1, status: 'Open' }).Items.filter((i) => i.BalanceDueAmount).map((i) => i.Customer.UID)).size && /NameAmount outstanding \(\$\)Tax outstanding \(\$\)/.test(body(t)), body(t).slice(0, 300));
    await view(t, 'review');
    ok('rr: the exceptions (M34) are the review\'s Receivables reconciliation exceptions check — none', /Receivables reconciliation exceptions✓/.test(body(t)) && !t.doc.querySelector('#ex-rg') && text(t.doc, 'header .ti') === 'Exceptions Dashboard', body(t).slice(0, 400));
    const tr = await go('rr', { bs: tamperBs('1-1200', -75) });
    ok('rr: receivables account $75 short → out of balance $75.00, red, the possible causes listed', /Out of balance amount\$75\.00/.test(body(tr)) && red(tr) && /customer payment or credit not applied to an invoice/.test(body(tr)), body(tr).slice(0, 300));
  }
  if (!only || only === 'sr') {
    const t = await go('sr'), inc = E.plByAccount(FY, T, false, L.CF1), income = Math.round(((inc['4-1300'] || 0) + (inc['4-1400'] || 0)) * 100) / 100;
    const invs = L.listInvoices({ myob_company_file_id: L.CF1, status: 'All', from_date: FY, to_date: T }).Items, invTot = Math.round(invs.reduce((s, i) => s + i.TotalAmount, 0) * 100) / 100;
    ok('sr: Σ invoices = the receivables account\'s movement in the journals (payments left out); P&L income for information; amount due = receivables; green', green(t) && new RegExp('movement in the period\'s journals, leaving out customer payments.*' + fmt(invTot) + ' vs ' + fmt(invTot)).test(banner(t)) && new RegExp('ℹ Income on the Profit and Loss vs the invoices\' sale amount \\(information\\) — ' + fmt(income) + ' — all of the period\'s income is invoiced').test(banner(t)), banner(t).slice(0, 600));
    // live QA, 4 Oct 2026: a cash sale entered as receive money ($420 incl. GST) is income on the P&L but not an invoice — information, not a failure
    const rm = await go('sr', { pnl: (p) => { const r = L.profitAndLoss(p); r.AccountsBreakdown.find((x) => x.Account.DisplayID === '4-1400').AccountTotal += 381.82; return r; } });
    ok('sr: income from receive money (P&L above the invoices by $381.82) → an information line, still green', green(rm) && /ℹ Income on the Profit and Loss.*\$381\.82 of income is not from invoices/.test(banner(rm)), banner(rm).slice(0, 600));
    const miss = await go('sr', { inv: (p) => { const r = L.listInvoices(p); r.Items.pop(); r.Count--; return r; } });
    ok('sr: an invoice the list did not return → the journals tie fails, red', /✗ Σ invoice amounts \(with tax\) = the receivables account's movement/.test(banner(miss)) && red(miss), banner(miss).slice(0, 500));
    const st = t.doc.getElementById('mk-enum-0'); st.value = 'Open'; st.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(30);
    ok('sr: Sale status = Open → only open invoices listed', [...t.doc.querySelectorAll('#sr-grid tbody tr')].every((tr) => /Open$/.test(tr.textContent.trim())), body(t).slice(0, 200));
    const m = onFile(man('sr')); m.inputs.find((i) => i.name === 'from_date').default = '2026-09-01'; m.inputs.find((i) => i.name === 'display').default = m.inputs.find((i) => i.name === 'display').default.replace('this_fy_td', 'custom');
    const ts = await run('sr', m, FX(m), { bundleInputs: true }); await wait(80);
    ok('sr: a period without every open invoice → the receivables line is information, not a failure', /ℹ Σ amount due vs the receivables account \(information/.test(banner(ts)) && !red(ts), banner(ts).slice(0, 500));
    const cs = await go('cs');
    ok('cs (Customer sales): opens on the customer view, balances tie to the receivables account', /Customer Sales/.test(text(cs.doc, 'header')) && /Customer nameCustomer numberSale amount/.test(body(cs)) && /✓ Every customer's current balance/.test(banner(cs)) && green(cs), banner(cs).slice(0, 500));
  }
  if (!only || only === 'gl') {
    const t = await go('gl');
    ok('gl: this month — debits = credits, balance-sheet and P&L ties, green', green(t) && /3\/3 checks passed/.test(banner(t)), banner(t).slice(0, 500));
    await view(t, 'transactions');
    ok('gl: Transactions view lists journal lines', t.doc.querySelectorAll('#gl-grid tbody tr').length > 10);
    const tj = await go('gl', { journals: (p) => { const r = L.listJournalTransactions(p); r.Items[0].Lines[0].Amount += 5; return r; } });
    ok('gl: a journal line $5 off → out of balance and the ties fail', /✗ Σ debits = Σ credits/.test(banner(tj)) && red(tj), banner(tj).slice(0, 400));
    const tp = await go('gl', { pnl_period: (p) => { const r = L.profitAndLoss(p); r.AccountsBreakdown[0].AccountTotal += 10; return r; } });
    ok('gl: a P&L that differs from the journals → the income and expense tie fails', /✗ Income and expense categories/.test(banner(tp)) && red(tp), banner(tp).slice(0, 400));
  }
  if (!only || only === 'fy') {
    // Year end (decision D15): MYOB doesn't share the company file's year end, so the default is June (AU); the report's own
    // Year end control overrides it and the financial-year presets follow.
    const t = await go('pnl'), fy = t.doc.getElementById('mk-fy');
    ok('fy: Year end control, default June (AU), with the twelve months', fy && fy.value === '' && /Default \(June\)/.test(fy.options[0].textContent) && fy.options.length === 13, fy && fy.options[0].textContent);
    ok('fy: the banner says the June year end is the AU default', /AU default/.test(banner(t)), banner(t).slice(0, 500));
    const before = t.calls.length; fy.value = '12'; fy.dispatchEvent(new t.w.Event('change')); await t.settle(); await wait(60);
    const re = t.calls.slice(before).filter((x) => x.params && x.params.from_date);
    ok('fy: December year end → This financial year to date runs from 1 January', re.some((x) => x.params.from_date === '2026-01-01' && x.params.to_date === T), re.map((x) => [x.id, x.params.from_date, x.params.to_date]));
    ok('fy: the setting is saved with the report (display fy) and named in the banner', JSON.parse((t.setInputsLog[t.setInputsLog.length - 1] || {}).display || '{}').fy === '12' && /set in this report — year ends December/.test(banner(t)), banner(t).slice(0, 500));
  }
  if (!only || only === 'cmp') {
    // Compare to → Custom dates (decision D15)
    const t = await go('pnl'), sel = (id, v) => { const el = t.doc.getElementById(id); el.value = v; el.dispatchEvent(new t.w.Event('change')); };
    ok('cmp: Compare to offers Custom dates', [...t.doc.querySelectorAll('#mk-cmp option')].some((o) => o.value === 'custom'));
    sel('mk-cmp', 'custom'); await t.settle(); await wait(60);
    ok('cmp: Custom dates shows Compare from / to fields', !!t.doc.getElementById('mk-cmp-from') && !!t.doc.getElementById('mk-cmp-to'));
    const before = t.calls.length; sel('mk-cmp-from', '2025-01-01'); await t.settle(); await wait(60); sel('mk-cmp-to', '2025-03-31'); await t.settle(); await wait(60);
    const re = t.calls.slice(before).filter((x) => x.id === 'pnl_compare');
    ok('cmp: typed dates are fetched as typed', re.some((x) => x.params.from_date === '2025-01-01' && x.params.to_date === '2025-03-31'), re.map((x) => [x.params.from_date, x.params.to_date]));
    ok('cmp: the comparison column is labelled with the typed dates', /1 Jan 2025 – 31 Mar 2025/.test(body(t)), body(t).slice(0, 300));
  }
  console.log(fails ? `\n${fails}/${total} checks FAILED` : `\nALL ${total} checks passed`);
  process.exit(fails ? 1 : 0);
})();
