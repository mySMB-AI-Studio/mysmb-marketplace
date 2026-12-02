// Templates retired from Xero Reporting Studio, and the template that now covers each one (lean template set, 2 and 3 Dec 2026).
// gen-xero.js writes this table into the foundation and the schedule skill, so a request or a scheduled run that still names a
// retired slug creates the replacement instead. Reports people already made from a retired template are copies: they keep working.
// [retired slug, its old title, the slug to use instead, what to pick in that report]
module.exports = [
  ['xero-tracking-category-pnl', 'Xero Profit and Loss by Tracking Category', 'xero-profit-and-loss', 'Columns by tracking category, then the category (leave `tracking` empty)'],
  ['xero-cash-position', 'Xero Cash Position (P12)', 'xero-cash-flow-manager', 'Xero Cash Flow Forecast (slug unchanged): today\'s balance and the 30-day projection; cash in and out by month is in `xero-cash-summary`'],
  ['xero-visualise', 'Xero Visualise (P15)', 'xero-performance-overview', '12 months of charts; ratios and targets are in `xero-business-health-scorecard`'],
  ['xero-gst-reconciliation-detail', 'Xero GST Reconciliation', 'xero-activity-statement', 'View (`v`) = `rates` (By tax rate): GST per tax rate, then the reconciliation to the GST account (retired 3 Dec 2026)'],
];
