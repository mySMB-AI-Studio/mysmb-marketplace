// node gen.js [--only <slug>] — writes every report template to plugins/practice-report-analytics/reports/<slug>/.
const fs = require('fs'), path = require('path');
const build = require('./build.js');
const { REPORTS, PLUGIN } = require('./reports.js');
const { purposeTags, checkPurpose } = require(path.join(__dirname, '..', 'reporting-shared', 'purpose-tags.cjs'));
// Keys sorted at every level, as the Developer Instance writes JSON (canonical-json.ts), so a Pull or a save after a regeneration changes nothing.
const deepSort = (v) => Array.isArray(v) ? v.map(deepSort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, deepSort(v[k])])) : v;
const TPL = path.join(__dirname, '..', '..', 'plugins', PLUGIN, 'reports');
const only = process.argv[2] === '--only' ? process.argv[3] : null;
let n = 0;
for (const r of REPORTS) {
  if (only && r.slug !== only) continue;
  const src = path.join(__dirname, r.ref);
  if (!fs.existsSync(src + '.js')) { console.log('skip (not written yet)', r.slug); continue; }
  const html = build(r.ref);
  const meta = { title: r.title, description: r.description, tags: purposeTags(PLUGIN, r.slug, r.tags), fileName: r.fileName };
  if (fs.existsSync(src + '.manifest.json')) meta.dataBindings = JSON.parse(fs.readFileSync(src + '.manifest.json', 'utf8'));
  if (meta.description.length > 2000 || meta.tags.length > 20 || meta.title.length > 300) throw new Error(r.slug + ': template metadata over the platform limits');
  const dir = path.join(TPL, r.slug); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(deepSort(meta), null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'report.html'), html);
  n++; console.log('wrote', r.slug, html.length, 'bytes');
}
if (!only) checkPurpose(PLUGIN, REPORTS.map((r) => r.slug));
console.log(n, 'templates written');
