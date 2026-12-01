// PRA-01 Client Summary Metrics, tested against the aggregate-tool CONTRACT (see
// ../../../practice-agg-brief.md): {asOf, clients:[{id,name,...}], errors:[], totals:{}, truncated}.
// The real tools are built by sibling agents against this same contract; these fixtures stand in for
// them until that lands, and double as the acceptance test for the contract shape itself.
const { manifest } = require('../build.js');
const { run, suite } = require('../harness.js');
const { ok, done } = suite('client-summary');
const REF = 'reports/client-summary', man = manifest(REF);

// Xero side: raw Xero responses per organisation (xero-raw.js), read by the report's own fan-out (xero-fan.js) the way
// the retired get_practice_client_summary did server-side: page-1 counts from Xero's pagination.itemCount, accounts
// counted (bank accounts = Type BANK). Employees come from the Xero Payroll AU API connector (xero-payroll-au-api):
// active employees across pages, and when there are none to read the cell is N/A with the reason, never an error.
const { counted, employees, accounts, orgs } = require('../xero-raw.js');
const counts = (contacts, bank, other, invoices, bills, emps) => ({
  x_contacts: () => counted('Contacts', contacts), x_accounts: () => accounts(bank, other),
  x_invoices: () => counted('Invoices', invoices), x_bills: () => counted('Invoices', bills), x_employees: employees(emps) });
const IRVINE = { tenantId: 'xt-1', tenantName: 'Irvine Jackson Pty Ltd', updatedDateUtc: '2026-10-07T09:12:46.7748050', fx: counts(42, 2, 66, 120, 54, 6) };
const SOUTHGATE = { tenantId: 'xt-2', tenantName: 'Southgate Services Ltd', fx: counts(11, 1, 54, 30, 18, 2) };
const xeroOk = () => orgs([IRVINE, SOUTHGATE]);
const myobOk = () => ({
  asOf: '2026-10-08T02:00:00.000Z',
  clients: [{ id: 'cf-mysmb', name: 'mySMB.com', contactsCount: 20, accountsCount: 40, invoicesCount: 15, billsCount: 9, employeesCount: 4, bankAccountsCount: 1, connectionStatus: 'connected' }],
  errors: [], totals: {}, truncated: false
});

(async () => {
  // 1. both platforms connected and healthy
  let t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }));
  ok('no script errors', !t.errs.length, t.errs);
  const text = (sel) => (t.doc.querySelector(sel) || { textContent: '' }).textContent.replace(/\s+/g, ' ');
  ok('3 client rows (2 Xero + 1 MYOB)', t.doc.querySelectorAll('tbody tr').length === 3);
  ok('platform badges shown (X and M)', /X/.test(text('tbody')) && /M/.test(text('tbody')));
  ok('totals row sums both platforms (contacts 42+11+20=73)', /73/.test(text('tfoot')));
  ok('QuickBooks note shown, not a missing-data error', /one company per connection/.test(text('#notices')));
  ok('checks banner passes (both platforms loaded, no leakage check present)', /Checks passed/.test(text('#banner')) && /Xero clients loaded/.test(text('#banner')) && /MYOB clients loaded/.test(text('#banner')));

  // 2. sort by a column
  t.doc.querySelector('th[data-k="contacts"]').click();
  let rows = [...t.doc.querySelectorAll('tbody tr td:nth-child(2)')].map((e) => e.textContent);
  ok('ascending sort by contacts (Southgate 11 first)', rows[0] === 'Southgate Services Ltd', rows);
  t.doc.querySelector('th[data-k="contacts"]').click();
  rows = [...t.doc.querySelectorAll('tbody tr td:nth-child(2)')].map((e) => e.textContent);
  ok('descending sort by contacts (Irvine Jackson 42 first)', rows[0] === 'Irvine Jackson Pty Ltd', rows);

  // 3. search
  const q = t.doc.getElementById('q'); q.value = 'Southgate'; q.dispatchEvent(new t.w.Event('input'));
  ok('search narrows to one client', t.doc.querySelectorAll('tbody tr').length === 1);
  ok('totals row recomputes for the filtered set (contacts 11, not 73)', /11/.test(text('tfoot')) && !/73/.test(text('tfoot')));
  q.value = ''; q.dispatchEvent(new t.w.Event('input'));

  // 4. one platform down: the other's clients still render, failure named, no blank page
  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }), { fail: { myob: { code: 'needs_connection', message: 'needs' } } });
  ok('Xero rows still show when MYOB is down', t.doc.querySelectorAll('tbody tr').length === 2);
  ok('MYOB connect notice shown', /connect myob/i.test(text('#notices')));
  ok('checks banner: MYOB failed, Xero passed', /1 check failed/.test(text('#banner')) && /MYOB clients loaded/.test(text('#banner')));

  // 5. a client-level error inside the Xero payload doesn't blank the report
  const xeroPartial = () => orgs([IRVINE, { ...SOUTHGATE, fx: { ...SOUTHGATE.fx, x_contacts: () => { throw new Error('Xero returned 500'); } } }]);
  t = await run(REF, man, Object.assign(xeroPartial(), { myob: myobOk }));
  ok('the failing client is named in a notice, the healthy one still renders', /Southgate Services Ltd: Xero returned 500/.test(text('#notices')) && t.doc.querySelectorAll('tbody tr').length === 2);

  // 6. truncation is surfaced, not silent
  const xeroTruncated = () => orgs(Array.from({ length: 61 }, (_, i) => ({ tenantId: 'xt-' + (100 + i), tenantName: 'Client ' + (i + 1), fx: counts(1, 1, 1, 1, 1, 1) })));
  t = await run(REF, man, Object.assign(xeroTruncated(), { myob: myobOk }), { wait: 400 });
  ok('truncation notice shown', /first 60 clients/.test(text('#notices')) && /Showing the first 60 of 61 clients/.test(text('#notices')), text('#notices'));
  ok('only the first 60 organisations are read', new Set(t.calls.filter((c) => c.requery).map((c) => c.params.xero_tenant_id)).size === 60);

  // 7. nothing connected
  t = await run(REF, man, {}, { fail: { xero_connections: { code: 'needs_connection', message: 'needs' }, myob: { code: 'needs_connection', message: 'needs' } } });
  ok('nothing connected: no rows, both notices shown, not a crash', t.doc.querySelectorAll('tbody tr').length === 1 && /No clients matched/.test(text('tbody')) && /connect xero/i.test(text('#notices')) && /connect myob/i.test(text('#notices')));

  // 8. downloads + dark theme
  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }));
  t.doc.getElementById('xls').click(); await t.settle();
  const blob = t.downloads.find((d) => d.blob);
  const x = blob ? Buffer.from(await blob.blob.arrayBuffer()).toString('utf8') : '';
  ok('Excel download contains every client row', x.includes('Irvine Jackson') && x.includes('Southgate') && x.includes('mySMB.com'));
  t.doc.getElementById('pdf').click();
  ok('Download PDF prints', t.downloads.some((d) => d.print));
  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }), { theme: 'dark' });
  ok('dark theme stamp honoured, no prefers-color-scheme', t.doc.documentElement.getAttribute('data-myhub-theme') === 'dark' && !/prefers-color-scheme/.test(t.doc.documentElement.outerHTML));

  // 9. clients input: declared on the manifest, wired to both bindings, and actually narrows the
  // result when the agent sets it (the tool itself does the filtering live — this fixture mock
  // stands in for that by honouring the same comma-separated-ids contract the real tools accept).
  const clientsInput = man.inputs.find((i) => i.name === 'clients');
  ok('manifest declares a clients input (string, <=500 chars, default empty = every client)', clientsInput && clientsInput.type === 'string' && clientsInput.maxLength <= 500 && clientsInput.default === '');
  ok('MYOB consumes it in its binding; the Xero side applies it in the report (no Xero binding needs it)', man.bindings.filter((b) => b.tool.mcp === 'myob-accounting').every((b) => b.params.clients && b.params.clients.input === 'clients') && man.bindings.filter((b) => b.tool.mcp === 'xero-api').every((b) => !b.params.clients));

  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }), { snapshotInputs: { clients: 'xt-2' } });
  ok('only the selected Xero organisation is read', t.calls.filter((c) => c.requery).every((c) => c.params.xero_tenant_id === 'xt-2'), t.calls.filter((c) => c.requery).map((c) => c.params.xero_tenant_id));
  ok('setting clients narrows Xero to just that id, MYOB (no filter requested of it) still shows its own client', t.doc.querySelectorAll('tbody tr').length === 2 && /Southgate/.test(text('tbody')) && !/Irvine Jackson/.test(text('tbody')) && /mySMB\.com/.test(text('tbody')));

  // 10. employees: read from the Xero Payroll AU API connector, active only, every page; each "can't count" case is
  // an N/A cell with its reason (tooltip), never a failed client or a report-wide notice.
  const empBinding = man.bindings.find((b) => b.id === 'x_employees');
  ok('employees binding reads xero-payroll-au-api list_employees, active only, paged', empBinding && empBinding.tool.mcp === 'xero-payroll-au-api' && empBinding.tool.name === 'list_employees' && empBinding.params.where.value === 'Status=="ACTIVE"' && empBinding.params.page.input === 'page', empBinding);
  ok('no Xero report binding still asks xero-api for employees', !man.bindings.some((b) => b.tool.mcp === 'xero-api' && b.tool.name === 'list_employees'));
  const fail = (msg) => () => { throw new Error(msg); };
  const emp = (name, x) => ({ tenantId: 'xt-' + name, tenantName: name, fx: Object.assign(counts(5, 1, 9, 3, 2, 0), { x_employees: x }) });
  const cellOf = (doc, name) => { const tr = [...doc.querySelectorAll('tbody tr')].find((r) => r.textContent.includes(name)); const th = [...doc.querySelectorAll('thead th')]; const i = th.findIndex((h) => h.getAttribute('data-k') === 'employees'); return tr ? tr.children[i] : null; };
  t = await run(REF, man, Object.assign(orgs([
    emp('Big Payroll', employees(150)),
    emp('No Staff', employees(0)),
    emp('No Payroll', fail('tool_error: xero-payroll-au-api.list_employees failed (404): <Response><ErrorNumber>0</ErrorNumber><Type>Error</Type><Message>Payroll has not been provisioned</Message></Response>')),
    emp('Not Shared', fail('tool_error: xero-payroll-au-api.list_employees failed (403): {"Type":null,"Title":"Forbidden","Status":403,"Detail":"AuthenticationUnsuccessful"}')),
    emp('Odd Error', fail('tool_error: xero-payroll-au-api.list_employees failed (500): boom'))
  ]), { myob: myobOk }), { wait: 400 });
  ok('no script errors (employees cases)', !t.errs.length, t.errs);
  ok('every client still renders (no employees case fails the client)', ['Big Payroll', 'No Staff', 'No Payroll', 'Not Shared', 'Odd Error'].every((n) => cellOf(t.doc, n)) && !/Big Payroll:|No Payroll:|Not Shared:|Odd Error:/.test(text('#notices')), text('#notices'));
  ok('150 active employees counted across 2 pages', /150/.test(cellOf(t.doc, 'Big Payroll').textContent) && t.calls.filter((c) => c.requery && c.id === 'x_employees' && c.params.xero_tenant_id === 'xt-Big Payroll').map((c) => c.params.page).join() === '1,2', t.calls.filter((c) => c.requery && c.id === 'x_employees').map((c) => c.params));
  ok('payroll with no employees shows 0, not N/A', cellOf(t.doc, 'No Staff').textContent.trim() === '0', cellOf(t.doc, 'No Staff').outerHTML);
  ok('no Xero Payroll: N/A with "not set up" reason', /N\/A/.test(cellOf(t.doc, 'No Payroll').textContent) && /Xero Payroll is not set up/.test(cellOf(t.doc, 'No Payroll').getAttribute('title')));
  ok('organisation not shared with the payroll connection: N/A with reconnect reason', /not shared with the Xero Payroll AU API connection/.test(cellOf(t.doc, 'Not Shared').getAttribute('title') || ''));
  ok('any other payroll error: N/A naming the error', /Xero Payroll employees were unavailable: .*500/.test(cellOf(t.doc, 'Odd Error').getAttribute('title') || ''));
  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }), { fail: { x_employees: { code: 'needs_connection', message: 'Connect xero-payroll-au-api to see this data' } } });
  ok('payroll connector not connected: other columns load, employees N/A says connect it, no report-wide notice', /42/.test(text('tbody')) && /Connect Xero Payroll AU API/.test(cellOf(t.doc, 'Irvine Jackson').getAttribute('title') || '') && !/connect xero/i.test(text('#notices')), text('#notices'));
  t = await run(REF, man, Object.assign(xeroOk(), { myob: myobOk }), { fail: { x_employees: { code: 'needs_connection', message: 'Your xero-payroll-au-api sign-in has expired. Reconnect it in Settings > Connections to refresh this data' } } });
  ok('payroll sign-in expired: same connect reason', /Connect Xero Payroll AU API/.test(cellOf(t.doc, 'Southgate').getAttribute('title') || ''));

  done();
})();
