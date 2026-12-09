/**
 * excluded-senders — widget-elements module
 * ──────────────────────────────────────────────────────────────────
 * Connector-specific `$computed` helpers contributed to the host's
 * widgets-system at runtime. The host prepends the slug `excluded-senders_`
 * to every name in `functions`, so e.g. the spec-side reference is
 * `excluded-senders_is_blank`.
 *
 * Split out of the microsoft-365 plugin's own widget-elements (same code,
 * unchanged logic) so this plugin's `authType: "api_key"` connection block
 * no longer lives in the same plugin.json as microsoft-365's OAuth
 * connectors — confirmed live that one plugin's `connection` block applies
 * to every server in that plugin, which was silently breaking OAuth
 * reconnects for m365-mail-read and every other Microsoft 365 connector.
 */

import type { ComputedFunction, PluginElementsModule } from './types.js';

/**
 * Tags each excluded-sender row with `_isPendingDelete` (same single-step
 * delete-confirm pattern as the myOutlook tile's message rows), `_isLast`
 * (so the row divider can hide itself on the final row), and `_isDomain`
 * (no `@` in the pattern — a bare domain like `example.com` excludes every
 * sender from that domain, so it's tagged distinctly from one exact
 * address). Args: { items: array, pendingDeleteId?: string }
 */
const mark_pending_delete: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const pendingDeleteId = String(args.pendingDeleteId ?? '');
  return items.map((it, i) => ({
    ...it,
    _isPendingDelete: pendingDeleteId !== '' && String(it.id ?? '') === pendingDeleteId,
    _isLast: i === items.length - 1,
    _isDomain: !String(it.pattern ?? '').includes('@'),
  }));
};

/**
 * `{"$state": path, "not": true}` as a plain prop value does NOT negate --
 * `not` is only honored by the visibility-condition evaluator, not by
 * resolvePropValue for ordinary props (confirmed live: a Button's
 * `disabled` bound that way inverted, staying enabled when the field was
 * empty and disabling once text was typed). Use this instead for a
 * disabled-until-non-blank prop.
 */
const is_blank: ComputedFunction = (args) => !String(args.value ?? '').trim();

const elements: PluginElementsModule = {
  slug: 'excluded-senders',
  functions: {
    mark_pending_delete,
    is_blank,
  },
};

export default elements;
