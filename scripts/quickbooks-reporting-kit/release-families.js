// Initial release: Employment Hero Payroll is not deployed in production.
// Keep every deferred family's metadata, configs, manifests, fixtures and tests in this kit.
// Only this release selection controls generated skills, agent routing, templates and catalogue cards.
const allFamilies = require('./families.js');
const deferredQIds = new Set(['Q32', 'Q33', 'Q34']);
const isIncluded = (family) => !deferredQIds.has(family.q);
// Retired 2 Dec 2026 (lean template set). Each was another family's report opening on a different view (Q13, Q14), or showed
// what kept families already show (Q01, Q12, Q15, Q20). They have no template, skill or source of their own any more. The
// catalogue lists each library row under the kept report (`keep`, `keepName`), and the foundation and the schedule skill send
// a request, or a schedule written before 2 Dec 2026 that names the old template (`slug`), to the kept template and its view.
const retired = [
  { q: 'Q14', name: 'Inventory Overview', slug: 'quickbooks-inventory-overview', keep: 'quickbooks-inventory', keepName: 'Inventory Valuation',
    pick: 'Report = Inventory overview (`display` `v` = `overview`)' },
  { q: 'Q13', name: 'Projects Overview', slug: 'quickbooks-projects-overview', keep: 'quickbooks-projects', keepName: 'Project Profit and Loss',
    pick: 'Report = Projects overview (`display` `v` = `overview`)' },
  { q: 'Q01', name: 'Business Feed', slug: 'quickbooks-business-feed', keep: 'quickbooks-homepage', keepName: 'Business Overview',
    pick: 'The Profit & Loss widget on Last month. Month-on-month trends: QuickBooks Performance Overview (`quickbooks-performance-centre`)' },
  { q: 'Q20', name: 'Business Snapshot', slug: 'quickbooks-business-snapshot', keep: 'quickbooks-homepage', keepName: 'Business Overview',
    pick: 'The Profit & Loss and Expenses widgets. Against last year, and who owes you / who you owe: QuickBooks Performance Overview (`quickbooks-performance-centre`, Compare to = Previous year)' },
  { q: 'Q15', name: 'GST Overview', slug: 'quickbooks-gst-overview', keep: 'quickbooks-gst-bas', keepName: 'GST Summary (BAS)',
    pick: 'The same period (1A collected, 1B paid, 9 refund or payable). For the previous period, run it again with that period' },
  { q: 'Q12', name: 'Customer Hub', slug: 'quickbooks-customer-hub', keep: 'quickbooks-sales-overview', keepName: 'Sales Overview',
    pick: 'The invoices funnel (unpaid and overdue). Open quotes: QuickBooks Customer Sales (`quickbooks-sales-and-customers`, Report = Quotes by Customer)' },
];
module.exports = {
  families: allFamilies.filter(isIncluded),
  deferredFamilies: allFamilies.filter((family) => !isIncluded(family)),
  retired,
  isIncluded,
};
