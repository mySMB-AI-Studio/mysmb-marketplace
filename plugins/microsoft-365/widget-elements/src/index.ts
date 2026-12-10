/**
 * microsoft-365 — widget-elements module
 * ──────────────────────────────────────────────────────────────────
 * Connector-specific `$computed` helpers contributed to the host's
 * widgets-system at runtime. The host prepends the slug `microsoft-365_`
 * to every name in `functions`, so e.g. the spec-side reference is
 * `microsoft-365_smart_day_label`.
 */

import type { ComputedFunction, PluginElementsModule } from './types.js';

/** Bytes → `1.2 MB` / `340 KB` / `512 B`. Graph drive items report size in raw bytes. */
const format_bytes: ComputedFunction = (args) => {
  const bytes = Number(args.value);
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
};

/**
 * Tone for a OneDrive drive item row — amber for folders, blue for files.
 * Deliberately "warning"/"info", not "accent"/"brand" — both of those
 * collapse to a near-neutral color in this design system (confirmed while
 * building the Zoom tiles), so they wouldn't actually look colorful.
 */
const item_tone: ComputedFunction = (args) => (args.isFolder ? 'warning' : 'info');

/** Icon name for a OneDrive drive item row. */
const item_icon: ComputedFunction = (args) => (args.isFolder ? 'Folder' : 'FileText');

/**
 * Deterministic per-sender avatar color, not a status tone (nothing here
 * represents state) — per TILE-DISPLAY-STANDARDS.md §7's "Categorical
 * (multi-color, non-status) breakdowns" guidance, this is exactly the
 * chart-1..5 use case: coloring several arbitrary category labels (here,
 * senders) distinctly, where no single accent or status tone fits any one of
 * them. Hashing the sender's name (not initials) keeps two different people
 * who happen to share initials from also sharing a color. 'muted' if empty.
 * Mirrors asana's flatten_recent_activity avatar_tone exactly.
 */
const sender_tone: ComputedFunction = (args) => {
  const name = String(args.value ?? '').trim();
  if (!name) return 'muted';
  const CHART_TONES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const;
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return CHART_TONES[hash % CHART_TONES.length];
};

/**
 * Status tone for a Microsoft Graph presence `availability` value — this is
 * real, live state (TILE-DISPLAY-STANDARDS.md §7), not an arbitrary category,
 * so it uses the status tone vocabulary (success/warning/destructive/muted)
 * rather than the chart-1..5 hash used for avatar/sender coloring elsewhere
 * in this plugin.
 */
const presence_tone: ComputedFunction = (args) => {
  const availability = String(args.value ?? '');
  if (availability === 'Available' || availability === 'AvailableIdle') return 'success';
  if (availability === 'Busy' || availability === 'BusyIdle' || availability === 'DoNotDisturb') return 'destructive';
  if (availability === 'Away' || availability === 'BeRightBack') return 'warning';
  return 'muted'; // Offline, PresenceUnknown, or anything unrecognized
};

/** `/ui/activeTab` starts unset until a tab is clicked — treat that as "inbox" everywhere a tab comparison needs a concrete value. */
const default_tab: ComputedFunction = (args) => String(args.value ?? '').trim() || 'inbox';

/** Tab button variant: filled when active, ghost otherwise. Mirrors the Zoom Recordings tile's tab_variant exactly. */
const tab_variant: ComputedFunction = (args) => (String(args.active ?? '') === String(args.match ?? '') ? 'primary' : 'ghost');

/** Tab button tone: accent when active, muted otherwise. Mirrors the Zoom Recordings tile's tab_tone exactly. */
const tab_tone: ComputedFunction = (args) => (String(args.active ?? '') === String(args.match ?? '') ? 'info' : 'muted');

/** Empty-state copy for the Hotmail Inbox tile's mail folder tabs. */
const mail_folder_empty_message: ComputedFunction = (args) => {
  const tab = String(args.tab ?? '').trim() || 'inbox';
  if (tab === 'sent') return 'No sent messages yet.';
  if (tab === 'drafts') return 'No drafts saved.';
  return 'Inbox zero — enjoy it while it lasts.';
};

/** Builds the Quick Share picker's options from a list of drive items (recent files). */
const file_options: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  return items
    .filter((it) => !it.folder) // folders aren't shareable via this tile — files only
    .map((it) => ({ value: String(it.id ?? ''), label: String(it.name ?? 'Untitled') }))
    .filter((o) => o.value);
};

/** Finds the selected file's full record (name, webUrl) by id, for display after picking. */
const selected_file: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const id = String(args.fileId ?? '').trim();
  if (!id) return null;
  return items.find((it) => String(it.id ?? '') === id) ?? null;
};

/**
 * Splits a list_files/search_files result into folders vs files — rendered
 * as two separate lists (folders first) since each needs different click
 * behavior (drill in vs open in browser), which a single repeat block over
 * mixed item types can't branch on per-row.
 */
const folder_items: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  return items.filter((it) => Boolean(it.folder));
};

const file_items: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  return items.filter((it) => !it.folder);
};

/**
 * list_recent_files is activity-tracked (Graph's /me/drive/recent) — only
 * files someone has actually opened recently, which can be very sparse (a
 * real account was confirmed live to return just 1 item even at limit=15).
 * When it's thin, fills the remainder from the root file listing, sorted by
 * lastModifiedDateTime descending, deduped against what's already shown —
 * so the tile always has something useful instead of looking broken.
 */
const merge_recent_files: ComputedFunction = (args) => {
  const recent = Array.isArray(args.recent) ? (args.recent as Record<string, unknown>[]) : [];
  const allFiles = Array.isArray(args.files) ? (args.files as Record<string, unknown>[]) : [];
  const limit = Number(args.limit) || 10;

  if (recent.length >= limit) return recent.slice(0, limit);

  const seenIds = new Set(recent.map((it) => String(it.id ?? '')));
  const fallback = allFiles
    .filter((it) => !it.folder && !seenIds.has(String(it.id ?? '')))
    .sort((a, b) => {
      const aDate = Date.parse(String(a.lastModifiedDateTime ?? a.createdDateTime ?? '')) || 0;
      const bDate = Date.parse(String(b.lastModifiedDateTime ?? b.createdDateTime ?? '')) || 0;
      return bDate - aDate;
    });

  return [...recent, ...fallback].slice(0, limit);
};

// Graph returns dateTime strings without a timezone suffix on some fields
// (e.g. `2026-10-07T04:30:00.0000000`), which JS `Date()` would otherwise
// parse as local time. Append Z when no offset is present, matching the
// parsing convention used elsewhere in this codebase for Graph instants.
function toEpochMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string') return null;
  const hasOffset = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(raw);
  const parsed = Date.parse(hasOffset ? raw : raw + 'Z');
  return Number.isFinite(parsed) ? parsed : null;
}

function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// ── smart_day_label ───────────────────────────────────────────────────
// "10:02 AM" for today, "Yesterday" for yesterday, a short weekday name
// ("Mon") for the rest of the past week, and a short date ("5 Jan") for
// anything older — the common "recent activity" day-bucketing pattern
// (seen in Teams/Outlook itself), which no system $computed provides.
// Args: { value: string | number }
const smart_day_label: ComputedFunction = (args) => {
  const ms = toEpochMs(args.value);
  if (ms == null) return '';

  const dayMs = 24 * 60 * 60 * 1000;
  const today = startOfLocalDay(Date.now());
  const day = startOfLocalDay(ms);
  const diffDays = Math.round((today - day) / dayMs);

  if (diffDays === 0) {
    return new Date(ms).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  }
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return new Date(ms).toLocaleDateString('en-AU', { weekday: 'short' });
  }
  // Future-dated (diffDays < 0) or older than a week — short absolute date.
  return new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

// ── name_tone ─────────────────────────────────────────────────────────
// Deterministic per-name color for an avatar chip, so the same person
// always gets the same color across rows. Uses the real `chart-1..5`
// decorative-color tokens (TILE-DISPLAY-STANDARDS.md §7) — 5 genuinely
// distinct hues — rather than the system's built-in avatar tint hash
// (ActivityItem's tintForInitials), which cycles through a 5-tone set
// where 3 of the 5 (info/muted/default) render as plain gray/foreground
// text, not a real color. Explicitly passing `tone` to Avatar bypasses
// that built-in hash entirely.
// Args: { value: string }
const name_tone: ComputedFunction = (args) => {
  const raw = String(args.value ?? '').trim();
  const CHART_TONES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'];
  if (!raw) return CHART_TONES[0];
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return CHART_TONES[hash % CHART_TONES.length];
};

function emailDomain(address: unknown): string {
  const s = String(address ?? '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  return at >= 0 ? s.slice(at + 1) : '';
}

// ── meeting_type ──────────────────────────────────────────────────────
// "Internal" if every attendee shares the organizer's email domain,
// "External" if at least one attendee is on a different domain — the
// standard domain-comparison heuristic (Graph's calendar event resource
// has no dedicated internal/external field). Returns '' (unknown, not a
// guess) when the organizer's own address is missing, so callers can hide
// the indicator rather than show a wrong one.
// Args: { organizerEmail: string, attendees: { emailAddress: { address: string } }[] }
const meeting_type: ComputedFunction = (args) => {
  const organizerDomain = emailDomain(args.organizerEmail);
  if (!organizerDomain) return '';
  const attendees = Array.isArray(args.attendees) ? (args.attendees as Record<string, unknown>[]) : [];
  const isExternal = attendees.some((a) => {
    const addr = (a.emailAddress as Record<string, unknown> | undefined)?.address;
    const domain = emailDomain(addr);
    return domain !== '' && domain !== organizerDomain;
  });
  return isExternal ? 'External' : 'Internal';
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local "today" as "YYYY-MM-DD" — the format DateInput both expects and emits. */
function todayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * `/ui/selectedDate` starts unset until the user picks a date — seed it to
 * today once (idempotent: once `current` is truthy, this just echoes it back
 * unchanged, so it's safe to re-run every time the watched list re-fetches,
 * including after the user has picked a different date). Mirrors
 * zoom_seed_default_tab's exact current-or-fallback shape.
 * Args: { current: string }
 */
const seed_default_date: ComputedFunction = (args) => {
  const current = String(args.current ?? '').trim();
  return current || todayDateString();
};

function parseDateParts(raw: unknown): { y: number; mo: number; d: number } | null {
  const m = String(raw ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { y: Number(m[1]), mo: Number(m[2]) - 1, d: Number(m[3]) };
}

/** "YYYY-MM-DD" → local midnight of that day, as a UTC ISO string. Args: { value: string } */
const day_start_iso: ComputedFunction = (args) => {
  const p = parseDateParts(args.value);
  return p ? new Date(p.y, p.mo, p.d, 0, 0, 0, 0).toISOString() : '';
};

/** "YYYY-MM-DD" → local 23:59:59.999 of that day, as a UTC ISO string. Args: { value: string } */
const day_end_iso: ComputedFunction = (args) => {
  const p = parseDateParts(args.value);
  return p ? new Date(p.y, p.mo, p.d, 23, 59, 59, 999).toISOString() : '';
};

/**
 * "Today's Schedule" when `value` is today's date, otherwise "Schedule for
 * <weekday>, <day> <month>" — the heading needs to track whichever date is
 * actually selected once the date picker can show a day other than today.
 * Args: { value: string } — "YYYY-MM-DD"
 */
const schedule_title: ComputedFunction = (args) => {
  const raw = String(args.value ?? '').trim();
  if (!raw || raw === todayDateString()) return "Today's Schedule";
  const p = parseDateParts(raw);
  if (!p) return "Today's Schedule";
  const d = new Date(p.y, p.mo, p.d);
  return `Schedule for ${d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}`;
};

// ── transcript_display_text ─────────────────────────────────────────
// Converts raw WebVTT transcript content (as returned by
// m365-teams-transcripts.get_transcript_content) into display-ready text:
// one paragraph per speaker TURN (not per VTT cue), each led by the
// speaker's name on its own line when Teams provides one — replacing the
// raw HH:MM:SS.mmm --> HH:MM:SS.mmm timestamp line a cue normally leads
// with, which isn't meaningful to a reader skimming who said what.
//
// Graph/Teams splits a single person's continuous speech into several
// small VTT cues (roughly every 15-20s) regardless of whether they've
// actually finished talking — confirmed live, a real test transcript's
// first speaker alone spanned 3 separate cues with sub-second gaps
// between them. Treating every cue as its own paragraph (the original,
// naive approach) visibly fragments one person's statement mid-sentence.
// Fixed by merging CONSECUTIVE cues into one paragraph when either:
//   (a) both carry the same <v Speaker Name> tag (exact, authoritative), or
//   (b) neither carries a tag at all AND the gap between the previous
//       cue's end time and this cue's start time is small (<=
//       SPEAKER_CHANGE_GAP_MS) — a real pause between different people
//       talking (confirmed live: 17+ seconds between this same sample's
//       two actual speaker turns) is categorically larger than the
//       sub-second gaps VTT's own cue segmentation leaves mid-statement,
//       so this reconstructs real turn boundaries even with no speaker
//       tags to go by.
//
// Teams only bakes a speaker name into the cue as `<v Speaker Name>...
// </v>` when the tenant has "Include speaker attribution" turned on
// (Teams admin center > Meetings > Meeting settings > Transcript API
// access). When it's off, Graph 403s on the attributed format and the
// server falls back to a plain-text format with no <v> tag anywhere —
// confirmed live against a real test tenant (every cue came back as bare
// text, no speaker markup at all), which is exactly the case (b) above
// exists for. This shows just the spoken text with no name line in that
// case, rather than inventing a placeholder label implying we know who's
// speaking when we don't.
// Args: { value: string }
const SPEAKER_CHANGE_GAP_MS = 2000;

function parseVttTimestamp(ts: string): number {
  const m = ts.match(/(\d{2}):(\d{2}):(\d{2})\.(\d{3})/);
  if (!m) return 0;
  const [, h, mi, s, ms] = m;
  return (Number(h) * 3600 + Number(mi) * 60 + Number(s)) * 1000 + Number(ms);
}

// mm:ss (h:mm:ss once past an hour) — matches the mm:ss convention
// search_transcripts' own `timestamp` field already uses elsewhere in this
// same connector, so a transcript's inline timestamps read consistently
// with its search-result timestamps.
function formatMsAsClock(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Args: { value: string, showTimestamp?: boolean }
// showTimestamp (default false, so existing callers are unaffected) prefixes
// each turn with its start time as "[mm:ss]" — on the speaker's own line when
// one is present, or on its own line when there's no speaker to attach it to.
const transcript_display_text: ComputedFunction = (args) => {
  const raw = String(args.value ?? '');
  if (!raw.trim()) return '';
  const showTimestamp = Boolean(args.showTimestamp);
  const blocks = raw.replace(/\r\n/g, '\n').split(/\n\n+/);
  const timeRe = /(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/;
  const voiceRe = /^<v\s+([^>]+)>([\s\S]*?)(?:<\/v>)?$/;

  const cues: { speaker: string | null; text: string; startMs: number; endMs: number }[] = [];
  for (const block of blocks) {
    const blockLines = block.split('\n').filter((l) => l.trim() && l.trim() !== 'WEBVTT');
    const timeLineIndex = blockLines.findIndex((l) => timeRe.test(l));
    if (timeLineIndex === -1) continue;
    const timeMatch = blockLines[timeLineIndex].match(timeRe);
    if (!timeMatch) continue;
    const cueText = blockLines.slice(timeLineIndex + 1).join(' ').trim();
    if (!cueText) continue;
    const voiceMatch = cueText.match(voiceRe);
    const speaker = voiceMatch ? voiceMatch[1].trim() : null;
    const text = voiceMatch ? voiceMatch[2].trim() : cueText;
    if (!text) continue;
    cues.push({ speaker, text, startMs: parseVttTimestamp(timeMatch[1]), endMs: parseVttTimestamp(timeMatch[2]) });
  }

  const turns: { speaker: string | null; startMs: number; texts: string[] }[] = [];
  let prevEndMs: number | null = null;
  for (const cue of cues) {
    const last = turns[turns.length - 1];
    const sameNamedSpeaker = Boolean(last && cue.speaker !== null && last.speaker === cue.speaker);
    const continuesUnnamed = Boolean(
      last &&
        cue.speaker === null &&
        last.speaker === null &&
        prevEndMs !== null &&
        cue.startMs - prevEndMs <= SPEAKER_CHANGE_GAP_MS,
    );
    if (last && (sameNamedSpeaker || continuesUnnamed)) {
      last.texts.push(cue.text);
    } else {
      turns.push({ speaker: cue.speaker, startMs: cue.startMs, texts: [cue.text] });
    }
    prevEndMs = cue.endMs;
  }

  return turns
    .map((t) => {
      const stamp = showTimestamp ? `[${formatMsAsClock(t.startMs)}]` : '';
      const header = t.speaker ? `${stamp}${stamp ? ' ' : ''}${t.speaker}` : stamp;
      return header ? `${header}\n${t.texts.join(' ')}` : t.texts.join(' ');
    })
    .join('\n\n');
};

/**
 * Inbox/Drafts/Sent Items pin to the top in that fixed order (matching
 * Outlook's own left-rail convention); everything else at the same level
 * sorts alphabetically by displayName.
 */
const PINNED_FOLDER_ORDER = ['Inbox', 'Drafts', 'Sent Items'];

/**
 * Flattens list_mail_folders' response (now fetched at maxDepth: 4, not 1 --
 * every item already carries its full `path`, e.g. "Inbox/Bills/Acme
 * Plumbing", and its own `childFolderCount`) into the rows the left rail
 * actually renders: top-level folders always shown, a folder's children
 * shown directly underneath it ONLY while that folder's path is in
 * `expandedPaths` -- an inline expand/collapse tree, not a drill-down.
 *
 * Each returned row carries `depth` (1 = top-level), `hasChildren`,
 * `isExpanded` and `isSelected` already resolved, and an `indentedName` with
 * two U+00A0 (non-breaking space) per depth level prepended -- this system's
 * components have no margin/indent prop, so indentation is composed into the
 * text itself; regular spaces would collapse in HTML, NBSP doesn't.
 * `isSelected`/`isExpanded` are pre-computed for the same reason the
 * excluded-senders plugin's own mark_pending_delete pre-computes its flags:
 * json-render's eq/neq never resolves an `$item` on the comparison's
 * right-hand side, confirmed live earlier on this exact tile (every row read
 * back `selected: true` until the comparison was pre-computed into the data
 * instead of compared inline).
 *
 * `unreadAdjust` maps a folder path to how many of its unread messages this
 * tile has since marked read (see note_folder_read). list_mail_folders is
 * fetched once, and refetching it would re-run rightColumn's "load Inbox"
 * watch, so the badge counts are corrected here instead, and stay corrected
 * whenever the tree is rebuilt (expanding a folder, picking another one).
 *
 * Args: { items: array, selectedPath?: string, expandedPaths?: string[],
 * unreadAdjust?: Record<string, number> }
 */
const mail_folder_tree: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const selectedPath = String(args.selectedPath ?? '');
  const expanded = new Set(Array.isArray(args.expandedPaths) ? (args.expandedPaths as unknown[]).map(String) : []);
  const unreadAdjust = isRecord(args.unreadAdjust) ? args.unreadAdjust : {};
  const adjustedUnread = (it: Record<string, unknown>, path: string): Record<string, unknown> => {
    const by = Number(unreadAdjust[path] ?? 0);
    const unread = Number(it.unreadItemCount);
    if (!(by > 0) || !Number.isFinite(unread)) return {};
    return { unreadItemCount: Math.max(0, unread - by) };
  };

  const childrenByParent = new Map<string, Record<string, unknown>[]>();
  for (const it of items) {
    const path = String(it.path ?? '');
    const slash = path.lastIndexOf('/');
    const parentPath = slash === -1 ? '' : path.slice(0, slash);
    const list = childrenByParent.get(parentPath);
    if (list) list.push(it);
    else childrenByParent.set(parentPath, [it]);
  }
  const sortLevel = (level: Record<string, unknown>[], pinned: boolean) => {
    if (!pinned) return [...level].sort((a, b) => String(a.displayName ?? '').localeCompare(String(b.displayName ?? '')));
    const pinnedOut: (Record<string, unknown> | undefined)[] = [];
    const rest: Record<string, unknown>[] = [];
    for (const it of level) {
      const idx = PINNED_FOLDER_ORDER.indexOf(String(it.displayName ?? ''));
      if (idx === -1) rest.push(it);
      else pinnedOut[idx] = it;
    }
    rest.sort((a, b) => String(a.displayName ?? '').localeCompare(String(b.displayName ?? '')));
    return [...pinnedOut.filter((it): it is Record<string, unknown> => Boolean(it)), ...rest];
  };

  const out: Record<string, unknown>[] = [];
  const walk = (parentPath: string, depth: number) => {
    const level = childrenByParent.get(parentPath) ?? [];
    for (const it of sortLevel(level, depth === 1)) {
      const path = String(it.path ?? '');
      const hasChildren = Number(it.childFolderCount ?? 0) > 0;
      const isExpanded = hasChildren && expanded.has(path);
      out.push({
        ...it,
        ...adjustedUnread(it, path),
        depth,
        hasChildren,
        isExpanded,
        isSelected: path === selectedPath,
        indentedName: `${'    '.repeat(depth - 1)}${String(it.displayName ?? '')}`,
      });
      if (isExpanded) walk(path, depth + 1);
    }
  };
  walk('', 1);
  return out;
};

/**
 * Toggles one folder path in/out of the expanded set. Args: { expandedPaths:
 * string[] | undefined, path: string }
 */
const mail_folder_toggle_expanded: ComputedFunction = (args) => {
  const current = Array.isArray(args.expandedPaths) ? (args.expandedPaths as unknown[]).map(String) : [];
  const path = String(args.path ?? '');
  return current.includes(path) ? current.filter((p) => p !== path) : [...current, path];
};

const FOLDER_ICONS: Record<string, string> = {
  Inbox: 'Inbox',
  Drafts: 'FileEdit',
  'Sent Items': 'Send',
  Outbox: 'ArrowUpCircle',
  Snoozed: 'Clock',
  'Deleted Items': 'Trash2',
  'Junk Email': 'ShieldAlert',
  Archive: 'Archive',
  'Conversation History': 'History',
  'Sync Issues': 'RefreshCw',
  Notes: 'StickyNote',
};

/** Lucide icon name for a folder, by its well-known Outlook display name; "Folder" for anything custom. */
const mail_folder_icon: ComputedFunction = (args) => {
  const name = String(args.value ?? '');
  return FOLDER_ICONS[name] ?? 'Folder';
};

// Decorative categorical colors (chart-1..5), not status tones -- a folder
// isn't "good" or "bad", it's just one of several, same reasoning as the
// ClickUp channel-type coloring and @myhub/widget-tokens' own chart-N doc
// comment. Hashed from the folder's own name (not list position) so each
// folder keeps the same color every load regardless of how many folders
// exist or what order they render in.
const CHART_TONE_COUNT = 5;
const mail_folder_tone: ComputedFunction = (args) => {
  const name = String(args.value ?? '');
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  // A plain *31 hash clusters badly on short, similar strings like folder
  // names (verified: 5 of 10 real Outlook folder names collided on one
  // tone) -- this finalizer (Murmur3-style) spreads them evenly instead.
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822519) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return `chart-${(hash % CHART_TONE_COUNT) + 1}`;
};

/**
 * Filters out messages whose sender matches a tenant's practice-specific
 * exclusion list (a Records Engine Custom Table, conventionally named
 * "excluded_senders") -- so personal/junk/irrelevant senders a specific
 * practice doesn't want never show up in the inbox, separate from
 * Outlook's own Junk folder (already excluded at the MCP layer). Each
 * exclusion row's pattern can be a full address ("bob@example.com") or a
 * bare domain ("example.com" or "@example.com") to drop every sender from
 * that domain at once. Matching is case-insensitive.
 *
 * Gracefully returns `items` completely unfiltered when the exclusion
 * table doesn't exist for a tenant yet (an absent/empty/non-array
 * `exclusions` arg) -- this is an opt-in, practice-specific feature, not a
 * hard requirement, and a tenant that never set one up should see the
 * tile behave exactly as it did before this existed.
 * Args: { items: array (mail messages), exclusions: array (from
 * records.list_excluded_senders), field?: string (the exclusion row's
 * pattern field name, default "pattern") }
 */
const getSenderAddress = (item: Record<string, unknown>): string => {
  const from = item.from as Record<string, unknown> | undefined;
  const emailAddress = from?.emailAddress as Record<string, unknown> | undefined;
  return String(emailAddress?.address ?? '');
};
const filter_excluded_senders: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const exclusions = Array.isArray(args.exclusions) ? (args.exclusions as Record<string, unknown>[]) : [];
  if (exclusions.length === 0) return items;
  const field = typeof args.field === 'string' && args.field ? args.field : 'pattern';
  const patterns = exclusions
    .map((row) => String(row[field] ?? '').trim().toLowerCase())
    .filter(Boolean)
    .map((p) => (p.startsWith('@') ? p.slice(1) : p));
  if (patterns.length === 0) return items;
  return items.filter((item) => {
    const address = getSenderAddress(item).toLowerCase();
    if (!address) return true;
    const domain = address.split('@')[1] ?? '';
    return !patterns.some((p) => p === address || (domain !== '' && p === domain));
  });
};

/**
 * myOutlook's filter bar: unread-only, has-attachments, and a received-date
 * range, applied together (every active filter must pass). All three read
 * off fields every list_emails/search_emails row already returns, so this
 * is a pure client-side narrowing of whatever page is already loaded -- no
 * extra Graph call, same as filter_excluded_senders above. Dates are plain
 * "YYYY-MM-DD" from DateInput; `dateTo` is treated as inclusive (through
 * 23:59:59.999 of that day), matching how a person reads "to 15 Nov".
 * Args: { items: array, unreadOnly?: boolean, hasAttachments?: boolean,
 * dateFrom?: string, dateTo?: string }
 */
const apply_message_filters: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const unreadOnly = Boolean(args.unreadOnly);
  const hasAttachments = Boolean(args.hasAttachments);
  const dateFrom = String(args.dateFrom ?? '').trim();
  const dateTo = String(args.dateTo ?? '').trim();
  const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : NaN;
  const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999Z`) : NaN;
  if (!unreadOnly && !hasAttachments && Number.isNaN(fromMs) && Number.isNaN(toMs)) return items;
  return items.filter((item) => {
    if (unreadOnly && item.isRead) return false;
    if (hasAttachments && !item.hasAttachments) return false;
    if (!Number.isNaN(fromMs) || !Number.isNaN(toMs)) {
      const received = Date.parse(String(item.receivedDateTime ?? ''));
      if (!Number.isFinite(received)) return false;
      if (!Number.isNaN(fromMs) && received < fromMs) return false;
      if (!Number.isNaN(toMs) && received > toMs) return false;
    }
    return true;
  });
};

/**
 * Tags each message with `isPendingDelete`, `isPendingMove` and
 * `isMoveConfirming` so the per-row delete/move buttons vs their
 * confirm/cancel pairs can read a plain `{"$item":"isPendingDelete"}` /
 * `{"$item":"isPendingMove"}` / `{"$item":"isMoveConfirming"}` -- same
 * state-vs-$item comparison limitation as mail_folder_sorted's
 * `isSelected`, worked around the same way. All three flags come from this
 * one function (not separate mark_pending_* calls) so a single watched-state
 * change always recomputes a self-consistent view -- e.g. opening Move while
 * Delete's confirm is still showing on a DIFFERENT row correctly clears that
 * row's isPendingDelete too, since every flag is derived together from the
 * same ids every time. `isPendingMove` is the folder-picker step;
 * `isMoveConfirming` is the second "Move to X?" step after a destination has
 * been picked -- the two are mutually exclusive per row.
 */
const mark_pending_actions: ComputedFunction = (args) => {
  const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const pendingDeleteId = String(args.pendingDeleteId ?? '');
  const pendingMoveId = String(args.pendingMoveId ?? '');
  const moveConfirmId = String(args.moveConfirmId ?? '');
  return items.map((it) => {
    const id = String(it.id ?? '');
    return {
      ...it,
      isPendingDelete: pendingDeleteId !== '' && id === pendingDeleteId,
      isPendingMove: pendingMoveId !== '' && id === pendingMoveId,
      isMoveConfirming: moveConfirmId !== '' && id === moveConfirmId,
    };
  });
};

/**
 * Looks up a folder's display path by its id, for the final "Move to
 * {path}?" confirmation label -- the picker's Select only gives us the
 * chosen folder's id (`/ui/moveDestination`), not its human-readable path.
 * Args: { folders: array, id: string }
 */
const folder_label_by_id: ComputedFunction = (args) => {
  const folders = Array.isArray(args.folders) ? (args.folders as Record<string, unknown>[]) : [];
  const id = String(args.id ?? '');
  const match = folders.find((f) => String(f.id ?? '') === id);
  return match ? String(match.path ?? '') : '';
};

/**
 * The reverse lookup of folder_label_by_id: a top-level folder's own id by
 * its exact display name (e.g. "Archive") -- so a one-click Archive button
 * can call move_email without making the user open the folder picker for a
 * destination that's always the same well-known folder. Matches on
 * displayName (not path), since Archive is always top-level.
 * Args: { folders: array, name: string }
 */
const folder_id_by_name: ComputedFunction = (args) => {
  const folders = Array.isArray(args.folders) ? (args.folders as Record<string, unknown>[]) : [];
  const name = String(args.name ?? '');
  const match = folders.find((f) => String(f.displayName ?? '') === name);
  return match ? String(match.id ?? '') : '';
};

/**
 * Outlook's own auto-generated system/sync folders -- never real places a
 * person files mail, so never useful "Move to" destinations. There's no
 * well-known-folder-type field in list_mail_folders' response to key off
 * (Graph's wellKnownName isn't requested), so this matches on path/name,
 * the only signal available. Exact matches for top-level noise, a prefix
 * match for "Sync Issues" since its three subfolders (Conflicts, Local
 * Failures, Server Failures) all nest under it.
 */
const SYSTEM_FOLDER_EXCLUSIONS = ['Outbox', 'Snoozed', 'Conversation History'];
const is_system_folder = (path: string): boolean =>
  SYSTEM_FOLDER_EXCLUSIONS.includes(path) || path === 'Sync Issues' || path.startsWith('Sync Issues/');

/**
 * Select options for the per-message "Move to folder" picker: every folder
 * EXCEPT the one currently open (moving a message into the folder it's
 * already in is a no-op the picker shouldn't offer) and EXCEPT Outlook's
 * own system/sync noise (Sync Issues and its subfolders, Outbox, Snoozed,
 * Conversation History) -- never valid filing destinations, and a long
 * flat folder list makes the real options hard to find once a mailbox has
 * any sync history. Labeled by full path so a nested folder reads
 * unambiguously (e.g. "Inbox/Bills", not just "Bills"). `folders` is the
 * same list_mail_folders response mail_folder_tree also consumes.
 * Args: { folders: array, excludePath?: string }
 */
const move_destination_options: ComputedFunction = (args) => {
  const folders = Array.isArray(args.folders) ? (args.folders as Record<string, unknown>[]) : [];
  const excludePath = String(args.excludePath ?? '');
  return folders
    .filter((f) => String(f.path ?? '') !== excludePath)
    .filter((f) => !is_system_folder(String(f.path ?? '')))
    .map((f) => ({ value: String(f.id ?? ''), label: String(f.path ?? '') }))
    .sort((a, b) => a.label.localeCompare(b.label));
};

/**
 * The host's error for a widget action whose tool isn't in the viewer's MCP
 * tool catalogue, so the call never left the browser. A tile's dataProvider
 * calls its tool directly and can load through a shared connection, but every
 * click and watch action needs the tool in the viewer's own catalogue, which
 * lists only connections in their own name and drops a server that didn't
 * answer its last check (myHubV2 mcp-tools-source.ts). So a tile can show its
 * folders while every action reports this (production, 10 Dec 2026). A newly
 * made connection can also take a reload to reach the catalogue.
 */
const TOOL_UNAVAILABLE = 'tool-unavailable';

const unavailableAdvice = (connection: string): string =>
  `Reload the page. If it keeps happening, check in Connections that ${connection} is connected under your own account.`;

const isMailboxMismatch = (raw: string): boolean =>
  /ErrorInvalidMailboxItemId/i.test(raw) || /doesn.t belong to the targeted mailbox/i.test(raw);

/** Connection and account names for the mail tiles' messages; myOutlook's by default. */
const mailLabels = (args: Record<string, unknown>) => ({
  read: String(args.readConnection ?? '') || 'Outlook Mail',
  send: String(args.sendConnection ?? '') || 'Outlook Mail (send)',
  account: String(args.account ?? '') || 'Microsoft 365 account',
});

/**
 * Text for a failed tool call in a mail tile: "Couldn't <action>: <error>",
 * except that tool-unavailable (see TOOL_UNAVAILABLE) says what to do instead
 * of showing the raw code.
 * Args: { value: string, action: string (e.g. "load messages"),
 * connection: string (the connection's name in Connections) }
 */
const connection_error_message: ComputedFunction = (args) => {
  const raw = String(args.value ?? '');
  if (!raw) return '';
  const action = String(args.action ?? '') || 'do that';
  if (raw === TOOL_UNAVAILABLE) {
    return `Couldn't ${action}. ${unavailableAdvice(String(args.connection ?? '') || 'this connection')}`;
  }
  return `Couldn't ${action}: ${raw}`;
};

/**
 * Translates move_email's raw error into something actionable when it's the
 * one specific, known cause: the tile's two mail connections (read and send)
 * are authenticated as different accounts. Graph reports this as
 * "ErrorInvalidMailboxItemId" / "doesn't belong to the targeted mailbox" --
 * confirmed live (QA, 2026-11-19): list_emails returns an id from the read
 * connection's mailbox, move_email rejects it because the send connection is
 * signed in as someone else. tool-unavailable gets the same advice as
 * connection_error_message. Any other error passes through unchanged so a
 * genuinely different failure still shows its real message.
 * Args: { value: string, readConnection?: string, sendConnection?: string,
 * account?: string } (labels default to myOutlook's)
 */
const move_error_message: ComputedFunction = (args) => {
  const raw = String(args.value ?? '');
  if (!raw) return '';
  const labels = mailLabels(args);
  if (isMailboxMismatch(raw)) {
    return `Couldn't move that message — your ${labels.read} and ${labels.send} connections are linked to different ${labels.account}s. Go to Connections and reconnect both to the same account, then try again.`;
  }
  if (raw === TOOL_UNAVAILABLE) return `Couldn't move that message. ${unavailableAdvice(labels.send)}`;
  return `Couldn't move that message: ${raw}`;
};

// ── compose_to_list ──────────────────────────────────────────────────
// send_email's `to` param is an array; the compose UI's "To" field is one
// free-typed string. Splits on comma or semicolon (both common in mail
// clients), trims, drops empties -- Graph itself validates address shape,
// so no email-format checking here.
// Args: { value: string }
const compose_to_list: ComputedFunction = (args) => {
  const raw = String(args.value ?? '');
  return raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
};

/** Send is disabled until both To and Subject have something in them. */
const compose_send_disabled: ComputedFunction = (args) => {
  return !String(args.to ?? '').trim() || !String(args.subject ?? '').trim();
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Opening a message only fetches it (m365-mail-read.get_email, or
 * hotmail-mail.get_email in the Hotmail Inbox tile), and Graph's GET never
 * changes `isRead`, so the row click goes on to call mark_email_read on the
 * matching send server. A failed tool call doesn't stop the rest of
 * the click's actions (the host writes /_errors/<mcp>.<tool> and returns), so
 * the local updates below first check that THIS call succeeded: no error, and
 * the result names the clicked message as read.
 */
const markReadSucceeded = (args: Record<string, unknown>): boolean => {
  const id = String(args.id ?? '');
  return (
    id !== '' &&
    !String(args.error ?? '') &&
    String(args.markedId ?? '') === id &&
    args.markedIsRead !== false
  );
};

/**
 * Flips one message to `isRead: true` in a loaded list (list_emails or
 * search_emails) once mark_email_read has succeeded for it, so the unread
 * dot, the "N unread" count and the Unread filter all update without
 * refetching. Returns the SAME array when nothing changes, so watchers on the
 * list don't fire for nothing.
 * Args: { items: array, id: string, error?: string, markedId?: string,
 * markedIsRead?: boolean }
 */
const mark_message_read: ComputedFunction = (args) => {
  const items = args.items;
  if (!Array.isArray(items) || !markReadSucceeded(args)) return items;
  const id = String(args.id);
  let changed = false;
  const next = items.map((it) => {
    if (isRecord(it) && String(it.id ?? '') === id && it.isRead !== true) {
      changed = true;
      return { ...it, isRead: true };
    }
    return it;
  });
  return changed ? next : items;
};

/**
 * Counts a message opened from a folder against that folder's unread badge
 * (mail_folder_tree's `unreadAdjust`), but only when it WAS unread before the
 * click and mark_email_read succeeded. `wasRead` must come from the clicked
 * row (`$item`, captured when the click started), not from the list, which
 * mark_message_read may already have changed.
 * Args: { adjust?: Record<string, number>, folderPath: string, wasRead:
 * boolean, id: string, error?: string, markedId?: string, markedIsRead?:
 * boolean }
 */
const note_folder_read: ComputedFunction = (args) => {
  const folderPath = String(args.folderPath ?? '');
  if (!folderPath || args.wasRead !== false || !markReadSucceeded(args)) return args.adjust;
  const adjust = isRecord(args.adjust) ? args.adjust : {};
  return { ...adjust, [folderPath]: (Number(adjust[folderPath]) || 0) + 1 };
};

/**
 * Text for a failed mark_email_read, shown quietly in the message view: the
 * message is still readable, it just stays unread in Outlook. Same known
 * account-mismatch cause as move_error_message. tool-unavailable often clears
 * with a reload (see TOOL_UNAVAILABLE), so the advice starts there.
 * Args: { value: string, readConnection?: string, sendConnection?: string,
 * account?: string } (labels default to myOutlook's)
 */
const mark_read_error_message: ComputedFunction = (args) => {
  const raw = String(args.value ?? '');
  if (!raw) return '';
  const labels = mailLabels(args);
  if (isMailboxMismatch(raw)) {
    return `Couldn't mark this message as read in Outlook — your ${labels.read} and ${labels.send} connections are linked to different ${labels.account}s. Reconnect both to the same account in Connections.`;
  }
  if (raw === TOOL_UNAVAILABLE) {
    return `Couldn't mark this message as read in Outlook. ${unavailableAdvice(labels.send)}`;
  }
  return `Couldn't mark this message as read in Outlook: ${raw}`;
};

const elements: PluginElementsModule = {
  slug: 'microsoft-365',
  functions: {
    format_bytes,
    item_tone,
    item_icon,
    sender_tone,
    presence_tone,
    default_tab,
    tab_variant,
    tab_tone,
    mail_folder_empty_message,
    file_options,
    selected_file,
    folder_items,
    file_items,
    merge_recent_files,
    smart_day_label,
    name_tone,
    meeting_type,
    seed_default_date,
    day_start_iso,
    day_end_iso,
    schedule_title,
    transcript_display_text,
    mail_folder_tree,
    mail_folder_toggle_expanded,
    mail_folder_icon,
    mail_folder_tone,
    compose_to_list,
    compose_send_disabled,
    filter_excluded_senders,
    apply_message_filters,
    mark_pending_actions,
    move_destination_options,
    move_error_message,
    connection_error_message,
    folder_label_by_id,
    folder_id_by_name,
    is_blank,
    mark_message_read,
    note_folder_read,
    mark_read_error_message,
  },
};

export default elements;
