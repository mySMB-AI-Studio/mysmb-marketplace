// Purpose tags for every report template (lean report template plan, 3 Dec 2026). Each template gets one tag for the job it
// does and one for how the practice classes it, so a search in Reports › Templates lists that job's reports for every ledger:
// "month-end", "payroll", "tax", "bookkeeping". Template search matches tags as well as titles and descriptions (myHubV2
// apps/web/src/components/artifacts/report-template-filter.ts), so this needs no platform change.
//
// - Jobs: the groups of the Report Template Matrix. Unpaid & Aged Accounts covers both receivables and payables.
// - Classes: the practice's Bookkeeping / Accounting / Other Business Services split, from the original reporting file.
//
// Each kit's generator adds these to the template's own tags (purposeTags). A template with no entry stops the build, so a new
// template needs its purpose here first; an entry for a template that is no longer generated stops it too (checkPurpose).
'use strict';
const JOBS = ['overview', 'financials', 'budgets', 'receivables', 'payables', 'cash', 'tax', 'sales', 'purchases', 'inventory', 'jobs', 'payroll', 'month-end', 'practice', 'packs'];
const CLASSES = ['bookkeeping', 'accounting', 'other-business-services'];
const PURPOSE = {
  'xero-reporting-studio': {
    'unpaid-aged-accounts-xero': 'receivables payables bookkeeping',
    'xero-activity-statement': 'tax accounting',
    'xero-aged-payables': 'payables bookkeeping',
    'xero-aged-receivables': 'receivables bookkeeping',
    'xero-balance-sheet': 'financials accounting',
    'xero-bank-reconciliation-status': 'cash bookkeeping',
    'xero-budget-vs-actual': 'budgets accounting',
    'xero-business-health-scorecard': 'overview accounting',
    'xero-business-overview': 'overview accounting',
    'xero-cash-flow-manager': 'cash accounting',
    'xero-cash-summary': 'cash bookkeeping',
    'xero-exceptions-dashboard': 'month-end bookkeeping',
    'xero-general-ledger': 'financials bookkeeping',
    'xero-month-end-task-list': 'month-end bookkeeping',
    'xero-payroll-summary-for-client': 'payroll bookkeeping',
    'xero-performance-overview': 'overview accounting',
    'xero-profit-and-loss': 'financials accounting',
    'xero-purchases-overview': 'purchases bookkeeping',
    'xero-report-pack': 'packs accounting',
    'xero-reports-catalog': 'packs other-business-services',
    'xero-sales-overview': 'sales bookkeeping',
    'xero-sales-register': 'sales bookkeeping',
    'xero-trial-balance': 'financials accounting',
  },
  'myob-reporting-studio': {
    'balance-sheet': 'financials accounting',
    'bank-transactions': 'cash bookkeeping',
    'budget-management': 'budgets accounting',
    'customer-transactions': 'sales bookkeeping',
    'dashboard': 'overview accounting',
    'exceptions-dashboard': 'month-end bookkeeping',
    'general-ledger': 'financials bookkeeping',
    'gst-summary': 'tax accounting',
    'item-sales': 'inventory bookkeeping',
    'items-register': 'inventory bookkeeping',
    'job-profit-and-loss': 'jobs accounting',
    'job-transactions': 'jobs bookkeeping',
    'leave-balance': 'payroll bookkeeping',
    'myob-bank-reconciliation-status': 'cash bookkeeping',
    'myob-pay-run-history': 'payroll bookkeeping',
    'myob-report-pack': 'packs accounting',
    'myob-reports-catalogue': 'packs other-business-services',
    'myob-statement-of-cash-flows': 'financials accounting',
    'myob-supplier-purchases-detail': 'purchases bookkeeping',
    'profit-and-loss': 'financials accounting',
    'purchase-register': 'purchases bookkeeping',
    'sales-register': 'sales bookkeeping',
    'stock-on-hand': 'inventory bookkeeping',
    'supplier-transactions': 'purchases bookkeeping',
    'taxable-payments-annual-report': 'tax accounting',
    'timesheets': 'payroll bookkeeping',
    'trial-balance': 'financials accounting',
    'unpaid-aged-accounts-myob': 'receivables payables bookkeeping',
    'unpaid-bills': 'payables bookkeeping',
    'unpaid-invoices': 'receivables bookkeeping',
  },
  'quickbooks-reporting-studio': {
    'quickbooks-aged-payables': 'payables bookkeeping',
    'quickbooks-aged-receivables': 'receivables bookkeeping',
    'quickbooks-balance-sheet': 'financials accounting',
    'quickbooks-budgets': 'budgets accounting',
    'quickbooks-cash-flow-overview': 'cash accounting',
    'quickbooks-client-overview': 'overview bookkeeping',
    'quickbooks-employees-and-time': 'payroll bookkeeping',
    'quickbooks-exchange-gains-losses': 'financials accounting',
    'quickbooks-expenses-and-suppliers': 'purchases bookkeeping',
    'quickbooks-expenses-overview': 'purchases bookkeeping',
    'quickbooks-forecasts': 'budgets accounting',
    'quickbooks-general-ledger': 'financials bookkeeping',
    'quickbooks-gst-bas': 'tax accounting',
    'quickbooks-homepage': 'overview accounting',
    'quickbooks-inventory': 'inventory bookkeeping',
    'quickbooks-management-reports': 'packs accounting',
    'quickbooks-performance-centre': 'overview accounting',
    'quickbooks-profit-and-loss': 'financials accounting',
    'quickbooks-projects': 'jobs accounting',
    'quickbooks-reports-catalogue': 'packs other-business-services',
    'quickbooks-sales-and-customers': 'sales bookkeeping',
    'quickbooks-sales-overview': 'sales bookkeeping',
    'quickbooks-statement-of-cash-flows': 'financials accounting',
    'quickbooks-trial-balance': 'financials accounting',
    'unpaid-aged-accounts-quickbooks': 'receivables payables bookkeeping',
  },
  'client-report-analytics': {
    'client-myob-activity-count': 'month-end bookkeeping',
    'client-myob-actual-time': 'payroll bookkeeping',
    'client-myob-bas-transactions': 'tax accounting',
    'client-myob-client-queries': 'month-end bookkeeping',
    'client-myob-contacts-bas': 'tax accounting',
    'client-myob-data-quality': 'month-end bookkeeping',
    'client-myob-financial-overview': 'overview accounting',
    'client-myob-gst-check': 'tax accounting',
    'client-myob-health-check': 'month-end bookkeeping',
    'client-myob-purchases-by-tracking': 'purchases accounting',
    'client-myob-sales-by-tracking': 'sales accounting',
    'client-myob-tax-by-type': 'tax accounting',
    'client-quickbooks-activity-count': 'month-end bookkeeping',
    'client-quickbooks-actual-time': 'payroll bookkeeping',
    'client-quickbooks-bas-transactions': 'tax accounting',
    'client-quickbooks-client-queries': 'month-end bookkeeping',
    'client-quickbooks-contacts-bas': 'tax accounting',
    'client-quickbooks-data-quality': 'month-end bookkeeping',
    'client-quickbooks-estimate-accuracy': 'jobs accounting',
    'client-quickbooks-financial-overview': 'overview accounting',
    'client-quickbooks-gst-check': 'tax accounting',
    'client-quickbooks-health-check': 'month-end bookkeeping',
    'client-quickbooks-purchases-by-tracking': 'purchases accounting',
    'client-quickbooks-sales-by-tracking': 'sales accounting',
    'client-quickbooks-tax-by-type': 'tax accounting',
    'client-report-catalogue': 'packs other-business-services',
    'client-xero-activity-count': 'month-end bookkeeping',
    'client-xero-actual-time': 'payroll bookkeeping',
    'client-xero-bas-transactions': 'tax accounting',
    'client-xero-client-queries': 'month-end bookkeeping',
    'client-xero-contacts-bas': 'tax accounting',
    'client-xero-data-quality': 'month-end bookkeeping',
    'client-xero-estimate-accuracy': 'jobs accounting',
    'client-xero-financial-overview': 'overview accounting',
    'client-xero-gst-check': 'tax accounting',
    'client-xero-health-check': 'month-end bookkeeping',
    'client-xero-purchases-by-tracking': 'purchases accounting',
    'client-xero-sales-by-tracking': 'sales accounting',
    'client-xero-tax-by-type': 'tax accounting',
    'letter-of-engagement': 'packs other-business-services',
  },
  'practice-report-analytics': {
    'practice-activity-count': 'month-end bookkeeping',
    'practice-bank-reconciliation-summary': 'practice bookkeeping',
    'practice-banking-summary': 'practice bookkeeping',
    'practice-client-summary': 'practice other-business-services',
    'practice-financial-overview': 'overview accounting',
    'practice-purchases-summary': 'practice bookkeeping',
    'practice-report-catalogue': 'packs other-business-services',
    'practice-sales-summary': 'practice bookkeeping',
    'practice-user-activity': 'practice bookkeeping',
  },
};

// The template's tags with its purpose tags added (job first, then class), without duplicates.
function purposeTags(plugin, slug, tags) {
  const entry = PURPOSE[plugin] && PURPOSE[plugin][slug];
  if (!entry) throw new Error(plugin + '/' + slug + ': no purpose tags. Add the template to scripts/reporting-shared/purpose-tags.cjs');
  const add = entry.split(' ');
  if (!add.slice(0, -1).length || !add.slice(0, -1).every((t) => JOBS.includes(t)) || !CLASSES.includes(add[add.length - 1])) throw new Error(plugin + '/' + slug + ': purpose tags must be one or more jobs, then one class');
  return [...new Set([...(tags || []), ...add])];
}

// After a full generation: every entry for this plugin names a template that was generated.
function checkPurpose(plugin, slugs) {
  const stale = Object.keys(PURPOSE[plugin] || {}).filter((s) => !slugs.includes(s));
  if (stale.length) throw new Error(plugin + ': purpose tags for templates no longer generated: ' + stale.join(', '));
}

module.exports = { purposeTags, checkPurpose, PURPOSE, JOBS, CLASSES };
