// node mk-libraries.js — writes libraries.json: every report template the three platform reporting studios ship
// (plugins/<platform>-reporting-studio/reports/<slug>/report.json), for CRA-16. The catalogue lists them under
// "Platform reports" for the selected client's platform, and the platform-reports skill routes to them with
// artifact_from_template. `client` is the template input that selects the client (LIB-002): Xero `org`
// (xero_tenant_id), MYOB `company_file` (myob_company_file_id); QuickBooks has none (one company per connection).
const fs = require('fs'), path = require('path');
const PLUGINS = path.join(__dirname, '..', '..', 'plugins');
const STUDIO = { xero: 'xero-reporting-studio', myob: 'myob-reporting-studio', quickbooks: 'quickbooks-reporting-studio' };
const CLIENT = { xero: 'org', myob: 'company_file', quickbooks: null };

// Studio templates retired by the lean report plan (steps 1 and 2 on 2 Dec 2026, step 3 on 3 Dec 2026). Each is now a view of a kept template (`to`), or its
// content is shown by one. The platform-reports skill sends a request for one of these (by title, code or slug, including
// a schedule written before the change) to the kept template, and the catalogue names it on the kept template's box.
// A retired slug still on disk (before the studio's own change is merged) is left out of the list all the same.
const RETIRED = {
  xero: [
    ['xero-tracking-category-pnl', 'Xero Profit and Loss by Tracking Category', '', 'xero-profit-and-loss', 'Columns by tracking category, then pick the category'],
    ['xero-cash-position', 'Xero Cash Position', 'P12', 'xero-cash-flow-manager', 'today\'s balance and the 30-day projection; for cash in and out by month open Xero Business Overview, for bank balances and debtor and creditor days Xero Performance Overview'],
    ['xero-visualise', 'Xero Visualise', 'P15', 'xero-performance-overview', 'profit, margins and expenses by month; for ratios and KPIs against targets open Xero Business Health Scorecard'],
    ['xero-gst-reconciliation-detail', 'Xero GST Reconciliation', '', 'xero-activity-statement', 'View = By tax rate: GST per tax rate, then the reconciliation to the GST account']
  ],
  myob: [
    ['aged-receivables', 'MYOB Aged Receivables', 'M32', 'unpaid-invoices', 'Ageing method = Days since due date'],
    ['aged-payables', 'MYOB Aged Payables', 'M40', 'unpaid-bills', 'Ageing method = Days since due date'],
    ['customer-sales', 'MYOB Customer Sales', 'M35', 'sales-register', 'Report = Customer sales'],
    ['supplier-purchases', 'MYOB Supplier Purchases', 'M43', 'purchase-register', 'Report = Supplier purchases'],
    ['item-sales-analysis', 'MYOB Item Sales Analysis', 'M49', 'item-sales', 'Report = Item sales analysis (by month)'],
    ['myob-customer-sales-detail', 'MYOB Customer Sales (Detail)', 'M36', 'item-sales', 'Report = Customer sales (detail)'],
    ['payroll-register', 'MYOB Payroll Register', 'M21', 'myob-pay-run-history', 'Report = Payroll register'],
    ['payroll-summary', 'MYOB Payroll Summary', 'M20', 'myob-pay-run-history', 'Report = Payroll summary'],
    ['accrual-by-fund', 'MYOB Accrual by Fund', 'M25', 'myob-pay-run-history', 'Report = Accrual by fund'],
    ['myob-superannuation-payments', 'MYOB Superannuation Payments', 'M27', 'myob-pay-run-history', 'Report = Superannuation payments'],
    ['pay-item-transactions', 'MYOB Pay Item Transactions', 'M30', 'myob-pay-run-history', 'Report = Pay item transactions'],
    ['journal-entries', 'MYOB Journal Entries', 'M09', 'general-ledger', 'Report = Journal entries'],
    ['categories-transactions', 'MYOB Categories Transactions', 'M11', 'general-ledger', 'Report = Category transactions'],
    ['categories-list', 'MYOB Categories List', 'M10', 'trial-balance', 'Report = Categories list'],
    ['coding', 'MYOB Coding', 'M18', 'bank-transactions', 'Report = Coding'],
    ['reorder', 'MYOB Reorder', 'M47', 'stock-on-hand', 'Report = Reorder'],
    ['item-list', 'MYOB Item List', 'M51', 'stock-on-hand', 'Report = Item list'],
    ['inventory-value-reconciliation', 'MYOB Inventory Value Reconciliation', 'M52', 'stock-on-hand', 'Report = Inventory value reconciliation'],
    ['job-profit-and-loss-comparison', 'MYOB Job Profit and Loss Comparison', 'M54', 'job-profit-and-loss', 'Report = Jobs side by side'],
    ['job-activity', 'MYOB Job Activity', 'M56', 'job-transactions', 'Report = Job activity by category'],
    ['job-exceptions', 'MYOB Job Exceptions', 'M57', 'job-transactions', 'Report = Job exceptions'],
    ['cash-movement', 'MYOB Cash Movement', 'M05', 'myob-statement-of-cash-flows', 'the same figures laid out by activity; MYOB Report Pack keeps a Cash movement page'],
    ['receivables-reconciliation', 'MYOB Receivables Reconciliation', 'M33', 'exceptions-dashboard', 'Report = Receivables reconciliation with tax; the exceptions (M34) are in the Transaction review on the default view'],
    ['payables-reconciliation', 'MYOB Payables Reconciliation', 'M41', 'exceptions-dashboard', 'Report = Payables reconciliation with tax; the exceptions (M42) are in the Transaction review on the default view'],
    ['bank-activity', 'MYOB Bank Activity', 'M15', 'general-ledger', 'Report = Bank activity, then pick the bank account or leave it on all bank and credit-card accounts'],
    ['contacts', 'MYOB Contacts', 'M12', 'unpaid-invoices', 'customer balances; for supplier balances open MYOB Aged Payables; for the contact list itself, list the MYOB contacts in chat']
  ],
  quickbooks: [
    ['quickbooks-inventory-overview', 'QuickBooks Inventory Overview', 'Q14', 'quickbooks-inventory', 'Report = Inventory overview'],
    ['quickbooks-projects-overview', 'QuickBooks Projects Overview', 'Q13', 'quickbooks-projects', 'Report = Projects overview'],
    ['quickbooks-business-feed', 'QuickBooks Business Feed', 'Q01', 'quickbooks-homepage', 'last month\'s Profit and Loss; for trends by month open QuickBooks Performance Overview'],
    ['quickbooks-business-snapshot', 'QuickBooks Business Snapshot', 'Q20', 'quickbooks-homepage', 'income and expenses; for the year-on-year comparison and A/R and A/P ageing open QuickBooks Performance Overview'],
    ['quickbooks-gst-overview', 'QuickBooks GST Overview', 'Q15', 'quickbooks-gst-bas', 'run it for each period to compare them'],
    ['quickbooks-customer-hub', 'QuickBooks Customer Hub', 'Q12', 'quickbooks-sales-overview', 'unpaid and overdue invoices; for quotes open QuickBooks Customer Sales, Report = Quotes by Customer']
  ]
};
// Titles renamed by the same plan. Once a studio's change is merged its report.json titles match and its entries are a no-op.
const TITLES = {
  xero: { 'xero-cash-flow-manager': 'Xero Cash Flow Forecast' },
  myob: { dashboard: 'MYOB Business Overview', 'unpaid-invoices': 'MYOB Aged Receivables', 'unpaid-bills': 'MYOB Aged Payables', 'myob-pay-run-history': 'MYOB Payroll Summary', 'budget-management': 'MYOB Budget vs Actual' },
  quickbooks: { 'quickbooks-cash-flow-overview': 'QuickBooks Cash Flow Forecast', 'quickbooks-employees-and-time': 'QuickBooks Timesheets' }
};

const out = {};
for (const [p, plugin] of Object.entries(STUDIO)) {
  const dir = path.join(PLUGINS, plugin, 'reports');
  const retired = (RETIRED[p] || []).map(([slug, title, code, to, view]) => ({ slug, title, code, to, view }));
  const gone = new Set(retired.map((r) => r.slug));
  const list = fs.readdirSync(dir).filter((s) => !gone.has(s) && fs.existsSync(path.join(dir, s, 'report.json'))).map((slug) => {
    const j = JSON.parse(fs.readFileSync(path.join(dir, slug, 'report.json'), 'utf8'));
    const inputs = ((j.dataBindings && j.dataBindings.inputs) || []).map((i) => i.name);
    const client = CLIENT[p] && inputs.includes(CLIENT[p]) ? CLIENT[p] : null;
    if (CLIENT[p] && !client) throw new Error(plugin + '/' + slug + ' has no ' + CLIENT[p] + ' input: the client could not be passed');
    const d = String(j.description || '');
    const code = ((j.tags || []).find((t) => /^[PMQ]\d{2}[a-z]?$/i.test(t)) || (d.match(/\(([PMQ]\d{2}[a-z]?)\)/i) || [])[1] || '').toUpperCase();
    // the part after "<name> (code):" or "<name> —", i.e. what the report shows, first sentence, ≤ 160 characters
    const rest = d.replace(/^[^:—]*?(?:\([PMQ]\d{2}[a-z]?\))?\s*(?::|—)\s*/i, '');
    const blurb = (rest === d ? '' : rest).split(/(?<=\.)\s/)[0].replace(/\.$/, '').slice(0, 160);
    const title = (TITLES[p] || {})[slug] || j.title;
    // a retired template whose title the kept one now carries (MYOB Aged Receivables / Payables) is not listed as "also covers"
    const also = retired.filter((r) => r.to === slug && r.title !== title).map((r) => ({ code: r.code, title: r.title, view: r.view }));
    return Object.assign({ slug, title, code, blurb, client }, also.length ? { also } : {});
  }).sort((a, b) => a.title.localeCompare(b.title));
  for (const r of retired) {
    const kept = list.find((k) => k.slug === r.to);
    if (!kept) throw new Error(plugin + ': retired ' + r.slug + ' points to ' + r.to + ', which is not a template');
    r.toTitle = kept.title;
  }
  out[p] = { plugin, client: CLIENT[p], reports: list, retired };
  console.log(p, list.length, 'templates,', retired.length, 'retired');
}
fs.writeFileSync(path.join(__dirname, 'libraries.json'), JSON.stringify(out, null, 1) + '\n');
