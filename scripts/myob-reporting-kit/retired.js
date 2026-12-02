// Templates retired on 2 Dec 2026 (lean report template plan). Each was another kit report opening on a different view, so it
// is now that view of the kept report; Cash Movement (M05) was a separate report whose figures the Statement of Cash Flows
// already shows (the Report Pack keeps its Cash movement page).
// Retired on 3 Dec 2026 (step 3): the Receivables and Payables Reconciliations (now views of the Exceptions Dashboard, whose
// review already had their exceptions), Bank Activity (now a General Ledger view) and Contacts (a contact list, not a report:
// balances are in the aged reports, and mySidekick reads the list from MYOB).
//   id      the retired report's config id         skill  its template folder and skill file (both removed)
//   keep    the kept report's config id             m      the library prompt IDs it covered (now the kept report's)
//   inputs  input defaults that open the kept report the way the retired one opened
//   display changes to the kept report's display JSON (v = the view)   pick  the same, in words
//   picks   a catalogue wording for one prompt ID   status, ask  the catalogue status and wording when no template covers it
// Used by gen-myob.js (removes the skills and templates; the foundation and the schedule skill say where each went),
// mk-catalogue.js (each prompt ID points at the kept report and its view) and the tests (a retired template's checks now run on
// the kept report opened with these settings — what a redirected request or schedule asks for).
module.exports = [
  { id: 'ag', skill: 'aged-receivables', title: 'Aged Receivables', m: 'M32', keep: 'ar', inputs: { method: 'Due date' }, pick: 'Ageing method = Days since due date' },
  { id: 'ap', skill: 'aged-payables', title: 'Aged Payables', m: 'M40', keep: 'ub', inputs: { method: 'Due date' }, pick: 'Ageing method = Days since due date' },
  { id: 'cs', skill: 'customer-sales', title: 'Customer Sales', m: 'M35', keep: 'sr', display: { v: 'customers' }, pick: 'Report = Customer sales' },
  { id: 'sp', skill: 'supplier-purchases', title: 'Supplier Purchases', m: 'M43', keep: 'pg', display: { v: 'suppliers' }, pick: 'Report = Supplier purchases' },
  { id: 'ia', skill: 'item-sales-analysis', title: 'Item Sales Analysis', m: 'M49', keep: 'il', display: { v: 'analysis' }, pick: 'Report = Item sales analysis' },
  { id: 'cd', skill: 'myob-customer-sales-detail', title: 'Customer Sales (Detail)', m: 'M36', keep: 'il', display: { v: 'customer' }, pick: 'Report = Customer sales (detail)' },
  { id: 'pyr', skill: 'payroll-register', title: 'Payroll Register', m: 'M21, M22', keep: 'py', display: { v: 'register' }, pick: 'Report = Payroll register' },
  { id: 'pys', skill: 'payroll-summary', title: 'Payroll Summary', m: 'M20', keep: 'py', display: { v: 'summary' }, pick: 'Report = Payroll summary' },
  { id: 'pyf', skill: 'accrual-by-fund', title: 'Accrual by Fund', m: 'M25, M26', keep: 'py', display: { v: 'fund' }, pick: 'Report = Accrual by fund' },
  { id: 'pyp', skill: 'myob-superannuation-payments', title: 'Superannuation Payments', m: 'M27', keep: 'py', display: { v: 'super' }, pick: 'Report = Superannuation payments' },
  { id: 'pyi', skill: 'pay-item-transactions', title: 'Pay Item Transactions', m: 'M30', keep: 'py', display: { v: 'items' }, pick: 'Report = Pay item transactions' },
  { id: 'je', skill: 'journal-entries', title: 'Journal Entries', m: 'M09', keep: 'gl', display: { v: 'journal' }, pick: 'Report = Journal entries' },
  { id: 'cx', skill: 'categories-transactions', title: 'Categories Transactions', m: 'M11', keep: 'gl', display: { v: 'category' }, pick: 'Report = Category transactions' },
  { id: 'cl', skill: 'categories-list', title: 'Categories List', m: 'M10', keep: 'tb', display: { v: 'list', zeros: 1 }, pick: 'Report = Categories list' },
  { id: 'bc', skill: 'coding', title: 'Coding', m: 'M18', keep: 'bt', display: { v: 'coding' }, pick: 'Report = Coding' },
  { id: 'ro', skill: 'reorder', title: 'Reorder', m: 'M47', keep: 'iv', display: { v: 'reorder' }, pick: 'Report = Reorder' },
  { id: 'it', skill: 'item-list', title: 'Item List', m: 'M51', keep: 'iv', display: { v: 'list' }, pick: 'Report = Item list' },
  { id: 'vr', skill: 'inventory-value-reconciliation', title: 'Inventory Value Reconciliation', m: 'M52', keep: 'iv', display: { v: 'recon' }, pick: 'Report = Inventory value reconciliation' },
  { id: 'jc', skill: 'job-profit-and-loss-comparison', title: 'Job Profit and Loss Comparison', m: 'M54', keep: 'jp', display: { v: 'compare' }, pick: 'Report = Jobs side by side' },
  { id: 'ja', skill: 'job-activity', title: 'Job Activity', m: 'M56', keep: 'jt', display: { v: 'activity' }, pick: 'Report = Job activity by category' },
  { id: 'jx', skill: 'job-exceptions', title: 'Job Exceptions', m: 'M57, M58', keep: 'jt', display: { v: 'exceptions' }, pick: 'Report = Job exceptions' },
  { id: 'cm', skill: 'cash-movement', title: 'Cash Movement', m: 'M05', keep: 'sc', also: 'rp', pick: 'the same movements, laid out by operating, investing and financing activities (the Report Pack keeps a Cash movement page)' },
  { id: 'rr', skill: 'receivables-reconciliation', title: 'Receivables Reconciliation', m: 'M33, M34', keep: 'ex', display: { v: 'rec' }, pick: 'Report = Receivables reconciliation with tax (the exceptions, M34, are in the Transaction review on the default view)', picks: { M34: 'see Receivables reconciliation exceptions in its Transaction review' } },
  { id: 'pr', skill: 'payables-reconciliation', title: 'Payables Reconciliation', m: 'M41, M42', keep: 'ex', display: { v: 'pay' }, pick: 'Report = Payables reconciliation with tax (the exceptions, M42, are in the Transaction review on the default view)', picks: { M42: 'see Payables reconciliation exceptions in its Transaction review' } },
  { id: 'ba', skill: 'bank-activity', title: 'Bank Activity', m: 'M15', keep: 'gl', display: { v: 'bank' }, pick: 'Report = Bank activity (pick one account above the report, or leave it on all bank and credit-card accounts)' },
  { id: 'co', skill: 'contacts', title: 'Contacts', m: 'M12', keep: 'ar', also: 'ub', status: 'guide', ask: 'Ask mySidekick for the contact list (it reads MYOB\'s contacts); balances are in “MYOB Aged Receivables” and “MYOB Aged Payables”',
    pick: 'customer balances (supplier balances: MYOB Aged Payables, `unpaid-bills`). A contact list is not a report: answer it from `list_contacts` in chat, without a template' },
];
// For the tests: a retired id opens the kept report (kept) with the retired opening as its manifest defaults (manifest, given the
// test's own manifest reader) — what mk-variants.js used to write, and what a redirected request or schedule asks for.
const byId = Object.fromEntries(module.exports.map((r) => [r.id, r]));
module.exports.kept = (id) => (byId[id] ? byId[id].keep : id);
module.exports.manifest = (id, read) => {
  const r = byId[id]; if (!r) return read(id);
  const m = JSON.parse(JSON.stringify(read(r.keep)));
  Object.keys(r.inputs || {}).forEach((k) => { m.inputs.find((i) => i.name === k).default = r.inputs[k]; });
  if (r.display) { const d = m.inputs.find((i) => i.name === 'display'); d.default = JSON.stringify(Object.assign(JSON.parse(d.default), r.display)); }
  return m;
};
