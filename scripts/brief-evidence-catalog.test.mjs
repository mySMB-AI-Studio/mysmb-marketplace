import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { auditBriefEvidence, shippedBriefSources } from './brief-evidence-catalog.mjs';

const catalog = JSON.parse(readFileSync('brief-evidence-catalog.json', 'utf8'));
describe('release inventory coverage', () => {
  it('accounts for every shipped MCP and API connector, including duplicates across different packages', () => {
    const published = shippedBriefSources(process.cwd());
    const audit = auditBriefEvidence(process.cwd());
    expect(audit.connectors).toHaveLength(published.size);
    expect(audit.connectors.filter(entry => entry.mode === 'record-backed').map(entry => entry.adapter))
      .toContain('xero-ap-v1');
    expect(audit.connectors.filter(entry => entry.mode === 'no-brief').every(entry => entry.owner && entry.reason)).toBe(true);
  });
  it('fails closed if an offered key is missing, duplicated, unknown, or uses an unknown revision', () => {
    const original = catalog.connectors[0];
    expect(() => auditBriefEvidence(process.cwd(), { ...catalog, connectors: catalog.connectors.slice(1) }))
      .toThrow('Unclassified shipped connector');
    expect(() => auditBriefEvidence(process.cwd(), { ...catalog, connectors: [original, ...catalog.connectors] }))
      .toThrow('duplicate connector identity');
    expect(() => auditBriefEvidence(process.cwd(), { ...catalog, connectors: [...catalog.connectors, { ...original, id: 'fake/api/fake' }] }))
      .toThrow('no shipped connector');
    expect(() => auditBriefEvidence(process.cwd(), { ...catalog, contractRevision: 99 })).toThrow('contract revision');
  });
  it('does not let arbitrary connectors claim evidence support or skip scoped tests', () => {
    const supported = catalog.connectors.find(entry => entry.mode === 'record-backed');
    expect(() => auditBriefEvidence(process.cwd(), {
      ...catalog, connectors: catalog.connectors.map(entry => entry.mode === 'no-brief' ? { ...supported, id: entry.id } : entry),
    })).toThrow('No matching Workspace');
    expect(() => auditBriefEvidence(process.cwd(), {
      ...catalog, connectors: catalog.connectors.map(entry => entry.mode === 'record-backed' ? { ...entry, checks: [] } : entry),
    })).toThrow('Missing required scoped adapter checks');
  });
});
