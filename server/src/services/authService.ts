// Student sign-up and sign-in through Supabase Auth, restricted to calvin.edu addresses.
//
// The calvin.edu rule is enforced HERE, on the server, before Supabase is ever called.
// The app's form may check it too, but a check that lives only in the app is easy to skip
// by calling the API directly, so this is the check that actually protects sign-up.
//
// Supabase does the rest: it stores the password securely, sends the confirmation email (with a
// 6-digit code), and refuses to sign in anyone who hasn't confirmed their email yet. Typing the
// right code (confirmSignUp) confirms the account and signs the student straight in.
//
// Sign-up also asks for the student's first name. It's saved with the Supabase account (as
// "user metadata") because the student's profile row can't be created until their first
// sign-in; that sign-in then uses it as the profile's name.
import { authClient } from "../db/client";
import { ensureUserRow } from "../db";
import {
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from "./errors";

// ---------------------------------------------------------------------------
// The messages students see. The route tests (tests/auth.test.ts) check this exact wording.
// ---------------------------------------------------------------------------
const CHECK_INBOX = "Check your calvin.edu inbox to confirm your account";
const CALVIN_ONLY = "Please use your calvin.edu email address";
const REQUIRED = "Email and password are required";
const ALREADY_REGISTERED = "An account with this email already exists";
const WEAK_PASSWORD = "Password is too weak; please choose a longer password";
const NOT_VERIFIED = "Please verify your email before signing in";
const BAD_LOGIN = "Invalid email or password";
const TOO_MANY = "Too many attempts; please wait a few minutes and try again";
const PASSWORD_TOO_LONG = "Password must be 72 characters or fewer";
const FIRST_NAME_REQUIRED = "Please enter your first name";
const FIRST_NAME_TOO_LONG = "First name must be 50 characters or fewer";
const FIRST_NAME_CHARACTERS =
  "First name can only use letters, spaces, hyphens, apostrophes, and periods";

const EMAIL_REQUIRED = "Please enter your calvin.edu email";
const CODE_REQUIRED = "Enter the 6-digit code from your email";
const BAD_CODE = "That code is wrong or has expired. Check your newest email, or tap Resend code";
const CODE_SENT = "We sent a new code to your calvin.edu inbox";

// The confirmation code: exactly 6 digits (supabase/config.toml: otp_length = 6; the hosted
// project's "Email OTP Length" must match)
const CODE_PATTERN = /^\d{6}$/;

// The longest first name accepted, counted in characters as people see them (so "José" is 4)
const MAX_FIRST_NAME_LENGTH = 50;

// What a first name may contain: letters from any language (\p{L}, so é, ñ and ễ count),
// accent marks typed as separate characters (\p{M}), plain spaces, straight and curly
// apostrophes (O'Brien, D’Angelo), periods (J.R.) and hyphens (Jean-Luc). The `u` flag makes
// \p{...} understand every language. Tags, quotes, digits, emoji and line breaks are refused,
// since other students see this name.
const FIRST_NAME_PATTERN = /^[\p{L}\p{M} '’.-]+$/u;

// A first name must include at least one real letter, so "--" or ". ." don't count as names
const HAS_LETTER = /\p{L}/u;

// A Calvin address: 1 to 64 of the characters real Calvin addresses use (lowercase letters,
// digits, and . _ + -), then exactly "@calvin.edu" at the very end. Applied after the email
// is trimmed and lowercased.
// - Anchored at both ends (^ and $), so look-alikes such as "x@notcalvin.edu",
//   "x@mail.calvin.edu", "x@calvin.edu.evil.com" and "x@calvin.edu@gmail.com" don't match.
// - Only those characters before the @, so quotes, semicolons, <tags>, backslashes, %-codes
//   and invisible characters (like null bytes) are refused before Supabase ever sees them.
//   This matters because the part before the @ becomes a new student's starting display name.
const CALVIN_EMAIL_PATTERN = /^[a-z0-9._+-]{1,64}@calvin\.edu$/;

// Supabase stores passwords with bcrypt, which can only use the first 72 bytes. Longer
// passwords are refused up front with a clear message instead of failing inside Supabase.
const MAX_PASSWORD_BYTES = 72;

// Supabase error codes that mean "an account with this email already exists"
// (Supabase only returns these when email confirmations are off; see signUpStudent)
const ALREADY_REGISTERED_CODES = ["user_already_exists", "email_exists"];

// Supabase error codes for its rate limits: too many confirmation emails sent this hour,
// or too many auth requests in a short time
const RATE_LIMIT_CODES = ["over_email_send_rate_limit", "over_request_rate_limit"];

// What a successful sign-up sends back to the app
export type SignUpResult = {
  message: string;
};

// What a successful sign-in sends back to the app. The refresh token and Supabase's
// full user object stay on the server; the app only needs to know who signed in.
export type SignInResult = {
  userId: string;
  accessToken: string;
};

// A checked email and password, ready to hand to Supabase
type Credentials = {
  email: string;
  password: string;
};

/**
 * Creates a student account and has Supabase send the confirmation email.
 * The new account can't sign in until the student clicks the link in that email.
 *
 * Signing up again with an address that was never confirmed counts as a retry and
 * succeeds (Supabase sends a fresh email), so a typo or a stranger using a classmate's
 * address can never lock the real owner out.
 *
 * @param input - The request body; typed unknown because it comes straight from the request.
 *   Must be an object with a text `email` (a calvin.edu address), a non-empty text `password`,
 *   and a text `firstName` (see checkFirstName for the rules).
 * @returns A message telling the student to check their calvin.edu inbox
 * @throws ValidationError if the email or password is missing or not text, if the email is not
 *   a calvin.edu address, if the first name is missing or breaks the name rules (in all of these
 *   cases Supabase is not called), or if Supabase says the password is too weak
 * @throws ConflictError if a confirmed account with this email already exists
 * @throws TooManyRequestsError if Supabase's email or request rate limit has been hit
 * @throws Error for any other Supabase failure; the error handler turns it into a 500
 */
export async function signUpStudent(input: unknown): Promise<SignUpResult> {
  // Validate before contacting Supabase, so a rejected email or name never reaches it.
  // Email and password first, so their messages come first, as they did before first names
  const { email, password } = readCredentials(input);
  const firstName = readFirstName(input);

  // The first name rides along as user metadata; signInStudent reads it back on first sign-in
  const { data, error } = await authClient.auth.signUp({
    email,
    password,
    options: { data: { first_name: firstName } },
  });

  if (error) {
    throwIfRateLimited(error.code);

    if (error.code !== undefined && ALREADY_REGISTERED_CODES.includes(error.code)) {
      throw new ConflictError(ALREADY_REGISTERED);
    }

    if (error.code === "weak_password") {
      throw new ValidationError(WEAK_PASSWORD);
    }

    // Anything else is unexpected: keep Supabase's message in the server log only
    throw new Error(`signUp failed: ${error.message}`);
  }

  // With email confirmations on, Supabase doesn't report an existing confirmed account as an
  // error (so outsiders can't probe which emails have accounts). Instead it returns a
  // look-alike user whose identities list is empty. A real new or retried sign-up has one.
  if (data.user?.identities?.length === 0) {
    throw new ConflictError(ALREADY_REGISTERED);
  }

  return { message: CHECK_INBOX };
}

/**
 * Signs in a student whose email has been confirmed.
 *
 * @param input - The request body; typed unknown because it comes straight from the request.
 *   Must be an object with a text `email` (a calvin.edu address) and a non-empty text `password`.
 * @returns The student's user id and an access token for later requests
 * @throws ValidationError if the email or password is missing or not text, or if the email is
 *   not a calvin.edu address (Supabase is not called)
 * @throws UnauthorizedError if the email or password is wrong (one message for both, so nobody
 *   can tell which emails have accounts)
 * @throws ForbiddenError if the student hasn't confirmed their email yet
 * @throws TooManyRequestsError if Supabase's request rate limit has been hit
 * @throws Error for any other Supabase failure; the error handler turns it into a 500
 */
export async function signInStudent(input: unknown): Promise<SignInResult> {
  // Same checks as sign-up: no account outside calvin.edu can exist, so there's no
  // reason to ask Supabase about one
  const { email, password } = readCredentials(input);

  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error) {
    throwIfRateLimited(error.code);

    if (error.code === "email_not_confirmed") {
      throw new ForbiddenError(NOT_VERIFIED);
    }

    if (error.code === "invalid_credentials") {
      throw new UnauthorizedError(BAD_LOGIN);
    }

    // Anything else is unexpected: keep Supabase's message in the server log only
    throw new Error(`signInWithPassword failed: ${error.message}`);
  }

  // Safety net: if "Confirm email" is ever switched off in the Supabase dashboard, Supabase
  // signs unconfirmed users in. Checking the confirmation here keeps them out regardless.
  if (!data.user.email_confirmed_at) {
    throw new ForbiddenError(NOT_VERIFIED);
  }

  await saveProfileIfNew(data.user, email);

  return { userId: data.user.id, accessToken: data.session.access_token };
}

/**
 * Confirms a new account with the 6-digit code from the confirmation email, and signs the
 * student in, so they go straight to the app without signing in separately.
 *
 * @param input - The request body; typed unknown because it comes straight from the request.
 *   Must be an object with a text `email` (a calvin.edu address) and a text `code` of 6 digits
 *   (spaces inside are ignored, so "123 456" works).
 * @returns The student's user id and an access token, like a sign-in
 * @throws ValidationError if the email or code is missing or malformed (Supabase is not called),
 *   or if the code is wrong or expired
 * @throws TooManyRequestsError if Supabase's request rate limit has been hit
 * @throws Error for any other Supabase failure; the error handler turns it into a 500
 */
export async function confirmSignUp(input: unknown): Promise<SignInResult> {
  const email = readEmail(input);
  const code = readCode(input);

  // type "email" checks a code from an email; for a new account it also confirms the email
  const { data, error } = await authClient.auth.verifyOtp({ email, token: code, type: "email" });

  if (error) {
    throwIfRateLimited(error.code);

    // Supabase uses this one code for both a wrong code and an expired one
    if (error.code === "otp_expired") {
      throw new ValidationError(BAD_CODE);
    }

    throw new Error(`verifyOtp failed: ${error.message}`);
  }

  if (!data.user || !data.session) {
    throw new Error("verifyOtp succeeded but returned no user or session");
  }

  await saveProfileIfNew(data.user, email);

  return { userId: data.user.id, accessToken: data.session.access_token };
}

/**
 * Sends a new confirmation email (with a new code), for the "Resend code" button.
 * Supabase allows about one email per minute to the same address; sooner gets a 429.
 *
 * @param input - The request body; must be an object with a text `email` (a calvin.edu address)
 * @returns A message telling the student a new code is on its way
 * @throws ValidationError if the email is missing or not a calvin.edu address (Supabase is not called)
 * @throws TooManyRequestsError if Supabase's email or request rate limit has been hit
 * @throws Error for any other Supabase failure; the error handler turns it into a 500
 */
export async function resendConfirmation(input: unknown): Promise<SignUpResult> {
  const email = readEmail(input);

  const { error } = await authClient.auth.resend({ type: "signup", email });

  if (error) {
    throwIfRateLimited(error.code);
    throw new Error(`resend failed: ${error.message}`);
  }

  return { message: CODE_SENT };
}

// First sign-in (by password or by confirmation code): create the student's profile row
// (users table), which the rest of the app reads. Does nothing if the row already exists.
// If it fails, the error handler answers 500 and no token is handed out, since the app would
// have no profile to show.
async function saveProfileIfNew(
  user: { id: string; user_metadata?: Record<string, unknown>; email_confirmed_at?: string },
  email: string,
): Promise<void> {
  await ensureUserRow({
    id: user.id,
    // A starting name (the first name from sign-up); the student can change it on their profile
    name: startingName(user.user_metadata, email),
    school_email: email,
    email_verified: true,
    // A code that just worked means the email is confirmed now, even if Supabase left the time out
    email_verified_at: user.email_confirmed_at ?? new Date().toISOString(),
  });
}

// Turns either of Supabase's rate-limit error codes into a clear 429 for the student.
// Shared by sign-up and sign-in so both use the same wording.
function throwIfRateLimited(code: string | undefined): void {
  if (code !== undefined && RATE_LIMIT_CODES.includes(code)) {
    throw new TooManyRequestsError(TOO_MANY);
  }
}

// Checks the request body has a text email and password, and that the email is a
// calvin.edu address. Returns the email trimmed and lowercased (so "JDoe@Calvin.edu" and
// "jdoe@calvin.edu" are the same account) and the password exactly as typed (spaces and
// capitals are a real part of a password).
function readCredentials(input: unknown): Credentials {
  // Arrays are objects in JavaScript, so they need their own check. Express leaves the
  // body undefined when a request has none, which this also catches.
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ValidationError(REQUIRED);
  }

  const { email, password } = input as Record<string, unknown>;

  if (typeof email !== "string" || email.trim() === "") {
    throw new ValidationError(REQUIRED);
  }

  if (typeof password !== "string" || password === "") {
    throw new ValidationError(REQUIRED);
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!CALVIN_EMAIL_PATTERN.test(normalizedEmail)) {
    throw new ValidationError(CALVIN_ONLY);
  }

  // Measured in bytes (UTF-8), the way Supabase measures it: plain letters and digits are
  // 1 byte each, accented letters 2, emoji 4
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new ValidationError(PASSWORD_TOO_LONG);
  }

  return { email: normalizedEmail, password };
}

// Reads just the email from a request body (for the code and resend requests): it must be a
// calvin.edu address. Returns it trimmed and lowercased, like readCredentials does
function readEmail(input: unknown): string {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ValidationError(EMAIL_REQUIRED);
  }

  const { email } = input as Record<string, unknown>;
  if (typeof email !== "string" || email.trim() === "") {
    throw new ValidationError(EMAIL_REQUIRED);
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!CALVIN_EMAIL_PATTERN.test(normalizedEmail)) {
    throw new ValidationError(CALVIN_ONLY);
  }

  return normalizedEmail;
}

// Reads the 6-digit code from a request body (already known to be an object, because readEmail
// checked it first). Spaces are removed, since people often copy "123 456" with a space
function readCode(input: unknown): string {
  const { code } = input as Record<string, unknown>;
  const digits = typeof code === "string" ? code.replace(/\s/g, "") : "";

  if (!CODE_PATTERN.test(digits)) {
    throw new ValidationError(CODE_REQUIRED);
  }

  return digits;
}

// The outcome of checking a first name: the cleaned-up name, or the message saying what's wrong
type FirstNameCheck = { firstName: string } | { problem: string };

// Checks a first name against the rules and tidies it up. Shared by sign-up (which refuses a bad
// name) and sign-in (which re-checks the saved one before trusting it).
// Tidying: trims the ends and squeezes runs of spaces inside to one ("Mary   Jane" -> "Mary Jane").
// Only plain spaces are squeezed, so a line break or tab inside the name still fails the rules.
function checkFirstName(value: unknown): FirstNameCheck {
  if (typeof value !== "string" || value.trim() === "") {
    return { problem: FIRST_NAME_REQUIRED };
  }

  const firstName = value.trim().replace(/ {2,}/g, " ");

  // [...firstName] splits into whole characters, so an emoji or "é" counts as one, not two
  if ([...firstName].length > MAX_FIRST_NAME_LENGTH) {
    return { problem: FIRST_NAME_TOO_LONG };
  }

  if (!FIRST_NAME_PATTERN.test(firstName) || !HAS_LETTER.test(firstName)) {
    return { problem: FIRST_NAME_CHARACTERS };
  }

  return { firstName };
}

// Reads the first name from a sign-up request body (already known to be an object, because
// readCredentials checked it first) and returns it tidied up
function readFirstName(input: unknown): string {
  const result = checkFirstName((input as Record<string, unknown>).firstName);

  if ("problem" in result) {
    throw new ValidationError(result.problem);
  }

  return result.firstName;
}

// The name a new profile starts with: the first name saved at sign-up, if it still passes the
// name rules. Accounts made before sign-up asked for a first name have none saved, and what's
// saved can be changed outside our sign-up form, so anything missing or invalid falls back to
// the part of the email before the @ (which CALVIN_EMAIL_PATTERN already keeps safe).
function startingName(userMetadata: Record<string, unknown> | undefined, email: string): string {
  const result = checkFirstName(userMetadata?.first_name);
  return "firstName" in result ? result.firstName : email.split("@")[0];
}
