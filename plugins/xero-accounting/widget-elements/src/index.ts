/**
 * xero-accounting — widget-elements module
 * ──────────────────────────────────────────────────────────────────
 * Connector-specific `$computed` helpers contributed to the host's
 * widgets-system at runtime. The host prepends the slug `xero-accounting_`
 * to every name in `functions`, so e.g. the spec-side reference is
 * `xero-accounting_format_date`.
 *
 * Helpers here only make sense for Xero payloads (Microsoft-JSON dates,
 * Xero status enums, Xero report-tree shape).
 */

import type { ComputedFunction, PluginElementsModule, PluginToolSession, PluginWidgetAction } from './types';

// Internal: parse any value Xero might give us as a "date-ish" into epoch ms.
function toEpochMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return null;
  const m = raw.match(/\/Date\((-?\d+)([+-]\d{4})?\)\//);
  if (m) return Number(m[1]);
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

// ── format_date ──────────────────────────────────────────────────────
// Xero returns dates as `/Date(1772150400000+0000)/` (Microsoft JSON
// date format). This extracts the epoch millis and formats as a short
// human-readable date.
//
// Args: { value: string | number, format?: 'short'|'medium'|'long'|'iso' }
const format_date: ComputedFunction = (args) => {
  const raw = args.value;
  const format = (args.format as string) || 'short';
  if (raw == null) return '';

  const ms = toEpochMs(raw);
  if (ms == null) return String(raw);

  const d = new Date(ms);
  if (format === 'iso') return d.toISOString().slice(0, 10);
  if (format === 'long') {
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
  if (format === 'medium') {
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  return d.toLocaleDateString(undefined, {
    year: '2-digit',
    month: 'short',
    day: 'numeric',
  });
};

// ── status_tone ──────────────────────────────────────────────────────
// Map Xero status strings to our semantic tone palette.
// Args: { value: string }
const status_tone: ComputedFunction = (args) => {
  const s = String(args.value ?? '').toUpperCase();
  if (s === 'PAID' || s === 'AUTHORISED') return 'success';
  if (s === 'DRAFT') return 'muted';
  if (s === 'SUBMITTED') return 'info';
  if (s === 'VOIDED' || s === 'DELETED') return 'destructive';
  return 'default';
};

// ── status_label ─────────────────────────────────────────────────────
// TILE-DISPLAY-STANDARDS.md §3: never pass a raw connector enum straight
// to a Badge — Title Case the Xero status string (e.g. "AUTHORISED" →
// "Authorised") rather than showing the raw SCREAMING_CASE enum. Tone
// alone (status_tone) only controls color, not casing.
const status_label: ComputedFunction = (args) => {
  const s = String(args.value ?? '');
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
};

// ── bank_tx_icon ─────────────────────────────────────────────────────
// Lucide icon name for a bank-transaction Type. RECEIVE* → down-arrow,
// SPEND* → up-arrow, anything else → neutral receipt.
const bank_tx_icon: ComputedFunction = (args) => {
  const t = String(args.value ?? '');
  if (t.startsWith('RECEIVE')) return 'ArrowDownCircle';
  if (t.startsWith('SPEND')) return 'ArrowUpCircle';
  return 'Receipt';
};

// ── bank_tx_tone ─────────────────────────────────────────────────────
// Tone for a bank-transaction row.
const bank_tx_tone: ComputedFunction = (args) => {
  const t = String(args.value ?? '');
  if (t.startsWith('RECEIVE')) return 'success';
  if (t.startsWith('SPEND')) return 'destructive';
  return 'muted';
};

// ── bank_tx_label ────────────────────────────────────────────────────
// TILE-DISPLAY-STANDARDS.md §3: never show a raw connector enum. Xero's
// real Type values include suffixed variants (SPEND-OVERPAYMENT,
// RECEIVE-TRANSFER, etc.) — this collapses all of them to the plain
// direction word, same grouping bank_tx_icon/bank_tx_tone already use.
const bank_tx_label: ComputedFunction = (args) => {
  const t = String(args.value ?? '');
  if (t.startsWith('RECEIVE')) return 'Receive';
  if (t.startsWith('SPEND')) return 'Spend';
  return t;
};

/**
 * Flattens a `list_bank_transactions` response into rows for the system
 * `Table` component. Switched from a hand-rolled Row/grid-template list
 * (TILE-DISPLAY-STANDARDS note: avoid fixed-width CSS grid rows for
 * tabular data) because that layout's fixed-width columns had no
 * overflow handling at narrow tile sizes -- long contact/account names
 * spilled visually into neighbouring columns instead of truncating or
 * scrolling. Table renders a real `table-fixed` table with explicit
 * column widths wrapped in an auto-scroll container, so columns keep
 * their position at any tile size and the row scrolls horizontally
 * instead of overlapping.
 *
 * Type/Status are returned as plain label strings (not badge tone
 * values) -- Table's `variant: "badge"` tone only resolves through a
 * pre-registered system `cellToneFormatters` entry, and neither
 * Spend/Receive nor Reconciled/Unreconciled has one today. Colouring
 * them would mean adding to that shared system registry (a myHubV2
 * change, not a plugin-local one) rather than something this function
 * can carry on its own -- left as plain text for now, confirmed
 * acceptable with the requester rather than assumed.
 *
 * Table's default-variant cells are hardcoded single-line (`truncate
 * whitespace-nowrap` in the system component) -- there's no cell style
 * for stacking two lines of plain text the way the original hand-rolled
 * row did (name on top, account below). Rather than a myHubV2 change to
 * add one, Contact and Account are combined into a single "Contact ·
 * Account" string column here and left to truncate like every other
 * cell, confirmed acceptable with the requester rather than assumed.
 *
 * Args: { transactions: array }
 * Returns: array of { id, typeLabel, contactAccount, amount,
 *   statusLabel, date, detailUrl }
 */
const reconciliation_rows: ComputedFunction = (args) => {
  const transactions = Array.isArray(args.transactions) ? (args.transactions as Record<string, unknown>[]) : [];

  return transactions.map((t) => {
    const id = String(t.BankTransactionID ?? '');
    const contact = t.Contact as { Name?: string } | undefined;
    const bankAccount = t.BankAccount as { Name?: string } | undefined;
    const isReconciled = t.IsReconciled === true;
    const contactName = contact?.Name || '';
    const bankAccountName = bankAccount?.Name || '';

    return {
      id,
      typeLabel: bank_tx_label({ value: t.Type }),
      contactAccount: [contactName, bankAccountName].filter(Boolean).join(' · ') || '—',
      amount: typeof t.Total === 'number' ? t.Total : Number(t.Total) || 0,
      statusLabel: isReconciled ? 'Reconciled' : 'Unreconciled',
      date: t.Date ?? null,
      detailUrl: id
        ? `https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=${id}`
        : 'https://go.xero.com/',
    };
  });
};

// ── reconciliation_breakdown ─────────────────────────────────────────
// Reconciled/unreconciled is a real binary status (TILE-DISPLAY-STANDARDS.md
// §7's restraint model applies, not the categorical chart palette) —
// "success" always means done/paid/completed, matching a reconciled
// transaction; "warning" for unreconciled since it's a real pending
// action item, not a no-news-is-good-news default.
// Args: { transactions: array }
// Returns: { total, reconciled, unreconciled, segments: [{ status, count, tone }], template }
const reconciliation_breakdown: ComputedFunction = (args) => {
  const transactions = Array.isArray(args.transactions) ? (args.transactions as Record<string, unknown>[]) : [];
  const reconciled = transactions.filter((t) => t.IsReconciled === true).length;
  const unreconciled = transactions.length - reconciled;

  const segments = [
    { status: 'Reconciled', count: reconciled, tone: 'success' },
    { status: 'Unreconciled', count: unreconciled, tone: 'warning' },
  ].filter((s) => s.count > 0);

  return {
    total: transactions.length,
    reconciled,
    unreconciled,
    segments,
    template: segments.length ? segments.map((s) => `${s.count}fr`).join(' ') : '1fr',
  };
};

// ── action_queue_view ────────────────────────────────────────────────
// The whole derived view for the Action Queue tile in one call: the four
// row counts, their status pills, the header line, and Xero links that
// open the organisation the counts came from.
//
// Every count is for ONE organisation: the one picked in the dashboard's
// Xero organisation switcher (the user's first connected org until they
// pick one). Nothing is added up across organisations.
//
// Unreconciled = entries recorded in Xero against a bank account that are
// not yet matched to a bank statement line, read from the xero-accounting
// server's get_xero_unreconciled_by_account (AUTHORISED bank transactions and
// bank payments; a batch payment counts once). The row shows the total and
// splits it between accounts with something reconciled in the last 90 days
// and accounts with nothing reconciled lately (usually no bank feed: their
// entries never reach Xero's reconcile screen).
//
// It is NOT Xero's "Reconcile N items" figure. That counts the bank's own
// statement lines that are still unmatched, and Xero does not expose
// statement lines through its API, so no tile can show that number. The row
// says so in its note.
//
// If that read fails, the count shows "—" and the subtitle says so, rather
// than silently showing a smaller number.
//
// Links use Xero's organisationlogin deep link with the organisation's
// ShortCode, so they open the organisation the tile is showing rather than
// whichever organisation the user last had open in Xero. Until
// get_organisation answers they fall back to the plain go.xero.com page.
//
// Args: { invoices, unreconciled (the tool's summary), unreconciledError,
//         organisation }
// Returns: { ready, orgName, headline, homeUrl, recNote,
//            rows: { inv, bill, rec } } where each row is
//            { count: number | '—', sub, pill, pillTone, countTone, url }
type QueueRow = {
  count: number | '—';
  sub: string;
  pill: string;
  pillTone: string;
  countTone: string;
  url: string;
};

const AQ_PATHS = {
  inv: '/AccountsReceivable/Search.aspx?invoiceStatus=INVOICESTATUS/AUTHORISED',
  bill: '/AccountsPayable/Search.aspx?invoiceStatus=INVOICESTATUS/AUTHORISED',
  rec: '/Bank/BankAccounts.aspx',
  home: '/Dashboard/',
};

const aqXeroLink = (shortCode: string, path: string): string =>
  shortCode
    ? `https://go.xero.com/organisationlogin/default.aspx?shortcode=${encodeURIComponent(shortCode)}&redirecturl=${encodeURIComponent(path)}`
    : `https://go.xero.com${path}`;

const aqFailed = (v: unknown) => typeof v === 'string' && v.length > 0;

const aqRow = (
  count: number | '—',
  sub: string,
  activePill: string,
  activeTone: string,
  url: string,
): QueueRow => {
  if (count === '—') return { count, sub, pill: '', pillTone: 'muted', countTone: 'muted', url };
  const active = count > 0;
  return {
    count,
    sub,
    pill: active ? activePill : 'All Clear',
    pillTone: active ? activeTone : 'success',
    countTone: active ? activeTone : 'muted',
    url,
  };
};

// Whole days from the due date to today: positive once past due, 0 on the
// due date, negative before it. Xero due dates are midnight UTC on the due
// day, so the UTC calendar date is compared with the viewer's local date.
// A plain "2026-10-01T00:00:00" string has no zone, so its date part is
// read as-is rather than parsed as local time.
const aqDaysPastDue = (raw: unknown, today: Date): number | null => {
  let dueDay: number;
  const plain = typeof raw === 'string' ? raw.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  if (plain) {
    dueDay = Date.UTC(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]));
  } else {
    const ms = toEpochMs(raw);
    if (ms == null) return null;
    const due = new Date(ms);
    dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  }
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((todayDay - dueDay) / (24 * 60 * 60 * 1000));
};

// An invoices or bills row, toned by its most urgent due date under the
// overdue rule (TILE-DISPLAY-STANDARDS.md §7): muted until the due date,
// warning on the due date, destructive from the day after.
const aqDueRow = (docs: Record<string, unknown>[] | null, url: string, today: Date): QueueRow => {
  if (!docs) return aqRow('—', '—', '', 'muted', url);
  let overdue = 0;
  let dueToday = 0;
  let undated = 0;
  for (const d of docs) {
    const days = aqDaysPastDue(d.DueDate ?? d.DueDateString, today);
    if (days == null) undated += 1;
    else if (days > 0) overdue += 1;
    else if (days === 0) dueToday += 1;
  }
  const count = docs.length;
  const sub = overdue > 0 ? `${count} outstanding · ${overdue} overdue` : `${count} outstanding`;
  if (overdue > 0) return aqRow(count, sub, 'Overdue', 'destructive', url);
  if (dueToday > 0) return aqRow(count, sub, 'Due Today', 'warning', url);
  return aqRow(count, sub, undated > 0 ? 'Outstanding' : 'Not Yet Due', 'muted', url);
};

const action_queue_view: ComputedFunction = (args) => {
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : null);
  const invoices = list(args.invoices);
  const org = (args.organisation ?? {}) as Record<string, unknown>;
  const orgName = String(org.Name ?? '').trim();
  const shortCode = String(org.ShortCode ?? '').trim();
  const link = (path: string) => aqXeroLink(shortCode, path);

  const today = new Date();
  const sales = invoices ? invoices.filter((i) => i.Type === 'ACCREC') : null;
  const bills = invoices ? invoices.filter((i) => i.Type === 'ACCPAY') : null;

  let recCount: number | '—' = '—';
  let recSub = 'Entered in Xero, not yet matched to the bank';
  // The tool's `summary` object (see get_xero_unreconciled_by_account).
  const recSummary = args.unreconciled as Record<string, unknown> | undefined;
  if (recSummary && typeof recSummary.count === 'number') {
    recCount = recSummary.count;
    const onReconciled = Number(recSummary.reconciledAccountsCount ?? 0);
    const onIdle = Number(recSummary.idleAccountsCount ?? 0);
    const idleAccounts = Number(recSummary.idleAccounts ?? 0);
    const days = Number(recSummary.lookbackDays ?? 90);
    const parts: string[] = [];
    if (onReconciled > 0 || onIdle === 0) parts.push(`${onReconciled.toLocaleString('en-AU')} on accounts reconciled in the last ${days} days`);
    if (onIdle > 0) {
      parts.push(
        `${onIdle.toLocaleString('en-AU')} on ${idleAccounts} ${idleAccounts === 1 ? 'account' : 'accounts'} with nothing reconciled lately`,
      );
    }
    recSub =
      recCount === 0
        ? 'All matched to the bank'
        : `${recSummary.truncated === true ? 'At least: ' : ''}${parts.join(' · ')}`;
  } else if (aqFailed(args.unreconciledError)) {
    recSub = "Couldn't read unreconciled entries from Xero";
  }

  const rows = {
    inv: aqDueRow(sales, link(AQ_PATHS.inv), today),
    bill: aqDueRow(bills, link(AQ_PATHS.bill), today),
    rec: aqRow(recCount, recSub, 'To Review', 'warning', link(AQ_PATHS.rec)),
  };

  const ready = invoices !== null;
  const total = Object.values(rows).reduce((n, r) => n + (typeof r.count === 'number' ? r.count : 0), 0);
  const attention =
    total === 0 ? 'Nothing needs your attention' : `${total} ${total === 1 ? 'item needs' : 'items need'} your attention`;

  return {
    ready,
    orgName,
    headline: ready ? (orgName ? `${orgName} · ${attention}` : attention) : 'Waiting for Xero…',
    homeUrl: shortCode ? link(AQ_PATHS.home) : 'https://go.xero.com/',
    recNote: "Not Xero's Reconcile count, which counts bank feed lines",
    rows,
  };
};

// Supplier is a portal-defined, open-ended label with no inherent
// good/bad meaning — a categorical (non-status) case per
// TILE-DISPLAY-STANDARDS.md §7, so it gets the `chart-1..5` palette.
// Only the top 5 suppliers by total amount paid get a distinct color;
// everyone else falls back to `muted` rather than reusing a color,
// which would falsely imply they're grouped with a top-5 supplier.
const REMITTANCE_CHART_TONES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];

function rankSuppliersByTotalPaid(payments: Record<string, unknown>[]): Map<string, string> {
  const totals = new Map<string, number>();
  for (const payment of payments) {
    const invoice = payment.Invoice as { Contact?: { Name?: string } } | undefined;
    const supplier = invoice?.Contact?.Name || 'Unknown supplier';
    const amount = Number(payment.Amount) || 0;
    totals.set(supplier, (totals.get(supplier) ?? 0) + amount);
  }
  const toneBySupplier = new Map<string, string>();
  [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([supplier], i) => {
      toneBySupplier.set(supplier, i < REMITTANCE_CHART_TONES.length ? REMITTANCE_CHART_TONES[i] : 'muted');
    });
  return toneBySupplier;
}

/**
 * Flattens a `list_payments` response (already filtered to
 * PaymentType=="ACCPAYPAYMENT") into rows for the Remittance tile — an
 * approximation of Xero's own remittance advice document (which invoices
 * were paid, to whom, how much, when), since Xero's public API has no
 * dedicated remittance-advice resource of its own.
 *
 * Each row carries `supplierTone` (chart-1..5 for the top 5 suppliers by
 * total amount paid, muted for the rest) so a row's supplier badge and
 * `xero-accounting_remittance_breakdown`'s bar segment for that same
 * supplier always share one color — the breakdown function reads this
 * same field rather than re-ranking independently.
 *
 * Args: { payments: array }
 * Returns: array of { id, supplier, supplierTone, invoiceId, invoiceNumber, amount, currencyCode, date }
 *
 * Spec example:
 *   {
 *     "$computed": "xero-accounting_remittance_rows",
 *     "args": { "payments": { "$state": "/xero-accounting/list_payments/Payments" } }
 *   }
 */
const remittance_rows: ComputedFunction = (args) => {
  const payments = Array.isArray(args.payments) ? (args.payments as Record<string, unknown>[]) : [];
  const toneBySupplier = rankSuppliersByTotalPaid(payments);

  return payments.map((payment) => {
    const invoice = payment.Invoice as
      | { InvoiceID?: string; InvoiceNumber?: string; Contact?: { Name?: string } }
      | undefined;
    const account = payment.Account as { CurrencyCode?: string } | undefined;
    const supplier = invoice?.Contact?.Name || 'Unknown supplier';

    return {
      id: payment.PaymentID,
      supplier,
      supplierTone: toneBySupplier.get(supplier) ?? 'muted',
      invoiceId: invoice?.InvoiceID ?? null,
      invoiceNumber: invoice?.InvoiceNumber || '—',
      amount: Number(payment.Amount) || 0,
      currencyCode: account?.CurrencyCode || 'AUD',
      date: payment.Date ?? null,
    };
  });
};

/**
 * Groups Remittance rows (from `xero-accounting_remittance_rows`) into a
 * top-5-suppliers-by-amount-paid breakdown, reading each row's
 * already-assigned `supplierTone` rather than re-ranking, so the bar's
 * segment colors always match the row badges for the same supplier.
 * Segment width is proportional to amount paid (not row count), so the
 * bar visually communicates "who got paid the most", not just "who has
 * the most transactions".
 *
 * Args: { rows: array }
 * Returns: { total, segments: [{ supplier, amount, tone }], template }
 *
 * Spec example:
 *   {
 *     "$computed": "xero-accounting_remittance_breakdown",
 *     "args": { "rows": { "$state": "/ui/rows" } }
 *   }
 */
const remittance_breakdown: ComputedFunction = (args) => {
  const rows = Array.isArray(args.rows) ? (args.rows as Record<string, unknown>[]) : [];

  const totals = new Map<string, { supplier: string; amount: number; tone: string }>();
  for (const row of rows) {
    const supplier = typeof row.supplier === 'string' && row.supplier ? row.supplier : 'Unknown supplier';
    const entry = totals.get(supplier) ?? { supplier, amount: 0, tone: (row.supplierTone as string) ?? 'muted' };
    entry.amount += Number(row.amount) || 0;
    totals.set(supplier, entry);
  }

  const segments = [...totals.values()]
    .filter((s) => s.tone !== 'muted')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  return {
    total: rows.length,
    segments,
    template: segments.length ? segments.map((s) => `${Math.max(1, Math.round(s.amount))}fr`).join(' ') : '1fr',
  };
};

// ── flatten_report_rows ──────────────────────────────────────────────
// Walks a Xero Report tree (`Reports[0].Rows`) and returns a flat list
// of `{ title, rowType, depth, sectionTitle, c0..c4 }` objects suitable
// for a Table. Skips Header rows by default.
interface FlatReportRow {
  title: string;
  rowType: string;
  depth: number;
  sectionTitle: string;
  [cell: string]: unknown;
}
const flatten_report_rows: ComputedFunction = (args) => {
  const include = Array.isArray(args.includeTypes)
    ? new Set((args.includeTypes as string[]).map(String))
    : new Set(['Row', 'SummaryRow']);
  const src = args.value;
  const rows: unknown = Array.isArray(src)
    ? src
    : (src as { Rows?: unknown })?.Rows ??
      (src as { Reports?: Array<{ Rows?: unknown }> })?.Reports?.[0]?.Rows ??
      [];
  if (!Array.isArray(rows)) return [];
  const out: FlatReportRow[] = [];
  const walk = (
    list: Array<Record<string, unknown>>,
    depth: number,
    sectionTitle: string,
  ): void => {
    for (const r of list) {
      if (!r || typeof r !== 'object') continue;
      const rowType = String(r.RowType ?? '');
      const title = String(r.Title ?? '');
      const cells = Array.isArray(r.Cells) ? (r.Cells as Array<{ Value?: unknown }>) : null;
      if (rowType === 'Section' && Array.isArray(r.Rows)) {
        walk(r.Rows as Array<Record<string, unknown>>, depth + 1, title || sectionTitle);
        continue;
      }
      if (!include.has(rowType)) continue;
      const flat: FlatReportRow = {
        title: cells?.[0]?.Value != null ? String(cells[0].Value) : title,
        rowType,
        depth,
        sectionTitle,
      };
      if (cells) {
        cells.forEach((cell, idx) => {
          flat[`c${idx}`] = cell?.Value ?? '';
        });
      }
      out.push(flat);
    }
  };
  walk(rows as Array<Record<string, unknown>>, 0, '');
  return out;
};

// ── report_find_row ──────────────────────────────────────────────────
// Find a specific row in a flattened-report array by case-insensitive
// title match, return its cell `cN` value as a number (or 0).
const report_find_row: ComputedFunction = (args) => {
  const arr = args.value;
  if (!Array.isArray(arr)) return 0;
  const want = String(args.title ?? '').toLowerCase();
  const cellIdx = typeof args.cell === 'number' ? (args.cell as number) : 1;
  const row = arr.find((r) => {
    const t = String((r as Record<string, unknown>)?.title ?? '').toLowerCase();
    return t === want || t.includes(want);
  }) as Record<string, unknown> | undefined;
  if (!row) return 0;
  const raw = row[`c${cellIdx}`];
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};

// ── po_status_tone ───────────────────────────────────────────────────
// Tone for a Xero PurchaseOrder.Status value.
const po_status_tone: ComputedFunction = (args) => {
  const s = String(args.value ?? '').toUpperCase();
  if (s === 'DRAFT') return 'muted';
  if (s === 'SUBMITTED') return 'info';
  if (s === 'AUTHORISED') return 'warning';
  if (s === 'BILLED') return 'success';
  if (s === 'DELETED') return 'destructive';
  return 'default';
};

// ── quote_status_tone ────────────────────────────────────────────────
// Tone for a Xero Quote.Status value.
const quote_status_tone: ComputedFunction = (args) => {
  const s = String(args.value ?? '').toUpperCase();
  if (s === 'DRAFT') return 'muted';
  if (s === 'SENT') return 'info';
  if (s === 'ACCEPTED') return 'success';
  if (s === 'INVOICED') return 'success';
  if (s === 'DECLINED') return 'destructive';
  return 'default';
};

// ── this_month_range ─────────────────────────────────────────────────
// Date range for the current calendar month, in ISO (yyyy-mm-dd).
const this_month_range: ComputedFunction = () => {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
};

// ── prev_month_range ─────────────────────────────────────────────────
// Date range for the previous calendar month, in ISO.
const prev_month_range: ComputedFunction = () => {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 0);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
};

// ── next_n_days ──────────────────────────────────────────────────────
// Date range from today to N days ahead, inclusive.
const next_n_days: ComputedFunction = (args) => {
  const n = typeof args.n === 'number' ? (args.n as number) : 30;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + n * 24 * 60 * 60 * 1000);
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
  };
};

// ── days_overdue ─────────────────────────────────────────────────────
// Days since a due date — positive past due, negative still upcoming.
const days_overdue: ComputedFunction = (args) => {
  const ms = toEpochMs(args.value);
  if (ms == null) return 0;
  const day = 24 * 60 * 60 * 1000;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(ms);
  due.setHours(0, 0, 0, 0);
  return Math.round((today.getTime() - due.getTime()) / day);
};

// ── overdue_label ────────────────────────────────────────────────────
// "12d overdue" / "due today" / "due in 5d".
const overdue_label: ComputedFunction = (args) => {
  const n = Number(days_overdue({ value: args.value }));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'due today';
  if (n > 0) return `${n}d overdue`;
  return `due in ${-n}d`;
};

// ── overdue_tone ─────────────────────────────────────────────────────
// Tone for an overdue badge. <=0 muted, <=30 warning, >30 destructive.
const overdue_tone: ComputedFunction = (args) => {
  const n = Number(days_overdue({ value: args.value }));
  if (!Number.isFinite(n) || n <= 0) return 'muted';
  if (n <= 30) return 'warning';
  return 'destructive';
};

// ── overdue_only ─────────────────────────────────────────────────────
// Return only the invoices whose DueDate is in the past (daysOverdue > 0).
// Used by chase/collections widgets that want to exclude not-yet-due
// invoices from the AUTHORISED list.
// Args: { value: Invoice[] }
const overdue_only: ComputedFunction = (args) => {
  const arr = args.value;
  if (!Array.isArray(arr)) return [];
  return arr.filter((inv) => {
    const due = (inv as { DueDate?: unknown })?.DueDate;
    const n = Number(days_overdue({ value: due }));
    return Number.isFinite(n) && n > 0;
  });
};

// ── awaiting_payment_breakdown ────────────────────────────────────────
// Groups a list of AUTHORISED (not yet paid) invoices/bills by due-date
// severity, using the exact same thresholds as `overdue_tone` so a
// segment's color always matches what each row's own Dot/Badge already
// shows — never a second, independently-derived color language for the
// same underlying value.
// Args: { invoices: array }
// Returns: { total, segments: [{ status, count, tone }], template }
const awaiting_payment_breakdown: ComputedFunction = (args) => {
  const invoices = Array.isArray(args.invoices) ? (args.invoices as Record<string, unknown>[]) : [];

  let notYetDue = 0;
  let overdue = 0;
  let wellOverdue = 0;
  for (const inv of invoices) {
    const n = Number(days_overdue({ value: inv.DueDate }));
    if (!Number.isFinite(n) || n <= 0) notYetDue += 1;
    else if (n <= 30) overdue += 1;
    else wellOverdue += 1;
  }

  const segments = [
    { status: 'Not yet due', count: notYetDue, tone: 'muted' },
    { status: 'Overdue', count: overdue, tone: 'warning' },
    { status: 'Well overdue', count: wellOverdue, tone: 'destructive' },
  ].filter((s) => s.count > 0);

  return {
    total: invoices.length,
    segments,
    template: segments.length ? segments.map((s) => `${s.count}fr`).join(' ') : '1fr',
  };
};

// ── age_buckets ──────────────────────────────────────────────────────
// Aggregate a list of invoices into the 5 standard aging buckets.
// Returns a fixed-order array — always 5 entries, even buckets with no
// invoices — so the widget can render a stable shape:
//   [{ key: 'Current', total, count, tone },
//    { key: '1-30',    total, count, tone },
//    { key: '31-60',   total, count, tone },
//    { key: '61-90',   total, count, tone },
//    { key: '90+',     total, count, tone }]
// `tone` matches our semantic palette so the widget can colour each row.
// Args: { value: Invoice[] }
const age_buckets: ComputedFunction = (args) => {
  const arr = args.value;
  const tones = {
    Current: 'success',
    '1-30': 'info',
    '31-60': 'warning',
    '61-90': 'destructive',
    '90+': 'destructive',
  } as const;
  const order: Array<keyof typeof tones> = ['Current', '1-30', '31-60', '61-90', '90+'];
  const totals = new Map<string, { total: number; count: number }>();
  for (const key of order) totals.set(key, { total: 0, count: 0 });
  if (Array.isArray(arr)) {
    for (const inv of arr) {
      const due = (inv as { DueDate?: unknown })?.DueDate;
      const amt = Number((inv as { AmountDue?: unknown })?.AmountDue);
      const bucket = String(age_bucket({ value: due })) as keyof typeof tones;
      const entry = totals.get(bucket);
      if (!entry) continue;
      entry.total += Number.isFinite(amt) ? amt : 0;
      entry.count += 1;
    }
  }
  return order.map((key) => ({
    key,
    total: totals.get(key)!.total,
    count: totals.get(key)!.count,
    tone: tones[key],
  }));
};

// ── invoices_in_bucket ───────────────────────────────────────────────
// Return only the invoices whose DueDate places them in a specific
// aging bucket. Used by the Aged Receivables widget to render the
// per-bucket drill-down list.
// Args: { value: Invoice[], bucket: 'Current'|'1-30'|'31-60'|'61-90'|'90+' }
const invoices_in_bucket: ComputedFunction = (args) => {
  const arr = args.value;
  const bucket = String(args.bucket ?? '');
  if (!Array.isArray(arr) || !bucket) return [];
  return arr.filter((inv) => {
    const due = (inv as { DueDate?: unknown })?.DueDate;
    return String(age_bucket({ value: due })) === bucket;
  });
};

// ── age_bucket ───────────────────────────────────────────────────────
// Aged bucket label. "Current" | "1-30" | "31-60" | "61-90" | "90+".
const age_bucket: ComputedFunction = (args) => {
  const n = Number(days_overdue({ value: args.value }));
  if (!Number.isFinite(n) || n <= 0) return 'Current';
  if (n <= 30) return '1-30';
  if (n <= 60) return '31-60';
  if (n <= 90) return '61-90';
  return '90+';
};

// ── age_bucket_tone ──────────────────────────────────────────────────
// Semantic tone for the aged bucket above.
const age_bucket_tone: ComputedFunction = (args) => {
  const bucket = String(age_bucket({ value: args.value }));
  if (bucket === 'Current') return 'success';
  if (bucket === '1-30') return 'info';
  if (bucket === '31-60') return 'warning';
  return 'destructive';
};

// ── analyze_duplicates ───────────────────────────────────────────────
// Cross-checks Xero Contacts, Invoices (both ACCPAY bills and ACCREC
// sales invoices), BankTransactions, and Payments for likely duplicates.
// Each of the 4 raw arrays may still be undefined (its tool call hasn't
// resolved yet) — treated as empty until it arrives, so the result
// converges as each of the 4 chained tool calls lands.
//
// "Same Contact" below means the same CANONICAL contact — Contacts that are
// themselves flagged as duplicates of each other (shared email/tax, or a
// fuzzy name hit) are merged into one cluster first, so a bill/invoice/bank
// line split across two duplicate contact records (e.g. "Acme" vs "Acme Pty
// Ltd", both real records for the same vendor) still matches its counterpart
// under the sibling record.
//
// Match rules, each tagged 'exact' or 'fuzzy' (see matchMode below):
//   Contacts        — exact: same normalized EmailAddress OR TaxNumber (ABN).
//                      fuzzy: similar Name (Levenshtein ratio >=0.82,
//                      bucketed by first name-token).
//   Supplier Bills   — Invoices where Type=="ACCPAY". exact: same Contact +
//                      same non-blank InvoiceNumber (a blank number is never
//                      matched — too common and not a real signal). fuzzy:
//                      same Contact + same Total, whole-group date span <=1
//                      day.
//   Sales Invoices   — Invoices where Type=="ACCREC". list_invoices always
//                      returns LineItems: [] (only the single-invoice
//                      get_invoice call returns real line detail), so no
//                      per-line signature is available. exact: same Contact
//                      + same Total + same calendar day. fuzzy: same
//                      Contact + same Total, within 1 day of an exact-tagged
//                      match (catches a same-batch entry a day either side).
//                      A recurring same-amount invoice spread weeks/months
//                      apart matches neither tier.
//   Spend/Receive    — BankTransactions: same BankAccount + same Contact +
//                      same Total + same Type, whole-group date span <=1 day
//                      to qualify at all (excludes recurring fixed-amount
//                      transactions, whose adjacent gaps can be short even
//                      though the whole series spans months). exact: members
//                      sharing the same calendar day within that group.
//                      fuzzy: the rest of the qualifying group.
//   Payments         — exact only: a Payment whose Invoice has more than
//                      one Payment against it ("paid twice"), or whose
//                      Invoice's total Payments exceed the Invoice's own
//                      Total (overpaid). Counts flagged payment records,
//                      not invoices.
//
// valueAtRisk sums AmountDue across flagged, still-unpaid (Status ==
// "AUTHORISED") Supplier Bills + Sales Invoices only — the only two
// categories with a genuine "unpaid amount" concept.
//
// periodDays (default 90) drops records older than that many days before
// matching runs, using each entity's own recency field (Contacts:
// UpdatedDateUTC; Invoices/BankTransactions/Payments: Date) — a client-side
// window over whatever's already been fetched, not a fresh server query
// (Xero tool-call params can't read a live filter value).
//
// matchMode ('exact' | 'exact_fuzzy' | 'fuzzy', default 'exact_fuzzy')
// selects which tagged tier(s) count toward each category's final total.
//
// statusMode ('open' | 'reviewed' | 'all', default 'open') — there's no
// "mark as reviewed" feature, so 'reviewed' honestly returns zero
// duplicates everywhere; 'open'/'all' both show everything currently
// flagged. Doesn't affect recordsScanned.
//
// detailRows returns one row per flagged record surviving the period/match
// filters — { category, label, detail, severity } — for a click-through
// drill-down table. Severity per row reuses the fixed per-category
// severity already shown on the category badges (Medium/High).
//
// Args: { contacts?: Contact[], invoices?: Invoice[],
//         bankTransactions?: BankTransaction[], payments?: Payment[],
//         periodDays?: number, matchMode?: string, statusMode?: string }
const analyze_duplicates: ComputedFunction = (args) => {
  const periodDays = Number(args.periodDays) > 0 ? Number(args.periodDays) : 90;
  const matchMode = ['exact', 'fuzzy'].includes(String(args.matchMode)) ? String(args.matchMode) : 'exact_fuzzy';
  const statusMode = ['reviewed', 'all'].includes(String(args.statusMode)) ? String(args.statusMode) : 'open';
  const tierAllowed = (tier: 'exact' | 'fuzzy') => matchMode === 'exact_fuzzy' || matchMode === tier;

  const now = Date.now();
  const withinPeriod = (raw: unknown): boolean => {
    const ms = toEpochMs(raw);
    if (ms == null) return true; // no date on the record — don't exclude it
    return (now - ms) / 86_400_000 <= periodDays;
  };

  const rawContacts = Array.isArray(args.contacts) ? (args.contacts as Record<string, unknown>[]) : [];
  const rawInvoices = Array.isArray(args.invoices) ? (args.invoices as Record<string, unknown>[]) : [];
  const rawBankTx = Array.isArray(args.bankTransactions) ? (args.bankTransactions as Record<string, unknown>[]) : [];
  const rawPayments = Array.isArray(args.payments) ? (args.payments as Record<string, unknown>[]) : [];

  // Xero's list endpoints return VOIDED/DELETED historical records alongside
  // active ones (confirmed against real data: a genuinely voided bank
  // transaction and a deleted payment were both being treated as live
  // duplicates of their still-active counterpart). Invoices allow DRAFT/
  // SUBMITTED/AUTHORISED/PAID as legitimately active — only VOIDED/DELETED
  // are excluded. BankTransactions/Payments only have AUTHORISED/DELETED,
  // so only AUTHORISED counts.
  const isActiveInvoice = (inv: Record<string, unknown>) => !['VOIDED', 'DELETED'].includes(String(inv.Status ?? ''));

  const contacts = rawContacts.filter((c) => withinPeriod(c.UpdatedDateUTC));
  const invoices = rawInvoices.filter((inv) => isActiveInvoice(inv) && withinPeriod(inv.Date));
  const bankTx = rawBankTx.filter((tx) => tx.Status === 'AUTHORISED' && withinPeriod(tx.Date));
  const payments = rawPayments.filter((p) => p.Status === 'AUTHORISED' && withinPeriod(p.Date));

  const normEmail = (s: unknown) => String(s ?? '').toLowerCase().trim();
  const normTax = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const normName = (s: unknown) =>
    String(s ?? '').toLowerCase().trim().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ');

  const levenshteinRatio = (a: string, b: string): number => {
    if (a === b) return 1;
    if (!a.length || !b.length) return 0;
    const m = a.length, n = b.length;
    const dp = new Array(n + 1);
    for (let j = 0; j <= n; j++) dp[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const tmp = dp[j];
        dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
        prev = tmp;
      }
    }
    return 1 - dp[n] / Math.max(m, n);
  };

  const daysBetween = (a: unknown, b: unknown): number => {
    const ma = toEpochMs(a);
    const mb = toEpochMs(b);
    if (ma == null || mb == null) return Infinity;
    return Math.abs(ma - mb) / 86_400_000;
  };

  type Tier = 'exact' | 'fuzzy';
  const detailRows: { category: string; label: string; detail: string; severity: string }[] = [];

  // ── Contacts ─────────────────────────────────────────────────────
  // Union-Find over contact IDs: any two contacts linked by the SAME match
  // rule used for contactTier below (shared email/tax, or a fuzzy name hit)
  // are merged into one canonical cluster. Bills/Sales Invoices/Bank
  // Transactions use `canonicalContact()` instead of the raw Contact ID when
  // grouping, so an invoice split across two duplicate contact records (e.g.
  // "Acme" and "Acme Pty Ltd" both real records for the same vendor) still
  // gets matched against its counterpart under the sibling record — the
  // single biggest source of missed cross-category duplicates confirmed
  // against real data (a supplier's bills split across two near-duplicate
  // contact records were otherwise invisible to each other).
  const contactParent = new Map<string, string>();
  const findContactRoot = (id: string): string => {
    if (!contactParent.has(id)) contactParent.set(id, id);
    let root = id;
    while (contactParent.get(root) !== root) root = contactParent.get(root)!;
    let cur = id;
    while (contactParent.get(cur) !== root) {
      const next = contactParent.get(cur)!;
      contactParent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const unionContacts = (a: string, b: string) => {
    const ra = findContactRoot(a);
    const rb = findContactRoot(b);
    if (ra !== rb) contactParent.set(ra, rb);
  };
  const canonicalContact = (id: string): string => (contactParent.has(id) ? findContactRoot(id) : id);

  const contactTier = new Map<string, Tier>();
  const contactById = new Map<string, Record<string, unknown>>();
  {
    type CRec = { id: string; name: string; email: string; tax: string };
    const recs: CRec[] = contacts.map((c, i) => {
      const id = String(c.ContactID ?? i);
      contactById.set(id, c);
      return {
        id,
        name: normName(c.Name ?? `${c.FirstName ?? ''} ${c.LastName ?? ''}`),
        email: normEmail(c.EmailAddress),
        tax: normTax(c.TaxNumber),
      };
    });
    const groupBy = (key: (r: CRec) => string, minLen = 1) => {
      const map = new Map<string, string[]>();
      for (const r of recs) {
        const k = key(r);
        if (k.length < minLen) continue;
        (map.get(k) ?? map.set(k, []).get(k)!).push(r.id);
      }
      return map;
    };
    for (const [, ids] of groupBy((r) => r.email)) {
      if (ids.length > 1) {
        ids.forEach((id) => contactTier.set(id, 'exact'));
        for (let i = 1; i < ids.length; i++) unionContacts(ids[0], ids[i]);
      }
    }
    for (const [, ids] of groupBy((r) => r.tax)) {
      if (ids.length > 1) {
        ids.forEach((id) => contactTier.set(id, 'exact'));
        for (let i = 1; i < ids.length; i++) unionContacts(ids[0], ids[i]);
      }
    }

    // Bucket EVERY named contact by first name-token — including ones
    // already tagged 'exact' — so an already-matched contact can still
    // serve as the anchor that catches a third, fuzzy-only variant (e.g.
    // two contacts share an exact email; a third, differently-spelled
    // variant with a DIFFERENT email is only findable by comparing it
    // against one of the first two). Only contacts not yet tagged get a
    // NEW tier assigned here — an already-'exact' contact's tag is never
    // downgraded, it just participates as a comparison target.
    const byToken = new Map<string, CRec[]>();
    for (const r of recs) {
      if (!r.name) continue;
      const token = r.name.split(' ')[0];
      (byToken.get(token) ?? byToken.set(token, []).get(token)!).push(r);
    }
    for (const [, bucket] of byToken) {
      for (let i = 0; i < bucket.length; i++) {
        for (let j = i + 1; j < bucket.length; j++) {
          if (bucket[i].name === bucket[j].name) continue;
          if (levenshteinRatio(bucket[i].name, bucket[j].name) >= 0.82) {
            if (!contactTier.has(bucket[i].id)) contactTier.set(bucket[i].id, 'fuzzy');
            if (!contactTier.has(bucket[j].id)) contactTier.set(bucket[j].id, 'fuzzy');
            unionContacts(bucket[i].id, bucket[j].id);
          }
        }
      }
    }
  }
  const contactDup = new Set([...contactTier.entries()].filter(([, t]) => tierAllowed(t)).map(([id]) => id));
  for (const id of contactDup) {
    const c = contactById.get(id);
    detailRows.push({
      category: 'Contacts',
      label: String(c?.Name ?? 'Unknown'),
      detail: c?.EmailAddress ? String(c.EmailAddress) : 'Similar name',
      severity: 'Medium',
    });
  }

  // ── Invoices: split into Supplier Bills (ACCPAY) and Sales Invoices (ACCREC) ──
  const bills = invoices.filter((inv) => inv.Type === 'ACCPAY');
  const salesInv = invoices.filter((inv) => inv.Type === 'ACCREC');
  const invoiceById = new Map<string, Record<string, unknown>>();
  for (const inv of invoices) invoiceById.set(String(inv.InvoiceID ?? ''), inv);

  const billTier = new Map<string, Tier>();
  {
    type BillRec = { id: string; contactId: string; total: unknown; num: string; date: unknown };
    const recs: BillRec[] = bills.map((inv) => ({
      id: String(inv.InvoiceID ?? ''),
      contactId: String((inv.Contact as Record<string, unknown> | undefined)?.ContactID ?? ''),
      total: inv.Total,
      // A blank InvoiceNumber is common (many bills are entered with no
      // reference at all) — matching on it anyway collapsed every
      // no-reference bill from the same supplier into one false "exact"
      // group regardless of amount or date (confirmed against real data: two
      // entirely unrelated bills, different totals months apart, were both
      // blank-numbered and got flagged purely for that). Only a genuinely
      // shared, non-blank number counts as an exact match.
      num: String(inv.InvoiceNumber ?? '').trim(),
      date: inv.Date,
    }));

    // Pass 1 — same RAW contact (no cross-contact inference yet).
    const byContactNum = new Map<string, BillRec[]>();
    const byContactTotal = new Map<string, BillRec[]>();
    for (const r of recs) {
      if (r.num) {
        const numKey = `${r.contactId}|${r.num}`;
        (byContactNum.get(numKey) ?? byContactNum.set(numKey, []).get(numKey)!).push(r);
      }
      const totalKey = `${r.contactId}|${r.total ?? ''}`;
      (byContactTotal.get(totalKey) ?? byContactTotal.set(totalKey, []).get(totalKey)!).push(r);
    }
    for (const [, group] of byContactNum) if (group.length > 1) group.forEach((r) => billTier.set(r.id, 'exact'));
    // Same contact + same Total + the SAME calendar day => fuzzy (this is
    // the 'exact' tier's InvoiceNumber signal missing, so it never counts
    // above fuzzy). A recurring fixed-amount bill (e.g. a weekly
    // cleaning-service invoice, confirmed in real data landing exactly 7
    // days apart every time) shares contact+total with many OTHER
    // legitimate instances of itself — requiring the SAME day, not just
    // "within N days", is what keeps that recurring series out (confirmed:
    // every genuine fuzzy match in real data was same-day; a same-contact
    // match landing even a day off the same total was confirmed, via the
    // matching Sales Invoices case, to be a coincidence, not a duplicate).
    for (const [, group] of byContactTotal) {
      if (group.length < 2) continue;
      const byDay = new Map<string, BillRec[]>();
      for (const r of group) {
        const ms = toEpochMs(r.date);
        if (ms == null) continue;
        const dayKey = String(Math.floor(ms / 86_400_000));
        (byDay.get(dayKey) ?? byDay.set(dayKey, []).get(dayKey)!).push(r);
      }
      for (const [, ids] of byDay) {
        if (ids.length > 1) ids.forEach((r) => { if (!billTier.has(r.id)) billTier.set(r.id, 'fuzzy'); });
      }
    }

    // Pass 2 — cross the contact boundary using canonicalContact, but ONLY
    // for bills not already tagged above, and NEVER above 'fuzzy': a match
    // that only exists because two Contact records are themselves flagged
    // as duplicates is a two-hop inference, not a same-record fact, even
    // when the invoice number or total+date line up exactly (confirmed
    // against real data: a supplier's bill entered under its "Pty Ltd"
    // duplicate contact record, same invoice number/total/date as the
    // canonical exact pair — a real match, but one hop weaker than the
    // pair itself).
    const byCanonNum = new Map<string, BillRec[]>();
    const byCanonTotal = new Map<string, BillRec[]>();
    for (const r of recs) {
      const canon = canonicalContact(r.contactId);
      if (r.num) {
        const numKey = `${canon}|${r.num}`;
        (byCanonNum.get(numKey) ?? byCanonNum.set(numKey, []).get(numKey)!).push(r);
      }
      const totalKey = `${canon}|${r.total ?? ''}`;
      (byCanonTotal.get(totalKey) ?? byCanonTotal.set(totalKey, []).get(totalKey)!).push(r);
    }
    for (const [, group] of byCanonNum) {
      if (!group.some((r) => billTier.get(r.id) === 'exact')) continue;
      group.forEach((r) => { if (!billTier.has(r.id)) billTier.set(r.id, 'fuzzy'); });
    }
    for (const [, group] of byCanonTotal) {
      const exactRecs = group.filter((r) => billTier.get(r.id) === 'exact');
      if (exactRecs.length === 0) continue;
      for (const r of group) {
        if (billTier.has(r.id)) continue;
        const rDay = toEpochMs(r.date);
        if (rDay == null) continue;
        const rDayKey = Math.floor(rDay / 86_400_000);
        const crossContactSameDay = exactRecs.some((e) => {
          if (e.contactId === r.contactId) return false;
          const eDay = toEpochMs(e.date);
          return eDay != null && Math.floor(eDay / 86_400_000) === rDayKey;
        });
        if (crossContactSameDay) billTier.set(r.id, 'fuzzy');
      }
    }
  }
  const billDup = new Set([...billTier.entries()].filter(([, t]) => tierAllowed(t)).map(([id]) => id));
  for (const id of billDup) {
    const inv = invoiceById.get(id);
    const contact = inv?.Contact as Record<string, unknown> | undefined;
    detailRows.push({
      category: 'Supplier Bills',
      label: `${inv?.InvoiceNumber || id} — ${contact?.Name ?? 'Unknown'}`,
      detail: `$${Number(inv?.Total ?? 0).toFixed(2)}`,
      severity: 'High',
    });
  }

  const salesInvTier = new Map<string, Tier>();
  {
    // Xero's list_invoices endpoint always returns LineItems: [] (confirmed
    // against real data — only the single-invoice get_invoice call returns
    // real line detail), so a per-line signature can't discriminate two
    // invoices here; matching instead falls back to same contact + same
    // Total. Used bare, that over-matches badly: a recurring fixed-amount
    // invoice (e.g. a monthly retainer) shares contact+total with many
    // OTHER legitimate instances of itself. Same contact + same Total + the
    // SAME calendar day is an exact match (a genuine same-day double-entry).
    // Unlike Bank Transactions, an adjacent-day (not same-day) match on the
    // SAME contact is deliberately NOT tagged at all here — confirmed
    // against real data (and the user's own manual Xero-UI cross-check) that
    // an invoice landing a day after a same-contact exact pair, sharing only
    // the Total, is a coincidence (a genuinely separate invoice), not a
    // duplicate — with no LineItems to corroborate it, date-window fuzzing
    // on top of an already-uncertain signal produces false positives.
    type SalesRec = { id: string; contactId: string; total: unknown; date: unknown };
    const recs: SalesRec[] = salesInv.map((inv) => ({
      id: String(inv.InvoiceID ?? ''),
      contactId: String((inv.Contact as Record<string, unknown> | undefined)?.ContactID ?? ''),
      total: inv.Total,
      date: inv.Date,
    }));
    const dayKeyOf = (date: unknown): string | null => {
      const ms = toEpochMs(date);
      return ms == null ? null : String(Math.floor(ms / 86_400_000));
    };

    // Pass 1 — same RAW contact, same calendar day => exact. Nothing else.
    const byContactTotal = new Map<string, SalesRec[]>();
    for (const r of recs) {
      const key = `${r.contactId}|${r.total ?? ''}`;
      (byContactTotal.get(key) ?? byContactTotal.set(key, []).get(key)!).push(r);
    }
    for (const [, group] of byContactTotal) {
      if (group.length < 2) continue;
      const byDay = new Map<string, SalesRec[]>();
      for (const r of group) {
        const dayKey = dayKeyOf(r.date);
        if (dayKey == null) continue;
        (byDay.get(dayKey) ?? byDay.set(dayKey, []).get(dayKey)!).push(r);
      }
      for (const [, ids] of byDay) if (ids.length > 1) ids.forEach((r) => salesInvTier.set(r.id, 'exact'));
    }

    // Pass 2 — cross the contact boundary via canonicalContact, but ONLY for
    // an untagged invoice sharing the EXACT SAME calendar day (not "within N
    // days") as an exact-tagged record under a DIFFERENT raw Contact, and
    // NEVER tagged above 'fuzzy': a match that only exists because the two
    // Contact records are themselves flagged as duplicates is one hop
    // weaker than a same-record match (confirmed against real data — an
    // invoice entered under a supplier's "Pty Ltd" duplicate contact record,
    // same total/date as the canonical exact pair).
    const byCanonTotal = new Map<string, SalesRec[]>();
    for (const r of recs) {
      const key = `${canonicalContact(r.contactId)}|${r.total ?? ''}`;
      (byCanonTotal.get(key) ?? byCanonTotal.set(key, []).get(key)!).push(r);
    }
    for (const [, group] of byCanonTotal) {
      const exactRecs = group.filter((r) => salesInvTier.get(r.id) === 'exact');
      if (exactRecs.length === 0) continue;
      for (const r of group) {
        if (salesInvTier.has(r.id)) continue;
        const rDay = dayKeyOf(r.date);
        if (rDay != null && exactRecs.some((e) => e.contactId !== r.contactId && dayKeyOf(e.date) === rDay)) {
          salesInvTier.set(r.id, 'fuzzy');
        }
      }
    }
  }
  const salesInvDup = new Set([...salesInvTier.entries()].filter(([, t]) => tierAllowed(t)).map(([id]) => id));
  for (const id of salesInvDup) {
    const inv = invoiceById.get(id);
    const contact = inv?.Contact as Record<string, unknown> | undefined;
    detailRows.push({
      category: 'Sales Invoices',
      label: `${inv?.InvoiceNumber || id} — ${contact?.Name ?? 'Unknown'}`,
      detail: `$${Number(inv?.Total ?? 0).toFixed(2)}`,
      severity: 'Medium',
    });
  }

  // ── Bank transactions ────────────────────────────────────────────
  // Matches on the WHOLE GROUP's date span (max - min <= 1 day), not
  // same-day-only pairwise matching. A recurring fixed-amount transaction
  // (a weekly/fortnightly fee, a regular supplier payment) shares
  // account+contact+total with many OTHER instances of itself, and its
  // ADJACENT gaps can legitimately be as short as 1-2 days even though the
  // whole series spans months (confirmed against real data: a recurring
  // fee's own adjacent-day gaps were mostly 1-2 days across a 16-transaction,
  // 25-day-spanning series) — so pairwise/adjacent-only day-window matching
  // still chains a long recurring series together. A genuine duplicate
  // cluster (the same line double- or triple-keyed) is instead tightly
  // bunched as a WHOLE: every member falls within about a day of every
  // other member, not just of its nearest neighbour. Confirmed against real
  // data: a genuine 3-way duplicate (2 same-day + 1 exactly one day later)
  // has a whole-group span of 1 day; every recurring series in this dataset
  // spans 25-70+ days even though individual gaps are short.
  // Also excludes transactions with no Contact set at all — Xero commonly
  // leaves bank lines uncoded, and treating "blank" as a match value would
  // wrongly group unrelated uncoded transactions that just share an amount.
  const bankTxTier = new Map<string, Tier>();
  const bankTxById = new Map<string, Record<string, unknown>>();
  {
    type TxRec = { id: string; contactId: string; accountId: string; total: unknown; type: string; date: unknown };
    const recs: TxRec[] = [];
    for (const tx of bankTx) {
      const id = String(tx.BankTransactionID ?? '');
      bankTxById.set(id, tx);
      const contactId = String((tx.Contact as Record<string, unknown> | undefined)?.ContactID ?? '');
      if (!contactId) continue;
      const accountId = String((tx.BankAccount as Record<string, unknown> | undefined)?.AccountID ?? '');
      recs.push({ id, contactId, accountId, total: tx.Total, type: String(tx.Type ?? ''), date: tx.Date });
    }

    // Within a tightly-bunched (whole-group span <=1 day) candidate group,
    // members sharing the SAME calendar day are a genuine exact duplicate; a
    // member landing up to a day off from an exact-tagged pair is the
    // softer, still-likely case. Every member of a qualifying group is
    // within 1 day of every other member by construction, so anyone not
    // absorbed into a same-day exact pair still counts as fuzzy.
    const tierSpanGroup = (group: TxRec[]) => {
      if (group.length < 2) return;
      const times = group.map((r) => toEpochMs(r.date)).filter((t): t is number => t != null);
      if (times.length < 2) return;
      const spanDays = (Math.max(...times) - Math.min(...times)) / 86_400_000;
      if (spanDays > 1) return;
      const byDay = new Map<string, TxRec[]>();
      for (const r of group) {
        const ms = toEpochMs(r.date);
        if (ms == null) continue;
        const dayKey = String(Math.floor(ms / 86_400_000));
        (byDay.get(dayKey) ?? byDay.set(dayKey, []).get(dayKey)!).push(r);
      }
      for (const [, ids] of byDay) if (ids.length > 1) ids.forEach((r) => bankTxTier.set(r.id, 'exact'));
      for (const r of group) if (!bankTxTier.has(r.id)) bankTxTier.set(r.id, 'fuzzy');
    };

    // Pass 1 — same RAW contact.
    // Include Type — a RECEIVE and a SPEND that happen to share the same
    // amount are opposite-direction transactions, not duplicates of each
    // other (confirmed against real data: a $39.50 RECEIVE and a $39.50
    // SPEND were otherwise being matched purely on coincidental amount).
    const byKey = new Map<string, TxRec[]>();
    for (const r of recs) {
      const key = `${r.accountId}|${r.contactId}|${r.total ?? ''}|${r.type}`;
      (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(r);
    }
    for (const [, group] of byKey) tierSpanGroup(group);

    // Pass 2 — cross the contact boundary via canonicalContact, but ONLY for
    // transactions not already tagged, and NEVER above 'fuzzy' (same
    // reasoning as the Bills/Sales Invoices pass 2 above).
    const byCanonKey = new Map<string, TxRec[]>();
    for (const r of recs) {
      const key = `${r.accountId}|${canonicalContact(r.contactId)}|${r.total ?? ''}|${r.type}`;
      (byCanonKey.get(key) ?? byCanonKey.set(key, []).get(key)!).push(r);
    }
    for (const [, group] of byCanonKey) {
      const exactRecs = group.filter((r) => bankTxTier.get(r.id) === 'exact');
      if (exactRecs.length === 0) continue;
      for (const r of group) {
        if (bankTxTier.has(r.id)) continue;
        if (exactRecs.some((e) => daysBetween(r.date, e.date) <= 1)) bankTxTier.set(r.id, 'fuzzy');
      }
    }
  }
  const bankTxDup = new Set([...bankTxTier.entries()].filter(([, t]) => tierAllowed(t)).map(([id]) => id));
  for (const id of bankTxDup) {
    const tx = bankTxById.get(id);
    const account = tx?.BankAccount as Record<string, unknown> | undefined;
    detailRows.push({
      category: 'Spend / Receive Money',
      label: `${account?.Name ?? 'Bank'} — $${Number(tx?.Total ?? 0).toFixed(2)}`,
      detail: String(tx?.Type ?? ''),
      severity: 'Medium',
    });
  }

  // ── Payments ─────────────────────────────────────────────────────
  const paymentTier = new Map<string, Tier>();
  const paymentById = new Map<string, Record<string, unknown>>();
  {
    const invoiceTotalById = new Map<string, number>();
    for (const inv of rawInvoices) {
      if (!isActiveInvoice(inv)) continue;
      invoiceTotalById.set(String(inv.InvoiceID ?? ''), Number(inv.Total) || 0);
    }
    const byInvoice = new Map<string, { id: string; amount: number }[]>();
    for (const p of payments) {
      const id = String(p.PaymentID ?? '');
      paymentById.set(id, p);
      const invoiceId = String((p.Invoice as Record<string, unknown> | undefined)?.InvoiceID ?? '');
      if (!invoiceId) continue; // no shared invoice to group unrelated payments by
      const amount = Number(p.Amount) || 0;
      (byInvoice.get(invoiceId) ?? byInvoice.set(invoiceId, []).get(invoiceId)!).push({ id, amount });
    }
    // Flag only genuine overpayment (sum of payments > invoice Total) — NOT
    // "more than one payment against this invoice" alone, which also
    // matches entirely legitimate split/installment payments (e.g. two
    // differing-amount instalments that together equal the invoice Total).
    // Confirmed against real data: every actual duplicate case here is two
    // IDENTICAL-amount payments that together exceed the Total; the two
    // false positives this replaces were differing-amount instalments that
    // summed to exactly the Total.
    for (const [invoiceId, group] of byInvoice) {
      const total = invoiceTotalById.get(invoiceId) ?? 0;
      const sum = group.reduce((s, p) => s + p.amount, 0);
      if (total > 0 && sum > total) {
        group.forEach((p) => paymentTier.set(p.id, 'exact'));
      }
    }
  }
  const paymentDup = new Set([...paymentTier.entries()].filter(([, t]) => tierAllowed(t)).map(([id]) => id));
  for (const id of paymentDup) {
    const p = paymentById.get(id);
    detailRows.push({
      category: 'Payments',
      label: `${p?.Reference || 'Payment'} — $${Number(p?.Amount ?? 0).toFixed(2)}`,
      detail: String(p?.PaymentType ?? ''),
      severity: 'High',
    });
  }

  const valueAtRisk = [...bills, ...salesInv]
    .filter((inv) => billDup.has(String(inv.InvoiceID ?? '')) || salesInvDup.has(String(inv.InvoiceID ?? '')))
    .filter((inv) => inv.Status === 'AUTHORISED')
    .reduce((sum, inv) => sum + (Number(inv.AmountDue) || 0), 0);

  // Exact vs likely split — a record's own tier is fixed, but only counted
  // here if matchMode currently allows it (mirrors how contactDup/billDup/etc.
  // are themselves built), so e.g. selecting "Exact only" correctly zeroes
  // out every category's likelyCount rather than showing a stale split.
  const tierCounts = (tier: Map<string, Tier>) => {
    let exact = 0, likely = 0;
    for (const t of tier.values()) {
      if (t === 'exact' && tierAllowed('exact')) exact++;
      if (t === 'fuzzy' && tierAllowed('fuzzy')) likely++;
    }
    return { exact, likely };
  };
  const contactTierCounts = tierCounts(contactTier);
  const billTierCounts = tierCounts(billTier);
  const salesInvTierCounts = tierCounts(salesInvTier);
  const bankTxTierCounts = tierCounts(bankTxTier);
  const paymentTierCounts = tierCounts(paymentTier);
  const exactCount =
    contactTierCounts.exact + billTierCounts.exact + salesInvTierCounts.exact + bankTxTierCounts.exact + paymentTierCounts.exact;
  const likelyCount =
    contactTierCounts.likely + billTierCounts.likely + salesInvTierCounts.likely + bankTxTierCounts.likely + paymentTierCounts.likely;

  const totalDuplicates = contactDup.size + billDup.size + salesInvDup.size + bankTxDup.size + paymentDup.size;
  const recordsScanned = rawContacts.length + rawInvoices.length + rawBankTx.length + rawPayments.length;
  // Only stamped fresh when this recompute was triggered by an actual Xero
  // fetch landing (mount, chained cascade, or a Rescan click re-firing the
  // chain) — NOT by a filter dropdown change, which just re-filters data
  // already in hand without querying Xero again. Filter-only callers pass
  // the current `/ui/dup/lastScannedAt` through as `existingScannedAt` so
  // "Last scanned" doesn't misleadingly jump to "just now" on a plain
  // client-side re-filter.
  const lastScannedAt =
    typeof args.existingScannedAt === 'string' && args.existingScannedAt
      ? args.existingScannedAt
      : new Date().toISOString();

  if (statusMode === 'reviewed') {
    return {
      contacts: { count: 0, exactCount: 0, likelyCount: 0 },
      supplierBills: { count: 0, exactCount: 0, likelyCount: 0 },
      salesInvoices: { count: 0, exactCount: 0, likelyCount: 0 },
      bankTx: { count: 0, exactCount: 0, likelyCount: 0 },
      payments: { count: 0, exactCount: 0, likelyCount: 0 },
      totalDuplicates: 0,
      exactCount: 0,
      likelyCount: 0,
      valueAtRisk: 0,
      recordsScanned,
      detailRows: [],
      lastScannedAt,
    };
  }

  return {
    contacts: { count: contactDup.size, exactCount: contactTierCounts.exact, likelyCount: contactTierCounts.likely },
    supplierBills: { count: billDup.size, exactCount: billTierCounts.exact, likelyCount: billTierCounts.likely },
    salesInvoices: { count: salesInvDup.size, exactCount: salesInvTierCounts.exact, likelyCount: salesInvTierCounts.likely },
    bankTx: { count: bankTxDup.size, exactCount: bankTxTierCounts.exact, likelyCount: bankTxTierCounts.likely },
    payments: { count: paymentDup.size, exactCount: paymentTierCounts.exact, likelyCount: paymentTierCounts.likely },
    totalDuplicates,
    exactCount,
    likelyCount,
    valueAtRisk,
    recordsScanned,
    detailRows,
    lastScannedAt,
  };
};

// ── analyze_excluded_documents ─────────────────────────────────────────
// Flags Xero invoices/bills that sit outside standard P&L reporting:
// Voided, Deleted, or a Draft older than `staleDraftDays` (default 30).
// Unlike Sales Invoice/Bill duplicate matching elsewhere in this file, all
// three signals here are real Status/Date fields on Xero's list-level
// Invoice payload — no per-line LineItems limitation applies to this check.
//
// detailRows is sorted most-recent-Date-first; detailRowCount lets the
// spec conditionally show/hide preview rows without a $computed inside a
// `visible` condition (not supported — visible only reads a literal
// $state value with eq/gt/etc modifiers).
//
// Args: { invoices?: Invoice[], staleDraftDays?: number }
const analyze_excluded_documents: ComputedFunction = (args) => {
  const staleDraftDays = Number(args.staleDraftDays) > 0 ? Number(args.staleDraftDays) : 30;
  const invoices = Array.isArray(args.invoices) ? (args.invoices as Record<string, unknown>[]) : [];

  const now = Date.now();
  const ageDays = (raw: unknown): number => {
    const ms = toEpochMs(raw);
    return ms == null ? 0 : (now - ms) / 86_400_000;
  };

  const voided = invoices.filter((inv) => inv.Status === 'VOIDED');
  const deleted = invoices.filter((inv) => inv.Status === 'DELETED');
  const staleDrafts = invoices.filter((inv) => inv.Status === 'DRAFT' && ageDays(inv.Date) > staleDraftDays);

  const label = (inv: Record<string, unknown>): string => {
    const contact = inv.Contact as Record<string, unknown> | undefined;
    const contactName = String(contact?.Name ?? 'Unknown');
    const num = String(inv.InvoiceNumber ?? '').trim();
    if (num) return `${num} · ${contactName}`;
    return `${inv.Type === 'ACCPAY' ? 'Bill' : 'Invoice'} · ${contactName}`;
  };

  type TaggedRow = { label: string; badgeText: string; badgeTone: string; date: unknown };
  const tagged: TaggedRow[] = [
    ...voided.map((inv) => ({ label: label(inv), badgeText: 'Voided', badgeTone: 'destructive', date: inv.Date })),
    ...deleted.map((inv) => ({ label: label(inv), badgeText: 'Deleted', badgeTone: 'muted', date: inv.Date })),
    ...staleDrafts.map((inv) => ({
      label: label(inv),
      badgeText: `Draft ${Math.round(ageDays(inv.Date))}d`,
      badgeTone: 'warning',
      date: inv.Date,
    })),
  ];
  tagged.sort((a, b) => (toEpochMs(b.date) ?? 0) - (toEpochMs(a.date) ?? 0));

  const totalValue = [...voided, ...deleted, ...staleDrafts].reduce(
    (sum, inv) => sum + (Number(inv.Total) || 0),
    0,
  );

  return {
    voidedCount: voided.length,
    deletedCount: deleted.length,
    staleCount: staleDrafts.length,
    totalCount: voided.length + deleted.length + staleDrafts.length,
    totalValue,
    detailRowCount: tagged.length,
    detailRows: tagged.map(({ label: l, badgeText, badgeTone }) => ({ label: l, badgeText, badgeTone })),
  };
};

// ── ready_to_pay_held ───────────────────────────────────────────────
// Adds `pills` (one display label per failed check) to each held bill from
// list_xero_ready_to_pay, so the tile can render one Badge per reason via
// positional `$item: "pills/0"` … `"pills/2"` (repeat has no nested lists).
// Returns one object for a single setState: { bills }.
// Args: { value: ReadyToPayBill[] }
const HELD_REASON_PILL: Record<string, string> = {
  not_approved: '✕ not approved',
  bank: '✕ bank',
  rate: '✕ rate',
};
const ready_to_pay_held: ComputedFunction = (args) => {
  const bills = Array.isArray(args.value) ? (args.value as Record<string, unknown>[]) : [];
  return {
    bills: bills.map((b) => ({
      ...b,
      pills: (Array.isArray(b.reasons) ? (b.reasons as unknown[]) : [])
        .map((r) => HELD_REASON_PILL[String(r)] ?? `✕ ${String(r).replace(/_/g, ' ')}`),
    })),
  };
};

// ── rate_variance_rows ──────────────────────────────────────────────
// Lays out list_xero_rate_variance lines as diverging bars around 0.
// There's no diverging-bar primitive, so each half of a row's bar track is a
// grid Row whose `template` (grid-template-columns) sizes three solid fills:
//   left  half: [spacer | tolerance band | under bar]   (bar touches centre)
//   right half: [over bar | tolerance band | spacer]
// Units are "fr" out of 100 per half, where 100 = the axis limit (`scale`).
// Returns one object for a single setState: { rows, axisMin, axisMax }.
// Args: { value: RateVarianceLine[], tolerance?: number (default 5), limit?: number (default 8) }
const rate_variance_rows: ComputedFunction = (args) => {
  const lines = Array.isArray(args.value) ? (args.value as Record<string, unknown>[]) : [];
  const tolerance = Math.max(0, Number(args.tolerance) || 5);
  const limit = Math.max(1, Math.floor(Number(args.limit) || 8));
  const shown = lines.slice(0, limit);
  // Axis: at least ±20%, else the largest variance rounded up to the next 10%
  const maxAbs = Math.max(0, ...shown.map((l) => Math.abs(Number(l.variancePct) || 0)));
  const scale = Math.max(20, Math.ceil(maxAbs / 10) * 10);
  const pct = (n: number) => Math.min(100, Math.max(0, (n / scale) * 100));
  const fr = (...cols: number[]) => cols.map((c) => `${Math.round(c * 100) / 100}fr`).join(' ');
  const tol = pct(tolerance);
  const rows = shown.map((l) => {
    const v = Number(l.variancePct) || 0;
    const bar = pct(Math.abs(v));
    const band = Math.max(0, tol - bar);
    const over = v > 0;
    const under = v < 0;
    return {
      ...l,
      // Left (under) half: spacer, band, bar — the bar sits against the centre line
      leftTemplate: under ? fr(100 - bar - band, band, bar) : fr(100 - tol, tol, 0),
      // Right (over) half: bar, band, spacer
      rightTemplate: over ? fr(bar, band, 100 - bar - band) : fr(0, tol, 100 - tol),
    };
  });
  return { rows, axisMin: `−${scale}%`, axisMax: `+${scale}%` };
};

// ── paginate ─────────────────────────────────────────────────────────
// Client-side paging over a list already in state. `repeat` only accepts a
// static statePath, so widgets `setState` the returned object into a UI path
// (on data load via `watch`, and from Prev/Next clicks) and repeat over
// `<path>/items`. Returns one object so a single setState writes everything —
// json-render's watch loop cancels after the first state write, so chained
// setStates would silently drop all but the first.
// Args: { value: array, page?: number, delta?: number, size?: number (default 30) }
// Returns: { items, page, label, hasPrev, hasNext, hasPages }
const paginate: ComputedFunction = (args) => {
  const all = Array.isArray(args.value) ? args.value : [];
  const size = Math.max(1, Math.floor(Number(args.size) || 30));
  const pageCount = Math.max(1, Math.ceil(all.length / size));
  const requested = Math.floor(Number(args.page) || 0) + Math.floor(Number(args.delta) || 0);
  const page = Math.min(Math.max(requested, 0), pageCount - 1);
  const from = page * size;
  const to = Math.min(all.length, from + size);
  return {
    items: all.slice(from, to),
    page,
    label: all.length ? `${from + 1}–${to} of ${all.length}` : '',
    hasPrev: page > 0,
    hasNext: page < pageCount - 1,
    hasPages: pageCount > 1,
  };
};

// ── analyze_bill_duplicates ──────────────────────────────────────────
// Flags Xero ACCPAY bills that look like accidental double-entries: same
// REAL vendor + same amount, dated within a few days of each other,
// scanned over a rolling window (default 30 days). Same-day matches
// (span 0) are tiered "Exact"; 1-6 days apart is "Near". A same-
// vendor/amount pair spanning 7+ days is treated as a normal recurring
// charge (weekly/monthly service fees, subscriptions) and NOT flagged —
// confirmed against this org's real data (e.g. MCO Cleaning Services'
// weekly $220 invoice would otherwise false-positive).
//
// "Same vendor" is resolved via the contacts list (email, falling back to
// phone, falling back to raw name), NOT by the bill's embedded Contact.Name
// alone — confirmed against real data that one vendor can have two
// separate Xero contact records under slightly different legal names
// (e.g. "DCT Sunset Office Supplies" vs "...Pty Ltd") sharing the same
// email/phone. Grouping by name alone silently dropped that second
// record's bill from the cluster. The group's display name is the most
// frequent raw name among its bills (a tie keeps the first seen).
// `organisation` is the raw get_organisation response — used only to pull
// the real ShortCode needed for Xero's documented deep-link format
// (https://go.xero.com/organisationlogin/default.aspx?shortcode=...&
// redirecturl=/AccountsPayable/Edit.aspx?InvoiceID=...) — a bare
// /AccountsPayable/... URL with no shortcode/org context 404s/errors,
// confirmed live.
// Args: { invoices?: Invoice[], contacts?: Contact[], organisation?: unknown, windowDays?: number, expandedGroupId?: string, clickedGroupId?: string }
const analyze_bill_duplicates: ComputedFunction = (args) => {
  const invoices = Array.isArray(args.invoices) ? (args.invoices as Record<string, unknown>[]) : [];
  const contacts = Array.isArray(args.contacts) ? (args.contacts as Record<string, unknown>[]) : [];
  const windowDays = Number(args.windowDays) > 0 ? Number(args.windowDays) : 30;

  const org = (args.organisation as Record<string, unknown> | undefined) ?? {};
  const orgs = Array.isArray(org.Organisations) ? (org.Organisations as Record<string, unknown>[]) : [];
  const shortCode = String(orgs[0]?.ShortCode ?? '');

  const parseDate = (raw: unknown): number => {
    const m = String(raw ?? '').match(/\/Date\((-?\d+)(?:[+-]\d{4})?\)\//);
    return m ? Number(m[1]) : NaN;
  };
  const fmtAmt = (n: unknown): string => {
    const v = Number(n);
    if (!Number.isFinite(v)) return '';
    return '$' + new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  };
  const fmtDate = (ms: number): string => {
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // ContactID -> resolved vendor identity (email > phone > name), built
  // from the full contacts list (which carries Email/Phones — the bill's
  // own embedded Contact object doesn't).
  const identityByContactId = new Map<string, string>();
  for (const c of contacts) {
    const contactId = String(c.ContactID ?? '');
    if (!contactId) continue;
    const email = String(c.EmailAddress ?? '').trim().toLowerCase();
    let identity = email ? `email:${email}` : '';
    if (!identity) {
      const phones = Array.isArray(c.Phones) ? (c.Phones as Record<string, unknown>[]) : [];
      const phone = phones
        .map((p) => `${String(p.PhoneAreaCode ?? '')}${String(p.PhoneNumber ?? '')}`)
        .find((p) => p.replace(/\D/g, '').length >= 3);
      identity = phone ? `phone:${phone}` : `name:${String(c.Name ?? '').trim().toLowerCase()}`;
    }
    identityByContactId.set(contactId, identity);
  }
  const resolveIdentity = (contact: Record<string, unknown> | undefined): string => {
    const contactId = String(contact?.ContactID ?? '');
    return identityByContactId.get(contactId) ?? `name:${String(contact?.Name ?? 'Unknown').trim().toLowerCase()}`;
  };

  const cutoff = Date.now() - windowDays * 86_400_000;
  const bills = invoices.filter((i) => {
    if (i.Type !== 'ACCPAY' || i.Status === 'VOIDED' || i.Status === 'DELETED') return false;
    const t = parseDate(i.Date);
    return Number.isFinite(t) && t >= cutoff;
  });

  const groups = new Map<string, Record<string, unknown>[]>();
  for (const b of bills) {
    const contact = b.Contact as Record<string, unknown> | undefined;
    const key = `${resolveIdentity(contact)}|${Number(b.Total) || 0}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(b);
  }

  const displayName = (arr: Record<string, unknown>[]): string => {
    const counts = new Map<string, number>();
    for (const b of arr) {
      const name = String((b.Contact as Record<string, unknown> | undefined)?.Name ?? 'Unknown');
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Unknown';
  };

  type Group = { contact: string; tier: 'exact' | 'near'; spanDays: number; bills: Record<string, unknown>[] };
  const flagged: Group[] = [];
  for (const [, arr] of groups) {
    if (arr.length < 2) continue;
    const sorted = [...arr].sort((a, b) => parseDate(a.Date) - parseDate(b.Date));
    const spanDays = Math.round((parseDate(sorted[sorted.length - 1].Date) - parseDate(sorted[0].Date)) / 86_400_000);
    if (spanDays > 6) continue; // normal recurring charge, not a duplicate
    flagged.push({ contact: displayName(sorted), tier: spanDays === 0 ? 'exact' : 'near', spanDays, bills: sorted });
  }
  flagged.sort((a, b) => (a.tier === b.tier ? 0 : a.tier === 'exact' ? -1 : 1));

  const exactCount = flagged.filter((g) => g.tier === 'exact').reduce((s, g) => s + g.bills.length, 0);
  const nearCount = flagged.filter((g) => g.tier === 'near').reduce((s, g) => s + g.bills.length, 0);

  // One compact row per duplicate GROUP (not per bill) — contact + amount,
  // then a tiered detail line. For an exact (same-day) group, the detail
  // names the distinct invoice-number variants involved (e.g. "BSE-7001 vs
  // BSE7001") — this IS the explanation: those numbers colliding on the
  // same contact/amount/day is why it's flagged. When a group has more
  // bills than distinct number variants (e.g. "BSE-7001" entered twice
  // plus "BSE7001"), the bill count is appended for clarity. A near
  // (1-6 days apart) group instead states the count + day span, since
  // there's no number collision to point at.
  // `clickedGroupId` is only present when a row's own click triggered this
  // recompute — toggles that row's expanded state against whatever was
  // previously expanded (read back from state as `expandedGroupId`, same
  // echo-and-compare pattern as analyze_myob_duplicates' `filter`). A
  // background data refresh (list_invoices/list_contacts/get_organisation
  // re-arriving) omits `clickedGroupId` entirely, so it just preserves
  // whatever was already expanded instead of collapsing it.
  const prevExpandedGroupId = String(args.expandedGroupId ?? '');
  const clickedGroupId = args.clickedGroupId !== undefined ? String(args.clickedGroupId) : undefined;
  const expandedGroupId =
    clickedGroupId !== undefined ? (clickedGroupId === prevExpandedGroupId ? '' : clickedGroupId) : prevExpandedGroupId;

  const detailRows = flagged.map((g, i) => {
    const amount = fmtAmt(g.bills[0]?.Total);
    const groupId = `${g.contact}|${amount}`;
    const uniqueNumbers = [...new Set(g.bills.map((b) => String(b.InvoiceNumber ?? '—')))];
    let detail: string;
    if (g.tier === 'exact') {
      detail = uniqueNumbers.length >= 2 ? uniqueNumbers.slice(0, 2).join(' vs ') : uniqueNumbers[0] ?? '';
      if (g.bills.length > uniqueNumbers.length || g.bills.length > 2) detail += ` (${g.bills.length} bills)`;
    } else {
      detail = `${g.bills.length} bills, ${g.spanDays} day${g.spanDays !== 1 ? 's' : ''} apart`;
    }
    // One line per actual bill in this group — shown only when the row is
    // expanded (clicked). preserveLines renders this as a real multi-line
    // block rather than relying on nested `repeat` (not confirmed supported
    // inside an already-repeated template in this renderer).
    const billsSummary = g.bills
      .map((b) => `${String(b.InvoiceNumber ?? '—')} · ${fmtDate(parseDate(b.Date))} · ${fmtAmt(b.Total)}`)
      .join('\n');
    return {
      groupId,
      contact: g.contact,
      amount,
      tierLabel: g.tier === 'exact' ? 'Exact match' : 'Near match',
      tierTone: g.tier === 'exact' ? 'destructive' : 'warning',
      detail,
      isLast: i === flagged.length - 1,
      expanded: groupId === expandedGroupId,
      billsSummary,
    };
  });

  const firstFlaggedInvoiceId = String(flagged[0]?.bills[0]?.InvoiceID ?? '');
  const reviewUrl = shortCode
    ? `https://go.xero.com/organisationlogin/default.aspx?shortcode=${encodeURIComponent(shortCode)}&redirecturl=${encodeURIComponent(
        firstFlaggedInvoiceId ? `/AccountsPayable/Edit.aspx?InvoiceID=${firstFlaggedInvoiceId}` : '/AccountsPayable/Bills',
      )}`
    : 'https://go.xero.com/';

  return {
    groupCount: flagged.length,
    billCount: exactCount + nearCount,
    exactCount,
    nearCount,
    clearCount: bills.length - exactCount - nearCount,
    totalScanned: bills.length,
    reviewUrl,
    expandedGroupId,
    detailRows,
    scannedAt: new Date().toISOString(),
  };
};

// ── time_ago ──────────────────────────────────────────────────────────
// Formats an ISO timestamp as a short relative-time string: "just now",
// "N min ago", "N hrs ago", "N days ago".
// Args: { value: string }
const time_ago: ComputedFunction = (args) => {
  const t = new Date(String(args.value ?? '')).getTime();
  if (!Number.isFinite(t)) return '';
  const mins = Math.floor((Date.now() - t) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours !== 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days !== 1 ? 's' : ''} ago`;
};


// ── Bill Entry (record + validate a draft bill) ──────────────────────
// Helpers for the "Bill-Entry" tile: a form that builds a raw Xero
// invoice body (Type ACCPAY, Status DRAFT) from user input and submits
// it via create_invoice. No `checks` prop validation exists on this
// system's current TextInput/NumberInput/Select/DateInput components
// (confirmed against widgets-system/system/components.tsx — the
// underlying @json-render/core library supports a `checks` config, but
// no component here declares the prop), so validation is done here:
// bill_entry_is_invalid gates the submit button's `disabled` (a real
// boolean return — NOT a bare `$or`/`$and`, which only evaluate inside
// a `visible` condition and pass through as a literal truthy object
// anywhere else, exactly the bug already hit and fixed on the
// ApprovalMax Pending Approvals tile's Table `loading` prop).
function formatAUD(value: number): string {
  try {
    return new Intl.NumberFormat('en-AU', {
      style: 'currency',
      currency: 'AUD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

/** Appends one blank editable row. `id` is a client-only row key (never sent to Xero). */
const bill_entry_add_line: ComputedFunction = (args) => {
  const lines = Array.isArray(args.lines) ? (args.lines as Record<string, unknown>[]) : [];
  const id = `line-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  return [...lines, { id, description: '', quantity: 1, unitAmount: 0, accountCode: '', taxType: '' }];
};

/** quantity * unitAmount for one row, formatted. Args: { quantity, unitAmount } */
const bill_entry_line_total: ComputedFunction = (args) => {
  const qty = Number(args.quantity) || 0;
  const unit = Number(args.unitAmount) || 0;
  return formatAUD(qty * unit);
};

/**
 * Maps each TaxType code to its EffectiveRate (confirmed live: a plain
 * percentage number, e.g. 10 for 10% GST — NOT a 0–1 fraction). Built once
 * when list_tax_rates resolves, so per-line tax math never needs to re-scan
 * the full rates list. Args: { taxRates }
 */
const bill_entry_tax_rate_lookup: ComputedFunction = (args) => {
  const rates = Array.isArray(args.taxRates) ? (args.taxRates as Record<string, unknown>[]) : [];
  const map: Record<string, number> = {};
  for (const r of rates) {
    const taxType = String(r.TaxType ?? '');
    if (!taxType) continue;
    map[taxType] = Number(r.EffectiveRate) || 0;
  }
  return map;
};

/**
 * Tax amount for one row — quantity * unitAmount * (rate / 100) — using the
 * row's own selected taxType looked up in taxRateMap (from
 * bill_entry_tax_rate_lookup). Blank (not "$0.00") until a tax rate is
 * actually selected, so an untouched row doesn't read as "no tax" before
 * the user has made a choice.
 * Args: { quantity, unitAmount, taxType, taxRateMap }
 */
const bill_entry_line_tax: ComputedFunction = (args) => {
  const taxType = String(args.taxType ?? '').trim();
  if (!taxType) return '';
  const qty = Number(args.quantity) || 0;
  const unit = Number(args.unitAmount) || 0;
  const map = (args.taxRateMap ?? {}) as Record<string, number>;
  const rate = Number(map[taxType]) || 0;
  return formatAUD(qty * unit * (rate / 100));
};

/** Sum of quantity * unitAmount across all rows, formatted. Args: { lines } */
const bill_entry_grand_total: ComputedFunction = (args) => {
  const lines = Array.isArray(args.lines) ? (args.lines as Record<string, unknown>[]) : [];
  const total = lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitAmount) || 0), 0);
  return formatAUD(total);
};

/**
 * True when the form is NOT ready to submit — supplier, date, and every
 * line item's description/quantity(>0)/unitAmount(>=0)/account/tax must
 * be filled. Args: { contactId, date, lines }
 */
const bill_entry_is_invalid: ComputedFunction = (args) => {
  const contactId = String(args.contactId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const lines = Array.isArray(args.lines) ? (args.lines as Record<string, unknown>[]) : [];
  if (!contactId || !date || lines.length === 0) return true;
  for (const l of lines) {
    const desc = String(l.description ?? '').trim();
    const qty = Number(l.quantity);
    const unit = Number(l.unitAmount);
    const accountCode = String(l.accountCode ?? '').trim();
    const taxType = String(l.taxType ?? '').trim();
    if (!desc || !accountCode || !taxType) return true;
    if (!Number.isFinite(qty) || qty <= 0) return true;
    if (!Number.isFinite(unit) || unit < 0) return true;
  }
  return false;
};

/** Human-readable reason the form can't submit yet, mirroring bill_entry_is_invalid's checks in order. */
const bill_entry_validation_message: ComputedFunction = (args) => {
  const contactId = String(args.contactId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const lines = Array.isArray(args.lines) ? (args.lines as Record<string, unknown>[]) : [];
  if (!contactId) return 'Select a supplier';
  if (!date) return 'Set the bill date';
  if (lines.length === 0) return 'Add at least one line item';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const n = i + 1;
    const desc = String(l.description ?? '').trim();
    const qty = Number(l.quantity);
    const unit = Number(l.unitAmount);
    const accountCode = String(l.accountCode ?? '').trim();
    const taxType = String(l.taxType ?? '').trim();
    if (!desc) return `Line ${n}: enter a description`;
    if (!Number.isFinite(qty) || qty <= 0) return `Line ${n}: quantity must be greater than 0`;
    if (!Number.isFinite(unit) || unit < 0) return `Line ${n}: unit price can't be negative`;
    if (!accountCode) return `Line ${n}: choose an account`;
    if (!taxType) return `Line ${n}: choose a tax rate`;
  }
  return '';
};

/**
 * Builds the raw Xero invoice body create_invoice expects. Status is set
 * explicitly to DRAFT (rather than relying on the tool's own default) so
 * this tile's intent — record a draft, not submit a live bill — is
 * unambiguous in the request itself.
 * Args: { contactId, date, dueDate, reference, lines }
 */
const bill_entry_build_payload: ComputedFunction = (args) => {
  const lines = Array.isArray(args.lines) ? (args.lines as Record<string, unknown>[]) : [];
  const date = String(args.date ?? '').trim();
  const dueDate = String(args.dueDate ?? '').trim();
  const reference = String(args.reference ?? '').trim();
  return {
    Type: 'ACCPAY',
    Status: 'DRAFT',
    Contact: { ContactID: String(args.contactId ?? '') },
    ...(date ? { Date: date } : {}),
    ...(dueDate ? { DueDate: dueDate } : {}),
    ...(reference ? { Reference: reference } : {}),
    LineItems: lines.map((l) => ({
      Description: String(l.description ?? ''),
      Quantity: Number(l.quantity) || 0,
      UnitAmount: Number(l.unitAmount) || 0,
      AccountCode: String(l.accountCode ?? ''),
      TaxType: String(l.taxType ?? ''),
    })),
  };
};

/**
 * Validation + payload-building for the Fee & Reimbursement Drafts tile.
 * Unlike bill_entry_*, this tile is always exactly ONE fixed-purpose line
 * (the owner's platform fee reimbursement) -- reusing the shared multi-line
 * bill_entry_is_invalid/_validation_message functions meant wrapping it in
 * a one-item "lines" array, which skips their `lines.length === 0`
 * short-circuit and so surfaced a blank/untouched amount as "unit price
 * can't be negative" instead of "nothing entered yet" (found via a live
 * UI review). Dedicated, flat-arg functions avoid that mismatch entirely.
 * Args: { contactId, date, amount, accountCode, taxType }
 */
const fee_reimbursement_is_invalid: ComputedFunction = (args) => {
  const contactId = String(args.contactId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const accountCode = String(args.accountCode ?? '').trim();
  const taxType = String(args.taxType ?? '').trim();
  const amount = Number(args.amount);
  if (!contactId || !date || !accountCode || !taxType) return true;
  return !Number.isFinite(amount) || amount <= 0;
};

/** Human-readable reason the form can't submit yet, mirroring fee_reimbursement_is_invalid's checks in order. */
const fee_reimbursement_validation_message: ComputedFunction = (args) => {
  const contactId = String(args.contactId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const accountCode = String(args.accountCode ?? '').trim();
  const taxType = String(args.taxType ?? '').trim();
  const amount = Number(args.amount);
  if (!contactId) return 'Select the owner';
  if (!date) return 'Set the bill date';
  if (!accountCode) return 'Choose an expense account';
  if (!taxType) return 'Choose a tax rate';
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter a fee greater than 0';
  return '';
};

/**
 * Builds the raw Xero invoice body create_invoice expects: one fixed line
 * ("Platform fee reimbursement") against the owner. Status is explicit
 * DRAFT so the tile's intent -- record a draft, not submit a live bill --
 * is unambiguous in the request itself, same reasoning as
 * bill_entry_build_payload.
 * Args: { contactId, date, reference, amount, accountCode, taxType }
 */
const fee_reimbursement_build_payload: ComputedFunction = (args) => {
  const date = String(args.date ?? '').trim();
  const reference = String(args.reference ?? '').trim();
  return {
    Type: 'ACCPAY',
    Status: 'DRAFT',
    Contact: { ContactID: String(args.contactId ?? '') },
    ...(date ? { Date: date } : {}),
    ...(reference ? { Reference: reference } : {}),
    LineItems: [
      {
        Description: 'Platform fee reimbursement',
        Quantity: 1,
        UnitAmount: Number(args.amount) || 0,
        AccountCode: String(args.accountCode ?? ''),
        TaxType: String(args.taxType ?? ''),
      },
    ],
  };
};

/**
 * Looks up the selected expense account's own TaxType (e.g. "INPUT" / GST
 * on Expenses) so the tax rate pre-fills to what that account actually
 * uses in Xero, instead of defaulting to nothing (found via the same live
 * UI review). Falls back to whatever's already selected if the account
 * isn't found, rather than clearing a manual choice.
 * Args: { accounts, accountCode, current }
 */
const fee_reimbursement_account_tax_type: ComputedFunction = (args) => {
  const accounts = Array.isArray(args.accounts) ? (args.accounts as Record<string, unknown>[]) : [];
  const accountCode = String(args.accountCode ?? '').trim();
  if (!accountCode) return args.current ?? '';
  const account = accounts.find((a) => String(a.Code ?? '') === accountCode);
  return (account?.TaxType as string | undefined) ?? (args.current ?? '');
};

/**
 * Filters a list_accounts response to the given Xero account Types and
 * maps it to Select options -- same {value, label} shape as the system's
 * to_options, but with a type filter up front, since the dashboard can't
 * call list_accounts twice with different `where` filters from one widget
 * (a tool's result is keyed by mcp+tool only, so a second call would
 * silently overwrite the first). One fetch, filtered twice client-side.
 *
 * `valueField` defaults to "Code" (chart-of-accounts selectors, e.g. an
 * expense account code other tools take as `accountCode`). Pass "AccountID"
 * for BANK accounts: Xero bank accounts routinely have no Code at all, and
 * the batch-payment API needs the account's AccountID, not its Code.
 * Args: { accounts, types: string[], valueField?: "Code" | "AccountID" }
 */
const account_options_by_type: ComputedFunction = (args) => {
  const accounts = Array.isArray(args.accounts) ? (args.accounts as Record<string, unknown>[]) : [];
  const types = new Set((Array.isArray(args.types) ? (args.types as unknown[]) : []).map((t) => String(t)));
  const valueField = args.valueField === 'AccountID' ? 'AccountID' : 'Code';
  return accounts
    .filter((a) => types.has(String(a.Type ?? '')))
    .map((a) => ({ value: String(a[valueField] ?? ''), label: String(a.Name ?? '') }))
    .filter((o) => o.value);
};

// Compares get_expense_reimbursement_batches' grandTotal (sum of the
// reimbursement-line amounts this tile grouped, coded to the nominated
// account) against get_account_movement's movement for that SAME account --
// a real binary-ish status (TILE-DISPLAY-STANDARDS.md §7's restraint model
// applies): "success" when they match within a cent, meaning nothing else
// posted to this account outside the bills we found; "destructive" for a
// real mismatch (something else hit the account, or a bill we don't know
// about); "muted" only when the account itself couldn't be matched on the
// balance sheet at all.
interface ExpenseReimbursementStatusArgs {
  grandTotal?: unknown;
  currentDebit?: unknown;
  currentCredit?: unknown;
  priorDebit?: unknown;
  priorCredit?: unknown;
  accountFound?: unknown;
  accountName?: unknown;
}

/**
 * get_account_movement's own `movement` field is Credit - Debit -- the right
 * convention for the liability account Provision Journal Drafts reconciles
 * against, but backwards for an EXPENSE account: expenses are debit-normal,
 * so a bill posting $X to Cleaning raises its balance via a DEBIT, which
 * Credit - Debit reports as -$X. Recomputed here from the tool's raw
 * debit/credit components (Debit - Credit) instead of trusting `movement`,
 * so a reimbursement bill shows the ledger moving the same direction the
 * grouped-from-bills total does.
 */
const expense_reimbursement_status: ComputedFunction = (args: ExpenseReimbursementStatusArgs) => {
  const grandTotal = Math.round((Number(args.grandTotal) || 0) * 100) / 100;
  const currentBalance = (Number(args.currentDebit) || 0) - (Number(args.currentCredit) || 0);
  const priorBalance = (Number(args.priorDebit) || 0) - (Number(args.priorCredit) || 0);
  const movement = Math.round((currentBalance - priorBalance) * 100) / 100;
  const accountFound = Boolean(args.accountFound);
  const accountName = typeof args.accountName === 'string' ? args.accountName : null;
  const difference = Math.round((movement - grandTotal) * 100) / 100;
  const isMatch = accountFound && Math.abs(difference) < 0.01;

  return {
    accountName,
    accountFound,
    grandTotal,
    movement,
    difference,
    matchLabel: !accountFound ? 'Account not found' : isMatch ? 'Reconciled' : 'Mismatch',
    matchTone: !accountFound ? 'muted' : isMatch ? 'success' : 'destructive',
  };
};

/**
 * True when the batch-payment form is NOT ready to submit -- the
 * reimbursement account, a bank account to pay from, and a date must all
 * be set, and there must be at least one employee with bills to pay.
 * Args: { reimbursementAccountCode, bankAccountId, date, employeeCount }
 */
const expense_reimbursement_is_invalid: ComputedFunction = (args) => {
  const reimbursementAccountCode = String(args.reimbursementAccountCode ?? '').trim();
  const bankAccountId = String(args.bankAccountId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const employeeCount = Number(args.employeeCount) || 0;
  return !reimbursementAccountCode || !bankAccountId || !date || employeeCount === 0;
};

/** Human-readable reason the batch-payment form can't submit yet, mirroring expense_reimbursement_is_invalid's checks in order. */
const expense_reimbursement_validation_message: ComputedFunction = (args) => {
  const reimbursementAccountCode = String(args.reimbursementAccountCode ?? '').trim();
  const bankAccountId = String(args.bankAccountId ?? '').trim();
  const date = String(args.date ?? '').trim();
  const employeeCount = Number(args.employeeCount) || 0;
  if (!reimbursementAccountCode) return 'Choose the reimbursement expense account';
  if (employeeCount === 0) return 'No outstanding reimbursement bills found on that account';
  if (!bankAccountId) return 'Choose the bank account to pay from';
  if (!date) return 'Set the batch payment date';
  return '';
};

interface ReimbursementBill {
  invoiceId?: string;
  amountDue?: number;
  hasOtherCharges?: boolean;
}
interface ReimbursementEmployee {
  contactName?: string;
  bills?: ReimbursementBill[];
  hasOtherCharges?: boolean;
}

/**
 * Builds the raw Xero BatchPayment body create_batch_payment expects --
 * one Payment per contributing bill, paying its real amountDue (the
 * invoice's actual outstanding balance), NOT the narrower reimbursement
 * line amount -- a batch payment pays off a whole invoice, not one line
 * item, so using the line amount on a bill with other charges mixed in
 * would short-pay it.
 * Args: { employees, bankAccountId, date }
 */
const expense_reimbursement_build_batch_payment: ComputedFunction = (args) => {
  const employees = Array.isArray(args.employees) ? (args.employees as ReimbursementEmployee[]) : [];
  const date = String(args.date ?? '').trim();
  const payments = employees.flatMap((e) =>
    (e.bills ?? [])
      .filter((b) => b.invoiceId)
      .map((b) => ({ Invoice: { InvoiceID: b.invoiceId }, Amount: Math.round((Number(b.amountDue) || 0) * 100) / 100 })),
  );
  return {
    Account: { AccountID: String(args.bankAccountId ?? '') },
    ...(date ? { Date: date } : {}),
    Payments: payments,
  };
};

/**
 * Names the employees whose reimbursement bill(s) mix in other charges
 * (amountDue > the reimbursement line amount) so the confirm step can warn
 * before batch-paying them -- empty string when nothing needs flagging.
 * Args: { employees }
 */
const expense_reimbursement_other_charges_note: ComputedFunction = (args) => {
  const employees = Array.isArray(args.employees) ? (args.employees as ReimbursementEmployee[]) : [];
  const names = employees.filter((e) => e.hasOtherCharges).map((e) => e.contactName || 'Unknown contact');
  if (names.length === 0) return '';
  return `${names.join(', ')} ${names.length === 1 ? 'has a bill' : 'have bills'} with other charges mixed in -- the full bill amount will be paid, not just the reimbursement portion.`;
};

/**
 * The amount a provision journal needs to post to bring the ledger up (or
 * down) to the payroll-computed leave+RDO target -- target minus whatever
 * is already sitting in the nominated GL account. Positive means the
 * provision needs to grow (debit expense / credit provision); negative
 * means it needs to shrink (the reverse). Zero means the ledger already
 * matches and there's nothing to post.
 * Args: { targetValue, currentBalance }
 */
const leave_provision_adjustment: ComputedFunction = (args) => {
  const target = Number(args.targetValue) || 0;
  const current = Number(args.currentBalance) || 0;
  return Math.round((target - current) * 100) / 100;
};

/**
 * True when the form is NOT ready to submit -- both accounts and the date
 * must be set, and there must actually be a non-zero adjustment to post.
 * Args: { provisionAccountCode, expenseAccountCode, date, adjustment }
 */
const leave_provision_is_invalid: ComputedFunction = (args) => {
  const provisionAccountCode = String(args.provisionAccountCode ?? '').trim();
  const expenseAccountCode = String(args.expenseAccountCode ?? '').trim();
  const date = String(args.date ?? '').trim();
  const adjustment = Number(args.adjustment);
  if (!provisionAccountCode || !expenseAccountCode || !date) return true;
  return !Number.isFinite(adjustment) || adjustment === 0;
};

/** Human-readable reason the form can't submit yet, mirroring leave_provision_is_invalid's checks in order. */
const leave_provision_validation_message: ComputedFunction = (args) => {
  const provisionAccountCode = String(args.provisionAccountCode ?? '').trim();
  const expenseAccountCode = String(args.expenseAccountCode ?? '').trim();
  const date = String(args.date ?? '').trim();
  const adjustment = Number(args.adjustment);
  if (!provisionAccountCode) return 'Choose the provision (liability) account';
  if (!expenseAccountCode) return 'Choose the expense account';
  if (!date) return 'Set the journal date';
  if (!Number.isFinite(adjustment) || adjustment === 0) return 'The ledger already matches the provision target — nothing to post';
  return '';
};

/**
 * Builds the raw Xero manual journal body create_manual_journal expects --
 * a two-line adjustment: the expense account takes the LineAmount as-is
 * (Xero's own debit-positive/credit-negative convention for ManualJournal
 * lines), the provision account takes the exact negative, so the two
 * always net to zero regardless of whether the adjustment increases or
 * decreases the provision.
 * Args: { provisionAccountCode, expenseAccountCode, date, adjustment }
 */
const leave_provision_build_journal: ComputedFunction = (args) => {
  const date = String(args.date ?? '').trim();
  const adjustment = Math.round((Number(args.adjustment) || 0) * 100) / 100;
  return {
    Narration: 'Leave & RDO provision adjustment',
    // Always a draft: the Xero API connector sends this body as it is.
    Status: 'DRAFT',
    ...(date ? { Date: date } : {}),
    JournalLines: [
      {
        LineAmount: adjustment,
        AccountCode: String(args.expenseAccountCode ?? ''),
        Description: 'Leave & RDO provision adjustment',
      },
      {
        LineAmount: -adjustment,
        AccountCode: String(args.provisionAccountCode ?? ''),
        Description: 'Leave & RDO provision adjustment',
      },
    ],
  };
};

/**
 * Outstanding balances for the currently selected supplier, read straight
 * off list_contacts' own response — Xero already returns a `Balances`
 * block per contact (AccountsPayable/AccountsReceivable, each with
 * Outstanding/Overdue), so no extra API call is needed.
 * `AccountsPayable.Outstanding` = what we owe them; `AccountsReceivable
 * .Outstanding` = what they owe us (normally 0 for a pure supplier, but
 * shown in case the same contact is also set up as a customer).
 * Args: { contacts, contactId }
 */
const bill_entry_supplier_balances: ComputedFunction = (args) => {
  const contacts = Array.isArray(args.contacts) ? (args.contacts as Record<string, unknown>[]) : [];
  const contactId = String(args.contactId ?? '').trim();
  const empty = {
    hasSelection: false,
    weOwe: '',
    weOweOverdue: '',
    weOweTone: 'muted',
    theyOwe: '',
    theyOweOverdue: '',
    theyOweTone: 'muted',
  };
  if (!contactId) return empty;
  const contact = contacts.find((c) => String(c.ContactID ?? '') === contactId);
  if (!contact) return empty;
  const balances = (contact.Balances ?? {}) as Record<string, unknown>;
  const ap = (balances.AccountsPayable ?? {}) as Record<string, unknown>;
  const ar = (balances.AccountsReceivable ?? {}) as Record<string, unknown>;
  const apOutstanding = Number(ap.Outstanding) || 0;
  const apOverdue = Number(ap.Overdue) || 0;
  const arOutstanding = Number(ar.Outstanding) || 0;
  const arOverdue = Number(ar.Overdue) || 0;
  return {
    hasSelection: true,
    weOwe: formatAUD(apOutstanding),
    weOweOverdue: formatAUD(apOverdue),
    weOweIsOverdue: apOverdue > 0,
    // Destructive once any of it is overdue (we're late paying them) —
    // muted while current, same as this tile's amount-owed is otherwise
    // neutral data, not a status.
    weOweTone: apOverdue > 0 ? 'destructive' : apOutstanding > 0 ? 'default' : 'muted',
    theyOwe: formatAUD(arOutstanding),
    theyOweOverdue: formatAUD(arOverdue),
    theyOweIsOverdue: arOverdue > 0,
    // Warning rather than destructive — a customer paying us late isn't
    // this tile's own obligation the way an overdue bill to a supplier is.
    theyOweTone: arOverdue > 0 ? 'warning' : arOutstanding > 0 ? 'default' : 'muted',
  };
};

// ── analyze_autopay_exclusions ──────────────────────────────────────────
// Classifies every repeating ACCPAY bill template (`list_repeating_invoices`)
// by how automated it really is in Xero:
//  - AUTHORISED templates post without a human touching them each cycle —
//    the real "autopay" signal — so they're "Excluded from Check" (a
//    routine manual bill review doesn't need to re-examine them).
//  - DRAFT templates require a person to approve every generated bill —
//    "Needs Review".
// "New Exclusions" counts AUTHORISED templates whose Schedule.StartDate
// falls within the last ~40 days — the closest real proxy available, since
// Xero's RepeatingInvoice object carries no "date authorised"/created
// timestamp. `organisation` supplies the real ShortCode for the documented
// go.xero.com deep-link format (same mechanism as analyze_bill_duplicates),
// redirected to the general bills list (no single invoice to point at here).
// Returns a fresh `scannedAt` ISO timestamp every call — recomputes (and so
// updates) both on the initial mount fetch and every manual "Rescan Data"
// click, since both re-fire the same list_repeating_invoices watch chain.
// `filter` ('' | 'excluded' | 'needsReview' | 'new') narrows the returned
// `rows` to one stat tile's slice — set by clicking that tile, same
// click-to-filter pattern as the MYOB Duplicate Bills Queue tabs. The counts
// themselves always reflect the FULL set regardless of `filter`, so the tiles
// stay accurate while only the table below them narrows.
// Args: { repeatingInvoices?: RepeatingInvoice[], organisation?: unknown, newExclusionWindowDays?: number, filter?: string }
const analyze_autopay_exclusions: ComputedFunction = (args) => {
  const all = Array.isArray(args.repeatingInvoices) ? (args.repeatingInvoices as Record<string, unknown>[]) : [];
  const newWindowDays = Number(args.newExclusionWindowDays) > 0 ? Number(args.newExclusionWindowDays) : 40;

  const org = (args.organisation as Record<string, unknown> | undefined) ?? {};
  const orgs = Array.isArray(org.Organisations) ? (org.Organisations as Record<string, unknown>[]) : [];
  const shortCode = String(orgs[0]?.ShortCode ?? '');

  const parseDate = (raw: unknown): number => {
    const m = String(raw ?? '').match(/\/Date\((-?\d+)(?:[+-]\d{4})?\)\//);
    return m ? Number(m[1]) : NaN;
  };
  const fmtDate = (ms: number): string =>
    Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  const bills = all.filter((r) => r.Type === 'ACCPAY' && r.Status !== 'DELETED');
  const now = Date.now();

  const rows = bills
    .map((r) => {
      const contact = r.Contact as Record<string, unknown> | undefined;
      const startMs = parseDate((r.Schedule as Record<string, unknown> | undefined)?.StartDate);
      const ageDays = Number.isFinite(startMs) ? (now - startMs) / 86_400_000 : NaN;
      const autopayEnabled = r.Status === 'AUTHORISED';
      const isNewExclusion = autopayEnabled && Number.isFinite(ageDays) && ageDays >= 0 && ageDays <= newWindowDays;
      return {
        contactId: String(contact?.ContactID ?? contact?.Name ?? Math.random()),
        vendor: String(contact?.Name ?? 'Unknown'),
        autopayEnabled,
        autopayStatusLabel: autopayEnabled ? 'Enabled' : 'Disabled',
        autopayStatusTone: autopayEnabled ? 'success' : 'muted',
        exclusionReason: autopayEnabled ? 'AutoPay Enabled' : 'Requires manual approval',
        added: fmtDate(startMs),
        startMs,
        isNewExclusion,
        status: autopayEnabled ? 'Excluded' : 'Needs Review',
        statusTone: autopayEnabled ? 'success' : 'warning',
      };
    })
    .sort((a, b) => (Number.isFinite(b.startMs) ? b.startMs : 0) - (Number.isFinite(a.startMs) ? a.startMs : 0));

  const withIsLast = <T>(arr: T[]): (T & { isLast: boolean })[] =>
    arr.map((r, i) => ({ ...r, isLast: i === arr.length - 1 }));

  const vendorCount = rows.length;
  const excludedCount = rows.filter((r) => r.autopayEnabled).length;
  const needsReviewCount = rows.filter((r) => !r.autopayEnabled).length;
  const newExclusionsCount = rows.filter((r) => r.isNewExclusion).length;

  const reviewUrl = shortCode
    ? `https://go.xero.com/organisationlogin/default.aspx?shortcode=${encodeURIComponent(shortCode)}&redirecturl=${encodeURIComponent('/AccountsPayable/Bills')}`
    : 'https://go.xero.com/';

  const filter = ['excluded', 'needsReview', 'new'].includes(String(args.filter)) ? String(args.filter) : '';
  const filteredRows =
    filter === 'excluded'
      ? rows.filter((r) => r.autopayEnabled)
      : filter === 'needsReview'
        ? rows.filter((r) => !r.autopayEnabled)
        : filter === 'new'
          ? rows.filter((r) => r.isNewExclusion)
          : rows;

  return {
    vendorCount,
    excludedCount,
    needsReviewCount,
    newExclusionsCount,
    reviewUrl,
    filter,
    filterLabel: filter === 'excluded' ? 'Excluded from Check' : filter === 'needsReview' ? 'Needs Review' : filter === 'new' ? 'New Exclusions' : '',
    filterIsAll: filter === '',
    filterIsExcluded: filter === 'excluded',
    filterIsNeedsReview: filter === 'needsReview',
    filterIsNew: filter === 'new',
    rows: withIsLast(filteredRows.map(({ startMs, isNewExclusion, ...r }) => r)),
    scannedAt: new Date().toISOString(),
  };
};

// ── job_allocation_overview ───────────────────────────────────────────
// Powers the "Job Allocation" tile — job costing built on a Xero Tracking
// Category (no Xero Projects module required). "Jobs" are the active
// Options under whichever TrackingCategory matches `jobTrackingCategoryName`
// (default "Job").
//
// Real-Xero mapping, and the assumptions baked into each:
// - Committed spend: sum of AUTHORISED (approved, not yet billed) purchase
//   order line items tagged to a job. A PO can have line items tagged to
//   more than one job; this attributes each LINE's LineAmount to whichever
//   job that line's own Tracking entry names (not the whole PO total to a
//   single job).
// - PO job-tagging rate: % of non-DELETED purchase orders that have at
//   least one line item tagged to the Job category at all. Untagged POs
//   are "to review" — there's no reliable way to guess which job they
//   belong to.
// - Bills matched to PO / variance: Xero's core Accounting API has no
//   formal PurchaseOrderID field on an Invoice, so "matched" is a
//   heuristic — same Contact, and the bill's Reference contains the PO's
//   PurchaseOrderNumber (the common real-world convention when billing
//   against a PO). A "variance" is a matched pair whose totals differ by
//   more than a cent. This WILL miss a match if the biller didn't quote
//   the PO number in Reference — documented limitation, not a bug.
// - Expected deliveries: AUTHORISED (not yet BILLED) POs whose DeliveryDate
//   has passed — goods/services expected but not yet received/billed.
// - Tracking-category usage: active Job-option count vs Xero's real
//   100-option-per-category hard limit.
// - Budget / over-budget banner: Xero's GET /Budgets, matched to a job via
//   a BudgetLine whose own Tracking names that job option. Sums the whole
//   Amounts[] series as one approximate total (not period-precise) — this
//   tile is an overview, not a budget-vs-actual report. The single
//   worst-over-budget job is surfaced; omitted entirely if no job has
//   budget data or none is over.
//
// Args: { trackingCategories, purchaseOrders, bills, budgets, organisation,
//         jobTrackingCategoryName?: string, optionLimit?: number }
const job_allocation_overview: ComputedFunction = (args) => {
  const trackingCategories = Array.isArray(args.trackingCategories) ? (args.trackingCategories as Record<string, unknown>[]) : [];
  const purchaseOrders = Array.isArray(args.purchaseOrders) ? (args.purchaseOrders as Record<string, unknown>[]) : [];
  const bills = Array.isArray(args.bills) ? (args.bills as Record<string, unknown>[]) : [];
  const budgets = Array.isArray(args.budgets) ? (args.budgets as Record<string, unknown>[]) : [];
  const categoryName = String(args.jobTrackingCategoryName ?? 'Job');
  const optionLimit = Number(args.optionLimit) > 0 ? Number(args.optionLimit) : 100;

  const org = (args.organisation as Record<string, unknown> | undefined) ?? {};
  const orgs = Array.isArray(org.Organisations) ? (org.Organisations as Record<string, unknown>[]) : [];
  const shortCode = String(orgs[0]?.ShortCode ?? '');
  const currencyCode = String(orgs[0]?.BaseCurrency ?? 'AUD');

  const parseDate = (raw: unknown): number => {
    const m = String(raw ?? '').match(/\/Date\((-?\d+)(?:[+-]\d{4})?\)\//);
    return m ? Number(m[1]) : NaN;
  };
  const fmtAmt = (n: unknown): string => {
    const v = Number(n);
    if (!Number.isFinite(v)) return '';
    try {
      return new Intl.NumberFormat('en-AU', { style: 'currency', currency: currencyCode, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    } catch {
      return `$${v.toFixed(2)}`;
    }
  };
  const fmtDate = (ms: number): string =>
    Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  const reviewUrl = shortCode
    ? `https://go.xero.com/organisationlogin/default.aspx?shortcode=${encodeURIComponent(shortCode)}&redirecturl=${encodeURIComponent('/Purchases/PurchaseOrders')}`
    : 'https://go.xero.com/';

  const jobCategory = trackingCategories.find(
    (c) => String(c.Name ?? '').trim().toLowerCase() === categoryName.trim().toLowerCase(),
  );

  // No matching tracking category (yet) at all — not an error, just the
  // genuinely-empty case the tile's Empty state is for.
  if (!jobCategory) {
    return {
      activeJobCount: 0,
      totalCommitted: 0,
      totalCommittedDisplay: fmtAmt(0),
      currencyCode,
      reviewUrl,
      lastSyncedAt: new Date().toISOString(),
      detailRows: [],
      poTagging: { pct: 0, toReviewCount: 0 },
      billsMatched: { varianceCount: 0 },
      deliveries: { overdueCount: 0 },
      trackingUsage: { used: 0, limit: optionLimit },
    };
  }

  const jobCategoryId = String(jobCategory.TrackingCategoryID ?? '');
  const allOptions = Array.isArray(jobCategory.Options) ? (jobCategory.Options as Record<string, unknown>[]) : [];
  const activeOptions = allOptions.filter((o) => String(o.Status ?? 'ACTIVE').toUpperCase() !== 'ARCHIVED');
  const jobNameByOptionId = new Map<string, string>(
    activeOptions.map((o) => [String(o.TrackingOptionID ?? ''), String(o.Name ?? 'Unnamed job')]),
  );

  // First tagged job option found on a line item's Tracking array, if any.
  const lineJobName = (line: Record<string, unknown>): string | undefined => {
    const tracking = Array.isArray(line.Tracking) ? (line.Tracking as Record<string, unknown>[]) : [];
    for (const t of tracking) {
      if (String(t.TrackingCategoryID ?? '') === jobCategoryId || String(t.Name ?? '') === String(jobCategory.Name ?? '')) {
        const name = jobNameByOptionId.get(String(t.TrackingOptionID ?? '')) ?? String(t.Option ?? '');
        if (name) return name;
      }
    }
    return undefined;
  };
  // Any line on a PO tagged to the Job category — used for tagging-rate,
  // independent of whether that option is still active.
  const poJobName = (po: Record<string, unknown>): string | undefined => {
    const lines = Array.isArray(po.LineItems) ? (po.LineItems as Record<string, unknown>[]) : [];
    for (const line of lines) {
      const name = lineJobName(line);
      if (name) return name;
    }
    return undefined;
  };

  const livePOs = purchaseOrders.filter((po) => po.Status !== 'DELETED');
  const taggedPOs = livePOs.filter((po) => poJobName(po) !== undefined);
  const untaggedPOs = livePOs.filter((po) => poJobName(po) === undefined);
  const poTaggingPct = livePOs.length ? Math.round((100 * taggedPOs.length) / livePOs.length) : 100;

  // Committed = AUTHORISED (approved, not yet billed) PO line amounts,
  // summed per job by the LINE's own tag (not the whole PO).
  const committedByJob = new Map<string, number>();
  for (const po of purchaseOrders) {
    if (po.Status !== 'AUTHORISED') continue;
    const lines = Array.isArray(po.LineItems) ? (po.LineItems as Record<string, unknown>[]) : [];
    for (const line of lines) {
      const job = lineJobName(line);
      if (!job) continue;
      const amount = Number(line.LineAmount) || 0;
      committedByJob.set(job, (committedByJob.get(job) ?? 0) + amount);
    }
  }
  const totalCommitted = [...committedByJob.values()].reduce((s, v) => s + v, 0);
  // "Active jobs" for the hero caption = jobs the committed total is spread
  // across (i.e. have open AUTHORISED spend right now) — not the total
  // option count, which the Tracking Category row already reports.
  const activeJobCount = committedByJob.size;

  // Budget per job: sum a TRACKING-type Budget's whole Amounts[] series for
  // any BudgetLine whose own Tracking names this job option.
  const budgetByJob = new Map<string, number>();
  for (const budget of budgets) {
    const lines = Array.isArray(budget.BudgetLines) ? (budget.BudgetLines as Record<string, unknown>[]) : [];
    for (const line of lines) {
      const tracking = Array.isArray(line.Tracking) ? (line.Tracking as Record<string, unknown>[]) : [];
      const match = tracking.find((t) => String(t.Name ?? '') === String(jobCategory.Name ?? ''));
      if (!match) continue;
      const jobName = String(match.Option ?? '');
      if (!jobName) continue;
      const amounts = Array.isArray(line.Amounts) ? (line.Amounts as unknown[]) : [];
      const total = amounts.reduce((s: number, a) => s + (Number(a) || 0), 0);
      budgetByJob.set(jobName, (budgetByJob.get(jobName) ?? 0) + total);
    }
  }
  let overBudgetJob: { name: string; pctOver: number } | undefined;
  for (const [job, committed] of committedByJob) {
    const budget = budgetByJob.get(job);
    if (!budget || budget <= 0 || committed <= budget) continue;
    const pctOver = Math.round((100 * (committed - budget)) / budget);
    if (!overBudgetJob || pctOver > overBudgetJob.pctOver) overBudgetJob = { name: job, pctOver };
  }

  // Bills matched to a PO: same Contact + the bill's Reference contains the
  // PO's own PurchaseOrderNumber. See the heuristic note in the function
  // header comment above.
  const variancePairs: { bill: Record<string, unknown>; po: Record<string, unknown>; job: string | undefined }[] = [];
  for (const bill of bills) {
    if (bill.Status === 'DELETED' || bill.Status === 'VOIDED') continue;
    const billContactId = String((bill.Contact as Record<string, unknown> | undefined)?.ContactID ?? '');
    const reference = String(bill.Reference ?? '').toLowerCase();
    if (!reference) continue;
    const matchedPO = purchaseOrders.find((po) => {
      const poNumber = String(po.PurchaseOrderNumber ?? '').toLowerCase();
      if (!poNumber) return false;
      const poContactId = String((po.Contact as Record<string, unknown> | undefined)?.ContactID ?? '');
      return poContactId === billContactId && reference.includes(poNumber);
    });
    if (!matchedPO) continue;
    const billTotal = Number(bill.Total) || 0;
    const poTotal = Number(matchedPO.Total) || 0;
    if (Math.abs(billTotal - poTotal) > 0.01) {
      variancePairs.push({ bill, po: matchedPO, job: poJobName(matchedPO) });
    }
  }

  // Expected deliveries: still-open (AUTHORISED) POs whose DeliveryDate has
  // passed.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overduePOs = purchaseOrders.filter((po) => {
    if (po.Status !== 'AUTHORISED') return false;
    const ms = parseDate(po.DeliveryDate);
    if (!Number.isFinite(ms)) return false;
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  });

  const detailRows = [
    ...untaggedPOs.map((po) => ({
      category: 'PO Tagging',
      job: '—',
      label: String(po.PurchaseOrderNumber ?? po.PurchaseOrderID ?? '—'),
      detail: 'Not tagged to a job',
      severity: 'Needs Review',
    })),
    ...variancePairs.map(({ bill, po, job }) => ({
      category: 'Bill Variance',
      job: job ?? '—',
      label: String(bill.InvoiceNumber ?? '—'),
      detail: `vs PO ${String(po.PurchaseOrderNumber ?? '—')}: billed ${fmtAmt(bill.Total)} vs ${fmtAmt(po.Total)}`,
      severity: 'Variance',
    })),
    ...overduePOs.map((po) => {
      const ms = parseDate(po.DeliveryDate);
      const daysLate = Number.isFinite(ms) ? Math.round((today.getTime() - ms) / 86_400_000) : 0;
      return {
        category: 'Delivery',
        job: poJobName(po) ?? '—',
        label: String(po.PurchaseOrderNumber ?? po.PurchaseOrderID ?? '—'),
        detail: `Expected ${fmtDate(ms)} — ${daysLate}d overdue`,
        severity: 'Overdue',
      };
    }),
    ...activeOptions.map((o) => {
      const name = String(o.Name ?? 'Unnamed job');
      const committed = committedByJob.get(name) ?? 0;
      const budget = budgetByJob.get(name);
      const isOver = overBudgetJob?.name === name;
      return {
        category: 'Tracking Category',
        job: name,
        label: name,
        detail: budget ? `${fmtAmt(committed)} committed of ${fmtAmt(budget)} budget` : `${fmtAmt(committed)} committed`,
        severity: isOver ? 'Over Budget' : 'On Track',
      };
    }),
  ];

  return {
    activeJobCount,
    totalCommitted,
    totalCommittedDisplay: fmtAmt(totalCommitted),
    currencyCode,
    overBudgetJob,
    poTagging: { pct: poTaggingPct, toReviewCount: untaggedPOs.length },
    billsMatched: { varianceCount: variancePairs.length },
    deliveries: { overdueCount: overduePOs.length },
    trackingUsage: { used: activeOptions.length, limit: optionLimit },
    detailRows,
    reviewUrl,
    lastSyncedAt: new Date().toISOString(),
  };
};

// ── contra_opportunities ────────────────────────────────────────────
// Finds contacts that have BOTH an open sales invoice (ACCREC) and an
// open bill (ACCPAY) — candidates for a contra/offset, since Xero has
// no native offset feature. For each such contact, pairs the LARGEST
// open invoice against the LARGEST open bill (by AmountDue) — a
// contact with several open documents on either side is a multi-pair
// scenario out of scope for this first pass; the suggested pair covers
// the common single-pair case.
//
// Blocks (but still lists, so the mismatch is visible rather than
// silently dropped) a pair whose invoice/bill currencies differ —
// netting across currencies isn't a straight min() of two amounts.
// A contact whose InvoiceNumber is blank (seen in real data) falls
// back to a short ID-based reference so the contra Reference is never
// empty.
//
// offsetAmount = min(invoice.AmountDue, bill.AmountDue), rounded to 2dp.
// Returns { rows, count, totalOffsettable } — rows sorted offsettable-
// first (largest offset first), blocked pairs last.
// Args: { contacts: Contact[], invoices: Invoice[] }
const contra_opportunities: ComputedFunction = (args) => {
  const contacts = Array.isArray(args.contacts) ? (args.contacts as Record<string, unknown>[]) : [];
  const invoices = Array.isArray(args.invoices) ? (args.invoices as Record<string, unknown>[]) : [];

  const byContact = new Map<string, { ar: Record<string, unknown>[]; ap: Record<string, unknown>[] }>();
  for (const inv of invoices) {
    const contact = inv.Contact as Record<string, unknown> | undefined;
    const contactId = String(contact?.ContactID ?? '');
    if (!contactId) continue;
    const bucket = byContact.get(contactId) ?? { ar: [], ap: [] };
    if (inv.Type === 'ACCREC') bucket.ar.push(inv);
    else if (inv.Type === 'ACCPAY') bucket.ap.push(inv);
    byContact.set(contactId, bucket);
  }

  const largestBy = (docs: Record<string, unknown>[]) =>
    docs.reduce((max, d) => (Number(d.AmountDue) > Number(max?.AmountDue ?? -1) ? d : max), docs[0]);

  const shortRef = (doc: Record<string, unknown>) => {
    const num = String(doc.InvoiceNumber ?? '').trim();
    if (num) return num;
    return `#${String(doc.InvoiceID ?? '').slice(0, 8)}`;
  };

  const rows: Record<string, unknown>[] = [];
  for (const contact of contacts) {
    const contactId = String(contact.ContactID ?? '');
    const bucket = byContact.get(contactId);
    if (!bucket || bucket.ar.length === 0 || bucket.ap.length === 0) continue;

    const invoice = largestBy(bucket.ar);
    const bill = largestBy(bucket.ap);
    const invoiceCurrency = String(invoice.CurrencyCode ?? '');
    const billCurrency = String(bill.CurrencyCode ?? '');
    const blocked = invoiceCurrency !== billCurrency;
    const offsetAmount = Math.round(Math.min(Number(invoice.AmountDue), Number(bill.AmountDue)) * 100) / 100;

    rows.push({
      contactId,
      contactName: String(contact.Name ?? 'Unknown'),
      invoiceId: String(invoice.InvoiceID ?? ''),
      invoiceNumber: shortRef(invoice),
      invoiceAmountDue: Number(invoice.AmountDue),
      billId: String(bill.InvoiceID ?? ''),
      billNumber: shortRef(bill),
      billAmountDue: Number(bill.AmountDue),
      offsetAmount,
      currency: invoiceCurrency,
      blocked,
      blockedReason: blocked ? `Currency mismatch (${invoiceCurrency} vs ${billCurrency})` : '',
      reference: `OFFSET-${shortRef(invoice)}-${shortRef(bill)}`,
    });
  }

  rows.sort((a, b) => {
    if (!!a.blocked !== !!b.blocked) return a.blocked ? 1 : -1;
    return (b.offsetAmount as number) - (a.offsetAmount as number);
  });

  const totalOffsettable = rows
    .filter((r) => !r.blocked)
    .reduce((sum, r) => sum + (r.offsetAmount as number), 0);

  return { rows, count: rows.length, totalOffsettable };
};

// ── find_clearing_account ────────────────────────────────────────────
// Picks the clearing/offset account from a list already filtered to
// EnablePaymentsToAccount==true (the dataProvider's own `where`) — a
// generic payable-enabled account (e.g. an Owner Drawings account) is
// NOT a clearing account and must not be silently offered as one, so
// this only matches on Code/Name actually hinting "clearing"/"offset"/
// "contra"/"suspense" rather than taking the first eligible account.
// Returns { found: false } when nothing matches, so the tile can show
// the manual Xero-UI setup instructions instead of guessing.
// Args: { accounts: Account[] }
const find_clearing_account: ComputedFunction = (args) => {
  const accounts = Array.isArray(args.accounts) ? (args.accounts as Record<string, unknown>[]) : [];
  const match = accounts.find((a) =>
    /clearing|offset|contra|suspense/i.test(`${a.Code ?? ''} ${a.Name ?? ''}`),
  );
  if (!match) return { found: false };
  return {
    found: true,
    accountId: String(match.AccountID ?? ''),
    code: String(match.Code ?? ''),
    name: String(match.Name ?? ''),
  };
};

// ── today_iso ─────────────────────────────────────────────────────────
// Today's date as YYYY-MM-DD, for Payment.Date on a same-day contra.
const today_iso: ComputedFunction = () => new Date().toISOString().slice(0, 10);

// ── contra_document_link ─────────────────────────────────────────────
// Deep link to a specific Xero invoice/bill's edit page — same
// `go.xero.com/organisationlogin/default.aspx?shortcode=...&
// redirecturl=/<Module>/Edit.aspx?InvoiceID=...` format already
// confirmed live elsewhere in this plugin (analyze_bill_duplicates,
// ready_to_pay_held) — a bare /AccountsPayable/... URL with no
// shortcode/org context 404s. Falls back to the generic Xero login
// page before get_organisation resolves or if ShortCode ever comes
// back empty.
// Args: { shortCode: string, invoiceId: string, type: 'ACCREC'|'ACCPAY' }
const contra_document_link: ComputedFunction = (args) => {
  const shortCode = String(args.shortCode ?? '').trim();
  const invoiceId = String(args.invoiceId ?? '').trim();
  if (!shortCode || !invoiceId) return 'https://go.xero.com/';
  const module = args.type === 'ACCPAY' ? 'AccountsPayable' : 'AccountsReceivable';
  const redirect = `/${module}/Edit.aspx?InvoiceID=${invoiceId}`;
  return `https://go.xero.com/organisationlogin/default.aspx?shortcode=${encodeURIComponent(shortCode)}&redirecturl=${encodeURIComponent(redirect)}`;
};

// ── contra_create_disabled ───────────────────────────────────────────
// Whether the "Create Contra" button should be disabled for a row —
// plain-boolean combinator, since generic props (unlike `visible`) don't
// evaluate $and/$or/native conditions themselves (confirmed from the
// json-render core source: that resolver only runs for the `visible`
// field). Disabled when the pair's currencies mismatch, or no eligible
// clearing account was found at all.
// Args: { blocked: boolean, clearingFound: boolean }
const contra_create_disabled: ComputedFunction = (args) => Boolean(args.blocked) || !args.clearingFound;

// ── bank_balance_view ────────────────────────────────────────────────
// The whole derived view for the Bank Balance Change tile in one call:
// which bank accounts are selected, the totals across them, a summary row
// per account, and the transactions flattened, sorted and paged.
//
// It lives here rather than as a dozen chained $computed calls in the spec
// because the tile's figures have to agree with the daily Bank Balance
// Change report, and one testable place to get them is the only way that
// stays true. Amounts the connector already formatted are reused as-is;
// only the cross-account totals are formatted here.
//
// Args: {
//   accounts: array,          // get_xero_bank_balance_difference accounts[]
//   summary: object,          // ...and its summary
//   selected: string,         // CSV of accountIds; "" means every account
//   query: string,            // account picker search text
//   sortField: string,        // bankAccount | code | contact | date | amount
//   sortDir: string,          // asc | desc
//   shown: number,            // transaction rows to list
//   threshold: number,        // default balance to flag against; 0 = off
//   overrides: string,        // CSV of "accountId:amount" per-account thresholds
//   overrideTarget: string,   // accountId whose override is being edited
//   pins: string,             // CSV of pinned accountIds
//   showAllAccounts: boolean, // list every account, not just the top few
// }
const BB_MOVED = 0.005;
/** The transaction minimum a tile opens with, until someone changes it. */
const BB_DEFAULT_MIN = 50000;
const BB_TOP_ACCOUNTS = 5;

type BbRec = Record<string, unknown>;

const bbRound2 = (n: number) => Math.round(n * 100) / 100;

const bbNum = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// Whole dollars: the tile is read at a glance, so cents are rounded away. The
// figures behind it (difference, reconciliation check) still run on full cents.
const bbAud = (n: number) =>
  'A$' + Math.round(Math.abs(bbRound2(n))).toLocaleString('en-AU', { maximumFractionDigits: 0 });

/** Signed balance, no plus: "-A$12,023" */
const bbBalance = (n: number) => (bbRound2(n) < 0 ? '-' : '') + bbAud(n);

/** Signed change, with plus: "+A$1,235" */
const bbSigned = (n: number) => {
  const r = bbRound2(n);
  return r > 0 ? `+${bbAud(r)}` : r < 0 ? `-${bbAud(r)}` : bbAud(0);
};

const bbDirection = (n: number) => (bbRound2(n) > 0 ? 'up' : bbRound2(n) < 0 ? 'down' : 'flat');
const bbTone = (n: number) => (bbRound2(n) > 0 ? 'success' : bbRound2(n) < 0 ? 'destructive' : 'muted');
/**
 * Up and down get an arrow; flat gets nothing. A dash here would sit directly
 * left of a currency figure and read as a minus sign on a zero.
 */
const bbArrow = (n: number) => (bbRound2(n) > 0 ? '▲' : bbRound2(n) < 0 ? '▼' : '');
const bbPlural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * "+3.2%" of the opening balance. Empty when there is nothing to be a
 * percentage of, and when nothing moved — "+0.0%" is a signed percentage of
 * no change, which reads as a figure rather than as silence.
 */
const bbPct = (change: number, opening: number) =>
  Math.abs(bbRound2(change)) >= 0.005 && Math.abs(opening) >= 1
    ? `${change < 0 ? '-' : '+'}${((Math.abs(change) / Math.abs(opening)) * 100).toFixed(1)}%`
    : '';

const bbCsv = (raw: unknown): string[] =>
  String(raw ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The selection CSV after toggling one account. The spec has no set
 * arithmetic of its own, so each picker row carries the list its own click
 * would produce. Everything-selected is stored as "" rather than as every
 * id, so an account added in Xero later shows up instead of being quietly
 * excluded by a stale list.
 */
const BB_NONE_ID = '__none__';

const bbToggle = (ids: string[], chosen: Set<string>, id: string): string => {
  // From the default — every account selected — a click can only mean "narrow
  // to this one". Treating it as a deselect removes the account that was
  // clicked and leaves its neighbours standing, so picking an account looks
  // like it selected the others instead.
  if (chosen.size === 0) return ids.length === 1 ? '' : id;
  const current = ids.filter((x) => chosen.has(x));
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  // Everything-selected stays "" rather than every id, so an account added in
  // Xero later shows up instead of being excluded by a stale list. Nothing
  // selected needs the explicit sentinel for the same reason.
  if (next.length === ids.length) return '';
  return next.length === 0 ? BB_NONE_ID : next.join(',');
};

/** The pin CSV after starring or unstarring one account. */
const bbTogglePin = (pinned: Set<string>, id: string): string => {
  const next = new Set(pinned);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return [...next].join(',');
};

/** "id:50000,id:20000" → { id: 50000, id: 20000 }, ignoring anything malformed. */
const bbParseOv = (raw: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const pair of bbCsv(raw)) {
    const at = pair.lastIndexOf(':');
    if (at <= 0) continue;
    const id = pair.slice(0, at).trim();
    const value = bbNum(pair.slice(at + 1));
    if (id && value > 0) out[id] = value;
  }
  return out;
};

const bank_balance_view: ComputedFunction = (args) => {
  const all = Array.isArray(args.accounts) ? (args.accounts as BbRec[]) : [];
  const summary = (args.summary ?? {}) as BbRec;
  const ids = all.map((a) => String(a.accountId ?? '')).filter(Boolean);
  const mode = String(args.mode || 'today');
  const BB_NONE = BB_NONE_ID;
  const requested = bbCsv(args.selected);
  const known = new Set(all.map((a) => String(a.accountId ?? '')));
  const live = requested.filter((id) => known.has(id));
  // An explicit Clear stands; a selection whose every id has gone stale does
  // not — it falls back to showing everything rather than showing nothing.
  const chosen = new Set(
    requested.includes(BB_NONE) ? [BB_NONE] : live.length > 0 || requested.length === 0 ? live : [],
  );
  const staleSelection = requested.length > 0 && !requested.includes(BB_NONE) && live.length === 0;
  const pinned = new Set(bbCsv(args.pins));
  const picked = chosen.size ? all.filter((a) => chosen.has(String(a.accountId ?? ''))) : all;

  // The threshold is the smallest transaction worth listing. Blank means the
  // default rather than "off", so the tile opens already filtered; an explicit
  // 0 is how you turn it off and see everything. Per-account overrides win
  // over the default for that account only.
  const threshold =
    args.threshold === undefined || args.threshold === null || args.threshold === ''
      ? BB_DEFAULT_MIN
      : Math.max(0, bbNum(args.threshold));
  const overrides = bbParseOv(args.overrides);
  const thrFor = (id: string) => overrides[id] ?? threshold;

  const query = String(args.query ?? '').trim().toLowerCase();
  const matches = (a: BbRec) => !query || String(a.name ?? '').toLowerCase().includes(query);

  const accountOptions = all
    .filter(matches)
    .sort(
      (x, y) =>
        Number(pinned.has(String(y.accountId ?? ''))) - Number(pinned.has(String(x.accountId ?? ''))) ||
        String(x.name ?? '').localeCompare(String(y.name ?? '')),
    )
    .map((a) => {
      const id = String(a.accountId ?? '');
      return {
        accountId: id,
        name: String(a.name ?? ''),
        balanceText: bbBalance(bbNum(a.balance)),
        selected: chosen.size === 0 || chosen.has(id),
        nextSelected: bbToggle(ids, chosen, id),
        pinned: pinned.has(id),
        pinIcon: pinned.has(id) ? '★' : '☆',
        nextPinned: bbTogglePin(pinned, id),
      };
    });

  const opening = bbRound2(picked.reduce((s, a) => s + bbNum(a.previousBalance), 0));
  const closing = bbRound2(picked.reduce((s, a) => s + bbNum(a.balance), 0));
  const difference = bbRound2(closing - opening);
  const moneyIn = bbRound2(picked.reduce((s, a) => s + bbNum(a.moneyIn), 0));
  const moneyOut = bbRound2(picked.reduce((s, a) => s + bbNum(a.moneyOut), 0));
  const pct = bbPct(difference, opening);
  const ranged = summary.isDefaultRange === false;

  const withThreshold = picked.filter((a) => thrFor(String(a.accountId ?? '')) > 0);
  const distinct = new Set(withThreshold.map((a) => thrFor(String(a.accountId ?? ''))));
  const sharedThreshold = distinct.size === 1 ? [...distinct][0] : 0;

  const overrideCount = Object.keys(overrides).filter((id) => ids.includes(id)).length;
  const overrideRows = all.map((a) => {
    const id = String(a.accountId ?? '');
    const own = overrides[id];
    return {
      accountId: id,
      name: String(a.name ?? ''),
      thresholdText: own ? bbAud(own) : threshold > 0 ? `${bbAud(threshold)} (default)` : 'No minimum',
      isOverride: own !== undefined,
      editing: id === String(args.overrideTarget ?? ''),
    };
  });
  const target = overrideRows.find((r) => r.editing);

  const accountRows = [...picked]
    .sort(
      (x, y) =>
        Math.abs(bbNum(y.difference)) - Math.abs(bbNum(x.difference)) ||
        String(x.name ?? '').localeCompare(String(y.name ?? '')),
    )
    .map((a) => {
      const id = String(a.accountId ?? '');
      const diff = bbNum(a.difference);
      const moved = Math.abs(diff) >= BB_MOVED;
      const rowPct = bbPct(diff, bbNum(a.previousBalance));
      const own = thrFor(id);
      return {
        accountId: id,
        name: String(a.name ?? ''),
        balanceText: bbBalance(bbNum(a.balance)),
        changeText: moved
          ? `${bbArrow(diff)} ${bbSigned(diff)}${rowPct ? ` · ${rowPct}` : ''}`.trim()
          : 'No change',
        tone: moved ? bbTone(diff) : 'muted',
        // Only coloured when a threshold applies, so the dot never implies a
        // judgement nobody asked it to make.
        dotTone:
          own <= 0
            ? 'muted'
            : (Array.isArray(a.transactions) ? (a.transactions as BbRec[]) : []).some(
                  (t) => Math.abs(bbNum(t.amount)) >= own,
                )
              ? 'success'
              : 'muted',
      };
    });

  // Every transaction in the window, before the minimum is applied. The
  // reconciliation check below has to run on all of them — a filtered list
  // cannot be expected to add up to the whole movement.
  const allTxns: BbRec[] = [];
  for (const a of picked) {
    const id = String(a.accountId ?? '');
    const name = String(a.name ?? '');
    for (const t of Array.isArray(a.transactions) ? (a.transactions as BbRec[]) : []) {
      allTxns.push({ ...t, accountId: id, bankAccount: name });
    }
  }
  // Size is what matters, not direction: a A$60,000 payment out is as worth
  // seeing as a A$60,000 receipt.
  const txns = allTxns.filter((t) => {
    const min = thrFor(String(t.accountId ?? ''));
    return min <= 0 || Math.abs(bbNum(t.amount)) >= min;
  });
  const hidden = allTxns.length - txns.length;

  const getters: Record<string, (t: BbRec) => string | number> = {
    bankAccount: (t) => String(t.bankAccount ?? '').toLowerCase(),
    code: (t) => String(t.accountCode ?? ''),
    contact: (t) => String(t.contact ?? '').toLowerCase(),
    date: (t) => String(t.date ?? ''),
    amount: (t) => bbNum(t.amount),
  };
  const get = getters[String(args.sortField ?? 'date')] ?? getters.date;
  const dir = String(args.sortDir ?? 'desc') === 'asc' ? 1 : -1;
  txns.sort((x, y) => {
    const a = get(x);
    const b = get(y);
    let r = a < b ? -1 : a > b ? 1 : 0;
    // A stable tiebreak, so sorting one column does not shuffle the rest.
    if (r === 0) r = String(x.contact ?? '').localeCompare(String(y.contact ?? ''));
    if (r === 0) r = String(x.id ?? '').localeCompare(String(y.id ?? ''));
    return r * dir;
  });

  const shown = Math.max(1, Math.trunc(bbNum(args.shown)) || 10);
  const page = txns.slice(0, shown);
  const remaining = txns.length - page.length;
  const total = bbRound2(txns.reduce((s, t) => s + bbNum(t.amount), 0));
  const allTotal = bbRound2(allTxns.reduce((s, t) => s + bbNum(t.amount), 0));
  const adds = Math.round(allTotal * 100) === Math.round(difference * 100);
  const showAll = args.showAllAccounts === true;
  const arrow = bbArrow(difference);

  // Entries recorded in Xero that haven't been matched to a bank statement line.
  // Xero can't give us the bank's own balance, so this is what can be shown of
  // any gap to it. Absent from the connector (older server, or the read failed)
  // means the section is left out, never shown as "all matched".
  const unrecKnown = summary.unreconciledAvailable === true && picked.length > 0;
  const unrecAccounts = picked
    .map((a) => ({ a, u: (a.unreconciled ?? {}) as BbRec }))
    .filter(({ u }) => bbNum(u.count) > 0);
  const unrecCount = unrecAccounts.reduce((n, { u }) => n + bbNum(u.count), 0);
  const unrecIn = bbRound2(unrecAccounts.reduce((n, { u }) => n + bbNum(u.moneyIn), 0));
  const unrecOut = bbRound2(unrecAccounts.reduce((n, { u }) => n + bbNum(u.moneyOut), 0));
  const unrecNet = bbRound2(unrecIn + unrecOut);
  const unrecOldest = unrecAccounts
    .filter(({ u }) => String(u.oldest ?? '') !== '')
    .sort((x, y) => String(x.u.oldest).localeCompare(String(y.u.oldest)))[0];
  const unrecCapped = summary.unreconciledTruncated === true;
  const unrecAllRows = [...unrecAccounts]
    .sort(
      (x, y) =>
        bbNum(y.u.count) - bbNum(x.u.count) || String(x.a.name ?? '').localeCompare(String(y.a.name ?? '')),
    )
    .map(({ a, u }) => ({
      accountId: String(a.accountId ?? ''),
      name: String(a.name ?? ''),
      countText: `${bbNum(u.count).toLocaleString('en-AU')} ${bbNum(u.count) === 1 ? 'entry' : 'entries'}`,
      netText: bbSigned(bbNum(u.net)),
      countOnly: bbNum(u.count).toLocaleString('en-AU'),
    }));
  // Same cap as the by-account list: the section is a summary, not a second ledger.
  const unrecRows = unrecAllRows.slice(0, BB_TOP_ACCOUNTS);
  const unrecMore = unrecAllRows.length - unrecRows.length;

  return {
    // Selection
    accountOptions,
    accountCount: all.length,
    selectedCount: picked.length,
    allSelected: chosen.size === 0,
    noneSelected: picked.length === 0,
    noAccountMatches: accountOptions.length === 0,
    pinnedCount: pinned.size,
    hasPins: pinned.size > 0,
    pinnedSelection: [...pinned].join(','),
    staleSelection,
    selectedLabel:
      chosen.size === 0
        ? `All accounts (${all.length})`
        : picked.length === 0
          ? 'No accounts selected'
          : picked.length === 1
            ? String(picked[0].name ?? '')
            : `${picked.length} of ${all.length} accounts`,
    subtitle: `${bbPlural(picked.length, 'account')} · ${String(summary.rangeText ?? '')}`,

    // Which period chip reads as chosen.
    isToday: mode === 'today',
    isWeek: mode === 'week',
    isMonth: mode === 'month',
    isCustom: mode === 'custom',

    // Headline figures
    openingText: bbBalance(opening),
    closingText: bbBalance(closing),
    openingLabel: ranged ? 'Opening' : 'Prev business day',
    closingLabel: ranged ? 'Closing' : 'Today',
    openingDate: ranged
      ? `Close of ${String(summary.compareText ?? '')}`
      : String(summary.compareText ?? ''),
    closingDate: String(summary.todayText ?? ''),
    differenceText: bbSigned(difference),
    direction: bbDirection(difference),
    tone: bbTone(difference),
    arrow,
    hasArrow: arrow !== '',
    pctText: pct,
    pctLabel: pct ? `${pct} vs ${ranged ? 'opening' : 'prev business day'}` : '',
    moneyInText: bbAud(moneyIn),
    moneyOutText: bbAud(moneyOut),
    flowText: `${bbAud(moneyIn)} in · ${bbAud(moneyOut)} out`,

    // Thresholds
    hasThreshold: withThreshold.length > 0,
    thresholdText:
      withThreshold.length === 0
        ? ''
        : `${txns.length} of ${bbPlural(allTxns.length, 'transaction')} at or above ${sharedThreshold ? bbAud(sharedThreshold) : 'their minimum'}`,
    thresholdValue: allTxns.length === 0 ? 0 : (txns.length / allTxns.length) * 100,
    thresholdTone: hidden > 0 ? 'warning' : 'success',
    thresholdChipText:
      threshold > 0 || overrideCount > 0
        ? `Min ${threshold > 0 ? bbAud(threshold) : 'custom'}${overrideCount > 0 ? ` · ${overrideCount} custom` : ''}`
        : 'No minimum',
    hidden,
    hasHidden: hidden > 0,
    hiddenText:
      hidden === 0
        ? ''
        : `${bbPlural(hidden, 'transaction')} under ${sharedThreshold ? bbAud(sharedThreshold) : 'the minimum'} not shown`,
    overrideRows,
    overrideCount,
    hasOverrides: overrideCount > 0,
    overrideTargetName: target ? target.name : '',
    hasOverrideTarget: target !== undefined,

    // Per-account
    showByAccount: picked.length > 1,
    accountRows: showAll ? accountRows : accountRows.slice(0, BB_TOP_ACCOUNTS),
    accountRowsHasMore: accountRows.length > BB_TOP_ACCOUNTS,
    accountRowsToggleLabel: showAll ? 'Show top 5' : `Show all ${accountRows.length}`,

    // Transactions
    // The connector's own amountDisplay carries cents; restate it in whole dollars.
    txnRows: page.map((t) => ({ ...t, amountDisplay: bbBalance(bbNum(t.amount)) })),
    txnCount: txns.length,
    txnCountText:
      hidden > 0
        ? `${txns.length} of ${allTxns.length} transactions`
        : bbPlural(txns.length, 'transaction'),
    hasTxns: txns.length > 0,
    // Before the connector carried a per-transaction date there is nothing to
    // put in a Date column, so the tile hides it rather than ruling an empty one.
    hasDates: allTxns.some((t) => String(t.dateText ?? '') !== ''),
    totalText: bbBalance(total),
    remaining,
    moreLabel: remaining > 0 ? `Show ${Math.min(shown, remaining)} more · ${remaining} remaining` : '',

    // Entries in Xero not yet matched to the bank
    unrecShow: unrecKnown,
    unrecCount,
    unrecHasAny: unrecKnown && unrecCount > 0,
    unrecAllMatched: unrecKnown && unrecCount === 0,
    unrecCountText: `${unrecCount.toLocaleString('en-AU')}${unrecCapped ? '+' : ''}`,
    unrecCountLabel: `${unrecCount === 1 ? 'entry' : 'entries'} in Xero not yet matched to the bank`,
    unrecInText: `${bbAud(unrecIn)} in`,
    unrecOutText: `${bbAud(unrecOut)} out`,
    unrecSubText: `${unrecOldest ? `Oldest ${String(unrecOldest.u.oldestText ?? '').replace(/^[A-Za-z]{3} /, '')} · ` : ''}net ${bbSigned(unrecNet)}`,
    unrecNote:
      'In the Xero balance but not yet matched to a bank statement line, so they can explain a difference from your bank. Xero cannot show the bank balance itself.',
    unrecAllMatchedNote:
      'Xero cannot show the bank balance itself, so any difference from your bank would be lines the bank feed has not brought in yet.',
    unrecRows,
    unrecShowRows: unrecAllRows.length > 1,
    unrecMoreText: unrecMore > 0 ? `+ ${unrecMore} more ${unrecMore === 1 ? 'account' : 'accounts'}` : '',
    unrecHasMore: unrecMore > 0,

    // Footer
    checkText: adds
      ? `Transactions add up to the difference (${bbBalance(opening)} → ${bbBalance(closing)})`
      : `Transactions do not add up to the difference (${bbBalance(allTotal)} listed against ${bbSigned(difference)})`,
    checkTone: adds ? 'success' : 'warning',
    checkIcon: adds ? 'CircleCheck' : 'TriangleAlert',
    truncated: summary.transactionsTruncated === true,
    updatedText: String(summary.updatedText ?? ''),
    xeroUrl: String(summary.xeroUrl ?? 'https://go.xero.com/Bank/BankAccounts.aspx'),
  };
};

/**
 * The override CSV after setting or clearing one account's threshold. Same
 * reason as bbToggle: the spec has no map arithmetic, so the edit is computed
 * where the parsing already lives.
 */
const bank_balance_set_override: ComputedFunction = (args) => {
  const map = bbParseOv(args.overrides);
  const id = String(args.accountId ?? '').trim();
  if (!id) return String(args.overrides ?? '');
  const value = bbNum(args.value);
  if (value > 0) map[id] = value;
  else delete map[id];
  return Object.entries(map)
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
};


// ── bank_balance_range ───────────────────────────────────────────────
// One end of a named period, as YYYY-MM-DD, for the Bank Balance Change
// tile's period chips. 'today' returns "" at both ends so the connector
// falls back to its own today-vs-previous-business-day default rather than
// the browser's idea of the date.
//
// Args: { preset: 'today'|'week'|'month', part: 'from'|'to' }
const bank_balance_range: ComputedFunction = (args) => {
  const preset = String(args.preset ?? 'today');
  if (preset === 'today') return '';
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  if (String(args.part ?? 'from') === 'to') return iso(today);
  if (preset === 'week') return iso(today - 6 * 86400000);
  if (preset === 'month') return iso(Date.UTC(now.getFullYear(), now.getMonth(), 1));
  return '';
};

// ── Calculations moved from our Xero server ──────────────────────────
// Each block below is one module of our Xero server (myhub-mcp-servers,
// xero-accounting/api/*.ts) moved here line for line, in its own function
// scope, so these tiles no longer need that server. Only the reads changed:
// `client.get(path, query)` now goes through the host's isolated tool calls
// (`ctx.tools`) on the Xero API connector. The server's tests moved with the
// code (scripts/xero-*.test.ts).

/** The reads a calculation makes, as our server's Xero client offered them. */
interface CalcClient {
  get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
  getReport<T>(name: string, params?: Record<string, unknown>): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
}

/** Our server's Xero paths as Xero API connector operations. */
const CALC_OPERATIONS: Record<string, string> = {
  '/Organisation': 'get_organisation',
  '/Accounts': 'list_accounts',
  '/BankTransactions': 'list_bank_transactions',
  '/BankTransfers': 'list_bank_transfers',
  '/Payments': 'list_payments',
  '/Invoices': 'list_invoices',
  '/Contacts': 'list_contacts',
};
const CALC_REPORTS: Record<string, string> = { BankSummary: 'get_bank_summary', TrialBalance: 'get_trial_balance' };

/** Reads in flight at once for one calculation. Xero allows 5 per organisation, shared with other tiles. */
const CALC_MAX_IN_FLIGHT = 3;

type CalcRead = <T>(connector: string, operation: string, args: Record<string, unknown>) => Promise<T>;

/** One calculation's reads over one isolated tool session. A refused or failed read throws. */
function calcReader(tools: PluginToolSession): CalcRead {
  let inFlight = 0;
  const waiting: Array<() => void> = [];
  return async <T,>(connector: string, operation: string, args: Record<string, unknown>): Promise<T> => {
    if (inFlight >= CALC_MAX_IN_FLIGHT) await new Promise<void>((go) => waiting.push(go));
    else inFlight++;
    try {
      const reply = await tools.call(connector, operation, args);
      if (!reply.ok) throw new Error(reply.error);
      return reply.data as T;
    } finally {
      // Hand the place straight to the next read in line, if there is one.
      const next = waiting.shift();
      if (next) next();
      else inFlight--;
    }
  };
}

/** Our accounting server's Xero client, on the Xero API connector. */
function calcClient(reader: CalcRead): CalcClient {
  const read = <T,>(operation: string, args: Record<string, unknown>) => reader<T>('xero-api', operation, args);
  return {
    get: <T,>(path: string, query: Record<string, unknown> = {}) => {
      const history = path.match(/^\/([A-Za-z]+)\/([^/]+)\/History$/);
      if (history) return read<T>('list_history', { hostType: history[1], hostId: history[2] });
      const invoice = path.match(/^\/Invoices\/([^/]+)$/);
      if (invoice) return read<T>('get_invoice', { invoiceId: invoice[1] });
      const operation = CALC_OPERATIONS[path];
      if (!operation) return Promise.reject(new Error(`No Xero API operation for ${path}`));
      // The connector spells Xero's `IDs` filter `ids`.
      const { IDs, ...rest } = query;
      return read<T>(operation, IDs === undefined ? rest : { ...rest, ids: IDs });
    },
    getReport: <T,>(name: string, query: Record<string, unknown> = {}) => {
      const operation = CALC_REPORTS[name];
      if (!operation) return Promise.reject(new Error(`No Xero API operation for the ${name} report`));
      return read<T>(operation, query);
    },
    post: <T,>(path: string, body: unknown) => {
      // Our server wrapped one new invoice as { Invoices: [invoice] }; the connector sends the invoice itself.
      const invoices = (body as { Invoices?: unknown[] } | null)?.Invoices;
      if (path === '/Invoices' && Array.isArray(invoices) && invoices.length === 1) {
        return read<T>('create_invoice', { invoice: invoices[0] });
      }
      return Promise.reject(new Error(`No Xero API operation for a write to ${path}`));
    },
  };
}

/** The reads a payroll calculation makes, as our payroll server's Xero client offered them. */
interface PayrollCalcClient {
  get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
}

/** Our payroll server's Xero paths as Xero Payroll AU API connector operations. */
const PAYROLL_OPERATIONS: Record<string, string> = {
  '/Employees': 'list_employees',
  '/LeaveApplications': 'list_leave_applications',
  '/PayItems': 'list_pay_items',
  '/PayRuns': 'list_pay_runs',
  '/Timesheets': 'list_timesheets',
};
/** One record by id: first path part → [operation, the input that takes the id]. */
const PAYROLL_SINGLE: Record<string, [string, string]> = {
  Employees: ['get_employee', 'employeeId'],
  PayRuns: ['get_pay_run', 'payRunId'],
  Payslip: ['get_payslip', 'payslipId'],
};

/** Our payroll server's Xero client, on the Xero Payroll AU API connector. */
function payrollCalcClient(reader: CalcRead): PayrollCalcClient {
  const read = <T,>(operation: string, args: Record<string, unknown>) => reader<T>('xero-payroll-au-api', operation, args);
  return {
    get: <T,>(path: string, query: Record<string, unknown> = {}) => {
      const single = path.match(/^\/([A-Za-z]+)\/([^/]+)$/);
      if (single && PAYROLL_SINGLE[single[1]]) {
        const [operation, input] = PAYROLL_SINGLE[single[1]];
        return read<T>(operation, { [input]: single[2] });
      }
      const operation = PAYROLL_OPERATIONS[path];
      if (!operation) return Promise.reject(new Error(`No Xero Payroll AU API operation for ${path}`));
      return read<T>(operation, query);
    },
  };
}

/** The moved modules by name, for their tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const xeroCalc: Record<string, any> = {};
/** What `xero_calc_load` can work out: calc name → run it on a client. */
const XERO_CALCS: Record<
  string,
  (client: CalcClient, args: Record<string, unknown>, payroll: PayrollCalcClient) => Promise<unknown>
> = {};

// rate-variance.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const rateVariance = (() => {
  // -- Config -------------------------------------------------------------------

  /** Lines within ±TOLERANCE_PCT of the usual rate count as "within". */
  const TOLERANCE_PCT = 5;
  /** Bills dated in the last RECENT_DAYS are checked against the baseline. */
  const RECENT_DAYS = 30;
  /** Baseline = median unit price over the BASELINE_MONTHS before the recent window. */
  const BASELINE_MONTHS = 6;
  /** A supplier + item needs at least this many baseline lines to be compared. */
  const MIN_BASELINE_LINES = 2;
  const MAX_PAGES = 10;
  const DAY_MS = 86_400_000;

  // -- Helpers ------------------------------------------------------------------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatTime(d: Date): string {
    const h = d.getHours() % 12 || 12;
    const m = String(d.getMinutes()).padStart(2, "0");
    const ampm = d.getHours() >= 12 ? "PM" : "AM";
    return `${h}:${m} ${ampm}`;
  }

  function median(values: number[]): number {
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  /** "+18.0%" / "−4.0%" (true minus sign) / "0.0%" */
  function signedPct(n: number): string {
    const v = round2(n);
    const abs = Math.abs(v).toFixed(1);
    return v > 0 ? `+${abs}%` : v < 0 ? `−${abs}%` : `${abs}%`;
  }

  /** "+A$432.00" / "−A$24.00" */
  function signedCurrency(n: number): string {
    const v = round2(n);
    const abs = Math.abs(v).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return v > 0 ? `+A$${abs}` : v < 0 ? `−A$${abs}` : `A$${abs}`;
  }

  function lineKey(contactId: string, line: Record<string, unknown>): string | null {
    const code = String(line.ItemCode ?? "").trim().toLowerCase();
    const desc = String(line.Description ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const item = code || desc;
    return contactId && item ? `${contactId}|${item}` : null;
  }

  function lineLabel(line: Record<string, unknown>): string {
    const desc = String(line.Description ?? "").split("\n")[0].trim();
    return desc || String(line.ItemCode ?? "").trim();
  }

  // -- Core ---------------------------------------------------------------------

  interface RateVarianceLine {
    id: string;
    contactName: string;
    itemLabel: string;
    invoiceNumber: string;
    quantity: number;
    billedUnit: number;
    usualUnit: number;
    variancePct: number;
    variancePctText: string;
    impact: number;
    impactText: string;
    status: "above" | "below" | "within";
    reviewUrl: string;
  }

  /**
   * Compare each supplier + item billed in the recent window against its
   * baseline median unit price. Pure — exported for tests.
   *
   * `invoices` are Xero ACCPAY invoices with LineItems (any status except
   * DRAFT / DELETED / VOIDED). Multiple recent lines for the same supplier +
   * item are combined into one quantity-weighted billed rate.
   */
  function computeRateVariance(
    invoices: Array<Record<string, unknown>>,
    now: Date,
  ): {
    lines: RateVarianceLine[];
    summary: {
      overAmount: number;
      aboveCount: number;
      belowCount: number;
      withinCount: number;
      compared: number;
      tolerancePct: number;
      summaryText: string;
    };
  } {
    const recentStart = now.getTime() - RECENT_DAYS * DAY_MS;
    const baselineStart = new Date(recentStart);
    baselineStart.setUTCMonth(baselineStart.getUTCMonth() - BASELINE_MONTHS);

    const baseline = new Map<string, number[]>();
    const recent = new Map<string, {
      contactName: string; itemLabel: string; qty: number; amount: number;
      invoiceNumber: string; invoiceId: string; date: number;
    }>();

    for (const inv of invoices) {
      const date = parseXeroDate(inv.Date)?.getTime();
      if (date === undefined || date > now.getTime() || date < baselineStart.getTime()) continue;
      const contact = inv.Contact as Record<string, unknown> | undefined;
      const contactId = String(contact?.ContactID ?? "");
      const lines = (inv.LineItems as Array<Record<string, unknown>> | undefined) ?? [];
      for (const line of lines) {
        const key = lineKey(contactId, line);
        const unit = Number(line.UnitAmount);
        const qty = Number(line.Quantity ?? 1) || 1;
        if (!key || !Number.isFinite(unit) || unit <= 0 || qty <= 0) continue;

        if (date < recentStart) {
          const arr = baseline.get(key) ?? [];
          arr.push(unit);
          baseline.set(key, arr);
        } else {
          const r = recent.get(key) ?? {
            contactName: String(contact?.Name ?? "Unknown"), itemLabel: lineLabel(line),
            qty: 0, amount: 0, invoiceNumber: "", invoiceId: "", date: 0,
          };
          r.qty += qty;
          r.amount += unit * qty;
          if (date >= r.date) {
            r.date = date;
            r.invoiceNumber = String(inv.InvoiceNumber ?? inv.Reference ?? "");
            r.invoiceId = String(inv.InvoiceID ?? "");
          }
          recent.set(key, r);
        }
      }
    }

    const lines: RateVarianceLine[] = [];
    for (const [key, r] of recent) {
      const history = baseline.get(key);
      if (!history || history.length < MIN_BASELINE_LINES) continue;
      const usual = median(history);
      const billedUnit = r.amount / r.qty;
      const variancePct = ((billedUnit - usual) / usual) * 100;
      const impact = (billedUnit - usual) * r.qty;
      const status = variancePct > TOLERANCE_PCT ? "above" : variancePct < -TOLERANCE_PCT ? "below" : "within";
      lines.push({
        id: key,
        contactName: r.contactName,
        itemLabel: r.itemLabel,
        invoiceNumber: r.invoiceNumber,
        quantity: round2(r.qty),
        billedUnit: round2(billedUnit),
        usualUnit: round2(usual),
        variancePct: round2(variancePct),
        variancePctText: signedPct(variancePct),
        impact: round2(impact),
        impactText: signedCurrency(impact),
        status,
        reviewUrl: r.invoiceId
          ? `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=${r.invoiceId}`
          : "https://go.xero.com",
      });
    }

    // Biggest $ impact first, over or under
    lines.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

    const above = lines.filter(l => l.status === "above");
    const aboveCount = above.length;
    const belowCount = lines.filter(l => l.status === "below").length;
    const withinCount = lines.filter(l => l.status === "within").length;
    const overAmount = round2(above.reduce((s, l) => s + l.impact, 0));

    return {
      lines,
      summary: {
        overAmount,
        aboveCount,
        belowCount,
        withinCount,
        compared: lines.length,
        tolerancePct: TOLERANCE_PCT,
        summaryText:
          `${aboveCount} ${aboveCount === 1 ? "line" : "lines"} above · ` +
          `${withinCount} within ±${TOLERANCE_PCT}%`,
      },
    };
  }

  // -- Main ---------------------------------------------------------------------

  /**
   * Rate-Variance Check: flag supplier bill lines billed above (or below) the
   * supplier's usual rate for the same item.
   *
   * Fetches ACCPAY invoices (not DRAFT / DELETED / VOIDED) dated within the
   * baseline + recent window. Paged requests return full LineItems.
   */
  async function listXeroRateVariance(client: CalcClient, now = new Date()): Promise<unknown> {
    const from = new Date(now.getTime() - RECENT_DAYS * DAY_MS);
    from.setUTCMonth(from.getUTCMonth() - BASELINE_MONTHS);
    const where =
      'Type=="ACCPAY"&&Status!="DRAFT"&&Status!="DELETED"&&Status!="VOIDED"' +
      `&&Date>=DateTime(${from.getUTCFullYear()},${from.getUTCMonth() + 1},${from.getUTCDate()})`;

    const [orgResult, invoices] = await Promise.all([
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
      (async () => {
        const all: Array<Record<string, unknown>> = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          const res = await client.get<{ Invoices?: Array<Record<string, unknown>> }>(
            "/Invoices", { where, page },
          );
          const batch = res.Invoices ?? [];
          all.push(...batch);
          if (batch.length < 100) break;
        }
        return all;
      })(),
    ]);

    const shortCode = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl = shortCode
      ? `https://go.xero.com/app/${shortCode}/bills/list/all`
      : "https://go.xero.com";

    return {
      billsUrl,
      ...computeRateVariance(invoices, now),
      baselineText: `Baseline: ${BASELINE_MONTHS}-month median per supplier + item`,
      updatedTime: formatTime(now),
    };
  }

  return { TOLERANCE_PCT, RECENT_DAYS, BASELINE_MONTHS, MIN_BASELINE_LINES, parseXeroDate, median, lineKey, computeRateVariance, listXeroRateVariance };
})();
xeroCalc.rateVariance = rateVariance;
XERO_CALCS['rate_variance'] = (client) => rateVariance.listXeroRateVariance(client, new Date());

// bank-detail-check.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const bankDetailCheck = (() => {
  // -- Helpers ------------------------------------------------------------------

  /** Extract BSB (6 digits) and account number from Xero's free-text BankAccountDetails. */
  function parseBankDetails(raw: string | undefined | null): { bsb: string; account: string } | null {
    if (!raw?.trim()) return null;
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 10) return null;
    const bsb     = digits.slice(0, 6);
    const account = digits.slice(6, 15);
    if (account.length < 4) return null;
    return { bsb, account };
  }

  /** Bills checked for a capture source (one History call each — Xero allows 60/min). */
  const MAX_SOURCE_LOOKUPS = 50;
  const SOURCE_LOOKUP_CONCURRENCY = 4;

  /**
   * Which app put a bill into Xero, from its History records — e.g. "Dext",
   * "Hubdoc", "Workspace". Xero writes "Received through the Xero API from
   * <App>" on create, and "Attached the file … using <App>" for the source
   * document. Returns null for bills keyed in by hand.
   */
  function sourceFromHistory(records: Array<Record<string, unknown>> | undefined): string | null {
    for (const r of records ?? []) {
      const m = String(r.Details ?? "").match(/Received through the Xero API from\s+(.+?)\.?\s*$/i);
      if (m) return m[1].trim();
    }
    for (const r of records ?? []) {
      const m = String(r.Details ?? "").match(/through the Xero API using\s+(.+?)\.?\s*$/i);
      if (m) return m[1].trim();
    }
    return null;
  }

  /**
   * Capture source per InvoiceID. Only bills with attachments are looked up:
   * Dext and Hubdoc always attach the source document. Best-effort — a failed
   * lookup leaves the bill without a source rather than failing the tile.
   */
  async function lookupSources(
    client: CalcClient,
    invoices: Array<Record<string, unknown>>,
  ): Promise<Map<string, string>> {
    const ids = invoices
      .filter(inv => inv.HasAttachments === true && inv.InvoiceID)
      .map(inv => String(inv.InvoiceID))
      .slice(0, MAX_SOURCE_LOOKUPS);
    const sources = new Map<string, string>();
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++];
        try {
          const res = await client.get<{ HistoryRecords?: Array<Record<string, unknown>> }>(`/Invoices/${id}/History`);
          const source = sourceFromHistory(res.HistoryRecords);
          if (source) sources.set(id, source);
        } catch (err) {
          console.warn(`[xero bank-detail-check] history lookup failed for ${id}:`, err instanceof Error ? err.message : err);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(SOURCE_LOOKUP_CONCURRENCY, ids.length) }, worker));
    return sources;
  }

  function formatTime(d: Date): string {
    const h = d.getHours() % 12 || 12;
    const m = String(d.getMinutes()).padStart(2, "0");
    const ampm = d.getHours() >= 12 ? "PM" : "AM";
    return `${h}:${m} ${ampm}`;
  }

  // -- Main ---------------------------------------------------------------------

  /**
   * Fetch AUTHORISED ACCPAY invoices and cross-reference each supplier's
   * BankAccountDetails from the Xero contact record.
   *
   * Returns bills classified as:
   *   mismatch    - contact has bank details but they can't be parsed as BSB + account
   *   cant_verify - contact has NO bank details on file
   *   verified    - contact has valid BSB + account on file
   *
   * Sorted: mismatch first (danger), then cant_verify (warning), then verified.
   * Each bill includes a reviewUrl deep link to the bill in Xero.
   */
  async function listXeroBankDetailCheck(client: CalcClient): Promise<unknown> {
    const [invResult, orgResult] = await Promise.all([
      client.get<{ Invoices?: Array<Record<string, unknown>> }>(
        "/Invoices",
        { where: 'Type=="ACCPAY"&&Status=="AUTHORISED"', page: 1 },
      ),
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
    ]);

    const rawInvoices = invResult.Invoices ?? [];
    const shortCode   = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl    = shortCode
      ? `https://go.xero.com/app/${shortCode}/bills/list/all`
      : "https://go.xero.com";

    if (rawInvoices.length === 0) {
      return {
        billsUrl,
        bills: [],
        summary: { total: 0, verified: 0, cantVerify: 0, mismatch: 0 },
        updatedTime: formatTime(new Date()),
      };
    }

    const contactIds = [
      ...new Set(
        rawInvoices
          .map(inv => (inv.Contact as Record<string, string> | undefined)?.ContactID)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const bankRawMap = new Map<string, string | null>();
    for (let i = 0; i < contactIds.length; i += 200) {
      const batch = contactIds.slice(i, i + 200);
      const contactResult = await client.get<{ Contacts?: Array<Record<string, unknown>> }>(
        "/Contacts",
        { ids: batch.join(","), summaryOnly: false },
      );
      for (const c of contactResult.Contacts ?? []) {
        bankRawMap.set(
          c.ContactID as string,
          (c.BankAccountDetails as string | undefined) ?? null,
        );
      }
    }

    const sources = await lookupSources(client, rawInvoices);

    let verified   = 0;
    let cantVerify = 0;
    let mismatch   = 0;

    const bills = rawInvoices.map(inv => {
      const contact       = inv.Contact as Record<string, string> | undefined;
      const contactId     = contact?.ContactID ?? "";
      const contactName   = contact?.Name       ?? "Unknown";
      const invoiceNumber = (inv.InvoiceNumber as string) || "";
      const invoiceId     = (inv.InvoiceID     as string) || "";
      const amountDue     = (inv.AmountDue     as number)  ?? 0;
      const currencyCode  = (inv.CurrencyCode  as string)  || "AUD";
      const rawBankStr    = bankRawMap.get(contactId) ?? null;
      const parsed        = parseBankDetails(rawBankStr);

      let status: string;
      let tone: string;
      let badgeTone: string;
      let bankBadge: string;
      let metaLine: string;

      if (!rawBankStr) {
        status    = "cant_verify";
        tone      = "warning";
        badgeTone = "warning";
        bankBadge = "Missing on contact";
        metaLine  = `${invoiceNumber} | No bank details on Xero contact`;
        cantVerify++;
      } else if (!parsed) {
        status    = "mismatch";
        tone      = "danger";
        badgeTone = "danger";
        bankBadge = "Mismatch";
        metaLine  = `${invoiceNumber} | Bank details on contact are unparseable`;
        mismatch++;
      } else {
        status    = "verified";
        tone      = "success";
        badgeTone = "success";
        bankBadge = "Verified";
        metaLine  = `${invoiceNumber} | **${parsed.account.slice(-4)} on file in Xero`;
        verified++;
      }

      const reviewUrl = shortCode && contactId
        ? `https://go.xero.com/app/${shortCode}/contacts/${contactId}`
        : billsUrl;

      const source = sources.get(invoiceId) ?? null;

      return {
        id: invoiceId || contactId,
        invoiceNumber,
        contactName,
        amountDue,
        currencyCode,
        status,
        tone,
        badgeTone,
        bankBadge,
        metaLine,
        reviewUrl,
        needsReview: status !== "verified",
        /** App that put the bill into Xero ("Dext", "Hubdoc", …), null if keyed in */
        source,
        sourceLabel: source ? `via ${source}` : null,
      };
    });

    // Sort: mismatch first (most urgent), then cant_verify, then verified
    const statusOrder: Record<string, number> = { mismatch: 0, cant_verify: 1, verified: 2 };
    bills.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

    return {
      billsUrl,
      bills,
      summary: { total: bills.length, verified, cantVerify, mismatch },
      updatedTime: formatTime(new Date()),
    };
  }

  return { parseBankDetails, sourceFromHistory, listXeroBankDetailCheck };
})();
xeroCalc.bankDetailCheck = bankDetailCheck;
XERO_CALCS['bank_detail_check'] = (client) => bankDetailCheck.listXeroBankDetailCheck(client);

// ready-to-pay.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const readyToPay = (() => {
  const { parseBankDetails } = bankDetailCheck;
  const { BASELINE_MONTHS, MIN_BASELINE_LINES, TOLERANCE_PCT, lineKey, median, parseXeroDate } = rateVariance;
  // -- Config -------------------------------------------------------------------

  /** Bills due today (incl. overdue) through today + WINDOW_DAYS - 1 are in scope. */
  const WINDOW_DAYS = 7;
  /** Calendar used for "today" and the day strip. */
  const TIME_ZONE = "Australia/Sydney";
  const MAX_PAGES = 10;
  const DAY_MS = 86_400_000;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // -- Helpers ------------------------------------------------------------------

  /** UTC-midnight timestamp of the calendar date `d` falls on in TIME_ZONE. */
  function localDay(d: Date): number {
    const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d).split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  }

  /** Xero dates are calendar dates at UTC midnight — normalise to that day. */
  function xeroDay(raw: unknown): number | null {
    const d = parseXeroDate(raw);
    return d ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : null;
  }

  /** dd-Mmm-yy */
  function formatDay(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getUTCDate()).padStart(2, "0")}-${MONTHS[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  /** A$1,234.50 */
  function currency(n: number): string {
    return `A$${round2(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** A$2.5k — compact label for the day strip */
  function compactCurrency(n: number): string {
    return `A$${(n / 1000).toFixed(1)}k`;
  }

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  // -- Core ---------------------------------------------------------------------

  type HeldReason = "not_approved" | "bank" | "rate";
  const REASON_LABEL: Record<HeldReason, string> = {
    not_approved: "not approved",
    bank: "bank",
    rate: "rate",
  };

  interface ReadyToPayBill {
    id: string;
    contactName: string;
    invoiceNumber: string;
    amountDue: number;
    amountText: string;
    dueDate: string;
    ready: boolean;
    reasons: HeldReason[];
    /** "✕ bank · ✕ rate" */
    reasonText: string;
    reviewUrl: string;
  }

  /**
   * Classify bills awaiting payment and lay out the week strip. Pure —
   * exported for tests.
   *
   * `unpaid`: ACCPAY bills that are AUTHORISED or SUBMITTED with LineItems.
   * `history`: ACCPAY bills (not DRAFT / DELETED / VOIDED) for the rate baseline.
   * `bankDetails`: ContactID → raw BankAccountDetails.
   *
   * A bill is ready when it passes every check:
   *   approved — Status is AUTHORISED (SUBMITTED = awaiting approval)
   *   bank     — the supplier contact has a parseable BSB + account
   *   rate     — no line is billed more than TOLERANCE_PCT above the median unit
   *              price of that supplier + item over the BASELINE_MONTHS before
   *              the bill's date (needs MIN_BASELINE_LINES earlier lines)
   */
  function computeReadyToPay(
    unpaid: Array<Record<string, unknown>>,
    history: Array<Record<string, unknown>>,
    bankDetails: Map<string, string | null>,
    now: Date,
  ) {
    const today = localDay(now);
    const lastDay = today + (WINDOW_DAYS - 1) * DAY_MS;

    // Per supplier + item: every priced line with its bill date
    const priced = new Map<string, Array<{ day: number; unit: number; invoiceId: string }>>();
    for (const inv of history) {
      const day = xeroDay(inv.Date);
      const contactId = String((inv.Contact as Record<string, unknown> | undefined)?.ContactID ?? "");
      if (day === null) continue;
      for (const line of (inv.LineItems as Array<Record<string, unknown>> | undefined) ?? []) {
        const key = lineKey(contactId, line);
        const unit = Number(line.UnitAmount);
        if (!key || !Number.isFinite(unit) || unit <= 0) continue;
        const arr = priced.get(key) ?? [];
        arr.push({ day, unit, invoiceId: String(inv.InvoiceID ?? "") });
        priced.set(key, arr);
      }
    }

    const rateFlagged = (inv: Record<string, unknown>, contactId: string): boolean => {
      const day = xeroDay(inv.Date);
      if (day === null) return false;
      const from = new Date(day);
      from.setUTCMonth(from.getUTCMonth() - BASELINE_MONTHS);
      for (const line of (inv.LineItems as Array<Record<string, unknown>> | undefined) ?? []) {
        const key = lineKey(contactId, line);
        const unit = Number(line.UnitAmount);
        if (!key || !Number.isFinite(unit) || unit <= 0) continue;
        const base = (priced.get(key) ?? [])
          .filter(p => p.invoiceId !== inv.InvoiceID && p.day < day && p.day >= from.getTime())
          .map(p => p.unit);
        if (base.length < MIN_BASELINE_LINES) continue;
        if (unit > median(base) * (1 + TOLERANCE_PCT / 100)) return true;
      }
      return false;
    };

    const bills: Array<ReadyToPayBill & { dueDay: number }> = [];
    for (const inv of unpaid) {
      const amountDue = Number(inv.AmountDue ?? 0);
      const dueDay = xeroDay(inv.DueDate) ?? xeroDay(inv.Date);
      if (!(amountDue > 0) || dueDay === null || dueDay > lastDay) continue;
      const contact = inv.Contact as Record<string, unknown> | undefined;
      const contactId = String(contact?.ContactID ?? "");

      const reasons: HeldReason[] = [];
      if (inv.Status !== "AUTHORISED") reasons.push("not_approved");
      if (!parseBankDetails(bankDetails.get(contactId) ?? null)) reasons.push("bank");
      if (rateFlagged(inv, contactId)) reasons.push("rate");

      const invoiceId = String(inv.InvoiceID ?? "");
      bills.push({
        id: invoiceId,
        contactName: String(contact?.Name ?? "Unknown"),
        invoiceNumber: String(inv.InvoiceNumber ?? ""),
        amountDue: round2(amountDue),
        amountText: currency(amountDue),
        dueDate: formatDay(dueDay),
        dueDay,
        ready: reasons.length === 0,
        reasons,
        reasonText: reasons.map(r => `✕ ${REASON_LABEL[r]}`).join(" · "),
        reviewUrl: invoiceId ? `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=${invoiceId}` : "https://go.xero.com",
      });
    }
    bills.sort((a, b) => a.dueDay - b.dueDay || b.amountDue - a.amountDue);

    const ready = bills.filter(b => b.ready);
    const held = bills.filter(b => !b.ready).sort((a, b) => b.amountDue - a.amountDue);
    const readyAmount = round2(ready.reduce((s, b) => s + b.amountDue, 0));
    const heldAmount = round2(held.reduce((s, b) => s + b.amountDue, 0));

    // Week strip — ready bills only. Columns are today plus the business days in
    // the window. Overdue bills count today; a bill due on a weekend counts on
    // the business day before it (never before today), so it isn't paid late.
    const isWeekend = (ts: number) => [0, 6].includes(new Date(ts).getUTCDay());
    const columns = Array.from({ length: WINDOW_DAYS }, (_, i) => today + i * DAY_MS)
      .filter((day, i) => i === 0 || !isWeekend(day));
    const columnFor = (dueDay: number) => {
      let col = 0;
      for (let i = 0; i < columns.length; i++) if (columns[i] <= dueDay) col = i;
      return col;
    };
    const days = columns.map((day, i) => {
      const dayBills = ready.filter(b => columnFor(b.dueDay) === i);
      const amount = round2(dayBills.reduce((s, b) => s + b.amountDue, 0));
      return {
        key: formatDay(day),
        dayLabel: WEEKDAYS[new Date(day).getUTCDay()],
        subLabel: i === 0 ? "Today" : dayBills.length ? plural(dayBills.length, "bill") : "–",
        count: dayBills.length,
        amount,
        amountText: dayBills.length ? compactCurrency(amount) : "–",
        isToday: i === 0,
        pct: 0,
      };
    });
    const maxDay = Math.max(0, ...days.map(d => d.amount));
    for (const d of days) d.pct = maxDay > 0 ? Math.round((d.amount / maxDay) * 100) : 0;

    const strip = (b: ReadyToPayBill & { dueDay: number }): ReadyToPayBill => {
      const { dueDay: _dueDay, ...rest } = b;
      return rest;
    };

    return {
      summary: {
        readyCount: ready.length,
        totalCount: bills.length,
        readyAmount,
        heldCount: held.length,
        heldAmount,
        readyOfTotalText: `${ready.length}/${bills.length}`,
        readySubtitle: `${plural(ready.length, "bill")} cleared all checks`,
        heldTitle: `Held back · ${plural(held.length, "bill")} · ${currency(heldAmount)}`,
        rangeText: `${formatDay(today)} – ${formatDay(lastDay)}`,
        /** Number of day-strip columns (today + business days) */
        dayCount: days.length,
        checksText: "Checks: approved · bank details · rate",
        /** Donut segments for the tile's ready ring */
        ringSegments: [
          { label: "Ready", value: ready.length, tone: "success" },
          { label: "Held back", value: held.length, tone: "destructive" },
        ],
      },
      days,
      readyBills: ready.map(strip),
      heldBills: held.map(strip),
    };
  }

  // -- Main ---------------------------------------------------------------------

  async function pagedInvoices(client: CalcClient, where: string): Promise<Array<Record<string, unknown>>> {
    const all: Array<Record<string, unknown>> = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await client.get<{ Invoices?: Array<Record<string, unknown>> }>("/Invoices", { where, page });
      const batch = res.Invoices ?? [];
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  }

  /**
   * Ready to Pay: bills due in the next 7 days (incl. overdue) split into
   * ready (approved + bank details + rate within tolerance) and held back.
   */
  async function listXeroReadyToPay(client: CalcClient, now = new Date()): Promise<unknown> {
    const from = new Date(now.getTime() - 30 * DAY_MS);
    from.setUTCMonth(from.getUTCMonth() - BASELINE_MONTHS);

    const [orgResult, unpaid, history] = await Promise.all([
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
      pagedInvoices(client, 'Type=="ACCPAY"&&(Status=="AUTHORISED"||Status=="SUBMITTED")'),
      pagedInvoices(
        client,
        'Type=="ACCPAY"&&Status!="DRAFT"&&Status!="DELETED"&&Status!="VOIDED"' +
          `&&Date>=DateTime(${from.getUTCFullYear()},${from.getUTCMonth() + 1},${from.getUTCDate()})`,
      ),
    ]);

    const contactIds = [
      ...new Set(
        unpaid
          .map(inv => (inv.Contact as Record<string, string> | undefined)?.ContactID)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const bankDetails = new Map<string, string | null>();
    for (let i = 0; i < contactIds.length; i += 200) {
      const res = await client.get<{ Contacts?: Array<Record<string, unknown>> }>(
        "/Contacts",
        { ids: contactIds.slice(i, i + 200).join(","), summaryOnly: false },
      );
      for (const c of res.Contacts ?? []) {
        bankDetails.set(c.ContactID as string, (c.BankAccountDetails as string | undefined) ?? null);
      }
    }

    const shortCode = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl = shortCode
      ? `https://go.xero.com/app/${shortCode}/bills/list/all`
      : "https://go.xero.com";

    return { billsUrl, ...computeReadyToPay(unpaid, history, bankDetails, now) };
  }

  return { WINDOW_DAYS, TIME_ZONE, computeReadyToPay, listXeroReadyToPay };
})();
xeroCalc.readyToPay = readyToPay;
XERO_CALCS['ready_to_pay'] = (client) => readyToPay.listXeroReadyToPay(client, new Date());

// bill-validation.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const billValidation = (() => {
  const { parseXeroDate } = rateVariance;
  // -- Config -------------------------------------------------------------------

  /** Two bills for the same supplier and amount this many days apart look like a duplicate. */
  const DUPLICATE_WINDOW_DAYS = 7;
  /** A bill dated more than this far in the past is flagged for review. */
  const STALE_DAYS = 365;
  /** Tolerance for money comparisons. */
  const CENTS = 0.02;
  const DAY_MS = 86_400_000;
  const MAX_PAGES = 10;

  // -- ABN ----------------------------------------------------------------------

  /**
   * Validate an Australian Business Number using the ATO's checksum:
   * subtract 1 from the first digit, multiply each digit by its weight,
   * sum, and the total must divide by 89. Catches typos and made-up numbers.
   * It does NOT prove the ABN is registered or active — that needs the ABR
   * Lookup web service.
   */
  function isValidAbn(raw: string | null | undefined): boolean {
    const digits = (raw ?? "").replace(/\s/g, "");
    if (!/^\d{11}$/.test(digits)) return false;
    const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
    let sum = 0;
    for (let i = 0; i < 11; i++) {
      sum += (Number(digits[i]) - (i === 0 ? 1 : 0)) * weights[i];
    }
    return sum % 89 === 0;
  }

  // -- Helpers ------------------------------------------------------------------

  /** Xero calendar date as a UTC-midnight timestamp. */
  function billDay(raw: unknown): number | null {
    const d = parseXeroDate(raw);
    return d ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : null;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  function currency(n: number): string {
    return `A$${round2(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // -- Types --------------------------------------------------------------------

  type CellState = "pass" | "warn" | "fail";
  const RULES = ["DUP", "ABN", "GST", "TOTAL", "DATE", "FILE"] as const;
  type Rule = (typeof RULES)[number];

  interface ValidatedBill {
    id: string;
    contactName: string;
    invoiceNumber: string;
    amountDue: number;
    amountText: string;
    /** Worst cell state on the row. */
    status: CellState;
    /** Per-rule state, e.g. dupState: "fail" — flat so the tile can bind $item. */
    [key: string]: unknown;
    /** "Possible duplicate · No ABN on supplier" — the failing rules, for display. */
    reasonText: string;
    reviewUrl: string;
  }

  // -- Core ---------------------------------------------------------------------

  /**
   * Run the six bill checks. Pure — exported for tests.
   *
   * DUP   — another unpaid bill, same supplier and total, within
   *         DUPLICATE_WINDOW_DAYS, or the same invoice number twice (fail)
   * ABN   — supplier's Xero TaxNumber: valid checksum (pass), present but
   *         invalid (fail), absent (warn)
   * GST   — the line tax amounts must add up to TotalTax (fail), and a bill
   *         with no tax at all is flagged (warn)
   * TOTAL — line amounts must add up: to Total on tax-inclusive bills, to
   *         SubTotal otherwise (fail)
   * DATE  — dated in the future (warn) or older than STALE_DAYS (warn)
   * FILE  — no attached source document (warn)
   */
  function validateBills(
    invoices: Array<Record<string, unknown>>,
    abnByContactId: Map<string, string | null>,
    now: Date,
    shortCode?: string,
  ) {
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    // Group by supplier + total so duplicates can look at their neighbours
    const groups = new Map<string, Array<Record<string, unknown>>>();
    for (const inv of invoices) {
      const contactId = String((inv.Contact as Record<string, unknown> | undefined)?.ContactID ?? "");
      const key = `${contactId}|${round2(Number(inv.Total) || 0).toFixed(2)}`;
      const arr = groups.get(key) ?? [];
      arr.push(inv);
      groups.set(key, arr);
    }
    const numberSeen = new Map<string, number>();
    for (const inv of invoices) {
      const contactId = String((inv.Contact as Record<string, unknown> | undefined)?.ContactID ?? "");
      const num = String(inv.InvoiceNumber ?? "").trim().toLowerCase();
      if (!num) continue;
      const key = `${contactId}|${num}`;
      numberSeen.set(key, (numberSeen.get(key) ?? 0) + 1);
    }

    let passed = 0, warnings = 0, failed = 0;

    const bills = invoices.map(inv => {
      const contact = inv.Contact as Record<string, unknown> | undefined;
      const contactId = String(contact?.ContactID ?? "");
      const invoiceId = String(inv.InvoiceID ?? "");
      const invoiceNumber = String(inv.InvoiceNumber ?? "");
      const total = round2(Number(inv.Total) || 0);
      const subTotal = Number(inv.SubTotal) || 0;
      const totalTax = Number(inv.TotalTax) || 0;
      const inclusive = inv.LineAmountTypes === "Inclusive";
      const lines = (inv.LineItems as Array<Record<string, unknown>> | undefined) ?? [];
      const day = billDay(inv.Date);

      const cells: Record<Rule, { state: CellState; reason: string }> = {
        DUP: { state: "pass", reason: "No other bill like this one" },
        ABN: { state: "pass", reason: "Supplier ABN looks valid" },
        GST: { state: "pass", reason: "GST adds up" },
        TOTAL: { state: "pass", reason: "Line amounts add up" },
        DATE: { state: "pass", reason: "Bill date looks normal" },
        FILE: { state: "pass", reason: "Source document attached" },
      };

      // DUP
      const sameNumber = invoiceNumber
        ? (numberSeen.get(`${contactId}|${invoiceNumber.trim().toLowerCase()}`) ?? 0) > 1
        : false;
      const siblings = (groups.get(`${contactId}|${total.toFixed(2)}`) ?? []).filter(
        o => String(o.InvoiceID ?? "") !== invoiceId,
      );
      const nearby = day === null ? [] : siblings.filter(o => {
        const d = billDay(o.Date);
        return d !== null && Math.abs(d - day) <= DUPLICATE_WINDOW_DAYS * DAY_MS;
      });
      if (sameNumber) {
        cells.DUP = { state: "fail", reason: `Invoice number ${invoiceNumber} is on more than one bill` };
      } else if (nearby.length > 0) {
        cells.DUP = {
          state: "fail",
          reason: `Same supplier and amount as ${plural(nearby.length, "other bill")} within ${DUPLICATE_WINDOW_DAYS} days`,
        };
      }

      // ABN
      const abn = abnByContactId.get(contactId) ?? null;
      if (!abn?.trim()) {
        cells.ABN = { state: "warn", reason: "No ABN recorded on the supplier contact" };
      } else if (!isValidAbn(abn)) {
        cells.ABN = { state: "fail", reason: `ABN ${abn} fails the ATO checksum` };
      }

      // GST
      const lineTax = round2(lines.reduce((s, l) => s + (Number(l.TaxAmount) || 0), 0));
      if (Math.abs(lineTax - round2(totalTax)) > 0.05) {
        cells.GST = {
          state: "fail",
          reason: `Line GST ${currency(lineTax)} does not match the bill's ${currency(totalTax)}`,
        };
      } else if (totalTax === 0 && total > 0) {
        cells.GST = { state: "warn", reason: "No GST on this bill — check if it should have some" };
      }

      // TOTAL
      const lineSum = round2(lines.reduce((s, l) => s + (Number(l.LineAmount) || 0), 0));
      const expected = round2(inclusive ? total : subTotal);
      if (lines.length === 0) {
        cells.TOTAL = { state: "warn", reason: "Bill has no line items" };
      } else if (Math.abs(lineSum - expected) > CENTS) {
        cells.TOTAL = {
          state: "fail",
          reason: `Lines add to ${currency(lineSum)} but the bill ${inclusive ? "total" : "subtotal"} is ${currency(expected)}`,
        };
      }

      // DATE
      if (day === null) {
        cells.DATE = { state: "warn", reason: "Bill has no date" };
      } else if (day > today) {
        cells.DATE = { state: "warn", reason: "Bill is dated in the future" };
      } else if (today - day > STALE_DAYS * DAY_MS) {
        cells.DATE = { state: "warn", reason: `Bill is over ${Math.floor(STALE_DAYS / 365)} year old and still unpaid` };
      }

      // FILE
      if (inv.HasAttachments !== true) {
        cells.FILE = { state: "warn", reason: "No source document attached" };
      }

      const states = RULES.map(r => cells[r].state);
      const status: CellState = states.includes("fail") ? "fail" : states.includes("warn") ? "warn" : "pass";
      status === "fail" ? failed++ : status === "warn" ? warnings++ : passed++;

      const flat: Record<string, unknown> = {};
      for (const r of RULES) {
        flat[`${r.toLowerCase()}State`] = cells[r].state;
        flat[`${r.toLowerCase()}Reason`] = cells[r].reason;
      }

      return {
        id: invoiceId,
        contactName: String(contact?.Name ?? "Unknown"),
        invoiceNumber,
        amountDue: total,
        amountText: currency(total),
        status,
        ...flat,
        reasonText: RULES.filter(r => cells[r].state !== "pass").map(r => cells[r].reason).join(" · "),
        reviewUrl: invoiceId
          ? `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=${invoiceId}`
          : "https://go.xero.com",
      } as ValidatedBill;
    });

    // Problems first, then biggest amount
    const order: Record<CellState, number> = { fail: 0, warn: 1, pass: 2 };
    bills.sort((a, b) => order[a.status] - order[b.status] || b.amountDue - a.amountDue);

    return {
      summary: {
        total: bills.length,
        passed,
        warnings,
        failed,
        checkedText: `${plural(bills.length, "bill")} checked`,
        rules: [...RULES],
      },
      bills,
    };
  }

  // -- Main ---------------------------------------------------------------------

  /**
   * Bill Validation: run six checks over unpaid Xero bills so problems are
   * visible before they are paid.
   */
  async function listXeroBillValidation(client: CalcClient, now = new Date()): Promise<unknown> {
    const [orgResult, invoices] = await Promise.all([
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
      (async () => {
        const all: Array<Record<string, unknown>> = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          const res = await client.get<{ Invoices?: Array<Record<string, unknown>> }>("/Invoices", {
            where: 'Type=="ACCPAY"&&(Status=="AUTHORISED"||Status=="SUBMITTED")',
            page,
          });
          const batch = res.Invoices ?? [];
          all.push(...batch);
          if (batch.length < 100) break;
        }
        return all.filter(i => (Number(i.AmountDue) || 0) > 0);
      })(),
    ]);

    const contactIds = [
      ...new Set(
        invoices
          .map(i => (i.Contact as Record<string, string> | undefined)?.ContactID)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const abnByContactId = new Map<string, string | null>();
    for (let i = 0; i < contactIds.length; i += 200) {
      const res = await client.get<{ Contacts?: Array<Record<string, unknown>> }>("/Contacts", {
        ids: contactIds.slice(i, i + 200).join(","),
        summaryOnly: false,
      });
      for (const c of res.Contacts ?? []) {
        abnByContactId.set(c.ContactID as string, (c.TaxNumber as string | undefined) ?? null);
      }
    }

    const shortCode = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl = shortCode
      ? `https://go.xero.com/app/${shortCode}/bills/list/all`
      : "https://go.xero.com";

    return { billsUrl, ...validateBills(invoices, abnByContactId, now, shortCode) };
  }

  return { DUPLICATE_WINDOW_DAYS, STALE_DAYS, isValidAbn, RULES, validateBills, listXeroBillValidation };
})();
xeroCalc.billValidation = billValidation;
XERO_CALCS['bill_validation'] = (client) => billValidation.listXeroBillValidation(client, new Date());

// hubdoc-captured-bills.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const hubdocCapturedBills = (() => {
  const { sourceFromHistory } = bankDetailCheck;
  const { parseXeroDate } = rateVariance;
  // -- Config -------------------------------------------------------------------

  /** Bills updated in the last WINDOW_DAYS are checked for a Hubdoc capture. */
  const WINDOW_DAYS = 30;
  /** "This week" = captured in the last 7 days. */
  const WEEK_DAYS = 7;
  /** One History call per bill with an attachment — Xero allows 60 calls/min. */
  const MAX_HISTORY_LOOKUPS = 50;
  const HISTORY_CONCURRENCY = 4;
  const DEFAULT_LIMIT = 6;
  const DAY_MS = 86_400_000;
  const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // -- Helpers ------------------------------------------------------------------

  /** 30-Sep-26 — built from UTC parts; Xero dates are calendar dates at UTC midnight. */
  function formatDisplayDate(d: Date): string {
    return `${String(d.getUTCDate()).padStart(2, "0")}-${SHORT_MONTHS[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
  }

  /** Xero's `where` takes DateTime(y,m,d). */
  function xeroDateTime(d: Date): string {
    return `DateTime(${d.getUTCFullYear()},${d.getUTCMonth() + 1},${d.getUTCDate()})`;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  interface Capture {
    source: string;
    capturedAt: Date | null;
  }

  /**
   * Capture source and time for each bill with an attachment, from its History
   * ("Received through the Xero API from Hubdoc."). Best-effort: a failed
   * lookup just leaves that bill out.
   */
  async function lookupCaptures(client: CalcClient, invoices: Array<Record<string, unknown>>): Promise<Map<string, Capture>> {
    const ids = invoices
      .filter(inv => inv.HasAttachments === true && inv.InvoiceID)
      .map(inv => String(inv.InvoiceID))
      .slice(0, MAX_HISTORY_LOOKUPS);
    const out = new Map<string, Capture>();
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++];
        try {
          const res = await client.get<{ HistoryRecords?: Array<Record<string, unknown>> }>(`/Invoices/${id}/History`);
          const records = res.HistoryRecords ?? [];
          const source = sourceFromHistory(records);
          if (!source) continue;
          // Same precedence as sourceFromHistory: the create record, else the
          // "Attached the file … using Hubdoc" record (what Hubdoc writes when it
          // publishes onto an existing bill).
          const capture =
            records.find(r => /Received through the Xero API from/i.test(String(r.Details ?? ""))) ??
            records.find(r => /through the Xero API using/i.test(String(r.Details ?? "")));
          out.set(id, { source, capturedAt: parseXeroDate(capture?.DateUTC) });
        } catch (err) {
          console.warn(`[xero hubdoc] history lookup failed for ${id}:`, err instanceof Error ? err.message : err);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(HISTORY_CONCURRENCY, ids.length) }, worker));
    return out;
  }

  /**
   * Another live bill from the same supplier with the same invoice number, or
   * the same non-zero total — the usual sign a document was captured twice.
   */
  function findDuplicate(inv: Record<string, unknown>, all: Array<Record<string, unknown>>): boolean {
    const contactId = (inv.Contact as Record<string, string> | undefined)?.ContactID;
    if (!contactId) return false;
    const number = String(inv.InvoiceNumber ?? "").trim().toLowerCase();
    const total = Number(inv.Total ?? 0);
    return all.some(other => {
      if (other.InvoiceID === inv.InvoiceID) return false;
      if ((other.Contact as Record<string, string> | undefined)?.ContactID !== contactId) return false;
      const otherNumber = String(other.InvoiceNumber ?? "").trim().toLowerCase();
      if (number && number === otherNumber) return true;
      return total > 0 && Math.abs(Number(other.Total ?? 0) - total) < 0.005;
    });
  }

  // -- Main ---------------------------------------------------------------------

  type CapturedStatus = "ready" | "no_total" | "possible_duplicate";
  const STATUS_LABEL: Record<CapturedStatus, string> = {
    ready: "Ready",
    no_total: "No total",
    possible_duplicate: "Possible dup",
  };
  const STATUS_TONE: Record<CapturedStatus, string> = {
    ready: "success",
    no_total: "warning",
    possible_duplicate: "warning",
  };

  /**
   * Hubdoc captured bills: Xero bills (ACCPAY) updated in the last 30 days whose
   * History shows they were created by Hubdoc. Hubdoc has no public API, so
   * everything here is what Xero knows — not Hubdoc's own source (email, fetch,
   * upload) or supplier auto-fetch status.
   */
  async function listXeroHubdocCapturedBills(
    client: CalcClient,
    opts: { limit?: number } = {},
    now = new Date(),
  ): Promise<unknown> {
    const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
    const [invResult, orgResult] = await Promise.all([
      client.get<{ Invoices?: Array<Record<string, unknown>> }>("/Invoices", {
        where: `Type=="ACCPAY"&&Status!="DELETED"&&Status!="VOIDED"&&UpdatedDateUTC>=${xeroDateTime(since)}`,
        order: "UpdatedDateUTC DESC",
        page: 1,
      }),
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
    ]);

    const invoices = invResult.Invoices ?? [];
    const shortCode = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl = shortCode ? `https://go.xero.com/app/${shortCode}/bills/list/all` : "https://go.xero.com";
    const captures = await lookupCaptures(client, invoices);

    const bills = invoices
      .filter(inv => /hubdoc/i.test(captures.get(String(inv.InvoiceID))?.source ?? ""))
      .map(inv => {
        const id = String(inv.InvoiceID);
        const capture = captures.get(id)!;
        const total = round2(Number(inv.Total ?? 0));
        const status: CapturedStatus = !(total > 0) ? "no_total" : findDuplicate(inv, invoices) ? "possible_duplicate" : "ready";
        const date = parseXeroDate(inv.Date);
        const invoiceNumber = String(inv.InvoiceNumber ?? "").trim();
        const dateDisplay = date ? formatDisplayDate(date) : null;
        return {
          id,
          supplierName: (inv.Contact as Record<string, string> | undefined)?.Name ?? "Unknown supplier",
          invoiceNumber: invoiceNumber || null,
          dateDisplay,
          metaLine: [invoiceNumber || "No invoice #", dateDisplay].filter(Boolean).join(" · "),
          amount: total > 0 ? total : null,
          currencyCode: String(inv.CurrencyCode ?? "AUD"),
          xeroStatus: String(inv.Status ?? ""),
          capturedAt: capture.capturedAt?.toISOString() ?? null,
          status,
          statusLabel: STATUS_LABEL[status],
          statusTone: STATUS_TONE[status],
          reviewUrl: `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=${id}`,
        };
      })
      .sort((a, b) => (b.capturedAt ?? "").localeCompare(a.capturedAt ?? ""));

    const weekAgo = now.getTime() - WEEK_DAYS * DAY_MS;
    const capturedThisWeek = bills.filter(b => b.capturedAt && Date.parse(b.capturedAt) >= weekAgo).length;
    const needReview = bills.filter(b => b.status !== "ready").length;

    return {
      bills: bills.slice(0, opts.limit ?? DEFAULT_LIMIT),
      summary: {
        captured: bills.length,
        capturedThisWeek,
        needReview,
        windowDays: WINDOW_DAYS,
      },
      billsUrl,
    };
  }

  return { WINDOW_DAYS, formatDisplayDate, listXeroHubdocCapturedBills };
})();
xeroCalc.hubdocCapturedBills = hubdocCapturedBills;
XERO_CALCS['hubdoc_captured_bills'] = (client) => hubdocCapturedBills.listXeroHubdocCapturedBills(client, {}, new Date());

// batch-payment.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const batchPayment = (() => {
  // -- Helpers ------------------------------------------------------------------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatDateAu(d: Date): string {
    const dd  = String(d.getUTCDate()).padStart(2, "0");
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()];
    const yy  = String(d.getUTCFullYear()).slice(2);
    return `${dd}-${mon}-${yy}`;
  }

  function formatTime(d: Date): string {
    const h    = d.getHours() % 12 || 12;
    const m    = String(d.getMinutes()).padStart(2, "0");
    const ampm = d.getHours() >= 12 ? "PM" : "AM";
    return `${h}:${m} ${ampm}`;
  }

  /** Extract BSB (6 digits) and account number from Xero's free-text BankAccountDetails. */
  function parseBankDetails(raw: string | undefined | null): { bsb: string; account: string } | null {
    if (!raw?.trim()) return null;
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 10) return null; // BSB (6) + account (>= 4)
    const bsb     = digits.slice(0, 6);
    const account = digits.slice(6, 15);
    if (account.length < 4) return null;
    return { bsb, account };
  }

  // Parse a dd-Mmm-yy string to a timestamp for comparison.
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function parseDdMmmYy(s: string): number {
    const [dd, mmm, yy] = s.split("-");
    const month = MONTHS.indexOf(mmm);
    if (month === -1) return Infinity;
    return Date.UTC(2000 + parseInt(yy, 10), month, parseInt(dd, 10));
  }

  // -- Shared fetch + classify --------------------------------------------------

  interface ClassifiedBill {
    id: string;
    invoiceNumber: string;
    contactName: string;
    amountDue: number;
    currencyCode: string;
    dueDate: string;
    bankStatus: "ready" | "missing" | "mismatch";
    tone: "success" | "warning" | "danger";
    badgeTone: "success" | "warning" | "danger";
    bankBadge: string;
    selected: boolean;
    metaLine: string;
  }

  async function fetchAndClassifyBills(client: CalcClient): Promise<ClassifiedBill[]> {
    const invResult = await client.get<{ Invoices?: Array<Record<string, unknown>> }>(
      "/Invoices",
      { where: 'Type=="ACCPAY"&&Status=="AUTHORISED"', page: 1 },
    );
    const rawInvoices = invResult.Invoices ?? [];

    if (rawInvoices.length === 0) return [];

    const contactIds = [
      ...new Set(
        rawInvoices
          .map(inv => (inv.Contact as Record<string, string> | undefined)?.ContactID)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const contactBankRaw = new Map<string, string | null>();
    for (let i = 0; i < contactIds.length; i += 200) {
      const batch = contactIds.slice(i, i + 200);
      const res = await client.get<{ Contacts?: Array<Record<string, unknown>> }>(
        "/Contacts",
        { ids: batch.join(","), summaryOnly: false },
      );
      for (const c of res.Contacts ?? []) {
        contactBankRaw.set(c.ContactID as string, (c.BankAccountDetails as string | undefined) ?? null);
      }
    }

    const bills: ClassifiedBill[] = rawInvoices.map(inv => {
      const contact       = inv.Contact as Record<string, string> | undefined;
      const contactId     = contact?.ContactID ?? "";
      const contactName   = contact?.Name ?? "Unknown";
      const invoiceNumber = (inv.InvoiceNumber as string) || "";
      const amountDue     = (inv.AmountDue as number) ?? 0;
      const currencyCode  = (inv.CurrencyCode as string) || "AUD";
      const rawBankStr    = contactBankRaw.get(contactId) ?? null;
      const parsed        = parseBankDetails(rawBankStr);
      const dueRaw        = parseXeroDate(inv.DueDate);
      const dueDate       = dueRaw ? formatDateAu(dueRaw) : "N/A";

      let bankStatus: ClassifiedBill["bankStatus"];
      let tone: ClassifiedBill["tone"];
      let badgeTone: ClassifiedBill["badgeTone"];
      let bankBadge: string;
      let selected: boolean;

      if (!rawBankStr) {
        bankStatus = "missing";
        tone       = "warning";
        badgeTone  = "warning";
        bankBadge  = "No bank details";
        selected   = false;
      } else if (!parsed) {
        bankStatus = "mismatch";
        tone       = "danger";
        badgeTone  = "danger";
        bankBadge  = "Bank detail mismatch";
        selected   = false;
      } else {
        bankStatus = "ready";
        tone       = "success";
        badgeTone  = "success";
        bankBadge  = "Ready";
        selected   = true;
      }

      const metaLine = selected
        ? `Due ${dueDate} | ${invoiceNumber}`
        : `Due ${dueDate} | ${invoiceNumber} | ${bankBadge}`;

      return {
        id: (inv.InvoiceID as string) || contactId,
        invoiceNumber,
        contactName,
        amountDue,
        currencyCode,
        dueDate,
        bankStatus,
        tone,
        badgeTone,
        bankBadge,
        selected,
        metaLine,
      };
    });

    // Excluded first, then ready — within each group sort by due date ascending
    bills.sort((a, b) => {
      if (a.selected !== b.selected) return a.selected ? 1 : -1;
      return parseDdMmmYy(a.dueDate) - parseDdMmmYy(b.dueDate);
    });

    return bills;
  }

  // -- Exported tool ------------------------------------------------------------

  /**
   * List AUTHORISED ACCPAY bills pre-classified for a batch payment run:
   * ready (valid BSB + account on Xero contact) vs excluded (missing or
   * invalid bank details). Returns all bills sorted excluded-first (so the
   * ones needing attention surface at the top) — the tile scrolls the list.
   */
  async function listXeroBatchPaymentBills(client: CalcClient): Promise<unknown> {
    const [allBills, orgResult] = await Promise.all([
      fetchAndClassifyBills(client),
      client.get<{ Organisations?: Array<Record<string, unknown>> }>("/Organisation"),
    ]);

    const shortCode = orgResult.Organisations?.[0]?.ShortCode as string | undefined;
    const billsUrl  = shortCode
      ? `https://go.xero.com/app/${shortCode}/bills/list/all`
      : "https://go.xero.com";

    const excludedBills = allBills.filter(b => !b.selected);
    const readyBills    = allBills.filter(b => b.selected);

    const readyAmount = readyBills.reduce((s, b) => s + b.amountDue, 0);
    const totalAmount = allBills.reduce((s, b) => s + b.amountDue, 0);

    // Earliest bill due date across all bills
    const dueDates    = allBills.map(b => b.dueDate).filter(d => d !== "N/A");
    const nextDueDate = dueDates.length > 0
      ? dueDates.reduce((min, d) => parseDdMmmYy(d) < parseDdMmmYy(min) ? d : min)
      : null;

    // Breakdown of why bills are blocked, for the summary "Blocked: N (reason)" text
    const missingCount  = excludedBills.filter(b => b.bankStatus === "missing").length;
    const mismatchCount = excludedBills.filter(b => b.bankStatus === "mismatch").length;
    const reasonParts: string[] = [];
    if (missingCount  > 0) reasonParts.push(`${missingCount} no bank details`);
    if (mismatchCount > 0) reasonParts.push(`${mismatchCount} mismatched`);
    const blockedReason = reasonParts.length > 0 ? reasonParts.join(", ") : null;

    return {
      billsUrl,
      bills: allBills,
      summary: {
        total:            allBills.length,
        totalAmount:      Math.round(totalAmount * 100) / 100,
        readyCount:       readyBills.length,
        readyAmount:      Math.round(readyAmount * 100) / 100,
        excludedCount:    excludedBills.length,
        nextDueDate,
        readyOfTotalText: `${readyBills.length} of ${allBills.length} bills`,
        blockedReason,
      },
      updatedTime: formatTime(new Date()),
    };
  }

  return { listXeroBatchPaymentBills };
})();
xeroCalc.batchPayment = batchPayment;
XERO_CALCS['batch_payment'] = (client) => batchPayment.listXeroBatchPaymentBills(client);

// account-movement.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const accountMovement = (() => {
  // reports.ts getTrialBalance, as on our Xero server.
  const getTrialBalance = (client: CalcClient, args: { date?: string } = {}): Promise<unknown> => client.getReport("TrialBalance", args);
  type Args = { accountCode: string; asOfDate?: string };

  interface TrialBalanceCell {
    Value?: string;
  }
  interface TrialBalanceRow {
    RowType?: string;
    Rows?: TrialBalanceRow[];
    Cells?: TrialBalanceCell[];
  }
  interface TrialBalanceReport {
    Reports?: Array<{ Rows?: TrialBalanceRow[] }>;
  }

  /**
   * Trial Balance row titles are "<Account Name> (<Code>)" -- confirmed live,
   * e.g. "Sales (200)". Matching on the trailing "(code)" rather than a name
   * substring avoids ambiguity between similarly-named accounts.
   */
  function findAccountRow(rows: TrialBalanceRow[] | undefined, accountCode: string): { name: string; debit: number; credit: number } | null {
    for (const row of rows ?? []) {
      if (row.RowType === "Row" && row.Cells?.length) {
        const title = row.Cells[0]?.Value ?? "";
        const match = title.match(/\(([^()]+)\)\s*$/);
        if (match && match[1] === accountCode) {
          const debit = Number(row.Cells[1]?.Value) || 0;
          const credit = Number(row.Cells[2]?.Value) || 0;
          return { name: title.replace(/\s*\([^()]+\)\s*$/, "").trim(), debit, credit };
        }
      }
      if (row.Rows) {
        const found = findAccountRow(row.Rows, accountCode);
        if (found) return found;
      }
    }
    return null;
  }

  function lastDayOfPreviousMonth(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 0);
  }

  function toLocalIso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  /**
   * Reads one account's Trial Balance position at two points in time (today,
   * or a given asOfDate, vs the end of the prior calendar month) and returns
   * the movement between them. Exists so a tile can compare a GL account's
   * actual balance movement against a payroll-side target (e.g. a leave
   * provision) WITHOUT two widget-level calls to the same get_trial_balance
   * tool -- the dashboard's state model keys a tool's result by <mcp>.<tool>
   * only, so two calls with different dates would silently overwrite each
   * other. Wrapping both calls in one tool sidesteps that entirely.
   *
   * Debit/Credit come back in separate columns on the report; `balance` is
   * reported as Credit - Debit (the standard sign convention for a
   * liability/equity/revenue account's normal balance), with the raw
   * debit/credit also included so nothing is hidden behind that assumption.
   */
  async function getAccountMovement(
    client: CalcClient,
    args: Args,
  ): Promise<unknown> {
    const asOf = args.asOfDate ? new Date(args.asOfDate) : new Date();
    const prior = lastDayOfPreviousMonth(asOf);
    const asOfIso = toLocalIso(asOf);
    const priorIso = toLocalIso(prior);

    const [currentReport, priorReport] = await Promise.all([
      getTrialBalance(client, { date: asOfIso }) as Promise<TrialBalanceReport>,
      getTrialBalance(client, { date: priorIso }) as Promise<TrialBalanceReport>,
    ]);

    const current = findAccountRow(currentReport.Reports?.[0]?.Rows, args.accountCode);
    const prior_ = findAccountRow(priorReport.Reports?.[0]?.Rows, args.accountCode);

    const currentBalance = current ? current.credit - current.debit : 0;
    const priorBalance = prior_ ? prior_.credit - prior_.debit : 0;

    return {
      accountCode: args.accountCode,
      accountName: current?.name ?? prior_?.name ?? null,
      accountFound: Boolean(current || prior_),
      asOfDate: asOfIso,
      priorDate: priorIso,
      current: { debit: current?.debit ?? 0, credit: current?.credit ?? 0, balance: Math.round(currentBalance * 100) / 100 },
      prior: { debit: prior_?.debit ?? 0, credit: prior_?.credit ?? 0, balance: Math.round(priorBalance * 100) / 100 },
      movement: Math.round((currentBalance - priorBalance) * 100) / 100,
    };
  }

  return { getAccountMovement };
})();
xeroCalc.accountMovement = accountMovement;
XERO_CALCS['account_movement'] = (client, args) => accountMovement.getAccountMovement(client, args as { accountCode: string; asOfDate?: string });

// expense-reimbursement-batches.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const expenseReimbursementBatches = (() => {
  // invoices.ts listInvoices and getInvoice, as on our Xero server.
  const listInvoices = (client: CalcClient, args: Record<string, unknown> = {}): Promise<unknown> => client.get("/Invoices", args);
  const getInvoice = (client: CalcClient, invoiceId: string): Promise<unknown> => client.get(`/Invoices/${invoiceId}`);
  type Args = { accountCode: string };

  interface LineItem {
    AccountCode?: string;
    LineAmount?: number;
  }
  interface Contact {
    ContactID?: string;
    Name?: string;
  }
  interface InvoiceSummary {
    InvoiceID?: string;
  }
  interface InvoiceDetail {
    InvoiceID?: string;
    InvoiceNumber?: string;
    Contact?: Contact;
    LineItems?: LineItem[];
    Total?: number;
    AmountDue?: number;
  }

  /**
   * "Expense File Transform & Batch" -- the grouping side. Xero's classic
   * Expense Claims/Receipts API (the natural-sounding source for individual
   * employee expense line items) was decommissioned 31 July 2025 with no
   * successor API for the Xero Expenses product that replaced it (confirmed
   * against Xero's own changelog) -- not usable. The real, live substitute:
   * every reimbursement is already a normal ACCPAY Bill in Xero, coded to a
   * nominated reimbursement expense account, with the employee as the Bill's
   * Contact (same "reimbursement = a Bill against a contact" pattern already
   * proven by the Fee & Reimbursement Drafts tile).
   *
   * list_invoices' own response never carries LineItems -- confirmed live,
   * every bill came back with `LineItems: []` regardless of the `summaryOnly`
   * param -- only get_invoice's single-ID detail fetch returns them (same
   * "list is summary-only" gap already hit on employees and pay runs this
   * session). So this fetches each AUTHORISED bill's full detail individually
   * before filtering/grouping -- bounded by how many reimbursement bills are
   * actually outstanding at once, same N+1 reasoning as the other aggregates
   * in this codebase.
   *
   * Groups by Contact so multiple bills for the same employee combine into
   * one batch total. Each contributing bill carries BOTH its
   * reimbursement-line amount (tax-exclusive -- what this tool groups/totals
   * by, and what's comparable to a Trial Balance expense-account movement,
   * since GST posts to a separate account entirely) and its own `amountDue`
   * (the invoice's real tax-inclusive outstanding balance) -- a BatchPayment
   * pays off a whole invoice, not one line item, so `amountDue` is what must
   * go into create_batch_payment's Payments[] array, not the line amount.
   * `hasOtherCharges` is true only when the bill has a line item NOT coded to
   * the nominated account -- deliberately NOT an amount comparison (every
   * taxed single-line bill has amountDue > its line amount purely from GST,
   * which isn't "other charges" at all -- confirmed live on a real $45.50
   * reimbursement line that became a $50.05 AmountDue from GST alone).
   */
  async function getExpenseReimbursementBatches(
    client: CalcClient,
    args: Args,
  ): Promise<unknown> {
    const listResult = (await listInvoices(client, {
      where: 'Type=="ACCPAY"&&Status=="AUTHORISED"',
      order: "Date ASC",
    })) as { Invoices?: InvoiceSummary[] };
    const summaries = listResult.Invoices ?? [];

    const details = await Promise.all(
      summaries.map(async (summary) => {
        if (!summary.InvoiceID) return null;
        try {
          const detailResult = (await getInvoice(client, summary.InvoiceID)) as { Invoices?: InvoiceDetail[] };
          return detailResult.Invoices?.[0] ?? null;
        } catch {
          return null;
        }
      }),
    );
    const invoices = details.filter((inv): inv is InvoiceDetail => inv !== null);

    const matching = invoices
      .map((invoice) => {
        const allLines = invoice.LineItems ?? [];
        const matchingLines = allLines.filter((l) => l.AccountCode === args.accountCode);
        if (matchingLines.length === 0) return null;
        const lineAmount = Math.round(matchingLines.reduce((sum, l) => sum + (Number(l.LineAmount) || 0), 0) * 100) / 100;
        const amountDue = Math.round((Number(invoice.AmountDue) || Number(invoice.Total) || lineAmount) * 100) / 100;
        const hasOtherCharges = allLines.length > matchingLines.length;
        return { invoice, lineAmount, amountDue, hasOtherCharges };
      })
      .filter((x): x is { invoice: InvoiceDetail; lineAmount: number; amountDue: number; hasOtherCharges: boolean } => x !== null);

    interface Bill {
      invoiceId: string;
      invoiceNumber: string;
      lineAmount: number;
      amountDue: number;
      hasOtherCharges: boolean;
    }
    interface EmployeeBatch {
      contactId: string;
      contactName: string;
      total: number;
      amountDueTotal: number;
      bills: Bill[];
    }
    const byEmployee = new Map<string, EmployeeBatch>();
    for (const { invoice, lineAmount, amountDue, hasOtherCharges } of matching) {
      const contactId = invoice.Contact?.ContactID ?? "";
      if (!contactId) continue;
      const contactName = invoice.Contact?.Name || "Unknown contact";
      const entry = byEmployee.get(contactId) ?? { contactId, contactName, total: 0, amountDueTotal: 0, bills: [] };
      entry.total = Math.round((entry.total + lineAmount) * 100) / 100;
      entry.amountDueTotal = Math.round((entry.amountDueTotal + amountDue) * 100) / 100;
      entry.bills.push({
        invoiceId: invoice.InvoiceID ?? "",
        invoiceNumber: invoice.InvoiceNumber ?? "",
        lineAmount,
        amountDue,
        hasOtherCharges,
      });
      byEmployee.set(contactId, entry);
    }

    const employees = Array.from(byEmployee.values())
      .map((e) => ({ ...e, billCount: e.bills.length, hasOtherCharges: e.bills.some((b) => b.hasOtherCharges) }))
      .sort((a, b) => b.total - a.total);

    const grandTotal = Math.round(employees.reduce((sum, e) => sum + e.total, 0) * 100) / 100;
    const grandAmountDueTotal = Math.round(employees.reduce((sum, e) => sum + e.amountDueTotal, 0) * 100) / 100;

    return {
      accountCode: args.accountCode,
      employeeCount: employees.length,
      grandTotal,
      grandAmountDueTotal,
      employees,
    };
  }

  return { getExpenseReimbursementBatches };
})();
xeroCalc.expenseReimbursementBatches = expenseReimbursementBatches;
XERO_CALCS['expense_reimbursement_batches'] = (client, args) => expenseReimbursementBatches.getExpenseReimbursementBatches(client, args as { accountCode: string });

// The plain reads of payroll.ts that the calculations use, as on our Xero payroll server.
const payrollApi = (() => {
  type Paged = { where?: string; order?: string; page?: number };
  async function listEmployees(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/Employees", a);
  }
  async function getEmployee(c: PayrollCalcClient, id: string) {
    return c.get(`/Employees/${id}`);
  }
  async function listLeaveApplications(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/LeaveApplications", a);
  }
  async function listPayItems(c: PayrollCalcClient) {
    return c.get("/PayItems");
  }
  async function listPayRuns(c: PayrollCalcClient, a: Paged = {}) {
    return c.get("/PayRuns", a);
  }
  async function getPayRun(c: PayrollCalcClient, id: string) {
    return c.get(`/PayRuns/${id}`);
  }
  async function getPayslip(c: PayrollCalcClient, id: string) {
    return c.get(`/Payslip/${id}`);
  }

  return { listEmployees, getEmployee, listLeaveApplications, listPayItems, listPayRuns, getPayRun, getPayslip };
})();

// leave-provision.ts, as on our Xero payroll server (myhub-mcp-servers xero-payroll-au/api).
const leaveProvision = (() => {
  const { getEmployee, getPayRun, getPayslip, listEmployees, listPayRuns } = payrollApi;
  // -- Helpers (duplicated from hours-reconciliation.ts rather than shared:
  // each of this plugin's dashboard aggregates intentionally stays
  // independent of the others' evolution) ------------------------------------

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  function formatPeriodRange(start: Date, end: Date): string {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const sMon = months[start.getUTCMonth()];
    const eMon = months[end.getUTCMonth()];
    const sD = start.getUTCDate();
    const eD = end.getUTCDate();
    return start.getUTCMonth() === end.getUTCMonth() ? `${sD}-${eD} ${sMon}` : `${sD} ${sMon} - ${eD} ${eMon}`;
  }

  interface PayRunSummary {
    PayRunID?: string;
    PayRunStatus?: string;
    PaymentDate?: string;
    PayRunPeriodStartDate?: string;
    PayRunPeriodEndDate?: string;
  }

  interface PayRunDetail extends PayRunSummary {
    Payslips?: Array<{ EmployeeID?: string; PayslipID?: string }>;
  }

  interface LeaveBalance {
    LeaveName?: string;
    LeaveTypeID?: string;
    NumberOfUnits?: number;
    TypeOfUnits?: string;
  }

  interface Employee {
    EmployeeID?: string;
    FirstName?: string;
    LastName?: string;
    Status?: string;
    LeaveBalances?: LeaveBalance[];
  }

  interface PayslipEarningsLine {
    EarningsRateID?: string;
    RatePerUnit?: number;
    Amount?: number;
    NumberOfUnits?: number;
    FixedAmount?: number;
  }

  interface PayslipDetail {
    EarningsLines?: PayslipEarningsLine[];
  }

  /**
   * Picks an hourly rate off one payslip's EarningsLines. Prefers Xero's own
   * RatePerUnit field (present on RATEPERUNIT-calculated lines -- the normal
   * ordinary-hours case) and falls back to Amount / NumberOfUnits for any
   * other per-unit line, since not every line is guaranteed to carry
   * RatePerUnit even when it's a real per-unit rate. A line with only
   * FixedAmount (a salaried earnings line with no unit rate at all) is
   * skipped -- there's no hourly rate to derive from it, and guessing one
   * from an annual salary would need an assumed hours-per-year figure this
   * tool has no basis for.
   */
  function pickHourlyRate(lines: PayslipEarningsLine[] | undefined): number | null {
    for (const line of lines ?? []) {
      if (typeof line.RatePerUnit === "number" && line.RatePerUnit > 0) return line.RatePerUnit;
    }
    for (const line of lines ?? []) {
      if (typeof line.Amount === "number" && typeof line.NumberOfUnits === "number" && line.NumberOfUnits > 0) {
        return line.Amount / line.NumberOfUnits;
      }
    }
    return null;
  }

  /**
   * "Leave Provision Summary" — the payroll side of a monthly leave/RDO
   * provision journal. For every active employee, reads their current leave
   * balances (every LeaveBalances entry Xero returns -- RDO has no special
   * API treatment, it's just another tenant-configured leave type that shows
   * up here like Annual/Personal Leave) and approximates a dollar value per
   * balance using the employee's own hourly rate from their most recent
   * POSTED payslip.
   *
   * This is explicitly an APPROXIMATION, not an actuarially precise figure:
   * Xero's LeaveBalances only ever returns hours/days, never a dollar value,
   * and the only accurate dollar rate source (PayTemplates) branches by
   * CalculationType (rate-per-unit vs annual-salary vs others) in ways that
   * add real risk to a number destined for the balance sheet. Approximating
   * from the latest payslip is the same shortcut a bookkeeper commonly takes,
   * and reuses data this integration already fetches elsewhere -- confirmed
   * acceptable with the requester before building rather than assumed.
   *
   * Only ONE pay run (the most recent POSTED one) is used as the rate
   * reference, same bounded-cost reasoning as get_hours_reconciliation's
   * single "current" pay run: looping through historical pay runs to find
   * every employee a payslip would be unbounded in both call count and cost.
   * An active employee missing from that one pay run (different payroll
   * calendar, newly hired, etc.) is reported with `rateAvailable: false`
   * rather than silently dropped or guessed at.
   */
  async function getLeaveProvisionSummary(client: PayrollCalcClient): Promise<unknown> {
    const employeesResult = (await listEmployees(client, { where: 'Status=="ACTIVE"' })) as { Employees?: Employee[] };
    const employees = employeesResult.Employees ?? [];

    const payRunsResult = (await listPayRuns(client, { order: "PaymentDate DESC" })) as { PayRuns?: PayRunSummary[] };
    const mostRecentPosted = (payRunsResult.PayRuns ?? []).find((r) => (r.PayRunStatus ?? "").toUpperCase() === "POSTED") ?? null;

    let payslipByEmployee = new Map<string, string>();
    let periodLabel: string | null = null;
    if (mostRecentPosted?.PayRunID) {
      const detail = ((await getPayRun(client, mostRecentPosted.PayRunID)) as { PayRuns?: PayRunDetail[] }).PayRuns?.[0];
      for (const slip of detail?.Payslips ?? []) {
        if (slip.EmployeeID && slip.PayslipID) payslipByEmployee.set(slip.EmployeeID, slip.PayslipID);
      }
      const start = parseXeroDate(detail?.PayRunPeriodStartDate ?? mostRecentPosted.PayRunPeriodStartDate);
      const end = parseXeroDate(detail?.PayRunPeriodEndDate ?? mostRecentPosted.PayRunPeriodEndDate);
      if (start && end) periodLabel = formatPeriodRange(start, end);
    }

    const leaveTypeTotals = new Map<string, { totalUnits: number; totalValue: number }>();
    let totalValue = 0;
    let employeesWithoutRate = 0;

    const employeeRows = await Promise.all(
      employees.map(async (emp) => {
        const employeeId = emp.EmployeeID;
        const name = [emp.FirstName, emp.LastName].filter(Boolean).join(" ").trim() || "Unknown employee";
        if (!employeeId) return null;

        const empDetail = ((await getEmployee(client, employeeId)) as { Employees?: Employee[] }).Employees?.[0];
        const leaveBalances = empDetail?.LeaveBalances ?? [];

        let hourlyRate: number | null = null;
        const payslipId = payslipByEmployee.get(employeeId);
        if (payslipId) {
          try {
            const slipResult = (await getPayslip(client, payslipId)) as { Payslip?: PayslipDetail };
            hourlyRate = pickHourlyRate(slipResult.Payslip?.EarningsLines);
          } catch {
            hourlyRate = null;
          }
        }
        const rateAvailable = hourlyRate !== null;
        if (!rateAvailable) employeesWithoutRate += 1;

        const leaveTypes = leaveBalances.map((lb) => {
          const units = Number(lb.NumberOfUnits) || 0;
          const value = rateAvailable ? Math.round(units * (hourlyRate as number) * 100) / 100 : 0;
          const leaveName = lb.LeaveName || "Unnamed leave";
          const entry = leaveTypeTotals.get(leaveName) ?? { totalUnits: 0, totalValue: 0 };
          entry.totalUnits += units;
          entry.totalValue += value;
          leaveTypeTotals.set(leaveName, entry);
          totalValue += value;
          return { leaveName, leaveTypeId: lb.LeaveTypeID ?? null, units, typeOfUnits: lb.TypeOfUnits ?? "Hours", value };
        });

        const employeeTotalUnits = leaveTypes.reduce((s, lt) => s + lt.units, 0);
        const employeeTotalValue = leaveTypes.reduce((s, lt) => s + lt.value, 0);

        return {
          employeeId,
          name,
          rateAvailable,
          hourlyRate: hourlyRate !== null ? Math.round(hourlyRate * 100) / 100 : null,
          totalUnits: Math.round(employeeTotalUnits * 100) / 100,
          totalValue: Math.round(employeeTotalValue * 100) / 100,
          leaveTypes,
        };
      }),
    );

    const employeesOut = employeeRows.filter((e): e is NonNullable<typeof e> => e !== null)
      .sort((a, b) => (a.rateAvailable === b.rateAvailable ? a.name.localeCompare(b.name) : a.rateAvailable ? 1 : -1));

    const byLeaveType = Array.from(leaveTypeTotals.entries())
      .map(([leaveName, t]) => ({
        leaveName,
        totalUnits: Math.round(t.totalUnits * 100) / 100,
        totalValue: Math.round(t.totalValue * 100) / 100,
      }))
      .sort((a, b) => b.totalValue - a.totalValue);

    return {
      hasRateReference: mostRecentPosted !== null,
      payRunPeriodLabel: periodLabel,
      employeeCount: employeesOut.length,
      employeesWithoutRate,
      totalValue: Math.round(totalValue * 100) / 100,
      byLeaveType,
      employees: employeesOut,
    };
  }

  return { getLeaveProvisionSummary };
})();
xeroCalc.leaveProvision = leaveProvision;
XERO_CALCS['leave_provision'] = (_client, args, payroll) => leaveProvision.getLeaveProvisionSummary(payroll);

// owner-payments.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const ownerPayments = (() => {
  const { parseXeroDate } = rateVariance;
  // Owner Payments Pack (HJ payroll TL-17) and the templated payroll emails
  // (TL-18). Owners paid outside the pay run get three recurring payments each
  // cycle: a super bill to their own fund, drawings, and a PAYG instalment
  // set-aside. The pack copies the latest cycle's amounts forward and flags
  // anything that changed. Nothing here moves money; bank details are never read.

  // -- Config -------------------------------------------------------------------

  const TIME_ZONE = "Australia/Sydney";
  const MAX_PAGES = 10;
  const DAY_MS = 86_400_000;
  const WEEK_MS = 7 * DAY_MS;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // -- Helpers ------------------------------------------------------------------

  type Rec = Record<string, unknown>;

  function localDay(d: Date): number {
    const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d).split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  }

  function xeroDay(raw: unknown): number | null {
    const d = parseXeroDate(raw);
    return d ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : null;
  }

  /** dd-Mmm-yy */
  function formatDay(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getUTCDate()).padStart(2, "0")}-${MONTHS[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
  }

  const weekdayDay = (ts: number) => `${WEEKDAYS[new Date(ts).getUTCDay()]} ${formatDay(ts)}`;
  const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

  function xeroDateTime(ts: number): string {
    const d = new Date(ts);
    return `DateTime(${d.getUTCFullYear()},${d.getUTCMonth() + 1},${d.getUTCDate()})`;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  /** A$1,234.50 */
  function currency(n: number): string {
    return `A$${Math.abs(round2(n)).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** ▲ A$500.00 / ▼ A$500.00 / no change */
  const changeText = (n: number) => (round2(n) > 0 ? `▲ ${currency(n)}` : round2(n) < 0 ? `▼ ${currency(n)}` : "no change");

  const num = (v: unknown) => {
    const n = Number(String(v ?? "").replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  };
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  /** Monday (UTC midnight) of the week `day` falls in. */
  const weekStart = (day: number) => day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS;

  /** The Sunday that ended the last full week before `today`. */
  function lastWeekEnding(today: number): number {
    return weekStart(today) - DAY_MS;
  }

  const matches = (account: Rec, wanted: string[]) =>
    wanted.some(
      w => w.toLowerCase() === String(account.Code ?? "").toLowerCase() || w.toLowerCase() === String(account.Name ?? "").toLowerCase(),
    );

  // -- Pack ---------------------------------------------------------------------

  type ItemKey = "super" | "drawings" | "payg";

  interface Payment {
    id: string;
    day: number;
    week: number;
    amount: number;
    payee: string;
    detail: string;
    url: string;
  }

  const ITEMS: Array<{ key: ItemKey; name: string; icon: string }> = [
    { key: "super", name: "Owner super", icon: "PiggyBank" },
    { key: "drawings", name: "Owner drawings", icon: "ArrowLeftRight" },
    { key: "payg", name: "PAYG instalment set-aside", icon: "Landmark" },
  ];

  interface PackOptions {
    superMatch?: string;
    drawingsAccounts?: string[];
    paygAccounts?: string[];
  }

  /**
   * Pure — exported for tests. `bills`: ACCPAY invoices (not deleted/voided);
   * `bankTransactions`: AUTHORISED SPEND bank transactions; `bankTransfers`:
   * bank transfers; all dated in the look-back window.
   */
  function computeOwnerPaymentsPack(
    accounts: Rec[],
    bills: Rec[],
    bankTransactions: Rec[],
    bankTransfers: Rec[],
    now: Date,
    opts: PackOptions = {},
  ) {
    const today = localDay(now);
    const superMatch = (opts.superMatch || "super").toLowerCase();

    const drawingsAccounts = accounts.filter(a =>
      opts.drawingsAccounts?.length
        ? matches(a, opts.drawingsAccounts)
        : a.Class === "EQUITY" && /drawing/i.test(String(a.Name ?? "")),
    );
    const paygAccounts = accounts.filter(a =>
      opts.paygAccounts?.length
        ? matches(a, opts.paygAccounts)
        : /payg\s*instal/i.test(String(a.Name ?? "")) || (a.Type === "BANK" && /\btax\b/i.test(String(a.Name ?? ""))),
    );
    const drawingsCodes = new Set(drawingsAccounts.map(a => String(a.Code ?? "")).filter(Boolean));
    const paygCodes = new Set(paygAccounts.map(a => String(a.Code ?? "")).filter(Boolean));
    const paygBankIds = new Set(paygAccounts.filter(a => a.Type === "BANK").map(a => String(a.AccountID ?? "")));

    const found: Record<ItemKey, Payment[]> = { super: [], drawings: [], payg: [] };

    for (const b of bills) {
      const lines = (b.LineItems as Rec[] | undefined) ?? [];
      const contact = String((b.Contact as Rec | undefined)?.Name ?? "");
      const haystack = [contact, b.Reference, ...lines.map(l => l.Description)].join(" ").toLowerCase();
      const day = xeroDay(b.Date);
      if (!haystack.includes(superMatch) || day === null) continue;
      const id = String(b.InvoiceID ?? "");
      found.super.push({
        id,
        day,
        week: weekStart(day),
        amount: round2(num(b.Total)),
        payee: contact,
        detail: [contact, b.Reference ? String(b.Reference) : "", `bill dated ${formatDay(day)}`].filter(Boolean).join(" · "),
        url: `https://go.xero.com/AccountsPayable/View.aspx?InvoiceID=${id}`,
      });
    }

    for (const t of bankTransactions) {
      const day = xeroDay(t.Date);
      if (day === null) continue;
      const lines = (t.LineItems as Rec[] | undefined) ?? [];
      const contact = String((t.Contact as Rec | undefined)?.Name ?? "");
      const bank = String((t.BankAccount as Rec | undefined)?.Name ?? "");
      const id = String(t.BankTransactionID ?? "");
      for (const [key, codes] of [
        ["drawings", drawingsCodes],
        ["payg", paygCodes],
      ] as const) {
        const amount = round2(lines.filter(l => codes.has(String(l.AccountCode ?? ""))).reduce((s, l) => s + num(l.LineAmount), 0));
        if (!amount) continue;
        found[key].push({
          id,
          day,
          week: weekStart(day),
          amount,
          payee: contact,
          detail: [`Spend money from ${bank}`, contact, formatDay(day)].filter(Boolean).join(" · "),
          url: `https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=${id}`,
        });
      }
    }

    for (const t of bankTransfers) {
      const to = (t.ToBankAccount as Rec | undefined) ?? {};
      const from = (t.FromBankAccount as Rec | undefined) ?? {};
      const day = xeroDay(t.Date);
      if (day === null || !paygBankIds.has(String(to.AccountID ?? ""))) continue;
      const id = String(t.BankTransferID ?? "");
      found.payg.push({
        id,
        day,
        week: weekStart(day),
        amount: round2(num(t.Amount)),
        payee: String(to.Name ?? ""),
        detail: [`Transfer from ${from.Name ?? "bank"} to ${to.Name ?? "tax account"}`, formatDay(day)].join(" · "),
        url: `https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=${id}`,
      });
    }

    const checks: Array<{ id: string; title: string; detail: string; tone: string; icon: string }> = [];
    const warn = (id: string, title: string, detail: string) =>
      checks.push({ id, title, detail, tone: "warning", icon: "CircleAlert" });

    const items = ITEMS.map(({ key, name, icon }) => {
      // Sum per week, newest week first
      const byWeek = new Map<number, Payment[]>();
      for (const p of found[key]) byWeek.set(p.week, [...(byWeek.get(p.week) ?? []), p]);
      const weeks = [...byWeek.keys()].sort((a, b) => b - a);
      const total = (w: number | undefined) => round2((w === undefined ? [] : byWeek.get(w) ?? []).reduce((s, p) => s + p.amount, 0));
      const latestWeek = weeks[0];
      const latest = latestWeek === undefined ? [] : byWeek.get(latestWeek)!;
      const amount = total(latestWeek);
      const previousAmount = total(weeks[1]);
      const change = round2(amount - previousAmount);
      const head = [...latest].sort((a, b) => b.day - a.day)[0];
      const previousHead = weeks[1] === undefined ? undefined : byWeek.get(weeks[1])![0];

      if (!latest.length) {
        warn(
          `missing-${key}`,
          `No ${name.toLowerCase()} found`,
          "Nothing matched in Xero for the look-back period. Check the match settings or ask the processor before sending.",
        );
      } else {
        if (weeks.length > 1 && change !== 0) {
          // "Prior 8 weeks were A$2,500.00" when the earlier cycles were steady
          const earlier = weeks.slice(1).map(total);
          const steady = earlier.every(v => v === earlier[0]);
          warn(
            `change-${key}`,
            `${name} ${change > 0 ? "up" : "down"} ${currency(change)} on the cycle before`,
            `${steady && earlier.length > 1 ? `The ${plural(earlier.length, "earlier cycle")} were all ${currency(earlier[0])}` : `Was ${currency(previousAmount)} in the week of ${formatDay(weeks[1])}`}. Confirm with the client before sending.`,
          );
        }
        if (previousHead && head.payee && previousHead.payee && head.payee !== previousHead.payee) {
          warn(`payee-${key}`, `${name}: payee changed`, `Was ${previousHead.payee}, now ${head.payee}. Confirm before sending.`);
        }
        if (latest.length > 1) {
          warn(
            `double-${key}`,
            `${name}: ${latest.length} payments in one week`,
            `${latest.map(p => `${currency(p.amount)} on ${formatDay(p.day)}`).join(", ")}. Check nothing was paid twice.`,
          );
        }
      }

      return {
        key,
        name,
        icon,
        found: latest.length > 0,
        amount,
        amountText: latest.length ? currency(amount) : "Not found",
        previousAmount,
        wasText: weeks.length > 1 ? `was ${currency(previousAmount)}` : "no earlier cycle",
        changeText: weeks.length > 1 ? changeText(change) : "",
        changeTone: weeks.length > 1 && change !== 0 ? "warning" : "muted",
        /** "was A$2,500.00 · ▲ A$500.00" */
        hintText: weeks.length > 1 ? `was ${currency(previousAmount)} · ${changeText(change)}` : "no earlier cycle",
        detail: head?.detail ?? "Nothing matched in Xero",
        weekOf: latestWeek ?? null,
        url: head?.url ?? "https://go.xero.com",
        transactionId: head?.id ?? "",
      };
    });

    const anyPayee = items.some(i => i.found);
    if (anyPayee && !checks.some(c => c.id.startsWith("payee-"))) {
      checks.push({ id: "payees", title: "Same payees as the cycle before", detail: "No new or changed payees on owner payments", tone: "success", icon: "CircleCheck" });
    }
    if (anyPayee && !checks.some(c => c.id.startsWith("double-"))) {
      checks.push({ id: "double", title: "No double payments", detail: "One payment per item in the latest cycle", tone: "success", icon: "CircleCheck" });
    }
    // Warnings first
    checks.sort((a, b) => (a.tone === "warning" ? 0 : 1) - (b.tone === "warning" ? 0 : 1));

    const total = round2(items.reduce((s, i) => s + i.amount, 0));
    const previousTotal = round2(items.reduce((s, i) => s + i.previousAmount, 0));
    const latestWeek = Math.max(...items.map(i => i.weekOf ?? 0));
    const flagCount = checks.filter(c => c.tone !== "success").length;
    const superItem = items.find(i => i.key === "super")!;
    const nextWeekEnding = lastWeekEnding(today) + WEEK_MS;

    return {
      summary: {
        eyebrow: "Owner payments · weekly",
        /** "To authorise · copied from the week of 19-Oct-26" */
        packLabel: latestWeek ? `To authorise · copied from the week of ${formatDay(latestWeek)}` : "To authorise",
        total,
        totalText: currency(total),
        previousTotal,
        /** "last cycle A$4,360.00 · ▲ A$500.00" */
        compareText: `last cycle ${currency(previousTotal)} · ${changeText(total - previousTotal)}`,
        compareTone: round2(total - previousTotal) !== 0 ? "warning" : "muted",
        flagCount,
        flagText: flagCount ? plural(flagCount, "flag") : "No flags",
        footerText: "From Xero bills, bank transactions and transfers · the client authorises payments in their bank",
        nextWeekEndingText: formatDay(nextWeekEnding),
      },
      superBill: {
        id: superItem.found ? superItem.transactionId : "",
        // A copy is dated to the week ending just gone
        copyDate: isoDay(lastWeekEnding(today)),
        copyDateText: weekdayDay(lastWeekEnding(today)),
      },
      items,
      checks,
    };
  }

  async function paged(client: CalcClient, path: string, key: string, where: string): Promise<Rec[]> {
    const all: Rec[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await client.get<Record<string, Rec[] | undefined>>(path, { where, page });
      const batch = res[key] ?? [];
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  }

  async function getXeroOwnerPaymentsPack(
    client: CalcClient,
    args: { super_match?: string; drawings_accounts?: string[]; payg_accounts?: string[]; weeks?: number } = {},
    now = new Date(),
  ) {
    const from = weekStart(localDay(now)) - (args.weeks ?? 10) * WEEK_MS;
    const since = `Date>=${xeroDateTime(from)}`;
    const [accountsRes, bills, bankTransactions, transfersRes] = await Promise.all([
      client.get<{ Accounts?: Rec[] }>("/Accounts"),
      paged(client, "/Invoices", "Invoices", `Type=="ACCPAY"&&Status!="DELETED"&&Status!="VOIDED"&&${since}`),
      paged(client, "/BankTransactions", "BankTransactions", `Status=="AUTHORISED"&&Type=="SPEND"&&${since}`),
      client.get<{ BankTransfers?: Rec[] }>("/BankTransfers", { where: since }),
    ]);
    return computeOwnerPaymentsPack(accountsRes.Accounts ?? [], bills, bankTransactions, transfersRes.BankTransfers ?? [], now, {
      superMatch: args.super_match,
      drawingsAccounts: args.drawings_accounts,
      paygAccounts: args.payg_accounts,
    });
  }

  // -- Copy the owner super bill ------------------------------------------------

  /**
   * Copies a bill as a new DRAFT with the same contact, lines and reference,
   * dated `date` and due the same number of days later as the original. Never
   * approves or pays it.
   */
  async function draftXeroOwnerSuperBill(client: CalcClient, billId: string, date: string) {
    const res = await client.get<{ Invoices?: Rec[] }>(`/Invoices/${billId}`);
    const bill = res.Invoices?.[0];
    if (!bill || bill.Type !== "ACCPAY") throw new Error("Couldn't find that bill in Xero.");

    const day = Date.parse(`${date}T00:00:00Z`);
    const original = xeroDay(bill.Date);
    const originalDue = xeroDay(bill.DueDate);
    const dueDay = original !== null && originalDue !== null ? day + (originalDue - original) : day;

    const lines = ((bill.LineItems as Rec[] | undefined) ?? []).map(l => ({
      Description: l.Description,
      Quantity: l.Quantity,
      UnitAmount: l.UnitAmount,
      AccountCode: l.AccountCode,
      TaxType: l.TaxType,
      ...(l.Tracking ? { Tracking: l.Tracking } : {}),
    }));

    const created = await client.post<{ Invoices?: Rec[] }>("/Invoices", {
      Invoices: [
        {
          Type: "ACCPAY",
          Status: "DRAFT",
          Contact: { ContactID: (bill.Contact as Rec | undefined)?.ContactID },
          Date: date,
          DueDate: isoDay(dueDay),
          Reference: bill.Reference,
          LineAmountTypes: bill.LineAmountTypes,
          CurrencyCode: bill.CurrencyCode,
          LineItems: lines,
        },
      ],
    });
    const draft = created.Invoices?.[0];
    const id = String(draft?.InvoiceID ?? "");
    return {
      invoiceId: id,
      status: "DRAFT",
      total: num(draft?.Total),
      message: `Draft bill created for ${currency(num(draft?.Total))}, dated ${formatDay(day)}. Review and approve it in Xero.`,
      url: id ? `https://go.xero.com/AccountsPayable/Edit.aspx?InvoiceID=${id}` : "https://go.xero.com/AccountsPayable/",
    };
  }

  // -- Templated payroll emails -------------------------------------------------

  type PayrollEmailArgs = {
    template?: "approval" | "notice" | "confirmation" | "adjustments";
    to?: string;
    client_name?: string;
    total_to_pay?: string;
    payment_date?: string;
    reply_by?: string;
    sender_name?: string;
  };

  const TEMPLATES = {
    approval: {
      label: "Approval request",
      fields: ["to", "client_name", "total_to_pay", "reply_by", "sender_name"],
      subject: "Please approve: week ending {period} payroll and payments",
      body:
        "Hi {client_name},\n\nThe review pack for the week ending {period} is ready. The total to pay is {total_to_pay}{owner_line}.\n\n" +
        "Please reply \"Approved\" by {reply_by} so we can process the payments.\n\nThanks,\n{sender_name}",
    },
    notice: {
      label: "Payment notice",
      fields: ["to", "client_name", "total_to_pay", "payment_date", "sender_name"],
      subject: "Payments scheduled: week ending {period}",
      body:
        "Hi {client_name},\n\nWe've scheduled the payments for the week ending {period}, totalling {total_to_pay}, to be paid on {payment_date}.\n\n" +
        "Regards,\n{sender_name}",
    },
    confirmation: {
      label: "Confirmation",
      fields: ["to", "client_name", "total_to_pay", "payment_date", "sender_name"],
      subject: "Paid: week ending {period} payments",
      body:
        "Hi {client_name},\n\nAll payments for the week ending {period} ({total_to_pay}) were paid on {payment_date}.\n\nRegards,\n{sender_name}",
    },
    adjustments: {
      label: "Ask for changes",
      fields: ["to", "client_name", "reply_by", "sender_name"],
      subject: "Any payroll changes for the week ending {next_period}?",
      body:
        "Hi {client_name},\n\nBefore we process payroll for the week ending {next_period}, are there any changes we should know about: new starters, leavers, pay rate changes or leave?\n\n" +
        "Please reply by {reply_by}. If nothing has changed, a quick \"No changes\" is perfect.\n\nThanks,\n{sender_name}",
    },
  } as const;

  const FIELD_LABELS: Record<string, string> = {
    to: "Client email",
    client_name: "Client name",
    total_to_pay: "Total to pay",
    payment_date: "Payment date",
    reply_by: "Reply by",
    sender_name: "Your name",
  };

  const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

  /**
   * Fills the chosen template. Values Xero can't supply come from the args;
   * anything still empty stays as a visible [Placeholder] and is listed in
   * `missing`, and no Outlook link is offered until nothing is missing. Pure —
   * exported for tests.
   */
  function buildPayrollEmailDraft(args: PayrollEmailArgs, ownerTotal: number, now: Date) {
    const key = args.template ?? "approval";
    const t = TEMPLATES[key];
    const period = formatDay(lastWeekEnding(localDay(now)));
    const nextPeriod = formatDay(lastWeekEnding(localDay(now)) + WEEK_MS);

    const values: Record<string, string> = {};
    for (const f of t.fields) values[f] = String((args as Record<string, unknown>)[f] ?? "").trim();
    if (values.to && !isEmail(values.to)) values.to = "";

    const missing = t.fields.filter(f => !values[f]);
    const fill = (s: string) =>
      s
        .replace("{owner_line}", ownerTotal > 0 ? `, plus owner payments of ${currency(ownerTotal)}` : "")
        .replace(/\{period\}/g, period)
        .replace(/\{next_period\}/g, nextPeriod)
        .replace(/\{(\w+)\}/g, (_m, f: string) => values[f] || `[${FIELD_LABELS[f] ?? f}]`);

    const subject = fill(t.subject);
    const body = fill(t.body);
    const ready = missing.length === 0;

    return {
      template: key,
      templates: (Object.keys(TEMPLATES) as Array<keyof typeof TEMPLATES>).map(k => ({ key: k, label: TEMPLATES[k].label })),
      label: t.label,
      /** Inputs the tile shows for this template */
      fields: t.fields.map(f => ({ key: f, label: FIELD_LABELS[f], value: values[f], filled: Boolean(values[f]) })),
      toText: values.to || "[Client email]",
      subject,
      body,
      copyText: `Subject: ${subject}\n\n${body}`,
      missing: missing.map(f => FIELD_LABELS[f]),
      missingCount: missing.length,
      ready,
      statusText: ready ? "All fields filled" : `${plural(missing.length, "field")} missing: ${missing.map(f => FIELD_LABELS[f]).join(", ")}`,
      statusTone: ready ? "success" : "destructive",
      /** Which inputs this template needs, by field key */
      show: Object.fromEntries(Object.keys(FIELD_LABELS).map(f => [f, (t.fields as readonly string[]).includes(f)])),
      sources: ["Xero", ...(ownerTotal > 0 && key === "approval" ? ["owner payments pack"] : []), "you"].map(s => ({
        id: s,
        text: `from ${s}`,
      })),
      footerText: ready ? "Opens a new Outlook message for you to review and send" : "Fill the missing fields before opening it in Outlook",
      outlookUrl: ready
        ? `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(values.to)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
        : "",
    };
  }

  async function getXeroPayrollEmailDraft(client: CalcClient, args: PayrollEmailArgs, now = new Date()) {
    // Only the approval request quotes the owner payments total
    const ownerTotal = (args.template ?? "approval") === "approval" ? (await getXeroOwnerPaymentsPack(client, {}, now)).summary.total : 0;
    return buildPayrollEmailDraft(args, ownerTotal, now);
  }

  return { lastWeekEnding, computeOwnerPaymentsPack, getXeroOwnerPaymentsPack, draftXeroOwnerSuperBill, buildPayrollEmailDraft, getXeroPayrollEmailDraft };
})();
xeroCalc.ownerPayments = ownerPayments;
XERO_CALCS['owner_payments_pack'] = (client, args) => ownerPayments.getXeroOwnerPaymentsPack(client, args);
XERO_CALCS['payroll_email_draft'] = (client, args) => ownerPayments.getXeroPayrollEmailDraft(client, args);
// Creates one DRAFT bill in Xero (a copy of the latest owner super bill). The
// checks on the inputs are our server's tool schema.
XERO_CALCS['owner_super_bill_draft'] = (client, args) => {
  const billId = typeof args.bill_id === 'string' ? args.bill_id : '';
  const date = typeof args.date === 'string' ? args.date : '';
  if (!billId) return Promise.reject(new Error('There is no owner super bill to copy.'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Promise.reject(new Error('The date for the new bill must be YYYY-MM-DD.'));
  return ownerPayments.draftXeroOwnerSuperBill(client, billId, date);
};

// ── end of calculations moved from our Xero server ──

/** Latest run per store and calculation: a newer run supersedes one still loading. */
const calcRuns = new WeakMap<object, Map<string, number>>();
/** Where the host shows a tile's data error; these tiles open on this read. */
const CALC_HOST_ERROR = '/_errors/xero-api.get_organisation';

// ── xero_calc_load ───────────────────────────────────────────────────
// Runs one of the calculations above and writes the result to
// /calc/<calc>, with /calc/<calc>_status: { ready, error, loading }.
//
// Params: { calc, args?, reads, fetchedAt?, hostError? }
//   reads      only declares, in the tile's spec, the Xero API operations
//              the calculation makes: the host lets an action call only
//              operations the spec names.
//   fetchedAt  the host's stamp of the tile's own first read. Tiles fire
//              this action from a watch on it, so first load, refresh and
//              Retry all recalculate; an empty stamp (Retry clears it
//              first) does nothing.
// A failure goes to the host's own error panel for the tile, unless
// `hostError` is false: a tile that shows the calculation as one part of
// itself (Action Queue) reads the error from the status instead.
const xero_calc_load: PluginWidgetAction = {
  description:
    'Work out one calculated Xero view (ready to pay, rate variance, bill validation, …) from Xero API reads and write it to /calc/<calc>.',
  schema: {
    type: 'object',
    properties: {
      calc: { type: 'string' },
      args: { type: 'object' },
      reads: { type: 'array' },
      fetchedAt: {},
      hostError: { type: 'boolean' },
    },
    required: ['calc'],
  },
  handler: async (params, ctx) => {
    const store = ctx.store;
    const calc = typeof params.calc === 'string' ? params.calc : '';
    const run = XERO_CALCS[calc];
    if (!store || !run) return;
    if ('fetchedAt' in params && !params.fetchedAt) return;
    const statePath = `/calc/${calc}`;
    const statusPath = `${statePath}_status`;
    const runs = calcRuns.get(store) ?? new Map<string, number>();
    calcRuns.set(store, runs);
    const id = (runs.get(calc) ?? 0) + 1;
    runs.set(calc, id);
    const current = () => runs.get(calc) === id;
    // A recalculation keeps the figures on screen; only the first shows loading.
    // `loading` is true during every run, for a tile that recalculates on an input.
    const had = store.get(statePath) != null;
    store.set(statusPath, { ready: had, error: '', loading: true });
    const fail = (error: string) => {
      if (!current()) return;
      store.set(statusPath, { ready: true, error, loading: false });
      if (params.hostError !== false) store.set(CALC_HOST_ERROR, error);
    };
    if (!ctx.tools) return fail('This tile needs a newer version of Workspace.');
    const args = params.args && typeof params.args === 'object' ? (params.args as Record<string, unknown>) : {};
    try {
      const reader = calcReader(ctx.tools);
      const result = await run(calcClient(reader), args, payrollCalcClient(reader));
      if (!current()) return;
      store.set(statePath, result);
      store.set(statusPath, { ready: true, error: '', loading: false });
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    }
  },
};

// ── bank_balance_load ────────────────────────────────────────────────
// The Bank Balance Change tile's figures, worked out here from plain Xero
// API reads. This is our Xero server's `get_xero_bank_balance_difference`
// (myhub-mcp-servers, xero-accounting/api/bank-balance-difference.ts) moved
// into the package line for line, so the tile no longer needs that server:
// only the reads changed, from the server's own Xero client to the host's
// isolated tool calls on the Xero API connector (`ctx.tools`). Kept inside
// one function scope so its helpers can't collide with the rest of this file.
//
// Action params: { fromDate?, toDate?, reads, fetchedAt? } — `reads` only declares, in
// the tile's spec, the Xero API operations this action makes (the host lets
// an action call only operations the spec names).
// Writes the result ({ accounts, summary, … }) to /calc/bank_balance_difference,
// and /calc/bbd_status: { ready, error } (ready is false while a run is loading).
const bbd = (() => {
  /** The two reads the calculation needs, as our server's Xero client offered them. */
  interface BbdClient {
    get<T>(path: string, params?: Record<string, unknown>): Promise<T>;
    getReport<T>(name: string, params?: Record<string, unknown>): Promise<T>;
  }

  function parseXeroDate(raw: unknown): Date | null {
    if (typeof raw !== "string") return null;
    const m = raw.match(/\/Date\((\d+)/);
    return m ? new Date(Number(m[1])) : null;
  }

  // -- Config -------------------------------------------------------------------

  /** Calendar used for "today" and the previous business day. */
  const TIME_ZONE = "Australia/Sydney";
  const MAX_PAGES = 10;
  /** Invoice IDs per /Invoices?IDs= request (keeps the URL short). */
  const INVOICE_BATCH = 40;
  const DAY_MS = 86_400_000;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // -- Helpers ------------------------------------------------------------------

  type Rec = Record<string, unknown>;

  /** UTC-midnight timestamp of the calendar date `d` falls on in TIME_ZONE. */
  function localDay(d: Date): number {
    const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d).split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  }

  /** Xero dates are calendar dates at UTC midnight — normalise to that day. */
  function xeroDay(raw: unknown): number | null {
    const d = parseXeroDate(raw);
    return d ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : null;
  }

  /** dd-Mmm-yy */
  function formatDay(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getUTCDate()).padStart(2, "0")}-${MONTHS[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
  }

  /** "Mon 26-Oct-26" */
  const weekdayDay = (ts: number) => `${WEEKDAYS[new Date(ts).getUTCDay()]} ${formatDay(ts)}`;

  /** "9:05 AM" in TIME_ZONE */
  const clockTime = (d: Date) =>
    new Intl.DateTimeFormat("en-AU", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true })
      .format(d)
      .toUpperCase();

  /** YYYY-MM-DD for Xero report params */
  const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

  /** DateTime(2026,10,24) for Xero `where` filters */
  function xeroDateTime(ts: number): string {
    const d = new Date(ts);
    return `DateTime(${d.getUTCFullYear()},${d.getUTCMonth() + 1},${d.getUTCDate()})`;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  /** A$1,234.50 */
  function currency(n: number): string {
    return `A$${Math.abs(round2(n)).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  /** +A$1,234.50 / -A$1,234.50 / A$0.00 */
  function signedCurrency(n: number): string {
    const r = round2(n);
    return r > 0 ? `+${currency(r)}` : r < 0 ? `-${currency(r)}` : currency(0);
  }

  /** ▲ +A$18.13 / ▼ -A$2,606.45 / A$0.00 */
  const badgeText = (n: number) => (round2(n) > 0 ? "▲ " : round2(n) < 0 ? "▼ " : "") + signedCurrency(n);

  /** Signed balance: -A$12,023.26 */
  const balanceText = (n: number) => (round2(n) < 0 ? `-${currency(n)}` : currency(n));

  const direction = (n: number): "up" | "down" | "flat" => (round2(n) > 0 ? "up" : round2(n) < 0 ? "down" : "flat");
  const toneFor = (n: number) => (round2(n) > 0 ? "success" : round2(n) < 0 ? "destructive" : "muted");
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const num = (v: unknown) => {
    const n = Number(String(v ?? "").replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  };

  /**
   * The business day before `today` (UTC-midnight timestamp). Monday, Saturday
   * and Sunday all compare against Friday. Public holidays are not skipped.
   */
  function previousBusinessDay(today: number): number {
    let day = today - DAY_MS;
    while ([0, 6].includes(new Date(day).getUTCDay())) day -= DAY_MS;
    return day;
  }

  /**
   * A calendar date as YYYY-MM-DD → its UTC-midnight timestamp. Rejects anything
   * else, including dates that roll over ("2026-02-31"), so a typo can't quietly
   * shift the window a report is built from.
   */
  function parseIsoDay(raw: string | undefined, label: string): number | null {
    if (raw === undefined || raw.trim() === "") return null;
    const text = raw.trim();
    const ts = Date.parse(`${text}T00:00:00Z`);
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text) || !Number.isFinite(ts) || isoDay(ts) !== text) {
      throw new Error(`${label} must be a calendar date as YYYY-MM-DD, got "${raw}".`);
    }
    return ts;
  }

  /** Signed effect of a bank transaction on its account: money received is +, money spent is -. */
  const bankTxAmount = (t: Rec) => round2((String(t.Type ?? "").startsWith("RECEIVE") ? 1 : -1) * num(t.Total));

  const BANK_TX_KIND: Record<string, string> = {
    RECEIVE: "Money received",
    SPEND: "Money spent",
    "RECEIVE-TRANSFER": "Transfer in",
    "SPEND-TRANSFER": "Transfer out",
    "RECEIVE-OVERPAYMENT": "Overpayment",
    "SPEND-OVERPAYMENT": "Overpayment",
    "RECEIVE-PREPAYMENT": "Prepayment",
    "SPEND-PREPAYMENT": "Prepayment",
  };

  /** Payment types that put money into the bank account; the rest take it out. */
  const PAYMENT_IN = new Set(["ACCRECPAYMENT", "APCREDITPAYMENT", "APOVERPAYMENTPAYMENT", "APPREPAYMENTPAYMENT"]);
  /** Signed effect of a payment on the bank account it was made from or into. */
  const paymentAmount = (p: Rec) => round2((PAYMENT_IN.has(String(p.PaymentType ?? "")) ? 1 : -1) * num(p.Amount));
  const PAYMENT_KIND: Record<string, string> = {
    ACCRECPAYMENT: "Customer payment",
    ACCPAYPAYMENT: "Bill payment",
    ARCREDITPAYMENT: "Credit note refund",
    APCREDITPAYMENT: "Credit note refund",
    AROVERPAYMENTPAYMENT: "Overpayment refund",
    APOVERPAYMENTPAYMENT: "Overpayment refund",
    ARPREPAYMENTPAYMENT: "Prepayment refund",
    APPREPAYMENTPAYMENT: "Prepayment refund",
  };

  // -- Core ---------------------------------------------------------------------

  interface BalanceDifferenceTransaction {
    id: string;
    /** Account the money was coded to: "200", "Split" (several accounts) or "" when Xero doesn't say */
    accountCode: string;
    /** "Sales", "3 accounts" or the transaction type when there's no code */
    accountName: string;
    /** Contact name ("" when none) */
    contact: string;
    /** "INV-2041 · Customer payment · Mon 26-Oct-26" */
    detail: string;
    /** Signed, no plus: "A$1,000.00" / "-A$500.00" */
    amountDisplay: string;
    /** "destructive" when money went out, else "default" */
    amountTone: string;
    /** "2026-10-26" — the day the transaction is dated, for sorting and filtering */
    date: string;
    /** "Mon 26-Oct-26" */
    dateText: string;
    /** Contact, reference or description */
    title: string;
    /** "Mon 26-Oct-26 · Bill payment · INV-0042" */
    subtitle: string;
    amount: number;
    /** "+A$1,234.50" / "-A$1,234.50" */
    amountText: string;
    tone: string;
    url: string;
  }

  /**
   * What is in Xero for a bank account but not yet matched to a bank statement
   * line. Xero's API doesn't expose the bank's own balance, so this is the part
   * of the gap between the two that can be seen: money recorded in Xero (a
   * payment run, a cheque, a manual entry) that hasn't come through the bank feed
   * and been reconciled.
   */
  interface UnreconciledSummary {
    /** Entries not yet reconciled, dated on or before the end of the window */
    count: number;
    /** Money in, as a positive number */
    moneyIn: number;
    /** Money out, as a negative number */
    moneyOut: number;
    /** moneyIn + moneyOut */
    net: number;
    /** Date of the oldest entry, "2026-09-14", or "" when there are none */
    oldest: string;
    /** "Mon 14-Sep-26" */
    oldestText: string;
    /** "3 not yet matched to the bank" / "All matched to the bank" */
    text: string;
  }

  interface BalanceDifferenceAccount {
    accountId: string;
    name: string;
    balance: number;
    balanceText: string;
    previousBalance: number;
    /** "-A$9,416.81" */
    previousBalanceText: string;
    /** "was -A$9,416.81 on Fri 23-Oct-26" */
    wasText: string;
    difference: number;
    /** "+A$1,234.50" */
    differenceText: string;
    /** "▲ +A$1,234.50" */
    badgeText: string;
    direction: "up" | "down" | "flat";
    tone: string;
    /** "Why it changed · Business Bank Account" */
    whyTitle: string;
    /** "WHY IT CHANGED · BUSINESS BANK ACCOUNT" (tile section heading) */
    whyHeading: string;
    /** "3 transactions" */
    transactionCountText: string;
    /** "Closing balance Fri 23-Oct-26" */
    closingLabel: string;
    /** "Fri 23-Oct-26" */
    previousDayText: string;
    /** "Mon 26-Oct-26" */
    todayText: string;
    /** "Total of the transactions" — always equals the difference: "A$3,000.00" / "-A$2,523.26" */
    totalText: string;
    /** "Transactions add up to the difference (A$24,000.00 → A$27,000.00)" */
    checkText: string;
    moneyIn: number;
    moneyInText: string;
    moneyOut: number;
    moneyOutText: string;
    transactions: BalanceDifferenceTransaction[];
    /** Entries in Xero not yet reconciled to the bank; absent when they couldn't be fetched */
    unreconciled?: UnreconciledSummary;
  }

  /**
   * Per bank account: today's balance vs the closing balance of the previous
   * business day, plus the transactions dated in between. Pure — exported for
   * tests.
   *
   * `summary`: Xero BankSummary report for (previous business day + 1) → today,
   *   so each account's opening balance is the previous business day's close.
   * `bankAccounts`: Accounts with Type BANK (AccountID ↔ Name).
   * `bankTransactions`: AUTHORISED BankTransactions dated in the window.
   * `payments`: AUTHORISED Payments dated in the window.
   */
  function computeBankBalanceDifference(
    summary: Rec | undefined,
    bankAccounts: Rec[],
    bankTransactions: Rec[],
    payments: Rec[],
    now: Date,
    invoices: Rec[] = [],
    opts: {
      /** UTC-midnight timestamp of the first day in the window. */
      from?: number;
      /** UTC-midnight timestamp of the last day in the window. */
      to?: number;
      /** The transaction fetch hit its page cap, so some rows are missing. */
      truncated?: boolean;
      /**
       * Every AUTHORISED bank transaction and payment not yet reconciled and dated
       * on or before the end of the window. Leave out when they couldn't be fetched.
       */
      unreconciled?: { bankTransactions: Rec[]; payments: Rec[]; truncated: boolean };
    } = {},
  ) {
    const toDay = opts.to ?? localDay(now);
    const fromDay = opts.from ?? previousBusinessDay(toDay) + DAY_MS;
    // The opening balance is the close of the day before the window starts.
    const compareDay = fromDay - DAY_MS;
    const compareLabel = weekdayDay(compareDay);
    // True only when the window really is "today vs the previous business day",
    // so the wording never claims a comparison the figures aren't making.
    const isDefaultRange = toDay === localDay(now) && compareDay === previousBusinessDay(toDay);
    const rangeText = isDefaultRange
      ? `today (${weekdayDay(toDay)}) vs ${compareLabel}, last business day`
      : `${weekdayDay(fromDay)} to ${weekdayDay(toDay)}`;

    const idByName = new Map<string, string>();
    const nameByCode = new Map<string, string>();
    for (const a of bankAccounts) {
      if (a.Code) nameByCode.set(String(a.Code), String(a.Name ?? ""));
      if (a.AccountID && (a.Type === undefined || a.Type === "BANK")) idByName.set(String(a.Name ?? ""), String(a.AccountID));
    }
    const linesByInvoice = new Map<string, Rec[]>(
      invoices.map(i => [String(i.InvoiceID ?? ""), (i.LineItems as Rec[] | undefined) ?? []]),
    );

    /** The account the lines were coded to — one code, or "Split" when they differ. */
    const coding = (lines: Rec[], fallback: string): { accountCode: string; accountName: string } => {
      const codes = [...new Set(lines.map(l => String(l.AccountCode ?? "")).filter(Boolean))];
      if (codes.length === 1) return { accountCode: codes[0], accountName: nameByCode.get(codes[0]) ?? "" };
      if (codes.length > 1) return { accountCode: "Split", accountName: `${codes.length} accounts` };
      return { accountCode: "", accountName: fallback };
    };
    const shown = (amount: number) => ({ amountDisplay: balanceText(amount), amountTone: amount < 0 ? "destructive" : "default" });

    // BankSummary rows: [name, opening, cash received, cash spent, closing]
    const rows: Rec[] = [];
    const walk = (list: unknown) => {
      for (const r of (list as Rec[] | undefined) ?? []) {
        if (r.RowType === "Row") rows.push(r);
        if (r.Rows) walk(r.Rows);
      }
    };
    walk(summary?.Rows);

    const balances = rows.map(r => {
      const cells = (r.Cells as Rec[] | undefined) ?? [];
      const name = String(cells[0]?.Value ?? "");
      const attrId = ((cells[0]?.Attributes as Rec[] | undefined) ?? []).find(a => /account/i.test(String(a.Id)))?.Value;
      const previousBalance = round2(num(cells[1]?.Value));
      const balance = round2(num(cells[4]?.Value));
      return {
        accountId: String(attrId ?? idByName.get(name) ?? name),
        name,
        balance,
        previousBalance,
        difference: round2(balance - previousBalance),
      };
    });

    type Row = Omit<BalanceDifferenceTransaction, "date" | "dateText"> & { day: number };
    const byAccount = new Map<string, Row[]>(balances.map(a => [a.accountId, []]));

    for (const t of bankTransactions) {
      const list = byAccount.get(String((t.BankAccount as Rec | undefined)?.AccountID ?? ""));
      const day = xeroDay(t.Date);
      if (!list || day === null) continue;
      const type = String(t.Type ?? "");
      const amount = bankTxAmount(t);
      const line = ((t.LineItems as Rec[] | undefined) ?? [])[0];
      const kind = BANK_TX_KIND[type] ?? "Bank transaction";
      const title = String((t.Contact as Rec | undefined)?.Name || t.Reference || line?.Description || kind);
      const id = String(t.BankTransactionID ?? "");
      const contact = String((t.Contact as Rec | undefined)?.Name ?? "");
      list.push({
        id,
        day,
        ...coding((t.LineItems as Rec[] | undefined) ?? [], kind),
        contact,
        detail: [t.Reference ? String(t.Reference) : String(line?.Description ?? ""), kind, weekdayDay(day)]
          .filter(Boolean)
          .join(" · "),
        ...shown(amount),
        title,
        subtitle: [weekdayDay(day), kind, t.Reference && t.Reference !== title ? String(t.Reference) : ""]
          .filter(Boolean)
          .join(" · "),
        amount,
        amountText: signedCurrency(amount),
        tone: toneFor(amount),
        url: id ? `https://go.xero.com/Bank/ViewTransaction.aspx?bankTransactionID=${id}` : "https://go.xero.com",
      });
    }

    for (const p of payments) {
      const list = byAccount.get(String((p.Account as Rec | undefined)?.AccountID ?? ""));
      const day = xeroDay(p.Date);
      if (!list || day === null) continue;
      const type = String(p.PaymentType ?? "");
      const amount = paymentAmount(p);
      const doc = (p.Invoice ?? p.CreditNote ?? p.Prepayment ?? p.Overpayment) as Rec | undefined;
      const docNumber = String(doc?.InvoiceNumber ?? doc?.CreditNoteNumber ?? "");
      const kind = PAYMENT_KIND[type] ?? "Payment";
      const title = String((doc?.Contact as Rec | undefined)?.Name || p.Reference || docNumber || kind);
      const invoiceId = String((p.Invoice as Rec | undefined)?.InvoiceID ?? "");
      const invoiceType = String((p.Invoice as Rec | undefined)?.Type ?? "");
      list.push({
        id: String(p.PaymentID ?? ""),
        day,
        ...coding(linesByInvoice.get(invoiceId) ?? [], kind),
        contact: String((doc?.Contact as Rec | undefined)?.Name ?? ""),
        detail: [docNumber, kind, weekdayDay(day)].filter(Boolean).join(" · "),
        ...shown(amount),
        title,
        subtitle: [weekdayDay(day), kind, docNumber].filter(Boolean).join(" · "),
        amount,
        amountText: signedCurrency(amount),
        tone: toneFor(amount),
        url: invoiceId
          ? `https://go.xero.com/${invoiceType === "ACCPAY" ? "AccountsPayable" : "AccountsReceivable"}/View.aspx?InvoiceID=${invoiceId}`
          : "https://go.xero.com",
      });
    }

    // Not yet matched to the bank, per account. Counted over all time up to the
    // end of the window, not just inside it: an old unmatched cheque is the very
    // thing that keeps the Xero balance away from the bank's.
    const unmatched = new Map<string, { amount: number; day: number }[]>(balances.map(a => [a.accountId, []]));
    for (const t of opts.unreconciled?.bankTransactions ?? []) {
      const day = xeroDay(t.Date);
      if (t.IsReconciled !== false || day === null) continue;
      unmatched.get(String((t.BankAccount as Rec | undefined)?.AccountID ?? ""))?.push({ amount: bankTxAmount(t), day });
    }
    for (const p of opts.unreconciled?.payments ?? []) {
      const day = xeroDay(p.Date);
      if (p.IsReconciled !== false || day === null) continue;
      unmatched.get(String((p.Account as Rec | undefined)?.AccountID ?? ""))?.push({ amount: paymentAmount(p), day });
    }
    const unreconciledFor = (accountId: string): UnreconciledSummary | undefined => {
      if (!opts.unreconciled) return undefined;
      const list = unmatched.get(accountId) ?? [];
      const moneyIn = round2(list.filter(u => u.amount > 0).reduce((n, u) => n + u.amount, 0));
      const moneyOut = round2(list.filter(u => u.amount < 0).reduce((n, u) => n + u.amount, 0));
      const oldest = list.length ? Math.min(...list.map(u => u.day)) : null;
      return {
        count: list.length,
        moneyIn,
        moneyOut,
        net: round2(moneyIn + moneyOut),
        oldest: oldest === null ? "" : isoDay(oldest),
        oldestText: oldest === null ? "" : weekdayDay(oldest),
        text: list.length === 0 ? "All matched to the bank" : `${list.length} not yet matched to the bank`,
      };
    };

    const accounts = balances.map((a): BalanceDifferenceAccount => {
      const txns = byAccount.get(a.accountId) ?? [];
      txns.sort((x, y) => y.day - x.day || Math.abs(y.amount) - Math.abs(x.amount));

      // Anything the Bank Summary moved that the listed transactions don't
      // explain (e.g. a manual journal) shows as one "Other movements" row, so
      // closing + money in + money out always equals the balance now.
      const other = round2(a.difference - txns.reduce((s, t) => s + t.amount, 0));
      if (other !== 0) {
        txns.push({
          id: `other-${a.accountId}`,
          day: toDay,
          accountCode: "",
          accountName: opts.truncated ? "Not listed" : "Not itemised",
          contact: "Other movements",
          detail: opts.truncated ? "more transactions than this report lists" : "e.g. manual journals",
          ...shown(other),
          title: "Other movements",
          subtitle: opts.truncated
            ? "Not listed — this window has more transactions than the report lists"
            : "Not itemised (e.g. manual journals)",
          amount: other,
          amountText: signedCurrency(other),
          tone: toneFor(other),
          url: "https://go.xero.com/Bank/BankAccounts.aspx",
        });
      }

      const moneyIn = round2(txns.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0));
      const moneyOut = round2(txns.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0));
      return {
        ...a,
        balanceText: balanceText(a.balance),
        previousBalanceText: balanceText(a.previousBalance),
        wasText: `was ${balanceText(a.previousBalance)} on ${compareLabel}`,
        differenceText: signedCurrency(a.difference),
        badgeText: badgeText(a.difference),
        direction: direction(a.difference),
        tone: toneFor(a.difference),
        whyTitle: `Why it changed · ${a.name}`,
        whyHeading: `WHY IT CHANGED · ${a.name.toUpperCase()}`,
        transactionCountText: plural(txns.length, "transaction"),
        closingLabel: `Closing balance ${compareLabel}`,
        previousDayText: compareLabel,
        todayText: weekdayDay(toDay),
        totalText: balanceText(a.difference),
        checkText: `Transactions add up to the difference (${balanceText(a.previousBalance)} → ${balanceText(a.balance)})`,
        moneyIn,
        moneyInText: signedCurrency(moneyIn),
        moneyOut,
        moneyOutText: signedCurrency(moneyOut),
        transactions: txns.map(({ day, ...t }) => ({ ...t, date: isoDay(day), dateText: weekdayDay(day) })),
        ...(opts.unreconciled ? { unreconciled: unreconciledFor(a.accountId) } : {}),
      };
    });

    const totalDifference = round2(accounts.reduce((s, a) => s + a.difference, 0));
    // The tile opens on the account that moved most
    const defaultAccount = [...accounts].sort((x, y) => Math.abs(y.difference) - Math.abs(x.difference))[0];

    return {
      summary: {
        todayText: formatDay(toDay),
        compareDate: isoDay(compareDay),
        compareText: compareLabel,
        /** First day counted, "2026-10-26" */
        fromDate: isoDay(fromDay),
        /** Last day counted, "2026-10-26" */
        toDate: isoDay(toDay),
        /** The window is today vs the previous business day — no dates were asked for */
        isDefaultRange,
        /** "today (Mon 26-Oct-26) vs Fri 23-Oct-26, last business day" / "Thu 01-Oct-26 to Sat 31-Oct-26" */
        rangeText,
        /** Some transactions were left out because the fetch hit its page cap */
        transactionsTruncated: opts.truncated === true,
        /** The unreconciled counts were fetched (false: leave that part of the tile out) */
        unreconciledAvailable: opts.unreconciled !== undefined,
        /** There were more unreconciled entries than the report fetches, so the counts are a floor */
        unreconciledTruncated: opts.unreconciled?.truncated === true,
        /** "2 Accounts · today vs Fri 23-Oct-26 (last business day)" */
        eyebrow: isDefaultRange
          ? `${plural(accounts.length, "Account")} · today vs ${compareLabel} (last business day)`
          : `${plural(accounts.length, "Account")} · ${rangeText}`,
        /** "2 accounts · today (Mon 26-Oct-26) vs Fri 23-Oct-26, last business day" */
        subtitle: `${plural(accounts.length, "account")} · ${rangeText}`,
        accountCount: accounts.length,
        /** "· change since Fri 23-Oct-26" */
        allAccountsCaption: `· change since ${compareLabel}`,
        totalDifference,
        totalDifferenceText: signedCurrency(totalDifference),
        totalBadgeText: badgeText(totalDifference),
        totalDirection: direction(totalDifference),
        totalTone: toneFor(totalDifference),
        /** "From Xero bank transactions · updated 9:05 AM" */
        updatedText: `From Xero bank transactions · updated ${clockTime(now)}`,
        xeroUrl: "https://go.xero.com/Bank/BankAccounts.aspx",
      },
      defaultAccountId: defaultAccount?.accountId ?? "",
      accounts,
    };
  }

  // -- Main ---------------------------------------------------------------------

  async function paged(
    client: BbdClient,
    path: string,
    key: string,
    where: string,
  ): Promise<{ rows: Rec[]; truncated: boolean }> {
    const all: Rec[] = [];
    let truncated = false;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await client.get<Record<string, Rec[] | undefined>>(path, { where, page });
      const batch = res[key] ?? [];
      all.push(...batch);
      if (batch.length < 100) break;
      // A full last page means Xero has more to give and we stopped asking.
      if (page === MAX_PAGES) truncated = true;
    }
    return { rows: all, truncated };
  }

  /** The longest window the report will build, in days. */
  const MAX_RANGE_DAYS = 366;

  /**
   * Bank Account Balance Difference: each bank account's balance at the end of
   * the window against its balance at the close of the day before it, with the
   * bank transactions and payments that explain the change.
   *
   * With no dates that window is today vs the previous business day (Friday on
   * a Monday), which is what the daily tile and the daily report both ask for.
   */
  async function getXeroBankBalanceDifference(
    client: BbdClient,
    now = new Date(),
    args: { fromDate?: string; toDate?: string } = {},
  ): Promise<unknown> {
    const to = parseIsoDay(args.toDate, "toDate") ?? localDay(now);
    const from = parseIsoDay(args.fromDate, "fromDate") ?? previousBusinessDay(to) + DAY_MS;
    if (from > to) throw new Error(`fromDate (${isoDay(from)}) must be on or before toDate (${isoDay(to)}).`);
    if ((to - from) / DAY_MS + 1 > MAX_RANGE_DAYS) {
      throw new Error(`The window must be ${MAX_RANGE_DAYS} days or fewer; ${isoDay(from)} to ${isoDay(to)} is longer.`);
    }
    const dateWhere = `Date>=${xeroDateTime(from)}&&Date<=${xeroDateTime(to)}`;

    // Entries recorded in Xero that haven't been matched to a bank statement line,
    // up to the end of the window. An extra read, so a failure here must not take
    // the balances down with it: the tile just leaves that part out.
    const unreconciledWhere = `IsReconciled==false&&Status=="AUTHORISED"&&Date<=${xeroDateTime(to)}`;
    const unreconciledFetch = Promise.all([
      paged(client, "/BankTransactions", "BankTransactions", unreconciledWhere),
      paged(client, "/Payments", "Payments", unreconciledWhere),
    ]).then(
      ([bt, pay]) => ({ bankTransactions: bt.rows, payments: pay.rows, truncated: bt.truncated || pay.truncated }),
      () => undefined,
    );

    const [report, accountsRes, bankTransactions, payments, unreconciled] = await Promise.all([
      client.getReport<{ Reports?: Rec[] }>("BankSummary", { fromDate: isoDay(from), toDate: isoDay(to) }),
      // All accounts: BANK ones for the balances, the rest to name each transaction's account code
      client.get<{ Accounts?: Rec[] }>("/Accounts"),
      paged(client, "/BankTransactions", "BankTransactions", `Status=="AUTHORISED"&&${dateWhere}`),
      paged(client, "/Payments", "Payments", `Status=="AUTHORISED"&&${dateWhere}`),
      unreconciledFetch,
    ]);

    // A payment doesn't carry its invoice's lines, so fetch those invoices (with
    // page=1, Xero includes LineItems) to show which account each payment hit.
    const invoiceIds = [
      ...new Set(payments.rows.map(p => String((p.Invoice as Rec | undefined)?.InvoiceID ?? "")).filter(Boolean)),
    ];
    const invoices: Rec[] = [];
    for (let i = 0; i < invoiceIds.length; i += INVOICE_BATCH) {
      const res = await client.get<{ Invoices?: Rec[] }>("/Invoices", { IDs: invoiceIds.slice(i, i + INVOICE_BATCH).join(","), page: 1 });
      invoices.push(...(res.Invoices ?? []));
    }

    return computeBankBalanceDifference(
      report.Reports?.[0],
      accountsRes.Accounts ?? [],
      bankTransactions.rows,
      payments.rows,
      now,
      invoices,
      { from, to, truncated: bankTransactions.truncated || payments.truncated, unreconciled },
    );
  }


  return { computeBankBalanceDifference, getXeroBankBalanceDifference, parseIsoDay, previousBusinessDay, bankTxAmount, paymentAmount };
})();

export const bankBalanceDifference = bbd;

// `pages` and `limited` from bas-readiness-checks.ts, as on our Xero server.
const basPaging = (() => {
  type Raw = Record<string, unknown>;
  const PAGE_SIZE = 500;
  const MAX_PAGES = 20;

  /**
   * Every page of a paged Xero list (line items and full contact details come only on paged requests). Stops on Xero's
   * own `pagination.pageCount` when it sends one, else when a page comes back short of 100 rows (Xero's default page
   * size, in case pageSize is ignored).
   */
  async function pages(
    client: CalcClient,
    path: string,
    key: string,
    params: Record<string, string | number | boolean>,
    /** Rows per page to ask for; null leaves Xero's default (100). */
    pageSize: number | null = PAGE_SIZE,
  ): Promise<{ rows: Raw[]; truncated: boolean }> {
    const rows: Raw[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await client.get<Record<string, unknown>>(path, pageSize === null ? { ...params, page } : { ...params, page, pageSize });
      const batch = (res[key] as Raw[] | undefined) ?? [];
      rows.push(...batch);
      const pageCount = (res.pagination as { pageCount?: number } | undefined)?.pageCount;
      const last = typeof pageCount === "number" ? page >= pageCount : batch.length < 100;
      if (last || batch.length === 0) return { rows, truncated: false };
    }
    return { rows, truncated: true };
  }

  /** Run tasks with at most `limit` in flight: Xero allows 5 concurrent calls per organisation, shared with tiles. */
  async function limited<T>(tasks: Array<() => Promise<T>>, limit = 3): Promise<T[]> {
    const out: T[] = new Array(tasks.length);
    let next = 0;
    const worker = async () => {
      while (next < tasks.length) {
        const i = next++;
        out[i] = await tasks[i]();
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    return out;
  }

  return { pages, limited };
})();

// unreconciled-by-account.ts, as on our Xero server (myhub-mcp-servers xero-accounting/api).
const unreconciledByAccount = (() => {
  const { bankTxAmount, paymentAmount } = bbd;
  const { limited, pages } = basPaging;
  const { parseXeroDate } = rateVariance;
  // Unreconciled entries per bank account, split by whether the account is being
  // reconciled at all.
  //
  // "Unreconciled" is the ledger side: AUTHORISED bank transactions and AUTHORISED
  // payments into or out of a BANK account that no bank statement line has matched
  // yet (a batch payment is one line on Xero's reconcile screen, so it counts once).
  // That is NOT Xero's "Reconcile N items", which counts the bank's own statement
  // lines and is not exposed by the Accounting API.
  //
  // Xero's Accounting API also doesn't say which accounts have a bank feed. What it
  // does show is whether anything on an account was reconciled lately, which is what
  // a fed account (or one whose statements are imported) looks like. An account with
  // nothing reconciled in the lookback window isn't being reconciled, so its
  // unreconciled entries can't be compared with anything on Xero's reconcile screen;
  // they are reported separately instead of being added to the comparable figure.

  type Rec = Record<string, unknown>;

  const DAY_MS = 86_400_000;
  const DEFAULT_LOOKBACK_DAYS = 90;
  /** Rows per page for the reconciled-activity read (Xero's maximum). */
  const PAGE_SIZE = 1000;
  /** Pages of reconciled activity read in bulk before checking accounts one by one. */
  const RECONCILED_PAGES = 2;
  /** Accounts checked one by one when the bulk read didn't settle them. */
  const MAX_SINGLE_CHECKS = 40;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);
  /** "14 Sep 2026" */
  const dayText = (ts: number) => {
    const d = new Date(ts);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  const xeroDateTime = (ts: number) => {
    const d = new Date(ts);
    return `DateTime(${d.getUTCFullYear()},${d.getUTCMonth() + 1},${d.getUTCDate()})`;
  };
  /** Xero dates are calendar dates at UTC midnight; normalise to that day. */
  const xeroDay = (raw: unknown): number | null => {
    const d = parseXeroDate(raw);
    return d ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : null;
  };
  const num = (v: unknown) => {
    const n = Number(String(v ?? "").replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  };
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-AU")} ${n === 1 ? one : many}`;

  const isFalse = (v: unknown) => v === false || v === "false";
  const isTrue = (v: unknown) => v === true || v === "true";
  const isAuthorised = (v: unknown) => v === undefined || v === "AUTHORISED";
  const bankTxAccount = (t: Rec) => String((t.BankAccount as Rec | undefined)?.AccountID ?? "");
  const paymentAccount = (p: Rec) => String((p.Account as Rec | undefined)?.AccountID ?? "");
  const batchId = (p: Rec) =>
    String(p.BatchPaymentID ?? (p.BatchPayment as Rec | undefined)?.BatchPaymentID ?? "");
  interface UnreconciledAccount {
    accountId: string;
    name: string;
    /** Entries not yet matched to a bank statement line (a batch payment counts once) */
    count: number;
    moneyIn: number;
    moneyOut: number;
    /** Oldest unreconciled entry, "2026-09-14", or "" */
    oldest: string;
    /** Something on this account dated in the lookback window has been reconciled */
    reconciledRecently: boolean;
    /** Newest reconciled entry seen in the window, "2026-11-20", or "" when none */
    lastReconciled: string;
    /** "Last reconciled entry 20 Nov 2026" / "Nothing reconciled in the last 90 days" */
    reconciledText: string;
  }

  interface UnreconciledByAccount {
    summary: {
      /** Every unreconciled entry on every bank account */
      count: number;
      /** On accounts reconciled in the lookback window: the part to compare with Xero's reconcile screen */
      reconciledAccountsCount: number;
      /** On accounts with nothing reconciled in the lookback window */
      idleAccountsCount: number;
      reconciledAccounts: number;
      idleAccounts: number;
      lookbackDays: number;
      /** More unreconciled entries than were read, so the counts are a floor */
      truncated: boolean;
      /** "92 on 9 accounts reconciled in the last 90 days" */
      reconciledText: string;
      /** "70 on 12 accounts with nothing reconciled in the last 90 days" */
      idleText: string;
      /** Why this isn't Xero's number, for the tile's note */
      note: string;
    };
    accounts: UnreconciledAccount[];
  }

  /**
   * Pure: the per-account split. `reconciledDays` holds, for each account id, the
   * newest date of a reconciled entry seen in the lookback window.
   */
  function computeUnreconciledByAccount(
    bankAccounts: Rec[],
    unreconciledBankTransactions: Rec[],
    unreconciledPayments: Rec[],
    reconciledDays: Map<string, number>,
    opts: { lookbackDays?: number; truncated?: boolean } = {},
  ): UnreconciledByAccount {
    const lookbackDays = opts.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
    const banks = bankAccounts.filter(a => a.AccountID && (a.Type === undefined || a.Type === "BANK"));
    const byId = new Map(
      banks.map(a => [
        String(a.AccountID),
        { name: String(a.Name ?? ""), count: 0, moneyIn: 0, moneyOut: 0, oldest: null as number | null },
      ]),
    );
    const add = (accountId: string, amount: number, raw: unknown) => {
      const acc = byId.get(accountId);
      if (!acc) return;
      acc.count += 1;
      if (amount >= 0) acc.moneyIn += amount;
      else acc.moneyOut += amount;
      const day = xeroDay(raw);
      if (day !== null && (acc.oldest === null || day < acc.oldest)) acc.oldest = day;
    };

    for (const t of unreconciledBankTransactions) {
      if (!isFalse(t.IsReconciled) || !isAuthorised(t.Status)) continue;
      add(bankTxAccount(t), bankTxAmount(t), t.Date);
    }
    const batches = new Set<string>();
    for (const p of unreconciledPayments) {
      if (!isFalse(p.IsReconciled) || !isAuthorised(p.Status)) continue;
      const accountId = paymentAccount(p);
      if (!byId.has(accountId)) continue; // not a bank account (e.g. a clearing account): never reconciled
      const batch = batchId(p);
      if (batch) {
        if (batches.has(batch)) continue;
        batches.add(batch);
      }
      add(accountId, paymentAmount(p), p.Date);
    }

    const window = `in the last ${lookbackDays} days`;
    const accounts: UnreconciledAccount[] = [...byId.entries()]
      .map(([accountId, a]) => {
        const last = reconciledDays.get(accountId);
        return {
          accountId,
          name: a.name,
          count: a.count,
          moneyIn: round2(a.moneyIn),
          moneyOut: round2(a.moneyOut),
          oldest: a.oldest === null ? "" : isoDay(a.oldest),
          reconciledRecently: last !== undefined,
          lastReconciled: last === undefined ? "" : isoDay(last),
          reconciledText: last === undefined ? `Nothing reconciled ${window}` : `Last reconciled entry ${dayText(last)}`,
        };
      })
      .filter(a => a.count > 0)
      .sort((x, y) => Number(y.reconciledRecently) - Number(x.reconciledRecently) || y.count - x.count);

    const reconciled = accounts.filter(a => a.reconciledRecently);
    const idle = accounts.filter(a => !a.reconciledRecently);
    const sum = (list: UnreconciledAccount[]) => list.reduce((n, a) => n + a.count, 0);
    const reconciledCount = sum(reconciled);
    const idleCount = sum(idle);
    return {
      summary: {
        count: reconciledCount + idleCount,
        reconciledAccountsCount: reconciledCount,
        idleAccountsCount: idleCount,
        reconciledAccounts: reconciled.length,
        idleAccounts: idle.length,
        lookbackDays,
        truncated: opts.truncated === true,
        reconciledText: `${reconciledCount.toLocaleString("en-AU")} on ${plural(reconciled.length, "account")} reconciled ${window}`,
        idleText: `${idleCount.toLocaleString("en-AU")} on ${plural(idle.length, "account")} with nothing reconciled ${window}`,
        note:
          "Entries in Xero not yet matched to a bank statement line. Not Xero's \"Reconcile\" number, which counts " +
          "bank feed lines still to match and isn't available outside Xero. Accounts with nothing reconciled lately " +
          "usually have no bank feed.",
      },
      accounts,
    };
  }

  /**
   * The newest reconciled entries, at most RECONCILED_PAGES pages of them. Only
   * which accounts appear matters, so this stops early rather than read a busy
   * organisation's whole quarter; `truncated` says there was more.
   */
  async function firstPages(
    client: CalcClient,
    path: string,
    key: string,
    where: string,
  ): Promise<{ rows: Rec[]; truncated: boolean }> {
    const rows: Rec[] = [];
    for (let page = 1; page <= RECONCILED_PAGES; page++) {
      const res = await client.get<Record<string, unknown>>(path, { where, order: "Date DESC", page, pageSize: PAGE_SIZE });
      const batch = (res[key] as Rec[] | undefined) ?? [];
      rows.push(...batch);
      const pageCount = (res.pagination as { pageCount?: number } | undefined)?.pageCount;
      const last = typeof pageCount === "number" ? page >= pageCount : batch.length < 100;
      if (last || batch.length === 0) return { rows, truncated: false };
    }
    return { rows, truncated: true };
  }

  type UnreconciledArgs = { lookbackDays?: number };

  /**
   * Reads the unreconciled entries, the bank accounts, and enough reconciled
   * activity to tell which accounts are being reconciled.
   */
  async function getXeroUnreconciledByAccount(
    client: CalcClient,
    now = new Date(),
    args: UnreconciledArgs = {},
  ): Promise<UnreconciledByAccount> {
    const lookbackDays = args.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const from = today - lookbackDays * DAY_MS;
    const since = `Date>=${xeroDateTime(from)}`;
    const unreconciledWhere = `IsReconciled==false&&Status=="AUTHORISED"`;
    const reconciledWhere = `IsReconciled==true&&Status=="AUTHORISED"&&${since}`;

    const [accountsRes, unrecTx, unrecPay, recTx, recPay] = await Promise.all([
      client.get<{ Accounts?: Rec[] }>("/Accounts", { where: `Type=="BANK"` }),
      pages(client, "/BankTransactions", "BankTransactions", { where: unreconciledWhere }, PAGE_SIZE),
      pages(client, "/Payments", "Payments", { where: unreconciledWhere }, PAGE_SIZE),
      firstPages(client, "/BankTransactions", "BankTransactions", reconciledWhere),
      firstPages(client, "/Payments", "Payments", reconciledWhere),
    ]);
    const bankAccounts = accountsRes.Accounts ?? [];

    const reconciledDays = new Map<string, number>();
    const seen = (accountId: string, raw: unknown) => {
      const day = xeroDay(raw);
      if (!accountId || day === null || day < from) return;
      if ((reconciledDays.get(accountId) ?? -Infinity) < day) reconciledDays.set(accountId, day);
    };
    for (const t of recTx.rows) if (isTrue(t.IsReconciled)) seen(bankTxAccount(t), t.Date);
    for (const p of recPay.rows) if (isTrue(p.IsReconciled)) seen(paymentAccount(p), p.Date);

    // If the bulk read stopped early, an account it didn't reach may still have
    // been reconciled. Ask about those accounts one by one, but only the ones that
    // have unreconciled entries, since only they appear in the result.
    if (recTx.truncated || recPay.truncated) {
      const withEntries = new Set<string>([
        ...unrecTx.rows.map(bankTxAccount),
        ...unrecPay.rows.map(paymentAccount),
      ]);
      const unsettled = bankAccounts
        .map(a => String(a.AccountID ?? ""))
        .filter(id => id && withEntries.has(id) && !reconciledDays.has(id))
        .slice(0, MAX_SINGLE_CHECKS);
      await limited(
        unsettled.map(id => async () => {
          const one = { order: "Date DESC", page: 1, pageSize: 1 };
          const tx = await client.get<{ BankTransactions?: Rec[] }>("/BankTransactions", {
            ...one,
            where: `${reconciledWhere}&&BankAccount.AccountID==Guid("${id}")`,
          });
          const hit = (tx.BankTransactions ?? []).find(t => isTrue(t.IsReconciled));
          if (hit) return seen(id, hit.Date);
          const pay = await client.get<{ Payments?: Rec[] }>("/Payments", {
            ...one,
            where: `${reconciledWhere}&&Account.AccountID==Guid("${id}")`,
          });
          const paid = (pay.Payments ?? []).find(p => isTrue(p.IsReconciled));
          if (paid) seen(id, paid.Date);
        }),
      );
    }

    return computeUnreconciledByAccount(bankAccounts, unrecTx.rows, unrecPay.rows, reconciledDays, {
      lookbackDays,
      truncated: unrecTx.truncated || unrecPay.truncated,
    });
  }

  return { computeUnreconciledByAccount, getXeroUnreconciledByAccount };
})();
xeroCalc.unreconciledByAccount = unreconciledByAccount;
XERO_CALCS['unreconciled_by_account'] = (client, args) =>
  unreconciledByAccount.getXeroUnreconciledByAccount(client, new Date(), args as { lookbackDays?: number });

const BBD_STATE = '/calc/bank_balance_difference';
const BBD_STATUS = '/calc/bbd_status';
/** Our server's Xero paths, as operations of the Xero API connector. */
const BBD_OPERATIONS: Record<string, string> = {
  '/Accounts': 'list_accounts',
  '/BankTransactions': 'list_bank_transactions',
  '/Payments': 'list_payments',
  '/Invoices': 'list_invoices',
};
/** Latest run per store: a newer date range supersedes one still loading. */
const bbdRuns = new WeakMap<object, number>();

const bank_balance_load: PluginWidgetAction = {
  description:
    'Work out the Bank Balance Change figures from Xero API reads (bank summary, accounts, bank transactions, payments, invoices) and write them to /calc/bank_balance_difference.',
  schema: {
    type: 'object',
    properties: {
      fromDate: { type: 'string' },
      toDate: { type: 'string' },
      reads: { type: 'array' },
      fetchedAt: {},
    },
  },
  handler: async (params, ctx) => {
    const store = ctx.store;
    if (!store) return;
    // Fired from the host's stamp of the tile's first read (see xero_calc_load):
    // an empty stamp does nothing, and a refresh keeps the figures on screen.
    const refresh = 'fetchedAt' in params;
    if (refresh && !params.fetchedAt) return;
    const run = (bbdRuns.get(store) ?? 0) + 1;
    bbdRuns.set(store, run);
    const current = () => bbdRuns.get(store) === run;
    if (!refresh || store.get(BBD_STATE) == null) store.set(BBD_STATUS, { ready: false, error: '' });
    const fail = (error: string) => {
      if (current()) store.set(BBD_STATUS, { ready: true, error });
    };
    const tools = ctx.tools;
    if (!tools) return fail('This tile needs a newer version of Workspace.');

    const read = async <T,>(operation: string, args: Record<string, unknown>): Promise<T> => {
      const reply = await tools.call('xero-api', operation, args);
      if (!reply.ok) throw new Error(reply.error);
      return reply.data as T;
    };
    const client = {
      get: <T,>(path: string, query: Record<string, unknown> = {}) => {
        const operation = BBD_OPERATIONS[path];
        if (!operation) throw new Error(`No Xero API operation for ${path}`);
        const { IDs, ...rest } = query;
        return read<T>(operation, IDs === undefined ? rest : { ...rest, ids: IDs });
      },
      getReport: <T,>(name: string, query: Record<string, unknown> = {}) => {
        if (name !== 'BankSummary') throw new Error(`No Xero API operation for the ${name} report`);
        return read<T>('get_bank_summary', query);
      },
    };
    const day = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
    try {
      const result = (await bbd.getXeroBankBalanceDifference(client, new Date(), {
        fromDate: day(params.fromDate),
        toDate: day(params.toDate),
      })) as Record<string, unknown>;
      if (!current()) return;
      store.set(BBD_STATE, result);
      store.set(BBD_STATUS, { ready: true, error: '' });
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    }
  },
};

const elements: PluginElementsModule = {
  slug: 'xero-accounting',
  functions: {
    analyze_bill_duplicates,
    analyze_autopay_exclusions,
    job_allocation_overview,
    time_ago,
    paginate,
    rate_variance_rows,
    ready_to_pay_held,
    format_date,
    status_tone,
    status_label,
    age_bucket,
    age_bucket_tone,
    age_buckets,
    invoices_in_bucket,
    bank_tx_icon,
    bank_tx_tone,
    bank_tx_label,
    reconciliation_breakdown,
    reconciliation_rows,
    action_queue_view,
    remittance_rows,
    remittance_breakdown,
    days_overdue,
    overdue_label,
    overdue_only,
    overdue_tone,
    awaiting_payment_breakdown,
    po_status_tone,
    quote_status_tone,
    this_month_range,
    prev_month_range,
    next_n_days,
    flatten_report_rows,
    report_find_row,
    analyze_duplicates,
    analyze_excluded_documents,
    bill_entry_add_line,
    bill_entry_line_total,
    bill_entry_grand_total,
    bill_entry_is_invalid,
    bill_entry_validation_message,
    bill_entry_build_payload,
    bill_entry_supplier_balances,
    bill_entry_tax_rate_lookup,
    bill_entry_line_tax,
    contra_opportunities,
    find_clearing_account,
    today_iso,
    contra_create_disabled,
    contra_document_link,
    fee_reimbursement_is_invalid,
    fee_reimbursement_validation_message,
    fee_reimbursement_build_payload,
    fee_reimbursement_account_tax_type,
    leave_provision_adjustment,
    leave_provision_is_invalid,
    leave_provision_validation_message,
    leave_provision_build_journal,
    account_options_by_type,
    expense_reimbursement_status,
    expense_reimbursement_is_invalid,
    expense_reimbursement_validation_message,
    expense_reimbursement_build_batch_payment,
    expense_reimbursement_other_charges_note,
    bank_balance_view,
    bank_balance_range,
    bank_balance_set_override,
  },
  actions: {
    bank_balance_load,
    xero_calc_load,
  },
};

export default elements;
