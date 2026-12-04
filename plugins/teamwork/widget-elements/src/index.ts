import type { ComputedFunction, PluginElementsModule } from './types.js';

type Person = Record<string, unknown>;
type Project = Record<string, unknown>;

function findById(items: unknown, id: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(items) || id === null || id === undefined || id === '') return undefined;
  const needle = String(id);
  return (items as Record<string, unknown>[]).find((it) => String(it.id ?? '') === needle);
}

/**
 * Teamwork's list_people returns firstName/lastName separately, with no
 * single display-name or initials field -- derive initials for an Avatar
 * from a person id (e.g. a task's first assignee, a milestone's first
 * responsible party, a project's ownedBy).
 * Args: { people: array (from list_people), id: number|string }
 */
const person_initials_by_id: ComputedFunction = (args) => {
  const person = findById(args.people, args.id) as Person | undefined;
  if (!person) return null;
  const first = String(person.firstName ?? '').trim();
  const last = String(person.lastName ?? '').trim();
  const initials = `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  return initials || null;
};

/**
 * Teamwork's avatarUrl is never actually empty -- a person with no uploaded
 * photo still gets a real URL, just one pointing at a generated placeholder
 * image, whose filename starts with "twia_" (confirmed live, 2026-12-04,
 * against a real Teamwork trial site: every person without a photo had this
 * prefix, the one person with an uploaded photo didn't). Treat that prefix
 * as "no real photo" so the Avatar component's own initials fallback
 * actually triggers -- otherwise every avatar silently shows the same
 * generated placeholder instead of initials.
 */
const GENERATED_AVATAR_PREFIX = 'twia_';
const resolveRealAvatarUrl = (rawUrl: unknown): string | null => {
  const url = typeof rawUrl === 'string' ? rawUrl : '';
  if (!url) return null;
  const fileName = url.split('/').pop() ?? '';
  return fileName.startsWith(GENERATED_AVATAR_PREFIX) ? null : url;
};

/** Same lookup, but for the person's real avatarUrl (Avatar falls back to initials when this is null). */
const person_avatar_by_id: ComputedFunction = (args) => {
  const person = findById(args.people, args.id) as Person | undefined;
  return resolveRealAvatarUrl(person?.avatarUrl);
};

/** Direct (non-lookup) version for a tile that iterates people itself, e.g. a people directory row. Args: { avatarUrl: string } */
const person_avatar_url: ComputedFunction = (args) => resolveRealAvatarUrl(args.avatarUrl);

/**
 * Teamwork's task/milestone objects carry only a projectId (or a
 * {id,type} project reference), never the project's name inline --
 * resolve it from an already-fetched list_projects array.
 * Args: { projects: array (from list_projects), id: number|string }
 */
const project_name_by_id: ComputedFunction = (args) => {
  const project = findById(args.projects, args.id) as Project | undefined;
  return project ? String(project.name ?? '') || null : null;
};

/**
 * Teamwork's connector has no "whoami" tool, so there's no way to know who
 * the connected person is -- this builds a dropdown of every real person on
 * the site (from list_people) so the viewer can tell the tile who they are,
 * once per session. No single display-name field exists (firstName/lastName
 * are separate), so the option label is composed here rather than via the
 * generic to_options helper.
 * Args: { people: array (from list_people) }
 */
const people_options: ComputedFunction = (args) => {
  const people = Array.isArray(args.people) ? (args.people as Person[]) : [];
  return people
    .map((p) => {
      const first = String(p.firstName ?? '').trim();
      const last = String(p.lastName ?? '').trim();
      const label = `${first} ${last}`.trim();
      const value = String(p.id ?? '');
      return value ? { value, label: label || value } : null;
    })
    .filter((o): o is { value: string; label: string } => o !== null)
    .sort((a, b) => a.label.localeCompare(b.label));
};

/**
 * Whether a task's first assignee matches the viewer-picked "who am I"
 * person. Returns true (show everything) when no one is picked yet, so the
 * picker is opt-in, not a blocking requirement. Compares as strings since
 * the Select's value and the raw assignee id aren't guaranteed to be the
 * same JS type.
 * Args: { assignee_id: number|string|null, person_id: string|null }
 */
const is_assigned_to: ComputedFunction = (args) => {
  const personId = args.person_id;
  if (personId === null || personId === undefined || personId === '') return true;
  const assigneeId = args.assignee_id;
  if (assigneeId === null || assigneeId === undefined || assigneeId === '') return false;
  return String(assigneeId) === String(personId);
};

type TimeEntry = Record<string, unknown>;

const WEEKDAY_META = [
  { key: 'mon', label: 'Monday', shortLabel: 'Mon', jsDay: 1 },
  { key: 'tue', label: 'Tuesday', shortLabel: 'Tue', jsDay: 2 },
  { key: 'wed', label: 'Wednesday', shortLabel: 'Wed', jsDay: 3 },
  { key: 'thu', label: 'Thursday', shortLabel: 'Thu', jsDay: 4 },
  { key: 'fri', label: 'Friday', shortLabel: 'Fri', jsDay: 5 },
  { key: 'sat', label: 'Saturday', shortLabel: 'Sat', jsDay: 6 },
  { key: 'sun', label: 'Sunday', shortLabel: 'Sun', jsDay: 0 },
] as const;

/**
 * Buckets Teamwork time entries (list_time_entries' `timelogs`) into the
 * current calendar week (Monday-Sunday, the viewer's local time), summing
 * billable vs non-billable minutes overall and per weekday. Not scoped to
 * "me" -- list_time_entries has no user filter and this connector has no
 * whoami tool, so this covers every entry the connection can see (same gap,
 * same resolution, as the Tasks tile's "not specifically delegated" note).
 *
 * Returned as one object (not a bare array) specifically so it can be
 * stored at a single state path via a watch+setState and then read back
 * with ordinary state-path drilling (/.../weekday/2/totalMinutes, etc.) --
 * $computed results can't otherwise be indexed into from a widget spec.
 *
 * `person_id` (optional) scopes this to one person's own entries -- the
 * viewer-picked "who am I" answer from the people_options picker, since
 * there's still no whoami tool to resolve this automatically.
 * Args: { entries: array (from list_time_entries' timelogs), person_id?: string|null }
 */
const logged_time_summary: ComputedFunction = (args) => {
  const personId = args.person_id;
  const scoped = personId !== null && personId !== undefined && personId !== '';
  const allEntries = Array.isArray(args.entries) ? (args.entries as TimeEntry[]) : [];
  const entries = scoped ? allEntries.filter((e) => String(e.userId ?? '') === String(personId)) : allEntries;

  const now = new Date();
  const jsDay = now.getDay(); // 0=Sun..6=Sat
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() + mondayOffset);
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);

  const weekday = WEEKDAY_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    shortLabel: meta.shortLabel,
    totalMinutes: 0,
    billableMinutes: 0,
    barPct: 0,
    entries: [] as Record<string, unknown>[],
  }));

  let totalMinutes = 0;
  let billableMinutes = 0;

  for (const entry of entries) {
    const when = entry.timeLogged ? new Date(String(entry.timeLogged)) : null;
    if (!when || Number.isNaN(when.getTime()) || when < monday || when >= nextMonday) continue;
    const minutes = Number(entry.minutes ?? 0) || 0;
    const billable = entry.billable !== false;
    const bucket = weekday.find((w) => WEEKDAY_META.find((m) => m.key === w.key)?.jsDay === when.getDay());
    if (!bucket) continue;
    bucket.totalMinutes += minutes;
    if (billable) bucket.billableMinutes += minutes;
    bucket.entries.push(entry);
    totalMinutes += minutes;
    if (billable) billableMinutes += minutes;
  }

  const maxDay = Math.max(1, ...weekday.map((w) => w.totalMinutes));
  for (const w of weekday) w.barPct = Math.round((w.totalMinutes / maxDay) * 100);

  const nonBillableMinutes = totalMinutes - billableMinutes;
  const billablePct = totalMinutes > 0 ? Math.round((billableMinutes / totalMinutes) * 100) : 0;

  return {
    totalMinutes,
    billableMinutes,
    nonBillableMinutes,
    billablePct,
    nonBillablePct: 100 - billablePct,
    weekday,
  };
};

const elements: PluginElementsModule = {
  slug: 'teamwork',
  functions: {
    person_initials_by_id,
    person_avatar_by_id,
    person_avatar_url,
    project_name_by_id,
    people_options,
    is_assigned_to,
    logged_time_summary,
  },
};

export default elements;
