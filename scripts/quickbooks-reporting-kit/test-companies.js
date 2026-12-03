// The Client box on a multi-company QuickBooks connection (LIB-002): list_companies fills it, every binding sends the chosen
// company as qbo_realm_id ('' = the connection's default), and switching company reloads everything for that company only.
const { run, hydrate } = require('./harness.js');
const F = require('./fixtures.js');
const SPECS = require('./specs.js');
const fs = require('fs'), path = require('path');
let total = 0, fails = 0;
const text = (d, sel) => (d.querySelector(sel) || {}).textContent || '';
function ok(n, c, info) { total++; if (!c) { fails++; console.log('  FAIL', n, info === undefined ? '' : String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 500)); } }
const manifestOf = (r) => JSON.parse(fs.readFileSync(path.join(__dirname, 'reports', r + '.manifest.json'), 'utf8'));

const A = '9341453172472525', B = '9130350410213456';
const TWO = (bStatus) => () => ({ defaultRealmId: A, canAddCompanies: true, companies: [
  { realmId: A, name: 'Enterprise AI Pty Ltd', status: 'ok', isDefault: true },
  { realmId: B, name: 'Harbour Cafe Pty Ltd', status: bStatus || 'ok', isDefault: false }] });
// Company B keeps a calendar financial year, so a "this financial year" preset must move when the reader switches to it.
const CIB = { QueryResponse: { CompanyInfo: [{ Id: '1', CompanyName: 'Harbour Cafe Pty Ltd', LegalName: 'Harbour Cafe Pty Ltd', Country: 'AU', FiscalYearStartMonth: 'January' }] } };
// Like the connector, every tool refuses a company the connection doesn't reach.
const reach = (fn) => (p) => { if (p.qbo_realm_id && p.qbo_realm_id !== A && p.qbo_realm_id !== B) throw new Error('qbo_realm_id ' + p.qbo_realm_id + " is not one of this connection's QuickBooks companies."); return fn(p); };
const byCompany = (fx) => Object.assign(Object.fromEntries(Object.entries(fx).map(([k, fn]) => [k, reach(fn)])), { companies: TWO(), company_info: reach((p) => (p.qbo_realm_id === B ? CIB : F.companyInfo)) });
const realmOf = (c) => c.params && c.params.qbo_realm_id;

(async () => {
  // 1. Every QuickBooks-accounting manifest declares the company input and binds it on every binding but the list.
  for (const f of fs.readdirSync(path.join(__dirname, 'reports')).filter((x) => x.endsWith('.manifest.json'))) {
    const m = JSON.parse(fs.readFileSync(path.join(__dirname, 'reports', f), 'utf8'));
    if (!m.bindings.some((b) => b.tool.mcp === 'quickbooks-accounting')) continue;
    const name = f.replace('.manifest.json', '');
    ok(name + ': company input, default empty', m.inputs.some((i) => i.name === 'company' && i.type === 'string' && i.default === ''));
    ok(name + ': list_companies binding', m.bindings.some((b) => b.id === 'companies' && b.tool.name === 'list_companies' && !Object.keys(b.params).length));
    const missing = m.bindings.filter((b) => b.id !== 'companies' && !(b.params.qbo_realm_id && b.params.qbo_realm_id.kind === 'input' && b.params.qbo_realm_id.input === 'company')).map((b) => b.id);
    ok(name + ': every binding sends qbo_realm_id from the company input', !missing.length, missing);
  }

  // 2. Profit and Loss, two companies: the box lists both, the first load asks for the default company ('').
  const pnl = manifestOf('pnl'), pfx = byCompany(SPECS.pnl.fx(F));
  let t = await run('pnl', pnl, pfx);
  const sel = () => t.doc.getElementById('qb-client');
  ok('pnl: no script errors', t.errs.length === 0, t.errs);
  ok('pnl: Client box lists both companies', sel() && !sel().disabled && sel().options.length === 2, sel() && [...sel().options].map((o) => o.text));
  ok('pnl: the default company is selected', sel() && sel().value === A, sel() && sel().value);
  ok('pnl: first load asks for the default company', t.calls.filter((c) => c.id !== 'companies').every((c) => realmOf(c) === ''), t.calls.map((c) => [c.id, realmOf(c)]));
  ok('pnl: header names the default company', text(t.doc, '#qb-head .co') === 'Enterprise AI Pty Ltd', text(t.doc, '#qb-head .co'));
  ok('pnl: starts on the July financial year', t.setInputsLog.length === 0 || (t.setInputsLog.at(-1).start_date || '').endsWith('-07-01'), t.setInputsLog.at(-1));
  // switch to company B
  const n0 = t.calls.length; sel().value = B; sel().dispatchEvent(new t.w.Event('change')); await t.settle(); await t.settle();
  const after = t.calls.slice(n0).filter((c) => c.requery);
  ok('pnl: switching reloads every binding but the company list', ['pnl', 'pnl_compare', 'company_info', 'prefs'].every((id) => after.some((c) => c.id === id && realmOf(c) === B)) && !after.some((c) => c.id === 'companies'), after.map((c) => [c.id, realmOf(c)]));
  ok('pnl: no call for company B goes to another company', after.filter((c) => realmOf(c) !== B).length === 0, after.map((c) => [c.id, realmOf(c)]));
  ok('pnl: header names company B', text(t.doc, '#qb-head .co') === 'Harbour Cafe Pty Ltd', text(t.doc, '#qb-head .co'));
  ok('pnl: the box keeps company B', sel().value === B, sel().value);
  const said = t.setInputsLog.at(-1) || {};
  ok('pnl: the saved inputs carry company B', said.company === B, said);
  ok('pnl: "This financial year to date" rolls to company B\'s January year', said.start_date === '2026-01-01' && after.some((c) => c.id === 'pnl' && c.params.start_date === '2026-01-01' && realmOf(c) === B), [said.start_date, after.filter((c) => c.id === 'pnl').map((c) => c.params.start_date)]);
  ok('pnl: no invalid calls', t.calls.filter((c) => c.error).length === 0, t.calls.filter((c) => c.error));
  ok('pnl: banner not failing', !t.doc.querySelector('#qb-banner').className.includes('fail'), text(t.doc, '#qb-banner').slice(0, 300));
  ok('pnl: sources name the company and the list', text(t.doc, '#qb-sources').includes('QuickBooks company ' + B + ')') && text(t.doc, '#qb-sources').includes('list_companies'), text(t.doc, '#qb-sources').slice(0, 400));

  // 3. A report whose bindings take no other input (Aged Receivables, uses: {}) still reloads everything for the company.
  const ar = manifestOf('ar'); t = await run('ar', ar, byCompany(SPECS.ar.fx(F)));
  const m0 = t.calls.length; sel().value = B; sel().dispatchEvent(new t.w.Event('change')); await t.settle();
  const arIds = ar.bindings.map((b) => b.id).filter((id) => id !== 'companies');
  ok('ar: switching reloads all ' + arIds.length + ' bindings for company B', arIds.every((id) => t.calls.slice(m0).some((c) => c.id === id && realmOf(c) === B)), t.calls.slice(m0).map((c) => [c.id, realmOf(c)]));
  ok('ar: no script errors', t.errs.length === 0, t.errs);

  // 4. A saved copy whose company this connection no longer reaches: the box names it rather than showing another company.
  const gone = JSON.parse(JSON.stringify(ar)); gone.inputs.find((i) => i.name === 'company').default = '1234567890';
  t = await run('ar', gone, byCompany(SPECS.ar.fx(F)), { bundleInputs: true });
  ok('copy: the missing company is selected and named', sel() && sel().value === '1234567890' && sel().selectedOptions[0].text === 'QuickBooks company 1234567890 (not on this connection)', sel() && [sel().value, sel().selectedOptions[0] && sel().selectedOptions[0].text]);
  ok('copy: the reader can switch to a company the connection reaches', sel() && !sel().disabled && sel().options.length === 3);
  ok('copy: its failed data is visible', t.doc.querySelector('#qb-banner').className.includes('fail'), text(t.doc, '#qb-banner').slice(0, 200));

  // 5. A company that needs a reconnect says so.
  t = await run('ar', ar, Object.assign(byCompany(SPECS.ar.fx(F)), { companies: TWO('reconnect_required') }));
  ok('reconnect: labelled', [...sel().options].some((o) => o.value === B && o.text === 'Harbour Cafe Pty Ltd (reconnect needed)'), [...sel().options].map((o) => o.text));

  // 6. One company: the box shows it and cannot switch.
  t = await run('ar', ar, SPECS.ar.fx(F));
  ok('one company: shown, not switchable', sel() && sel().disabled && sel().options.length === 1 && sel().options[0].text === 'Enterprise AI Pty Ltd', sel() && [sel().disabled, sel().options.length]);

  // 7. No company list (an older connector, or the call failed): the Client box names the company, and the banner says why, not red.
  t = await run('ar', ar, SPECS.ar.fx(F), { fail: { companies: { code: 'tool_not_found', message: 'list_companies not found' } } });
  ok('no list: the box names the company', sel() && sel().options.length === 1 && sel().options[0].text === 'Enterprise AI Pty Ltd', sel() && sel().options[0].text);
  ok('no list: banner lists it for information, not red', !t.doc.querySelector('#qb-banner').className.includes('fail') && text(t.doc, '#qb-banner').includes('Company list (list_companies)'), text(t.doc, '#qb-banner').slice(0, 300));
  ok('no list: no script errors', t.errs.length === 0, t.errs);

  // 8. Snapshot: the box is shown but cannot switch, and nothing reloads.
  t = await run('ar', ar, byCompany(SPECS.ar.fx(F)), { mode: 'snapshot', bundle: hydrate(ar, byCompany(SPECS.ar.fx(F)), {}) });
  ok('snapshot: box disabled', sel() && sel().disabled);
  ok('snapshot: no reload', t.calls.filter((c) => c.requery).length === 0);

  // 9. Forecasts has no room for a persona input: Detail level lives in display.w and never reloads data.
  const fc = manifestOf('forecast');
  ok('forecast: no persona input, 8 inputs', !fc.inputs.some((i) => i.name === 'persona') && fc.inputs.length <= 8, fc.inputs.map((i) => i.name));
  t = await run('forecast', fc, SPECS.forecast.fx(F));
  ok('forecast: opens in summary (Executive)', t.doc.body.classList.contains('persona-summary') && t.doc.getElementById('qb-persona').value === 'Client', t.doc.body.className);
  const k0 = t.calls.length, ps = t.doc.getElementById('qb-persona'); ps.value = 'Bookkeeper'; ps.dispatchEvent(new t.w.Event('change')); await t.settle();
  ok('forecast: Detail switches to detail mode', t.doc.body.classList.contains('persona-detail'), t.doc.body.className);
  ok('forecast: Detail is saved in display.w', JSON.parse((t.setInputsLog.at(-1) || {}).display || '{}').w === 'Bookkeeper', t.setInputsLog.at(-1));
  ok('forecast: Detail never reloads data', t.calls.slice(k0).filter((c) => c.requery).length === 0, t.calls.slice(k0));
  ok('forecast: no script errors', t.errs.length === 0, t.errs);

  console.log(fails ? `\n${fails}/${total} company checks FAILED` : `\nALL ${total} company checks passed`);
  process.exit(fails ? 1 : 0);
})();
