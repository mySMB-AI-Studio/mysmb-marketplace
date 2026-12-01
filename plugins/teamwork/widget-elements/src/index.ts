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

/** Same lookup, but for the person's real avatarUrl (Avatar falls back to initials when this is null). */
const person_avatar_by_id: ComputedFunction = (args) => {
  const person = findById(args.people, args.id) as Person | undefined;
  const url = person ? String(person.avatarUrl ?? '') : '';
  return url || null;
};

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

const elements: PluginElementsModule = {
  slug: 'teamwork',
  functions: {
    person_initials_by_id,
    person_avatar_by_id,
    project_name_by_id,
    people_options,
    is_assigned_to,
  },
};

export default elements;
