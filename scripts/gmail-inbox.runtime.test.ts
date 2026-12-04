// @vitest-environment jsdom
//
// Gmail Inbox in the real widget runtime: the shipped
// plugins/google-workspace/widgets/gmail-inbox.json spec rendered by
// @json-render/react 0.16.0 on React 19.2.4 (the versions pinned in myHubV2's
// lockfile) with the BUILT google-workspace widget-elements module. The host is
// simulated the way myHubV2 does it:
//   - the dataProvider fetch writes one state path per top-level key of the
//     result, then /_fetchedAt/<mcp>.<tool> (widgets-system/renderer.tsx);
//   - every `<mcp>.<tool>` action resets /_errors, sets /_loading and writes
//     the same paths, but NOT /_fetchedAt (widgets-system/registry.ts);
//   - a Select writes its bound state, then emits `change`
//     (widgets-system/system/components.tsx Select + useBoundSetter).
// Synthetic data only. Components are DOM stubs; the host's own components
// are tested in myHubV2.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createStateStore, type StateStore } from '@json-render/core';
import { JSONUIProvider, Renderer, useStateStore } from '@json-render/react';
import { afterEach, describe, expect, it } from 'vitest';
import elements from '../plugins/google-workspace/widget-elements/dist/index.js';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const MCP = 'google-workspace-gmail';
const TOOL = 'list_messages';
const PRIMARY = ['INBOX', 'CATEGORY_PERSONAL'];
const ALL = ['INBOX'];

const widget = JSON.parse(
  readFileSync(join(process.cwd(), 'plugins/google-workspace/widgets/gmail-inbox.json'), 'utf8'),
);

const spec = structuredClone(widget.spec);
for (const [key, el] of Object.entries(spec.elements as Record<string, { props?: Record<string, unknown> }>)) {
  el.props = { ...(el.props ?? {}), __key: key };
}

function SelectStub({ p, bindings, emit }: { p: Record<string, unknown>; bindings?: Record<string, string>; emit: (e: string) => void }) {
  const { set } = useStateStore();
  const options = Array.isArray(p.options) ? (p.options as Array<{ value: string; label: string }>) : [];
  return h(
    'select',
    {
      'data-key': p.__key as string,
      value: (p.value as string | undefined) ?? '',
      onChange: (e: { target: { value: string } }) => {
        if (bindings?.value) set(bindings.value, e.target.value);
        emit('change');
      },
    },
    options.map((o) => h('option', { key: o.value, value: o.value }, o.label)),
  );
}

function Stub({
  element,
  children,
  emit,
  bindings,
}: {
  element: { type: string; props: Record<string, unknown> };
  children?: ReactNode;
  emit: (e: string) => void;
  bindings?: Record<string, string>;
}) {
  const p = element.props ?? {};
  const key = p.__key as string;
  const text = typeof p.label === 'string' ? p.label : p.text == null ? '' : String(p.text);
  switch (element.type) {
    case 'Select':
      return h(SelectStub, { p, bindings, emit });
    case 'Empty':
      return h('span', { 'data-key': key }, String(p.message ?? ''));
    case 'Text':
    case 'Caption':
    case 'Heading':
    case 'Badge':
    case 'Eyebrow':
      return h('span', { 'data-key': key }, text);
    default:
      return h('div', { 'data-key': key, 'data-type': element.type }, children);
  }
}

// ── synthetic mailbox ────────────────────────────────────────────────
const msg = (id: string, from: string, subject: string) => ({
  id,
  threadId: `t-${id}`,
  from,
  subject,
  snippet: `${subject} …`,
  internalDate: '2026-12-05T01:00:00.000Z',
  isUnread: true,
  isStarred: false,
  hasAttachments: false,
});
const PRIMARY_MAIL = { messages: [msg('p1', 'Client A <a@example.com>', 'BAS question')] };
const ALL_MAIL = {
  messages: [
    msg('p1', 'Client A <a@example.com>', 'BAS question'),
    msg('u1', 'PayPal <service@example.com>', 'Your security code'),
  ],
  nextPageToken: 'older',
};
const EMPTY = { messages: [] };

// ── harness ──────────────────────────────────────────────────────────
interface Tile {
  store: StateStore;
  container: HTMLElement;
  calls: Array<Record<string, unknown>>;
}

const mounted: Root[] = [];

afterEach(async () => {
  for (const root of mounted.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

const writeResult = (store: StateStore, data: Record<string, unknown>) => {
  for (const [k, v] of Object.entries(data)) store.set(`/${MCP}/${TOOL}/${k}`, v);
};

const functions = new Proxy(
  Object.fromEntries(Object.entries(elements.functions ?? {}).map(([k, f]) => [`${elements.slug}_${k}`, f])) as Record<string, unknown>,
  { get: (t, k: string) => t[k] ?? (() => undefined), has: () => true },
);

async function mount(answer: (labelIds: unknown) => Record<string, unknown> | Error): Promise<Tile> {
  const store = createStateStore({});
  const calls: Tile['calls'] = [];
  const handlers: Record<string, (params: Record<string, unknown>) => Promise<void>> = {
    [`${MCP}.${TOOL}`]: async (params) => {
      calls.push(JSON.parse(JSON.stringify(params ?? {})));
      store.set(`/_errors/${MCP}.${TOOL}`, '');
      store.set(`/_loading/${MCP}.${TOOL}`, true);
      try {
        await new Promise((r) => setTimeout(r, 0));
        const result = answer(params?.labelIds);
        if (result instanceof Error) {
          store.set(`/_errors/${MCP}.${TOOL}`, result.message);
          return;
        }
        writeResult(store, result);
      } finally {
        store.set(`/_loading/${MCP}.${TOOL}`, false);
      }
    },
    open_url: async () => {},
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push(root);
  await act(async () => {
    root.render(h(JSONUIProvider, { registry: {}, store, handlers, functions } as never, h(Renderer, { spec, registry: {}, fallback: Stub } as never)));
  });
  return { store, container, calls };
}

/** The host's dataProvider fetch (first load, or the tile's Refresh button). */
async function hostFetch(tile: Tile, data: Record<string, unknown>) {
  await act(async () => {
    tile.store.set(`/_loading/${MCP}.${TOOL}`, true);
    writeResult(tile.store, data);
    tile.store.set(`/_loading/${MCP}.${TOOL}`, false);
    tile.store.set(`/_fetchedAt/${MCP}.${TOOL}`, Date.now() + Math.random());
  });
  await settle();
}

async function settle() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function pick(tile: Tile, value: string) {
  const select = tile.container.querySelector<HTMLSelectElement>('[data-key="viewSelect"]');
  if (!select) throw new Error('viewSelect is not rendered');
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

const shown = (tile: Tile, key: string) => tile.container.querySelector(`[data-key="${key}"]`) !== null;
const text = (tile: Tile, key: string) => tile.container.querySelector(`[data-key="${key}"]`)?.textContent ?? null;
const subjects = (tile: Tile) =>
  [...tile.container.querySelectorAll('[data-key="subjectText"]')].map((n) => n.textContent);
const view = (tile: Tile) => tile.store.get('/ui/gmailInboxView');

const answerByLabels = (labelIds: unknown) =>
  JSON.stringify(labelIds) === JSON.stringify(ALL) ? ALL_MAIL : PRIMARY_MAIL;

// ── tests ────────────────────────────────────────────────────────────
describe('Gmail Inbox in the real widget runtime', () => {
  it('asks Gmail for the Primary tab of the Inbox by default', () => {
    expect(widget.dataProvider).toEqual({ mcp: MCP, tool: TOOL, params: { labelIds: PRIMARY, maxResults: 20 } });
  });

  it('first load shows Primary and makes no extra Gmail call', async () => {
    const tile = await mount(answerByLabels);
    await hostFetch(tile, PRIMARY_MAIL);
    expect(view(tile)).toBe('primary');
    expect(subjects(tile)).toEqual(['BAS question']);
    expect(tile.calls).toEqual([]);
  });

  it('All inbox reads the whole Inbox, and Primary reads the Primary tab again', async () => {
    const tile = await mount(answerByLabels);
    await hostFetch(tile, PRIMARY_MAIL);

    await pick(tile, 'all');
    expect(tile.calls).toEqual([{ labelIds: ALL, maxResults: 20 }]);
    expect(subjects(tile)).toEqual(['BAS question', 'Your security code']);

    await pick(tile, 'primary');
    expect(tile.calls[1]).toEqual({ labelIds: PRIMARY, maxResults: 20 });
    expect(subjects(tile)).toEqual(['BAS question']);
  });

  it('Refresh reloads Primary and puts the picker back on Primary, so picker and list agree', async () => {
    const tile = await mount(answerByLabels);
    await hostFetch(tile, PRIMARY_MAIL);
    await pick(tile, 'all');
    expect(view(tile)).toBe('all');

    await hostFetch(tile, PRIMARY_MAIL);
    expect(view(tile)).toBe('primary');
    expect(subjects(tile)).toEqual(['BAS question']);
    expect(tile.calls).toHaveLength(1);
  });

  it('empty message names the view being shown', async () => {
    const tile = await mount(() => EMPTY);
    await hostFetch(tile, EMPTY);
    expect(text(tile, 'empty')).toBe('No messages in your Primary tab.');
    await pick(tile, 'all');
    expect(text(tile, 'empty')).toBe('No messages in your inbox.');
  });

  it('a failed switch shows the error instead of the previous list, and Refresh clears it', async () => {
    const tile = await mount((labelIds) => (JSON.stringify(labelIds) === JSON.stringify(ALL) ? new Error('Gmail returned 503') : PRIMARY_MAIL));
    await hostFetch(tile, PRIMARY_MAIL);

    await pick(tile, 'all');
    expect(text(tile, 'loadError')).toContain('Gmail returned 503');
    expect(shown(tile, 'content')).toBe(false);
    expect(shown(tile, 'empty')).toBe(false);

    await hostFetch(tile, PRIMARY_MAIL);
    expect(shown(tile, 'loadError')).toBe(false);
    expect(subjects(tile)).toEqual(['BAS question']);
  });
});
