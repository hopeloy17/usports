// Zuriel's Supabase data functions for the users table
import { getProfile, updateProfile, uploadProfilePhoto, deleteUserSportRow, getSportsList, getUserSportsRows, SportCatalogRow, upsertUserSportRow, UserSportRow } from "../db";
import { NotFoundError, ValidationError } from "./errors";

// The profile as the API sends it: camelCase, and only the fields a client should see
// (internal columns like email_verified and created_at stay in the database)
export type Profile = {
  id: string;
  name: string;
  schoolEmail: string;
  classYear: number | null;
  bio: string | null;
  profilePhotoUrl: string | null;
};

// Longest bio we accept, so profiles stay readable in the app
const MAX_BIO_LENGTH = 500;

// Range of graduation years we accept for classYear
const MIN_CLASS_YEAR = 2000;
const MAX_CLASS_YEAR = 2100;

// Standard UUID format (8-4-4-4-12 hex digits); users.id is a Postgres uuid,
// so anything else would make the database query itself fail with a 500
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Editable profile fields: the camelCase name the client sends -> its users-table column.
// Anything not listed here (schoolEmail, id, emailVerified...) is rejected, which matters
// because the server's Supabase key bypasses row-level security.
const EDITABLE_FIELDS = {
  name: "name",
  bio: "bio",
  classYear: "class_year",
} as const;

type EditableField = keyof typeof EDITABLE_FIELDS;

/**
 * Returns the profile of the given user.
 * @param userId - The user's id (a UUID); typed unknown because it comes straight from the request
 * @throws ValidationError if the id is missing or not a UUID
 * @throws NotFoundError if no user has that id
 */
export async function getUserProfile(userId: unknown): Promise<Profile> {
  const id = readUserId(userId);
  return toProfile(await findUserRow(id));
}

/**
 * Updates the editable fields (name, bio, classYear) of the given user's profile.
 * Only the fields present in the input are changed; bio and classYear can be cleared with null.
 * @param userId - The user's id (a UUID)
 * @param input - The request body; must be an object containing at least one editable field
 * @returns The profile after the update
 * @throws ValidationError if the id, the input, or any field value is invalid
 * @throws NotFoundError if no user has that id
 */
export async function updateUserProfile(userId: unknown, input: unknown): Promise<Profile> {
  const id = readUserId(userId);
  // Validate everything before touching the database, so a bad request writes nothing
  const columns = toColumnUpdates(input);

  // Check the user exists first so a missing user gets a clear 404 instead of a database error
  await findUserRow(id);

  return toProfile(await updateProfile(id, columns));
}

// Largest photo accepted, in bytes. The app shrinks every photo to a 256×256 JPEG of about
// 30 KB, so only a request that skipped the app gets near this. It also keeps the base64 text
// (a third bigger than the photo) under express.json()'s 100 KB body limit
const MAX_PHOTO_BYTES = 64 * 1024;

// Every JPEG file starts with these three bytes
const JPEG_START = [0xff, 0xd8, 0xff];

// Base64 text: letters, digits, "+" and "/", with up to two "=" at the end
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

// Messages the app shows word for word
const PHOTO_REQUIRED = "Please choose a photo";
const PHOTO_UNREADABLE = "That photo couldn't be read. Please choose another one";
const PHOTO_TOO_LARGE = "That photo is too large. Please choose another one";

/**
 * Saves a new profile photo for the given user and returns their updated profile.
 * The photo goes to Supabase Storage (avatars/<user id>.jpg, replacing any older one); the users
 * table only keeps its address. The address ends in "?v=<time>", so every new photo has a new
 * address and phones that saved the old photo fetch the new one.
 *
 * @param userId - The user's id (a UUID)
 * @param input - The request body: { photo: "<base64 JPEG>" }
 * @returns The profile with its new profilePhotoUrl
 * @throws ValidationError if the id is invalid, or the photo is missing, not a JPEG, or over 64 KB
 * @throws NotFoundError if no user has that id (nothing is uploaded)
 */
export async function updateUserProfilePhoto(userId: unknown, input: unknown): Promise<Profile> {
  const id = readUserId(userId);
  // Check the photo before touching storage, so a bad request saves nothing
  const photo = readPhoto(input);

  // A missing user gets a clear 404, and no stray file is left in storage
  await findUserRow(id);

  const address = await uploadProfilePhoto(id, photo);
  return toProfile(await updateProfile(id, { profile_photo_url: `${address}?v=${Date.now()}` }));
}

// Checks the body holds a small JPEG as base64 text, and returns the photo's bytes
function readPhoto(input: unknown): Buffer {
  const photo =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>).photo : undefined;

  if (typeof photo !== "string") {
    throw new ValidationError(PHOTO_REQUIRED);
  }

  // Some phones wrap base64 onto several lines; the line breaks aren't part of the photo
  const text = photo.replace(/\s/g, "");
  if (text === "") {
    throw new ValidationError(PHOTO_REQUIRED);
  }

  // Buffer.from quietly skips characters that aren't base64, so reject them first
  if (!BASE64_PATTERN.test(text)) {
    throw new ValidationError(PHOTO_UNREADABLE);
  }

  const bytes = Buffer.from(text, "base64");

  if (bytes.length > MAX_PHOTO_BYTES) {
    throw new ValidationError(PHOTO_TOO_LARGE);
  }

  if (!JPEG_START.every((byte, index) => bytes[index] === byte)) {
    throw new ValidationError(PHOTO_UNREADABLE);
  }

  return bytes;
}

// Checks the user id is present and shaped like a UUID, and returns it as a string
function readUserId(userId: unknown): string {
  if (userId === undefined || userId === null || userId === "") {
    throw new ValidationError("User id is required");
  }

  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    throw new ValidationError("Invalid user id");
  }

  return userId;
}

// Loads the user's row, turning "no such user" into a NotFoundError
async function findUserRow(userId: string): Promise<Record<string, any>> {
  const row = await getProfile(userId);

  if (!row) {
    throw new NotFoundError("Profile not found");
  }

  return row;
}

// Validates the request body and converts it to { column: value } for the users table
function toColumnUpdates(input: unknown): Record<string, unknown> {
  // Arrays are objects in JavaScript, so they need their own check
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ValidationError("Invalid profile data");
  }

  const fields = Object.entries(input);

  if (fields.length === 0) {
    throw new ValidationError("No profile fields to update");
  }

  const columns: Record<string, unknown> = {};

  for (const [field, value] of fields) {
    if (!isEditableField(field)) {
      throw new ValidationError(`Field cannot be updated: ${field}`);
    }

    validateField(field, value);
    columns[EDITABLE_FIELDS[field]] = value;
  }

  return columns;
}

// Narrows a field name to one of the editable fields.
// hasOwnProperty (not "in") so inherited names like "toString" don't count as editable.
function isEditableField(field: string): field is EditableField {
  return Object.prototype.hasOwnProperty.call(EDITABLE_FIELDS, field);
}

// Throws a ValidationError naming the field if its value breaks that field's rule
function validateField(field: EditableField, value: unknown): void {
  switch (field) {
    case "name":
      // users.name is NOT NULL, so it must be real text, never blank or null
      if (typeof value !== "string" || value.trim() === "") {
        throw new ValidationError("Invalid name");
      }
      return;

    case "bio":
      // null clears the bio
      if (value !== null && (typeof value !== "string" || value.length > MAX_BIO_LENGTH)) {
        throw new ValidationError("Invalid bio");
      }
      return;

    case "classYear":
      // null clears the class year; otherwise a whole number in range (a string like "2027" is rejected)
      if (
        value !== null &&
        (typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < MIN_CLASS_YEAR ||
          value > MAX_CLASS_YEAR)
      ) {
        throw new ValidationError("Invalid class year");
      }
      return;
  }
}

// Converts a users-table row (snake_case) into the public camelCase profile
function toProfile(row: Record<string, any>): Profile {
  return {
    id: row.id,
    name: row.name,
    schoolEmail: row.school_email,
    classYear: row.class_year,
    bio: row.bio,
    profilePhotoUrl: row.profile_photo_url,
  };
}

// Valid skill levels stored in the user_sports.skill_level Postgres enum
const ALLOWED_SKILL_LEVELS = ["beginner", "intermediate", "advanced"] as const;
type DatabaseSkillLevel = (typeof ALLOWED_SKILL_LEVELS)[number];

// A user's sport entry as the API sends it: camelCase with joined sport details
export type UserSportProfile = {
  sportId: number;
  sportName: string;
  category: string | null;
  skillLevel: DatabaseSkillLevel;
  isLookingForPlayers: boolean;
};

/**
 * Returns all sports available in the system catalog.
 */
export async function listAvailableSports(): Promise<SportCatalogRow[]> {
  return getSportsList();
}

/**
 * Returns all sports and skill levels configured on a user's profile.
 * @param userId - The user's id (a UUID); typed unknown because it comes straight from the request
 * @throws ValidationError if the id is missing or not a UUID
 * @throws NotFoundError if no user has that id
 */
export async function getUserProfileSports(userId: unknown): Promise<UserSportProfile[]> {
  const id = readUserId(userId);
  await findUserRow(id);

  const rows = await getUserSportsRows(id);
  return rows.map(toUserSportProfile);
}

/**
 * Validates and saves (adds or updates) a sport proficiency entry on a user's profile.
 * @param userId - The user's id (a UUID)
 * @param input - The request body containing sportId, skillLevel, and optional isLookingForPlayers
 * @throws ValidationError if the userId or request body fields are invalid
 * @throws NotFoundError if no user has that id
 */
export async function saveUserProfileSport(
  userId: unknown,
  input: unknown,
): Promise<UserSportProfile> {
  const id = readUserId(userId);
  // Validate everything before touching the database, so a bad request writes nothing
  const validated = parseUserSportInput(input);

  // Check the user exists first so a missing user gets a clear 404
  await findUserRow(id);

  const savedRow = await upsertUserSportRow(
    id,
    validated.sportId,
    validated.skillLevel,
    validated.isLookingForPlayers,
  );
  return toUserSportProfile(savedRow);
}

/**
 * Removes a sport entry from a user's profile.
 * @param userId - The user's id (a UUID)
 * @param sportId - The sport's numeric id
 * @throws ValidationError if userId or sportId is invalid
 * @throws NotFoundError if the user or sport entry does not exist
 */
export async function removeUserProfileSport(
  userId: unknown,
  sportId: unknown,
): Promise<void> {
  const id = readUserId(userId);

  if (typeof sportId !== "number" || !Number.isInteger(sportId) || sportId <= 0) {
    throw new ValidationError("Invalid sport id");
  }

  await findUserRow(id);

  const deleted = await deleteUserSportRow(id, sportId);
  if (!deleted) {
    throw new NotFoundError("Sport not found on profile");
  }
}

// Validates the request body for adding/updating a profile sport
function parseUserSportInput(input: unknown): {
  sportId: number;
  skillLevel: DatabaseSkillLevel;
  isLookingForPlayers: boolean;
} {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ValidationError("Invalid sport data");
  }

  const body = input as Record<string, unknown>;

  if (typeof body.sportId !== "number" || !Number.isInteger(body.sportId) || body.sportId <= 0) {
    throw new ValidationError("Invalid sport id");
  }

  const normalizedSkill = typeof body.skillLevel === "string"
    ? body.skillLevel.trim().toLowerCase()
    : "";

  if (!ALLOWED_SKILL_LEVELS.includes(normalizedSkill as DatabaseSkillLevel)) {
    throw new ValidationError("Invalid skill level");
  }

  if (
    body.isLookingForPlayers !== undefined &&
    typeof body.isLookingForPlayers !== "boolean"
  ) {
    throw new ValidationError("Invalid looking for players flag");
  }

  return {
    sportId: body.sportId,
    skillLevel: normalizedSkill as DatabaseSkillLevel,
    isLookingForPlayers: body.isLookingForPlayers ?? false,
  };
}

// Converts a user_sports row (snake_case) into the public camelCase sport profile
function toUserSportProfile(row: UserSportRow): UserSportProfile {
  return {
    sportId: row.sport_id,
    sportName: row.sports?.name ?? "Unknown Sport",
    category: row.sports?.category ?? null,
    skillLevel: row.skill_level,
    isLookingForPlayers: row.is_looking_for_players,
  };
}