/**
 * clockify — widget-elements module
 * ──────────────────────────────────────────────────────────────────
 * Connector-specific `$computed` helpers contributed to the host's
 * widgets-system at runtime. The host prepends the slug `clockify_`
 * to every name in `functions`, so e.g. the spec-side reference is
 * `clockify_group_time_entries_by_day`.
 *
 * These exist because the system catalog has no way to (a) parse/sum
 * durations from Clockify's start/end timestamps, (b) bucket entries by
 * calendar day with a running total, or (c) render an arbitrary literal
 * hex color (no system component accepts one — `Dot`/`Badge` only take
 * semantic `tone` values). See each function's header for what it does
 * and, where relevant, what it deliberately does NOT do.
 */

import type { ComputedFunction, PluginElementsModule } from './types';

interface ClockifyProject {
  id?: string;
  name?: string;
  clientName?: string;
  billable?: boolean;
  archived?: boolean;
  [key: string]: unknown;
}

interface ClockifyTimeInterval {
  start?: string;
  end?: string | null;
}

interface ClockifyTimeEntry {
  id?: string;
  description?: string;
  billable?: boolean;
  project?: { name?: string; clientName?: string } | null;
  timeInterval?: ClockifyTimeInterval;
  [key: string]: unknown;
}

// ── internal helpers (not exported as $computed) ────────────────────

function parseMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

// Compact human duration from a minute count. "0m" / "15m" / "1h" / "1h 15m".
// No seconds — Clockify's own `trackTimeDownToSecond` setting is ignored on
// purpose, matching the "15m" / "1h 15m" display convention this tile uses
// everywhere else (see duration_between in the system catalog, which this
// mirrors for consistency).
function formatMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m === 0) return '0m';
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

// "10:17" — 24-hour, no seconds, viewer's local timezone (the browser's,
// not necessarily the Clockify account's own `settings.timeZone`).
function formatLocalTime(ms: number | null): string {
  if (ms == null) return '';
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  });
}

// "YYYY-MM-DD" in the viewer's local timezone — used as both the entry's
// day bucket and the "today"/"yesterday" comparison keys, so the two are
// always computed the same way and never mismatch across a DST boundary.
function localDayKey(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA');
}

function dayLabelFor(dayKey: string, todayKey: string, yesterdayKey: string): string {
  if (dayKey === todayKey) return 'Today';
  if (dayKey === yesterdayKey) return 'Yesterday';
  // `T00:00:00` (no zone suffix) parses as local time, matching localDayKey.
  const ms = Date.parse(`${dayKey}T00:00:00`);
  if (!Number.isFinite(ms)) return dayKey;
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

// A small, fixed categorical palette (the system's chart-series tones) —
// NOT Clockify's actual per-project hex. No system component accepts a
// literal hex color, so this is an honest substitute: consistent per
// project (same project always gets the same tone), not the vendor's
// actual assigned color.
const PROJECT_TONES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];

function toneForKey(key: string): string {
  if (!key) return 'muted';
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return PROJECT_TONES[hash % PROJECT_TONES.length] ?? 'muted';
}

// ── project_tone ──────────────────────────────────────────────────────
// Deterministic categorical tone for a project, keyed by its id (stable
// across refreshes, unlike keying by name). Args: { value: string }
const project_tone: ComputedFunction = (args) => {
  return toneForKey(String(args.value ?? ''));
};

// ── workspace_name ────────────────────────────────────────────────────
// Finds the workspace matching `workspaceId` in the raw workspaces array
// and returns its name — rather than always assuming index 0, which
// would be wrong for an account with more than one workspace.
// Args: { workspaces: Workspace[], workspaceId: string }
const workspace_name: ComputedFunction = (args) => {
  const workspaces = Array.isArray(args.workspaces) ? (args.workspaces as Array<{ id?: string; name?: string }>) : [];
  const id = String(args.workspaceId ?? '');
  if (!id) return '';
  const match = workspaces.find((w) => String(w.id ?? '') === id);
  return match?.name ?? '';
};

// ── now ───────────────────────────────────────────────────────────────
// Current epoch ms. Used to stamp a "last updated" timestamp in state on
// every successful refresh, read back via the system's own `relative_time`
// function for the "Updated Xm ago" header text. No args.
const now: ComputedFunction = () => Date.now();

// ── sort_projects ─────────────────────────────────────────────────────
// Real projects first (A–Z), projects whose name starts with "[SAMPLE]"
// last (A–Z within that group). Annotates each row with `_isSample` so the
// tile can render sample rows muted. Args: { value: Project[] }
const sort_projects: ComputedFunction = (args) => {
  const arr = Array.isArray(args.value) ? (args.value as ClockifyProject[]) : [];
  const annotated = arr.map((p) => ({
    ...p,
    _isSample: String(p.name ?? '').startsWith('[SAMPLE]'),
  }));
  annotated.sort((a, b) => {
    if (a._isSample !== b._isSample) return a._isSample ? 1 : -1;
    return String(a.name ?? '').localeCompare(String(b.name ?? ''));
  });
  return annotated.map((p, i) => ({ ...p, _isLast: i === annotated.length - 1 }));
};

// ── group_time_entries_by_day ─────────────────────────────────────────
// Takes the raw (hydrated) time-entries array and returns it reordered
// and annotated for a single flat `repeat` with inline day-section
// headers (json-render's `repeat` only reads a literal, absolute state
// path — there is no nested/grouped repeat — so day headers are rendered
// as part of each row, shown only when `_isFirstOfDay` is true).
//
// Order: any running entry (no `timeInterval.end`) first, then by start
// time descending. Day buckets and the "Today"/"Yesterday" labels are
// both computed from the viewer's local clock, so they can't disagree
// with each other even across a DST change.
//
// A running entry's elapsed time (`_durationLabel`, folded into its
// day's `_dayTotalLabel`) is "elapsed as of this fetch", not a live
// per-second counter — there's no mechanism in this widget system for a
// plugin to run its own client-side ticking timer (components here are
// either system primitives or composite specs built from them; neither
// supports an internal setInterval). It updates whenever the tile
// refetches — see the tile's own info overlay, which discloses this.
//
// Args: { value: TimeEntry[] }
const group_time_entries_by_day: ComputedFunction = (args) => {
  const arr = Array.isArray(args.value) ? (args.value as ClockifyTimeEntry[]) : [];
  const nowMs = Date.now();
  const todayKey = localDayKey(nowMs);
  const yesterdayKey = localDayKey(nowMs - 24 * 60 * 60 * 1000);

  const withMinutes = arr.map((e) => {
    const startMs = parseMs(e.timeInterval?.start);
    const endRaw = e.timeInterval?.end;
    const isRunning = endRaw == null;
    const endMs = isRunning ? nowMs : parseMs(endRaw);
    const minutes =
      startMs != null && endMs != null && endMs >= startMs ? (endMs - startMs) / 60000 : 0;
    const dayKey = startMs != null ? localDayKey(startMs) : '';
    return { entry: e, startMs, endMs, isRunning, minutes, dayKey };
  });

  withMinutes.sort((a, b) => {
    if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
    return (b.startMs ?? 0) - (a.startMs ?? 0);
  });

  const dayTotals = new Map<string, number>();
  for (const row of withMinutes) {
    dayTotals.set(row.dayKey, (dayTotals.get(row.dayKey) ?? 0) + row.minutes);
  }

  let lastDayKey: string | null = null;
  return withMinutes.map((row, i) => {
    const isFirstOfDay = row.dayKey !== lastDayKey;
    lastDayKey = row.dayKey;
    return {
      ...row.entry,
      _isRunning: row.isRunning,
      _isFirstOfDay: isFirstOfDay,
      _isLast: i === withMinutes.length - 1,
      _dayLabel: dayLabelFor(row.dayKey, todayKey, yesterdayKey),
      _dayTotalLabel: formatMinutes(dayTotals.get(row.dayKey) ?? 0),
      _durationLabel: row.isRunning ? formatMinutes(row.minutes) : formatMinutes(row.minutes),
      _startLabel: formatLocalTime(row.startMs),
      _endLabel: row.isRunning ? 'now' : formatLocalTime(row.endMs),
    };
  });
};

// ── sort_by_name_sample_last ──────────────────────────────────────────
// Generic version of sort_projects for any array with a `name` field —
// clients, tags, anything else Clockify seeds every workspace with a
// "[SAMPLE] ..." prefix on. Real rows first (A–Z), sample rows last
// (A–Z within that group), each annotated with `_isSample`/`_isLast`.
// Args: { value: Array<{ name?: string }> }
const sort_by_name_sample_last: ComputedFunction = (args) => {
  const arr = Array.isArray(args.value) ? (args.value as Array<{ name?: string }>) : [];
  const annotated = arr.map((row) => ({
    ...row,
    _isSample: String(row.name ?? '').startsWith('[SAMPLE]'),
  }));
  annotated.sort((a, b) => {
    if (a._isSample !== b._isSample) return a._isSample ? 1 : -1;
    return String(a.name ?? '').localeCompare(String(b.name ?? ''));
  });
  return annotated.map((row, i) => ({ ...row, _isLast: i === annotated.length - 1 }));
};

// ── group_time_entries_by_field ───────────────────────────────────────
// Sums elapsed minutes per client or per project across a flat list of
// hydrated time entries, for a simple time-breakdown summary (distinct
// from group_time_entries_by_day, which keeps entries flat and just
// annotates day boundaries — this one actually collapses rows).
//
// A running entry (no `timeInterval.end`) counts its elapsed-so-far
// minutes toward its group's total, same "as of this fetch, not a live
// ticker" caveat as group_time_entries_by_day.
//
// Args: { value: TimeEntry[], by: "client" | "project" }
const group_time_entries_by_field: ComputedFunction = (args) => {
  const arr = Array.isArray(args.value) ? (args.value as ClockifyTimeEntry[]) : [];
  const by = args.by === 'client' ? 'client' : 'project';
  const nowMs = Date.now();

  const groups = new Map<string, { label: string; minutes: number; count: number; isSample: boolean }>();
  for (const e of arr) {
    const project = e.project;
    const label =
      by === 'client' ? project?.clientName || 'No client' : project?.name || 'No project';
    const startMs = parseMs(e.timeInterval?.start);
    const endRaw = e.timeInterval?.end;
    const endMs = endRaw == null ? nowMs : parseMs(endRaw);
    const minutes =
      startMs != null && endMs != null && endMs >= startMs ? (endMs - startMs) / 60000 : 0;
    const existing = groups.get(label) ?? {
      label,
      minutes: 0,
      count: 0,
      isSample: label.startsWith('[SAMPLE]'),
    };
    existing.minutes += minutes;
    existing.count += 1;
    groups.set(label, existing);
  }

  const grandTotalMinutes = Array.from(groups.values()).reduce((sum, g) => sum + g.minutes, 0);

  return Array.from(groups.values())
    .sort((a, b) => b.minutes - a.minutes)
    .map((g, i, all) => ({
      label: g.label,
      count: g.count,
      isSample: g.isSample,
      durationLabel: formatMinutes(g.minutes),
      isLast: i === all.length - 1,
      // Share of the total across every group in this fetch — drives a
      // proportion bar so it's clear at a glance which client/project
      // dominates, not just the raw numbers.
      percentOfTotal: grandTotalMinutes > 0 ? Math.round((g.minutes / grandTotalMinutes) * 100) : 0,
    }));
};

const elements: PluginElementsModule = {
  slug: 'clockify',
  functions: {
    project_tone,
    workspace_name,
    now,
    sort_projects,
    group_time_entries_by_day,
    sort_by_name_sample_last,
    group_time_entries_by_field,
  },
};

export default elements;
