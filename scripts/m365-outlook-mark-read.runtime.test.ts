// @vitest-environment jsdom
//
// The two Outlook mail tiles in the real widget runtime: myOutlook
// (plugins/microsoft-365/widgets/m365-outlook-mail-folders.json, work and
// school mail) and Hotmail Inbox (hotmail-mail-inbox.json, personal
// Outlook.com/Hotmail mail). Runs on @json-render/react 0.16.0 and React
// 19.2.4 (the versions pinned in myHubV2's lockfile) with the BUILT
// microsoft-365 widget-elements module. Covers opening a message marking it
// read in Outlook (<send server>.mark_email_read) and in the tile: the unread
// dot, the "N unread" count, the folder badge and the Unread filter. Also
// covers the tiles' messages when a tool isn't available to the viewer.
//
// The host is simulated the way myHubV2 does it:
//   - the dataProvider (list_mail_folders) writes its result to state;
//   - every `<mcp>.<tool>` action resets /_errors, sets /_loading and writes
//     the result: one path per top-level key of an object, or the whole value
//     at /<mcp>/<tool> for an array (widgets-system/call-tool.ts
//     resultToStateWrites). A failed call writes /_errors/<mcp>.<tool> and
//     returns WITHOUT throwing, so the rest of a click's actions still run
//     (widgets-system/registry.ts). A tool missing from the viewer's
//     catalogue fails the same way with the error 'tool-unavailable'.
// Synthetic data only. Components are DOM stubs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createStateStore, type StateStore } from '@json-render/core';
import { JSONUIProvider, Renderer } from '@json-render/react';
import { afterEach, describe, expect, it } from 'vitest';
import elements from '../plugins/microsoft-365/widget-elements/dist/index.js';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

interface TileConfig {
  name: string;
  file: string;
  read: string;
  send: string;
  readLabel: string;
  sendLabel: string;
  account: RegExp;
}

// Both tiles now scope their left rail to Inbox and its own sub-folders
// (rootPath: "Inbox" on mail_folder_tree/move_destination_options), so
// FOLDERS below has no second top-level folder for either config -- a
// plain Inbox + one sub-folder is enough to cover badge correction across
// a folder switch (see "keeps the corrected folder badge after switching
// folders" below).
const TILES: TileConfig[] = [
  {
    name: 'Inbox Folders',
    file: 'm365-outlook-mail-folders.json',
    read: 'm365-mail-read',
    send: 'm365-mail-send',
    readLabel: 'Outlook Mail',
    sendLabel: 'Outlook Mail (send)',
    account: /linked to different Microsoft 365 accounts/,
  },
  {
    name: 'Hotmail Inbox',
    file: 'hotmail-mail-inbox.json',
    read: 'hotmail-mail',
    send: 'hotmail-mail-send',
    readLabel: 'Hotmail Mail',
    sendLabel: 'Hotmail Mail Send',
    account: /linked to different Microsoft accounts/,
  },
];

function loadSpec(file: string) {
  const widget = JSON.parse(readFileSync(join(process.cwd(), 'plugins/microsoft-365/widgets', file), 'utf8'));
  const spec = structuredClone(widget.spec);
  for (const [key, el] of Object.entries(spec.elements as Record<string, { props?: Record<string, unknown> }>)) {
    el.props = { ...(el.props ?? {}), __key: key };
  }
  return spec;
}

function Stub({ element, children, emit }: { element: { type: string; props: Record<string, unknown> }; children?: ReactNode; emit: (e: string) => void }) {
  const p = element.props ?? {};
  const key = p.__key as string;
  const text = typeof p.label === 'string' ? p.label : p.text == null ? '' : String(p.text);
  switch (element.type) {
    case 'Button':
      return h('button', { type: 'button', 'data-key': key, onClick: () => emit('click') }, text);
    case 'Row':
      return h('div', { 'data-key': key, ...(p.clickable ? { role: 'button', onClick: () => emit('click') } : {}) }, children);
    case 'Dot':
      return h('span', { 'data-key': key, 'data-tone': String(p.tone ?? '') });
    case 'Text':
    case 'Caption':
    case 'Heading':
    case 'Badge':
    case 'Eyebrow':
      return h('span', { 'data-key': key, 'data-tone': String(p.tone ?? '') }, text);
    default:
      return h('div', { 'data-key': key, 'data-type': element.type }, children);
  }
}

// ── synthetic mailbox ────────────────────────────────────────────────
const message = (id: string, subject: string, isRead: boolean) => ({
  id,
  subject,
  isRead,
  hasAttachments: false,
  bodyPreview: `${subject} …`,
  receivedDateTime: '2026-12-07T01:00:00Z',
  from: { emailAddress: { name: 'Client A', address: 'a@example.com' } },
});
const FOLDERS = [
  { id: 'f-inbox', displayName: 'Inbox', path: 'Inbox', unreadItemCount: 2, childFolderCount: 1 },
  { id: 'f-admin', displayName: 'Admin', path: 'Inbox/Admin', unreadItemCount: 1, childFolderCount: 0 },
];
const MAIL: Record<string, ReturnType<typeof message>[]> = {
  Inbox: [message('m1', 'BAS question', false), message('m2', 'Invoice paid', true), message('m3', 'Payroll query', false)],
  'Inbox/Admin': [message('a1', 'Office lease', false)],
};
const SEARCH = [message('m3', 'Payroll query', false), message('x9', 'Old thread', false)];

// Host functions the tiles use (myHubV2 widgets-system/system/functions.ts).
const hostFunctions: Record<string, (args: Record<string, unknown>) => unknown> = {
  fmt: (args) => String(args.pattern ?? '').replace(/\{(\w+)\}/g, (_, k: string) => String(args[k] ?? '')),
  count_where: (args) =>
    Array.isArray(args.value)
      ? (args.value as Record<string, unknown>[]).filter((it) => it?.[String(args.whereField)] === args.equals).length
      : 0,
};
const functions = new Proxy(
  {
    ...hostFunctions,
    ...Object.fromEntries(Object.entries(elements.functions ?? {}).map(([k, f]) => [`${elements.slug}_${k}`, f])),
  } as Record<string, unknown>,
  { get: (t, k: string) => t[k] ?? (() => undefined), has: () => true },
);

function answer(tool: string, params: Record<string, unknown>): unknown {
  switch (tool) {
    case 'list_emails':
      return structuredClone(MAIL[String(params.folder)] ?? []);
    case 'search_emails':
      return structuredClone(SEARCH);
    case 'get_email':
      return { id: params.id, subject: 'Opened', body: { content: '<p>Hello</p>' }, webLink: 'https://outlook.office.com/x' };
    case 'mark_email_read':
      return { id: params.id, isRead: true };
    case 'list_excluded_senders':
      return { senders: [] };
    default:
      return {};
  }
}

// ── harness ──────────────────────────────────────────────────────────
interface Tile {
  store: StateStore;
  container: HTMLElement;
  calls: Array<{ action: string; params: Record<string, unknown> }>;
}

const mounted: Root[] = [];

afterEach(async () => {
  for (const root of mounted.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

function specActions(spec: { elements: Record<string, { on?: unknown; watch?: unknown }> }): string[] {
  const found = new Set<string>();
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (typeof o.action === 'string' && o.action.includes('.')) found.add(o.action);
    Object.values(o).forEach(walk);
  };
  for (const el of Object.values(spec.elements)) {
    walk(el.on);
    walk(el.watch);
  }
  return [...found];
}

const writeResult = (store: StateStore, mcp: string, tool: string, data: unknown) => {
  const base = `/${mcp}/${tool}`;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) store.set(`${base}/${k}`, v);
  } else {
    store.set(base, data);
  }
};

async function settle() {
  for (let i = 0; i < 30; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

const all = (tile: Tile, key: string) => [...tile.container.querySelectorAll<HTMLElement>(`[data-key="${key}"]`)];
const textOf = (node: Element | null | undefined, key: string) => node?.querySelector(`[data-key="${key}"]`)?.textContent ?? null;

function rows(tile: Tile, rowKey = 'messageRow', subjectKey = 'messageSubject') {
  return all(tile, rowKey).map((row) => ({
    node: row,
    subject: textOf(row, subjectKey),
    dot: row.querySelector('[data-key="messageUnreadDot"]')?.getAttribute('data-tone') ?? null,
  }));
}

// A sub-folder's rendered name is prefixed with "↳ " (mail_folder_tree's
// depth-cue glyph, confirmed live) -- stripped here so callers can assert
// on the plain folder name regardless of nesting depth.
function badges(tile: Tile): Record<string, string | null> {
  return Object.fromEntries(
    all(tile, 'folderRow').map((row) => [textOf(row, 'folderName')?.trim().replace(/^↳\s*/, ''), textOf(row, 'folderUnreadBadge')]),
  );
}

async function click(node: HTMLElement | undefined) {
  if (!node) throw new Error('not rendered');
  await act(async () => node.click());
  await settle();
}

async function openMessage(tile: Tile, subject: string) {
  await click(rows(tile).find((r) => r.subject === subject)?.node);
}

const unreadHeader = (tile: Tile) => textOf(tile.container, 'rightHeaderUnread');

// ── tests ────────────────────────────────────────────────────────────
describe.each(TILES)('$name marks a message read when it is opened', (cfg) => {
  const spec = loadSpec(cfg.file);
  const MARK = `${cfg.send}.mark_email_read`;
  const markCalls = (tile: Tile) => tile.calls.filter((c) => c.action === MARK);

  async function mount(opts: { fail?: Record<string, string> } = {}): Promise<Tile> {
    const store = createStateStore({});
    const calls: Tile['calls'] = [];
    const handlers: Record<string, (params: Record<string, unknown>) => Promise<void>> = {};
    for (const name of specActions(spec)) {
      const [mcp, tool] = name.split('.') as [string, string];
      handlers[name] = async (params) => {
        calls.push({ action: name, params: JSON.parse(JSON.stringify(params ?? {})) });
        store.set(`/_errors/${name}`, '');
        store.set(`/_loading/${name}`, true);
        try {
          await new Promise((r) => setTimeout(r, 0));
          const failure = opts.fail?.[name];
          if (failure) {
            store.set(`/_errors/${name}`, failure);
            return;
          }
          writeResult(store, mcp, tool, answer(tool, params ?? {}));
        } finally {
          store.set(`/_loading/${name}`, false);
        }
      };
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted.push(root);
    await act(async () => {
      root.render(h(JSONUIProvider, { registry: {}, store, handlers, functions } as never, h(Renderer, { spec, registry: {}, fallback: Stub } as never)));
    });
    // The host's dataProvider fetch of list_mail_folders.
    await act(async () => {
      store.set(`/_loading/${cfg.read}.list_mail_folders`, true);
      writeResult(store, cfg.read, 'list_mail_folders', structuredClone(FOLDERS));
      store.set(`/_loading/${cfg.read}.list_mail_folders`, false);
    });
    await settle();
    return { store, container, calls };
  }

  // Admin only ever shows for a tile that doesn't scope its rail to Inbox
  // (see hasAdminFolder on TileConfig above).
  // Admin is a sub-folder of Inbox, collapsed by default -- these tests never
  // expand Inbox, so Admin's row (and badge) never renders for them. Only
  // "keeps the corrected folder badge after switching folders" below expands
  // Inbox first and asserts Admin's badge directly.
  const expectedBadges = (inbox: string): Record<string, string> => ({ Inbox: inbox });

  it('loads the Inbox with its unread state', async () => {
    const tile = await mount();
    expect(rows(tile).map((r) => [r.subject, r.dot])).toEqual([
      ['BAS question', 'accent'],
      ['Invoice paid', 'muted'],
      ['Payroll query', 'accent'],
    ]);
    expect(unreadHeader(tile)).toBe('2 unread');
    expect(badges(tile)).toEqual(expectedBadges('2'));
  });

  it('opens the message, then marks it read in Outlook and in the tile', async () => {
    const tile = await mount();
    await openMessage(tile, 'BAS question');

    const order = tile.calls.map((c) => c.action).filter((a) => a === `${cfg.read}.get_email` || a.startsWith(`${cfg.send}.`));
    expect(order).toEqual([`${cfg.read}.get_email`, MARK]);
    expect(markCalls(tile)).toEqual([{ action: MARK, params: { id: 'm1' } }]);

    expect(rows(tile).find((r) => r.subject === 'BAS question')?.dot).toBe('muted');
    expect(unreadHeader(tile)).toBe('1 unread');
    expect(badges(tile)).toEqual(expectedBadges('1'));
    expect(textOf(tile.container, 'markReadError')).toBeNull();
  });

  it('keeps the corrected folder badge after switching folders', async () => {
    const tile = await mount();
    await openMessage(tile, 'BAS question');
    // Admin is a sub-folder of Inbox now (both tiles scope to Inbox + its
    // own sub-folders) -- clicking the already-selected Inbox row expands
    // it in place, same as a real click would, before Admin is reachable.
    await click(all(tile, 'folderRow').find((r) => textOf(r, 'folderName')?.trim() === 'Inbox'));
    await click(all(tile, 'folderRow').find((r) => textOf(r, 'folderName')?.trim() === '↳ Admin'));

    expect(rows(tile).map((r) => r.subject)).toEqual(['Office lease']);
    expect(badges(tile)).toEqual({ Inbox: '1', Admin: '1' });

    await openMessage(tile, 'Office lease');
    expect(badges(tile).Admin).toBeNull(); // badge hides at 0
    expect(badges(tile).Inbox).toBe('1');
  });

  it('does not count an already-read message against the folder badge', async () => {
    const tile = await mount();
    await openMessage(tile, 'Invoice paid');

    expect(markCalls(tile).map((c) => c.params.id)).toEqual(['m2']);
    expect(unreadHeader(tile)).toBe('2 unread');
    expect(badges(tile)).toEqual(expectedBadges('2'));
  });

  it('opening the same message twice only counts it once', async () => {
    const tile = await mount();
    await openMessage(tile, 'BAS question');
    await click(all(tile, 'detailCloseBtn')[0]);
    await openMessage(tile, 'BAS question');

    expect(markCalls(tile)).toHaveLength(2);
    expect(badges(tile).Inbox).toBe('1');
    expect(unreadHeader(tile)).toBe('1 unread');
  });

  it('leaves the message unread and says why when marking it read fails', async () => {
    const tile = await mount({
      fail: { [MARK]: 'Graph API 404: ErrorInvalidMailboxItemId — the item doesn\'t belong to the targeted mailbox' },
    });
    await openMessage(tile, 'BAS question');

    expect(rows(tile).find((r) => r.subject === 'BAS question')?.dot).toBe('accent');
    expect(unreadHeader(tile)).toBe('2 unread');
    expect(badges(tile)).toEqual(expectedBadges('2'));
    expect(textOf(tile.container, 'markReadError')).toMatch(cfg.account);
    // The message itself still opened.
    expect(tile.store.get(`/${cfg.read}/get_email/id`)).toBe('m1');
  });

  it('clears an earlier mark-read error when the next message is opened', async () => {
    const fail: Record<string, string> = { [MARK]: 'tool-unavailable' };
    const tile = await mount({ fail });
    await openMessage(tile, 'BAS question');
    expect(textOf(tile.container, 'markReadError')).toBe(
      `Couldn't mark this message as read in Outlook. Reload the page. If it keeps happening, check in Connections that ${cfg.sendLabel} is connected under your own account.`,
    );

    // The tool comes back; the next open succeeds and the note goes.
    delete fail[MARK];
    await click(all(tile, 'detailCloseBtn')[0]);
    await openMessage(tile, 'Payroll query');
    expect(textOf(tile.container, 'markReadError')).toBeNull();
    expect(rows(tile).find((r) => r.subject === 'Payroll query')?.dot).toBe('muted');
    expect(rows(tile).find((r) => r.subject === 'BAS question')?.dot).toBe('accent');
    expect(badges(tile).Inbox).toBe('1');
  });

  it('drops the opened message from the list while the Unread filter is on', async () => {
    const tile = await mount();
    await click(all(tile, 'filterUnreadBtn')[0]);
    expect(rows(tile).map((r) => r.subject)).toEqual(['BAS question', 'Payroll query']);

    await openMessage(tile, 'BAS question');
    expect(rows(tile).map((r) => r.subject)).toEqual(['Payroll query']);
    // The opened message stays on screen.
    expect(tile.store.get('/ui/selectedEmailId')).toBe('m1');
  });

  it('marks a search result read in Outlook and in both lists', async () => {
    const tile = await mount();
    await act(async () => tile.store.set('/ui/mailSearch/query', 'payroll'));
    await click(all(tile, 'searchBtn')[0]);

    const result = all(tile, 'searchRow')[0];
    expect(result).toBeDefined();
    await click(result);

    expect(markCalls(tile).map((c) => c.params.id)).toEqual(['m3']);
    const search = tile.store.get(`/${cfg.read}/search_emails`) as Array<{ id: string; isRead: boolean }>;
    expect(search.map((m) => [m.id, m.isRead])).toEqual([
      ['m3', true],
      ['x9', false],
    ]);
    const inbox = tile.store.get(`/${cfg.read}/list_emails`) as Array<{ id: string; isRead: boolean }>;
    expect(inbox.find((m) => m.id === 'm3')?.isRead).toBe(true);
  });

  it('says what to do when the message list tool is unavailable', async () => {
    const tile = await mount({ fail: { [`${cfg.read}.list_emails`]: 'tool-unavailable' } });

    expect(rows(tile)).toEqual([]);
    expect(textOf(tile.container, 'messagesError')).toBe(
      `Couldn't load messages. Reload the page. If it keeps happening, check in Connections that ${cfg.readLabel} is connected under your own account.`,
    );
  });

  it('still shows other errors as they are', async () => {
    const tile = await mount({ fail: { [`${cfg.read}.list_emails`]: 'Graph API 503: Service unavailable' } });
    expect(textOf(tile.container, 'messagesError')).toBe("Couldn't load messages: Graph API 503: Service unavailable");
  });
});
