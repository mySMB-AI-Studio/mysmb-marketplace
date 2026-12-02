// Check the installed package, not just source metadata: no deferred discovery path may survive generation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { families, deferredFamilies, retired } = require('./release-families.js');
const plugin = path.resolve(__dirname, '../../plugins/quickbooks-reporting-studio');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const templates = fs.readdirSync(path.join(plugin, 'reports'));
assert.equal(templates.length, 25); // 24 library families plus Unpaid & Aged Accounts (an extra, 1 Dec 2026); 6 retired on 2 Dec 2026
assert(templates.includes('unpaid-aged-accounts-quickbooks'), 'Unpaid & Aged Accounts ships as a kit template');
assert(templates.includes('quickbooks-employees-and-time'), 'Q31 remains available');
// No agent since 2026-11-12: mySidekick loads the skills, and the foundation carries the routing list.
assert(!fs.existsSync(path.join(plugin, 'agents')) && !fs.existsSync(path.join(plugin, 'content/agents')), 'plain extension: no agent');
const foundation = fs.readFileSync(path.join(plugin, 'skills/quickbooks-report-foundation.md'), 'utf8');
for (const f of families) assert(foundation.includes('→ `quickbooks-reporting-studio:' + f.skill + '`'), 'the foundation routes ' + f.skill);
for (const s of ['quickbooks-schedule-report', 'quickbooks-report-to-workq']) assert(fs.existsSync(path.join(plugin, 'skills', s + '.md')), s + ' ships (LIB-003, LIB-006)');
for (const f of deferredFamilies) {
  assert(!templates.includes(f.skill), f.skill + ' template must not be discoverable');
  assert(!fs.existsSync(path.join(plugin, 'skills', f.skill + '.md')), f.skill + ' skill must not be discoverable');
  assert(!foundation.includes('→ `quickbooks-reporting-studio:' + f.skill + '`'), f.skill + ' must not be routed');
  for (const suffix of ['.manifest.json', '.cfg.js']) {
    assert(fs.existsSync(path.join(__dirname, 'reports', f.id + suffix)), 'deferred source must be retained');
  }
}
// Retired 2 Dec 2026: no template, skill, source or route of their own; the foundation, the schedule skill and the catalogue send them to the kept report.
const schedule = fs.readFileSync(path.join(plugin, 'skills/quickbooks-schedule-report.md'), 'utf8');
const catalogueRows = readJson(path.join(__dirname, 'reports/catalogue.data.json'));
for (const r of retired) {
  assert(!templates.includes(r.slug), r.slug + ' template must be gone');
  assert(!fs.existsSync(path.join(plugin, 'skills', r.slug + '.md')), r.slug + ' skill must be gone');
  assert(!families.some((f) => f.skill === r.slug), r.slug + ' must not be a family');
  assert(templates.includes(r.keep), r.slug + ' → ' + r.keep + ' must ship');
  assert(foundation.includes('`' + r.slug + '`) | QuickBooks ' + r.keepName + ' (`' + r.keep + '`)'), r.slug + ' is listed as retired in the foundation, with its replacement');
  assert(schedule.includes('| `' + r.slug + '` | QuickBooks ' + r.name + ' (' + r.q + ') | `' + r.keep + '` |'), r.slug + ' is listed as retired in the schedule skill, with its replacement');
  const row = catalogueRows.find((x) => x.q === r.q); assert(row && row.skill === r.keep, r.q + ' is live in the catalogue through ' + r.keep);
}
for (const slug of templates) {
  const report = readJson(path.join(plugin, 'reports', slug, 'report.json'));
  assert(report.dataBindings.bindings.every((b) => b.tool.mcp === 'quickbooks-accounting'), slug + ' has an unsupported connector');
}
const catalogue = readJson(path.join(__dirname, 'reports/catalogue.data.json'));
assert.equal(catalogue.length, 37); // 35 families/guides plus Q38/Q39 delivery contracts.
assert(!catalogue.some((r) => ['Q32', 'Q33', 'Q34'].includes(r.q)));
assert.equal(readJson(path.join(__dirname, 'catalogue-index.json')).length, 40, 'full source index retained');
console.log('PASS release package: 25 templates, 6 retired and redirected, no agent, foundation routes every family, 37 catalogue cards, deferred source retained');
