import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

type Json = Record<string, unknown>;
const read = (path: string) => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const tile = (packageName: string, file: string) => read(`plugins/${packageName}/widgets/${file}.json`);
const connector = read('plugins/xero-official/.api.json').apiConnectors['xero-api'];

function* objects(value: unknown): Generator<Json> {
  if (Array.isArray(value)) {
    for (const item of value) yield* objects(item);
  } else if (value && typeof value === 'object') {
    const record = value as Json;
    yield record;
    for (const item of Object.values(record)) yield* objects(item);
  }
}

const formerFixedOrgTiles = [
  'xero-autopay-vendor-exclusion-check',
  'xero-duplicate-bill-detection',
  'xero-duplicate-check',
  'xero-exclusion-check',
  'xero-job-allocation',
];

describe('tiles backed by Xero Official', () => {
  const directory = new URL('../plugins/xero-accounting/widgets', import.meta.url);
  const accountingTiles = readdirSync(directory).filter((name) => name.endsWith('.json'))
    .map((name) => read('plugins/xero-accounting/widgets/' + name))
    .filter((widget) => widget.dataProvider?.mcp === 'xero-api');
  const independentTiles = [
    ['xero-invoice-nudge', 'invoices-to-nudge'],
    ['xero-tiles', 'xero-bills-to-pay'],
  ] as const;

  it('keeps the former fixed-organisation tiles scoped by their runtime selection', () => {
    expect(connector.context.xero_tenant_id).toMatchObject({
      in: 'header',
      name: 'Xero-tenant-id',
      required: true,
    });
    for (const name of formerFixedOrgTiles) {
      const spec = tile('xero-accounting', name);
      expect(spec.dataProvider.mcp).toBe('xero-api');
      for (const object of objects(spec)) {
        expect(object, name).not.toHaveProperty('xero_tenant_id');
      }
    }
  });

  it('covers the first twenty migrated Accounting tiles', () => {
    expect(accountingTiles.length).toBeGreaterThanOrEqual(20);
  });

  it.each([...accountingTiles, ...independentTiles.map(([pkg, name]) => tile(pkg, name))]
    .map((spec) => [spec.id, spec] as const))('%s uses operations and parameters the API declares', (_id, spec) => {
    const dataOperation = connector.operations[spec.dataProvider.tool];
    expect(dataOperation).toMatchObject({ effect: 'read', method: 'GET' });
    // A calculated tile's loader (a package action) lists the operations it reads
    // under `reads`. Those entries declare an operation; they are not calls, so
    // they carry no inputs. The operation must still exist.
    const declared = new Set<unknown>([...objects(spec)].flatMap((object) => (Array.isArray(object.reads) ? object.reads : [])));
    for (const object of objects(spec)) {
      const operationName = object.mcp === 'xero-api' ? object.tool :
        typeof object.action === 'string' && object.action.startsWith('xero-api.') ?
          object.action.slice('xero-api.'.length) : undefined;
      if (typeof operationName !== 'string') continue;
      const operation = connector.operations[operationName];
      expect(operation, operationName).toBeDefined();
      const params = (object.params ?? {}) as Json;
      for (const name of Object.keys(params)) {
        expect({ ...(operation.input ?? {}), ...(operation.context !== false ? connector.context : {}) }, `${operationName}.${name}`).toHaveProperty(name);
        if (name === 'xero_tenant_id') expect(params[name]).not.toBeTypeOf('string');
      }
      for (const [name, input] of Object.entries(operation.input ?? {})) {
        if ((input as Json).required && !declared.has(object)) {
          expect(params, `${operationName}.${name}`).toHaveProperty(name);
        }
      }
    }
  });

  it.each(independentTiles)('%s loads invoices without the legacy tile connection or state', (pkg, name) => {
    const manifest = read(`plugins/${pkg}/.claude-plugin/plugin.json`);
    expect(manifest.connectorsFrom['xero-api']).toBe('xero-official');
    const spec = tile(pkg, name);
    expect(spec.connectorsUsed).toEqual(['xero-api']);
    expect(spec.dataProvider).toMatchObject({
      mcp: 'xero-api', tool: 'list_invoices', params: { order: 'DueDate ASC', statuses: 'AUTHORISED' },
    });
    const specText = JSON.stringify(spec);
    expect(specText).not.toContain('xero-accounting');
    expect(specText).toContain('/xero-api/list_invoices/Invoices');
    expect(specText).toContain('/_loading/xero-api.list_invoices');
  });

  it('keeps the correct invoice filters and opens Bills to Pay through the same API connector', () => {
    const nudge = tile('xero-invoice-nudge', 'invoices-to-nudge');
    expect(nudge.dataProvider.params.where).toBe('Type=="ACCREC"&&AmountDue>0');
    const bills = tile('xero-tiles', 'xero-bills-to-pay');
    expect(bills.dataProvider.params.where).toBe('Type=="ACCPAY"');
    const modal = [...objects(bills)].find((object) => object.action === 'open_invoice_modal');
    expect(modal).toMatchObject({ params: { connector: 'xero-api', invoiceId: { args: { value: { $item: 'InvoiceID' } } } } });
  });
});
