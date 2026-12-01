import { supabase } from './client'; // or './database' if you named the client file database.ts
import { DEFAULT_SPORTS } from '../data/sports';
import type { DatabaseEventRow } from '../repositories/eventRepository';

export type NewEventRow = {
  host_id: string;
  sport_id: number;
  venue_id: string;
  title: string;
  description: string | null;
  start_time: string;
  min_players: number;
  max_players: number | null;
  skill_level: 'beginner' | 'intermediate' | 'advanced' | null;
  status: 'open' | 'full' | 'cancelled';
};

export type EventRowUpdates = Partial<
  Pick<
    NewEventRow,
    'sport_id' | 'venue_id' | 'title' | 'description' | 'start_time' |
    'min_players' | 'max_players' | 'skill_level' | 'status'
  >
>;

export interface EventFilter {
  sport_id?: number;
  startDate?: string;
  endDate?: string;
}

export interface EventRowFilter {
  sport?: string;
  date?: string;
}

function firstRelation<T>(relation: T | T[] | null | undefined): T | undefined {
  return Array.isArray(relation) ? relation[0] : relation ?? undefined;
}

function relationList<T>(relation: T | T[] | null | undefined): T[] {
  return relation === null || relation === undefined
    ? []
    : Array.isArray(relation)
      ? relation
      : [relation];
}

export async function getSportId(name: string): Promise<number> {
  const { data, error } = await supabase
    .from('sports')
    .select('id')
    .eq('name', name)
    .maybeSingle();

  if (error) {
    throw new Error(`getSportId error for ${name}: ${error.message}`);
  }
  if (!data || typeof data.id !== 'number') {
    throw new Error(`getSportId error: sport ${name} was not found`);
  }

  return data.id;
}

export async function getOrCreateVenueId(name: string): Promise<string> {
  const { data: existing, error: lookupError } = await supabase
    .from('venues')
    .select('id')
    .eq('name', name)
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    throw new Error(`getOrCreateVenueId lookup error for ${name}: ${lookupError.message}`);
  }
  if (existing && typeof existing.id === 'string') {
    return existing.id;
  }

  const { data, error } = await supabase
    .from('venues')
    .insert({ name })
    .select('id')
    .single();

  if (error) {
    throw new Error(`getOrCreateVenueId insert error for ${name}: ${error.message}`);
  }
  if (!data || typeof data.id !== 'string') {
    throw new Error(`getOrCreateVenueId error: venue ${name} was not created`);
  }

  return data.id;
}

export async function insertEventRow(event: NewEventRow): Promise<string> {
  const { data, error } = await supabase
    .from('events')
    .insert(event)
    .select('id')
    .single();

  if (error) {
    throw new Error(`insertEventRow error: ${error.message}`);
  }
  if (!data || typeof data.id !== 'string') {
    throw new Error('insertEventRow error: inserted event id was not returned');
  }

  return data.id;
}

export async function updateEventRow(
  eventId: string,
  updates: EventRowUpdates,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('events')
    .update(updates)
    .eq('id', eventId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`updateEventRow error for event ${eventId}: ${error.message}`);
  }

  return data !== null;
}

export async function deleteEventRow(eventId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('events')
    .delete()
    .eq('id', eventId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(`deleteEventRow error for event ${eventId}: ${error.message}`);
  }

  return data !== null;
}

export async function getEventRows(
  filters: EventRowFilter = {},
): Promise<DatabaseEventRow[]> {
  let query = supabase
    .from('events')
    .select(`
      id,
      host_id,
      title,
      start_time,
      description,
      min_players,
      max_players,
      skill_level,
      status,
      host:users!events_host_id_fkey(name),
      sport:sports!inner(name),
      venue:venues(name),
      participants:event_participants(status, user:users(name))
    `);

  if (filters.sport) {
    query = query.eq('sports.name', filters.sport);
  }

  if (filters.date) {
    query = query.gte('start_time', `${filters.date}T00:00:00.000Z`);
    query = query.lt('start_time', `${filters.date}T23:59:59.999Z`);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`getEventRows error: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const host = firstRelation(row.host);
    const sport = firstRelation(row.sport);
    const venue = firstRelation(row.venue);

    if (!host || !sport || !venue) {
      throw new Error(`getEventRows error: incomplete event relationship data`);
    }

    return {
      ...row,
      host,
      sport,
      venue,
      participants: relationList(row.participants).map((participant) => {
        const user = firstRelation(participant.user);

        if (!user) {
          throw new Error(`getEventRows error: incomplete participant data`);
        }

        return { ...participant, user };
      }),
    };
  }) as DatabaseEventRow[];
}

/**
 * Retrieves events with optional filtering by sport and date range.
 * @param filters - Optional sport_id, startDate, and endDate.
 * @returns List of raw event rows from the database.
 * @throws Error if the Supabase query fails.
 */
export async function getEvents(filters: EventFilter = {}) {
  let query = supabase.from('events').select('*');

  if (filters.sport_id !== undefined) {
    query = query.eq('sport_id', filters.sport_id);
  }
  if (filters.startDate) {
    query = query.gte('start_time', filters.startDate);
  }
  if (filters.endDate) {
    query = query.lte('start_time', filters.endDate);
  }

  const { data, error } = await query;
  if (error) throw new Error(`getEvents error: ${error.message}`);
  return data;
}

/**
 * Retrieves a single event by its UUID.
 * @param eventId - The unique ID of the event.
 * @returns The raw event object or null if not found.
 * @throws Error if the query fails.
 */
export async function getEventById(eventId: string) {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single();

  if (error) throw new Error(`getEventById error: ${error.message}`);
  return data;
}

/**
 * Inserts a new event row into the events table.
 * @param eventData - An object matching the events table schema.
 * @returns The newly created raw event row.
 * @throws Error if inserting fails.
 */
export async function createEvent(eventData: Record<string, any>) {
  const { data, error } = await supabase
    .from('events')
    .insert([eventData])
    .select()
    .single();

  if (error) throw new Error(`createEvent error: ${error.message}`);
  return data;
}

/**
 * Adds a user to an event's roster in the database.
 * 
 * Reactivates a cancelled participant or inserts a new participant with status 'going'.
 *
 * @param {string} eventId - UUID of the target event.
 * @param {string} userId - UUID of the student joining the event.
 * @returns {Promise<Record<string, any>>} Resolves to the newly created event_participant record.
 * @throws {Error} If the user is already joined (violating the composite primary key),
 *                 if foreign keys fail, or if the Supabase query encounters an error.
 */
export async function addParticipant(eventId: string, userId: string): Promise<Record<string, any>> {
  const { data: reactivated, error: reactivateError } = await supabase
    .from('event_participants')
    .update({ status: 'going' })
    .match({
      event_id: eventId,
      user_id: userId,
      status: 'cancelled',
    })
    .select()
    .maybeSingle();

  if (reactivateError) {
    throw new Error(
      `addParticipant failed for user ${userId} on event ${eventId}: ${reactivateError.message}`,
    );
  }

  if (reactivated) {
    return reactivated;
  }

  const { data, error } = await supabase
    .from('event_participants')
    .insert([
      {
        event_id: eventId,
        user_id: userId,
        status: 'going',
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(`addParticipant failed for user ${userId} on event ${eventId}: ${error.message}`);
  }

  return data;
}

export async function getParticipantStatus(
  eventId: string,
  userId: string,
): Promise<'going' | 'cancelled' | null> {
  const { data, error } = await supabase
    .from('event_participants')
    .select('status')
    .match({ event_id: eventId, user_id: userId })
    .maybeSingle();

  if (error) {
    throw new Error(
      `getParticipantStatus failed for user ${userId} on event ${eventId}: ${error.message}`,
    );
  }

  return data?.status ?? null;
}

/**
 * Marks a participant's attendance status as 'cancelled'.
 * 
 * Preserves the audit record rather than deleting the row, matching the database design spec.
 *
 * @param {string} eventId - UUID of the event the user is leaving.
 * @param {string} userId - UUID of the student leaving the event.
 * @returns {Promise<Record<string, any>>} Resolves to the updated event_participant record.
 * @throws {Error} If the row cannot be updated or if the Supabase request fails.
 */
export async function removeParticipant(eventId: string, userId: string): Promise<Record<string, any>> {
  const { data, error } = await supabase
    .from('event_participants')
    .update({ status: 'cancelled' })
    .match({ event_id: eventId, user_id: userId })
    .select()
    .single();

  if (error) {
    throw new Error(`removeParticipant failed for user ${userId} on event ${eventId}: ${error.message}`);
  }

  return data;
}

// Keeps the stored event status aligned with the active participant count.
export async function updateEventStatus(
  eventId: string,
  status: 'open' | 'full' | 'cancelled',
): Promise<void> {
  const { error } = await supabase
    .from('events')
    .update({ status })
    .eq('id', eventId);

  if (error) {
    throw new Error(`updateEventStatus failed for event ${eventId}: ${error.message}`);
  }
}

/**
 * Calculates the total number of confirmed active attendees for a specific event.
 * 
 * Only counts participants with the status 'going' (ignoring 'cancelled').
 *
 * @param {string} eventId - UUID of the event.
 * @returns {Promise<number>} Resolves to the count of confirmed participants (defaults to 0).
 * @throws {Error} If the count aggregation query fails.
 */
export async function getParticipantCount(eventId: string): Promise<number> {
  const { count, error } = await supabase
    .from('event_participants')
    .select('*', { count: 'exact', head: true })
    .eq('event_id', eventId)
    .eq('status', 'going');

  if (error) {
    throw new Error(`getParticipantCount failed for event ${eventId}: ${error.message}`);
  }

  return count || 0;
}

/**
 * Fetches the complete profile information for a user.
 *
 * @param {string} userId - UUID of the user to fetch.
 * @returns {Promise<Record<string, any>|null>} Resolves to the user profile row, or null if no matching user exists.
 * @throws {Error} If the query fails due to a network or database issue.
 */
export async function getProfile(userId: string): Promise<Record<string, any> | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) {
    throw new Error(`getProfile failed for user ${userId}: ${error.message}`);
  }

  return data;
}

/**
 * Updates editable profile attributes for a specific user.
 *
 * @param {string} userId - UUID of the user whose profile is being modified.
 * @param {Record<string, any>} updates - Key-value map of fields to update (e.g., bio, class_year, name).
 * @returns {Promise<Record<string, any>>} Resolves to the newly updated user record.
 * @throws {Error} If the user is not found, updates violate check constraints, or the query fails.
 */
export async function updateProfile(userId: string, updates: Record<string, any>): Promise<Record<string, any>> {
  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(`updateProfile failed for user ${userId}: ${error.message}`);
  }

  return data;
}

// The Supabase Storage bucket that holds profile photos
// (made by supabase/migrations/20261129000000_profile_photos_bucket.sql)
const AVATAR_BUCKET = 'avatars';

/**
 * Saves a student's profile photo to Supabase Storage as avatars/<user id>.jpg.
 * Each student has exactly one file: a new photo overwrites the old one.
 *
 * @param {string} userId - UUID of the student; also the file's name
 * @param {Buffer} photo - The JPEG's bytes (already checked by the profile service)
 * @returns {Promise<string>} The photo's public address (anyone with the link can see it)
 * @throws {Error} If Supabase refuses the upload (e.g. the bucket is missing) or can't be reached
 */
export async function uploadProfilePhoto(userId: string, photo: Buffer): Promise<string> {
  const fileName = `${userId}.jpg`;
  const bucket = supabase.storage.from(AVATAR_BUCKET);

  // upsert: replace the student's old photo instead of failing because the file already exists
  const { error } = await bucket.upload(fileName, photo, {
    contentType: 'image/jpeg',
    upsert: true,
  });

  if (error) {
    throw new Error(`uploadProfilePhoto failed for user ${userId}: ${error.message}`);
  }

  // Builds the address from the bucket and file name (no network call)
  return bucket.getPublicUrl(fileName).data.publicUrl;
}

// The columns written when a student's profile row is first created at sign-in
export type NewUserRow = {
  id: string;
  name: string;
  school_email: string;
  email_verified: boolean;
  email_verified_at: string;
};

/**
 * Creates a student's row in the users table if it doesn't exist yet, and does nothing if it does.
 * Called on every sign-in, so each account gets a profile the first time it signs in.
 *
 * @param {NewUserRow} row - The new row: the account's id (same as Supabase Auth), a starting
 *   name, the school email, and when the email was confirmed.
 * @returns {Promise<void>} Resolves once the row exists (new or already there).
 * @throws {Error} If the database refuses the row (e.g. a constraint) or the query fails.
 */
export async function ensureUserRow(row: NewUserRow): Promise<void> {
  // ignoreDuplicates makes this INSERT ... ON CONFLICT (id) DO NOTHING: an existing row
  // (with a name or bio the student has edited) is left exactly as it is
  const { error } = await supabase
    .from('users')
    .upsert(row, { onConflict: 'id', ignoreDuplicates: true });

  if (error) {
    throw new Error(`ensureUserRow failed for user ${row.id}: ${error.message}`);
  }
}

export interface SportCatalogRow {
  id: number;
  name: string;
  category: string | null;
  typical_team_size: number | null;
}

export interface UserSportRow {
  user_id: string;
  sport_id: number;
  skill_level: "beginner" | "intermediate" | "advanced";
  is_looking_for_players: boolean;
  created_at: string;
  sports?: {
    id: number;
    name: string;
    category: string | null;
  } | null;
}

/**
 * Inserts any missing default sports into the sports lookup table without overwriting existing rows.
 */
export async function ensureDefaultSports(): Promise<void> {
  const { error } = await supabase
    .from("sports")
    .upsert(DEFAULT_SPORTS, { onConflict: "name", ignoreDuplicates: true });

  if (error) {
    throw new Error(`ensureDefaultSports error: ${error.message}`);
  }
}

/**
 * Fetches all available sports from the sports lookup table ordered alphabetically.
 */
export async function getSportsList(): Promise<SportCatalogRow[]> {
  const { data, error } = await supabase
    .from("sports")
    .select("id, name, category, typical_team_size")
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`getSportsList error: ${error.message}`);
  }

  return (data ?? []) as SportCatalogRow[];
}

/**
 * Retrieves all sport rows associated with a user's profile, joined with sport metadata.
 */
export async function getUserSportsRows(userId: string): Promise<UserSportRow[]> {
  const { data, error } = await supabase
    .from("user_sports")
    .select("user_id, sport_id, skill_level, is_looking_for_players, created_at, sports(id, name, category)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`getUserSportsRows error for user ${userId}: ${error.message}`);
  }

  return (data ?? []) as unknown as UserSportRow[];
}

/**
 * Inserts or updates a user's sport proficiency and player-search status using the composite primary key.
 */
export async function upsertUserSportRow(
  userId: string,
  sportId: number,
  skillLevel: "beginner" | "intermediate" | "advanced",
  isLookingForPlayers: boolean,
): Promise<UserSportRow> {
  const { data, error } = await supabase
    .from("user_sports")
    .upsert(
      {
        user_id: userId,
        sport_id: sportId,
        skill_level: skillLevel,
        is_looking_for_players: isLookingForPlayers,
      },
      { onConflict: "user_id,sport_id" },
    )
    .select("user_id, sport_id, skill_level, is_looking_for_players, created_at, sports(id, name, category)")
    .single();

  if (error) {
    throw new Error(`upsertUserSportRow error for user ${userId}: ${error.message}`);
  }

  return data as unknown as UserSportRow;
}

/**
 * Removes a sport entry from a user's profile and returns whether a matching row existed.
 */
export async function deleteUserSportRow(userId: string, sportId: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_sports")
    .delete()
    .eq("user_id", userId)
    .eq("sport_id", sportId)
    .select("sport_id")
    .maybeSingle();

  if (error) {
    throw new Error(`deleteUserSportRow error for user ${userId}: ${error.message}`);
  }

  return data !== null;
}