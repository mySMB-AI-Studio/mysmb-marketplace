import { existsSync, readFileSync } from 'node:fs';
import { resolve, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Protocol v1, not a second registry. Workspace owns the actual resolver;
// the marketplace owns release classifications for every shipped identity.
export const CONTRACT_REVISION = 1;
export const VERSIONED_ADAPTERS = new Map([
  ['xero-official/api/xero-api', 'xero-ap-v1'],
  ['xero-accounting/api/xero-api', 'xero-ap-v1'],
  ['xero-accounting/mcp/xero-accounting', 'xero-ap-v1'],
]);
const key = /^[a-z0-9][a-z0-9-]{0,99}$/;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const own = (obj, k) => Object.hasOwn(obj, k);
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const described = (value) => typeof value === 'string' && value.trim().length >= 8;

export function shippedBriefSources(root) {
  const plugins = read(join(root, '.claude-plugin/marketplace.json')).plugins;
  if (!Array.isArray(plugins) || plugins.length === 0) throw new Error('Marketplace has no published plugin inventory.');
  const inventory = new Map();
  const names = new Set();
  for (const entry of plugins) {
    if (!key.test(entry.name) || names.has(entry.name)) throw new Error(`Duplicate or invalid Marketplace plugin name: ${entry.name}`);
    names.add(entry.name);
    const local = typeof entry.source === 'string' ? entry.source : entry.source?.path ?? entry.source?.source;
    if (typeof local !== 'string') throw new Error(`No local manifest to classify connectors for ${entry.name}`);
    const source = resolve(root, local);
    const rel = relative(join(root, 'plugins'), source);
    if (!rel || rel.startsWith('..' + sep) || rel === '..' || resolve(source) === resolve(root, 'plugins')) {
      throw new Error(`Connector inventory for ${entry.name} must be inside plugins/`);
    }
    const manifest = read(join(source, '.claude-plugin/plugin.json'));
    for (const [type, filename, member] of [['mcp', '.mcp.json', 'mcpServers'], ['api', '.api.json', 'apiConnectors']]) {
      const path = join(source, filename);
      if (!existsSync(path)) continue;
      const definitions = read(path)[member];
      if (!object(definitions)) throw new Error(`${entry.name} ${filename} must declare ${member}.`);
      for (const connector of Object.keys(definitions)) {
        if (!key.test(connector)) throw new Error(`Invalid connector identity: ${entry.name}/${type}/${connector}`);
        const id = `${entry.name}/${type}/${connector}`;
        if (inventory.has(id)) throw new Error(`Duplicate connector identity: ${id}`);
        inventory.set(id, { version: manifest.version ?? entry.version ?? 'unspecified', type });
      }
    }
  }
  return inventory;
}

export function auditBriefEvidence(root, catalog = read(join(root, 'brief-evidence-catalog.json'))) {
  if (!object(catalog) || catalog.contractRevision !== CONTRACT_REVISION || !Array.isArray(catalog.connectors)) {
    throw new Error(`Wrong briefing-details contract revision. Expected ${CONTRACT_REVISION}.`);
  }
  const inventory = shippedBriefSources(root);
  const seen = new Set();
  const result = [];
  const errors = [];
  for (const entry of catalog.connectors) {
    const id = entry?.id;
    if (typeof id !== 'string' || seen.has(id)) {
      errors.push(`Missing or duplicate connector identity: ${String(id)}`);
      continue;
    }
    seen.add(id);
    if (!inventory.has(id)) errors.push(`Classification has no shipped connector: ${id}`);
    if (!described(entry.owner)) errors.push(`Missing accountable owner: ${id}`);
    if (entry.mode === 'no-brief') {
      if (!described(entry.reason) || own(entry, 'adapter') || own(entry, 'resources')) errors.push(`Invalid no-brief decision: ${id}`);
    } else if (entry.mode === 'record-backed') {
      const recorded = VERSIONED_ADAPTERS.get(id);
      if (!recorded || entry.adapter !== recorded || entry.revision !== CONTRACT_REVISION ||
          JSON.stringify(entry.resources) !== JSON.stringify(['xero-bill']) || entry.nativeLink !== (id.endsWith('/api/xero-api') ? 'verified-xero-bill' : 'none')) {
        errors.push(`No matching Workspace v${CONTRACT_REVISION} adapter contract: ${id}`);
      }
      if (!Array.isArray(entry.checks) || !['exact-source', 'wrong-account', 'wrong-organisation', 'revoked'].every(name => entry.checks.includes(name))) {
        errors.push(`Missing required scoped adapter checks: ${id}`);
      }
    } else {
      errors.push(`Connector needs an explicit record-backed or no-brief decision: ${id}`);
    }
    result.push({ ...entry, shippedVersion: inventory.get(id)?.version });
  }
  for (const id of inventory.keys()) if (!seen.has(id)) errors.push(`Unclassified shipped connector: ${id}`);
  if (errors.length) throw new Error(errors.join('\n'));
  return { contractRevision: CONTRACT_REVISION, connectors: result.sort((a, b) => a.id.localeCompare(b.id)) };
}

const runningAsCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runningAsCli) {
  const root = resolve(process.argv.find(a => a.startsWith('--root='))?.slice(7) ?? process.cwd());
  try {
    const audit = auditBriefEvidence(root);
    if (process.argv.includes('--json')) console.log(JSON.stringify(audit, null, 2));
    else console.log(`Briefing details catalog: ${audit.connectors.length} shipped connector identities classified (v${audit.contractRevision}).`);
  } catch (error) {
    console.error(String(error?.message ?? error));
    process.exitCode = 1;
  }
}
