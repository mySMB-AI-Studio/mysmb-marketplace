import type { ComputedFunction, PluginElementsModule } from './types';

interface ShiftCareClient {
  id?: string | number;
  display_name?: string | null;
  first_name?: string | null;
  family_name?: string | null;
  client_status?: string | null;
  ndis_number?: string | null;
  joined_date?: string | null;
}

// Confirmed live against a real ShiftCare trial account: display_name is
// usually the right label, but one demo-seeded client had a display_name of
// "Sample" while first_name/family_name held the real name -- so this
// prefers display_name only when it looks like an actual name, falling back
// to first_name + family_name otherwise, same honest-fallback pattern as
// every other connector's row-shaping in this plugin set.
function clientName(c: ShiftCareClient): string {
  const composed = [c.first_name, c.family_name].filter(Boolean).join(' ').trim();
  if (c.display_name && c.display_name.trim() && c.display_name.trim() !== 'Sample') return c.display_name.trim();
  return composed || `Client #${c.id ?? '?'}`;
}

/**
 * Flattens a `list_clients` response (reached via ShiftCare's generic
 * call_read_tool dispatcher) into rows for the Clients tile.
 *
 * Args: { clients: array }
 * Returns: array of { id, name, status, tone, ndisNumber, joinedDate }
 *
 * Spec example:
 *   {
 *     "$computed": "shiftcare_client_rows",
 *     "args": { "clients": { "$state": "/shiftcare-mcp/call_read_tool/clients" } }
 *   }
 */
const client_rows: ComputedFunction = (args) => {
  const clients = Array.isArray(args.clients) ? (args.clients as ShiftCareClient[]) : [];

  return clients
    .map((c) => ({
      id: String(c.id),
      name: clientName(c),
      status: c.client_status ?? 'unknown',
      tone: c.client_status === 'active' ? 'success' : 'muted',
      ndisNumber: c.ndis_number || '—',
      joinedDate: c.joined_date ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

interface ShiftCareStaff {
  id?: string | number;
  name?: string | null;
  role?: string | null;
  employment_type?: string | null;
  email?: string | null;
  mobile_number?: string | null;
  onboarding_status?: string | null;
}

/**
 * Flattens a `list_staff` response into rows for the Staff tile.
 *
 * Args: { staff: array }
 * Returns: array of { id, name, role, employmentType, contact, onboarding, onboardingTone }
 *
 * Spec example:
 *   {
 *     "$computed": "shiftcare_staff_rows",
 *     "args": { "staff": { "$state": "/shiftcare-mcp/call_read_tool/staff" } }
 *   }
 */
const staff_rows: ComputedFunction = (args) => {
  const staff = Array.isArray(args.staff) ? (args.staff as ShiftCareStaff[]) : [];

  return staff
    .map((s) => ({
      id: String(s.id),
      name: s.name || `Staff #${s.id ?? '?'}`,
      role: s.role ?? '—',
      employmentType: s.employment_type ?? '—',
      contact: s.email || s.mobile_number || '—',
      onboarding: s.onboarding_status ?? 'unknown',
      // confirmed live values so far: "pending" -- other values (e.g.
      // "complete") are not yet confirmed against a real account, so
      // anything other than "pending" reads as the neutral/complete tone
      // rather than guessing a specific warning/success split.
      onboardingTone: s.onboarding_status === 'pending' ? 'warning' : 'muted',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

interface ShiftCareShiftClient {
  first_name?: string | null;
  family_name?: string | null;
}

interface ShiftCareShiftStaff {
  name?: string | null;
}

interface ShiftCareShift {
  id?: string | number;
  start_at?: string | null;
  end_at?: string | null;
  shift_type?: string | null;
  published?: boolean;
  cancelled_at?: string | null;
  clients?: ShiftCareShiftClient[];
  staff?: ShiftCareShiftStaff[];
}

/**
 * Flattens a `list_shifts` response (called with include_staff and
 * include_clients both true) into rows for the Today's Shifts tile. A shift
 * can carry more than one client or staff member (confirmed by the response
 * shape, each an array) -- joined into one display string per row rather
 * than picking just the first.
 *
 * Args: { shifts: array }
 * Returns: array of { id, start, end, clientNames, staffNames, shiftType, cancelled }
 *
 * Spec example:
 *   {
 *     "$computed": "shiftcare_shift_rows",
 *     "args": { "shifts": { "$state": "/shiftcare-mcp/call_read_tool/shifts" } }
 *   }
 */
const shift_rows: ComputedFunction = (args) => {
  const shifts = Array.isArray(args.shifts) ? (args.shifts as ShiftCareShift[]) : [];

  return [...shifts]
    .sort((a, b) => String(a.start_at ?? '').localeCompare(String(b.start_at ?? '')))
    .map((s) => ({
      id: String(s.id),
      start: s.start_at ?? null,
      end: s.end_at ?? null,
      clientNames: (s.clients ?? []).map((c) => [c.first_name, c.family_name].filter(Boolean).join(' ')).filter(Boolean).join(', ') || '—',
      staffNames: (s.staff ?? []).map((st) => st.name).filter(Boolean).join(', ') || 'Unassigned',
      shiftType: s.shift_type ?? 'standard',
      cancelled: Boolean(s.cancelled_at),
    }));
};

interface ShiftCareProgressNoteParty {
  id?: string | number;
  display_name?: string | null;
}

interface ShiftCareProgressNote {
  id?: string | number;
  category?: string | null;
  message?: string | null;
  follow_up?: string | null;
  created_at?: string | null;
  client?: ShiftCareProgressNoteParty | null;
  staff?: ShiftCareProgressNoteParty | null;
}

// Confirmed live by creating and reading back a real progress note: category
// is one of enquiry/feedback/incident/injury/notes/mileage (mileage is
// read-only, never written by create_progress_note). incident/injury are the
// two that need attention, so they get the urgent tone; notes/feedback/
// enquiry are routine. client.display_name carries the same "Sample"
// demo-seed glitch seen on list_clients, so it's passed through as-is
// rather than re-deriving a name here -- the client object has no
// first_name/family_name fields to fall back to on this endpoint.
const CATEGORY_TONE: Record<string, string> = {
  incident: 'destructive',
  injury: 'destructive',
  feedback: 'info',
  enquiry: 'info',
  notes: 'muted',
  mileage: 'muted',
};

// The system ActivityItem component's own status-dot enum (unread/read/
// high/medium/none) -- reused here rather than inventing a parallel tone
// scheme, so incident/injury map to the same red "high" dot the rest of
// the platform already uses for anything urgent.
const CATEGORY_STATUS: Record<string, 'high' | 'medium' | 'read'> = {
  incident: 'high',
  injury: 'high',
  feedback: 'medium',
  enquiry: 'medium',
  notes: 'read',
  mileage: 'read',
};

const CATEGORY_LABEL: Record<string, string> = {
  incident: 'Incident',
  injury: 'Injury',
  feedback: 'Feedback',
  enquiry: 'Enquiry',
  notes: 'Note',
  mileage: 'Mileage',
};

/**
 * Flattens a `list_progress_notes` response into rows for the Progress
 * Notes tile.
 *
 * Args: { notes: array }
 * Returns: array of { id, category, categoryTone, categoryStatus, categoryLabel, message, followUp, clientName, staffName, createdAt }
 *
 * Spec example:
 *   {
 *     "$computed": "shiftcare_progress_note_rows",
 *     "args": { "notes": { "$state": "/shiftcare-mcp/call_read_tool/progress_notes" } }
 *   }
 */
const progress_note_rows: ComputedFunction = (args) => {
  const notes = Array.isArray(args.notes) ? (args.notes as ShiftCareProgressNote[]) : [];

  return [...notes]
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .map((n) => ({
      id: String(n.id),
      category: n.category ?? 'notes',
      categoryTone: CATEGORY_TONE[n.category ?? 'notes'] ?? 'muted',
      categoryStatus: CATEGORY_STATUS[n.category ?? 'notes'] ?? 'read',
      categoryLabel: CATEGORY_LABEL[n.category ?? 'notes'] ?? 'Note',
      message: n.message || '—',
      followUp: n.follow_up || '',
      clientName: n.client?.display_name || `Client #${n.client?.id ?? '?'}`,
      staffName: n.staff?.display_name || `Staff #${n.staff?.id ?? '?'}`,
      createdAt: n.created_at ?? null,
    }));
};

const elements: PluginElementsModule = {
  slug: 'shiftcare-mcp',
  functions: {
    client_rows,
    staff_rows,
    shift_rows,
    progress_note_rows,
  },
};

export default elements;
