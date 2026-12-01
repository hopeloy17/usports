// Route tests for student sign-up and sign-in:
//   POST /api/auth/accounts  -> create an account and send the confirmation email
//   POST /api/auth/sessions  -> sign in, but only once the email has been confirmed
//
// What these tests pin down:
// - Only calvin.edu addresses get through, and the server checks this BEFORE calling
//   Supabase. A check that lives only in the app's form is easy to skip by calling the
//   API directly, so the server is the place that has to enforce it.
// - Sign-up hands the email and password to Supabase Auth, which sends the confirmation email.
// - Clear error messages for a non-Calvin email, an already-registered email, and an
//   account whose email hasn't been verified yet.
// - A student who hasn't verified their email can't sign in, so they can't use the app.
// - The first verified sign-in creates the student's profile row (users table), so the app
//   has a profile to show; nobody else (unverified, wrong password) gets one.
// - Sign-up asks for a first name (letters, spaces, hyphens, apostrophes, periods; up to 50),
//   saves it with the new account, and the first sign-in uses it as the profile's name.
// - New passwords (at sign-up and at a reset) need 8+ characters, a capital letter, a lowercase
//   letter and a number, and the message names exactly which ones are missing. Sign-in doesn't
//   check these rules, so accounts made before them still work.
// - Forgot password: POST /api/auth/password-reset-emails emails a 6-digit code, and
//   POST /api/auth/password-resets checks it, saves the new password and signs the student in.

// Fake the Supabase clients so these tests never reach the real project.
// authClient is the separate client the auth service uses for sign-up and sign-in. It is kept
// apart from the shared `supabase` client because signing someone in on a supabase-js client
// makes it send that student's token on later requests, which would quietly replace the
// server's key on every database query. `supabase` is listed here only so other files that
// import it (like src/db/index.ts) still load.
jest.mock("../src/db/client", () => ({
  supabase: {},
  authClient: {
    auth: {
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
      verifyOtp: jest.fn(), // checks the 6-digit code from the confirmation or reset email
      resend: jest.fn(), // sends a new confirmation email with a new code
      resetPasswordForEmail: jest.fn(), // sends the forgot-password email with a code
      getClaims: jest.fn(), // checks the Bearer access token for PUT /api/auth/password
      admin: {
        updateUserById: jest.fn(), // saves the new password once the reset code checks out
      },
    },
  },
}));

// Fake the users-table function too, so signing in never writes to the real database.
// (The other routes' database functions aren't listed; these tests never call them.)
jest.mock("../src/db", () => ({
  ensureUserRow: jest.fn(),
}));

import request from "supertest";
import { app } from "../src/app";
import { authClient } from "../src/db/client";
import { ensureUserRow } from "../src/db";

// Loosely typed handles on the fakes, so each test can choose what Supabase "answers"
// without building Supabase's full User and Session types
const mockedSignUp = authClient.auth.signUp as jest.Mock;
const mockedSignIn = authClient.auth.signInWithPassword as jest.Mock;
const mockedVerifyOtp = authClient.auth.verifyOtp as jest.Mock;
const mockedResend = authClient.auth.resend as jest.Mock;
const mockedResetEmail = authClient.auth.resetPasswordForEmail as jest.Mock;
const mockedGetClaims = authClient.auth.getClaims as jest.Mock;
const mockedUpdateUser = authClient.auth.admin.updateUserById as jest.Mock;
// The fake profile-row writer: tests check what it was asked to save, or make it fail
const mockedEnsureUserRow = jest.mocked(ensureUserRow);

// ---------------------------------------------------------------------------
// The exact messages the app will show. Written once so every test checks the same wording.
// ---------------------------------------------------------------------------
const CHECK_INBOX = "Check your calvin.edu inbox to confirm your account";
const CALVIN_ONLY = "Please use your calvin.edu email address";
const REQUIRED = "Email and password are required";
const ALREADY_REGISTERED = "An account with this email already exists";
const WEAK_PASSWORD =
  "Password is too weak. Use at least 8 characters with a capital letter, a lowercase letter, a number, and a special character";
const NEW_PASSWORD_REQUIRED = "Please enter a new password";
const PASSWORD_UPDATED = "Your password has been updated";
const RESET_SENT = "If an account uses that email, we sent it a 6-digit code";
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

// A 6-digit code like the one in the confirmation email
const CODE = "123456";

// A valid student and their details, reused across tests
const FIRST_NAME = "Jordan";
const EMAIL = "jdoe12@calvin.edu";
// Meets every password rule: 8+ characters, a capital letter, a lowercase letter, a number
const PASSWORD = "Correct-horse-battery9";
// The password a forgot-password reset changes it to (also meets every rule)
const NEW_PASSWORD = "Brand-new-pass5";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const ACCESS_TOKEN = "access-token-123";

// A complete, valid sign-up form
const SIGN_UP_BODY = { firstName: FIRST_NAME, email: EMAIL, password: PASSWORD };

// What the server should hand Supabase for a sign-up: the email and password, plus the first
// name saved with the account (as "user metadata"), so the first sign-in can use it as the
// student's profile name
function supabaseSignUp(email = EMAIL, password = PASSWORD, firstName = FIRST_NAME) {
  return { email, password, options: { data: { first_name: firstName } } };
}

// ---------------------------------------------------------------------------
// Fake Supabase answers. Supabase replies with { data, error } instead of throwing,
// so these build the shapes it really returns.
// ---------------------------------------------------------------------------

// A brand-new sign-up, or a retry for an address that was never confirmed:
// Supabase returns the user with one identity and no session (no session until confirmed)
function signUpCreated() {
  return {
    data: {
      user: { id: USER_ID, email: EMAIL, identities: [{ id: "identity-1" }] },
      session: null,
    },
    error: null,
  };
}

// An address that already has a confirmed account. With email confirmations on, Supabase
// doesn't return an error here (so outsiders can't probe which emails have accounts);
// instead it returns a look-alike user whose identities list is empty.
function signUpAlreadyRegistered() {
  return {
    data: {
      user: { id: USER_ID, email: EMAIL, identities: [] },
      session: null,
    },
    error: null,
  };
}

// A successful sign-in for a student whose email has been confirmed. userMetadata is what was
// saved with the account at sign-up; accounts made before sign-up asked for a first name have none
function signInVerified(userMetadata: Record<string, unknown> = { first_name: FIRST_NAME }) {
  return {
    data: {
      user: {
        id: USER_ID,
        email: EMAIL,
        email_confirmed_at: "2026-11-13T12:00:00Z",
        user_metadata: userMetadata,
      },
      session: { access_token: ACCESS_TOKEN, refresh_token: "refresh-token-456" },
    },
    error: null,
  };
}

// A Supabase error reply, identified by its error code (e.g. "email_not_confirmed")
function supabaseError(code: string, message: string, status = 400) {
  return {
    data: { user: null, session: null },
    error: { code, message, status },
  };
}

// ---------------------------------------------------------------------------
// Request helpers. Leaving out the body sends a request with no body at all.
// ---------------------------------------------------------------------------
function postSignUp(body?: string | object) {
  const pending = request(app).post("/api/auth/accounts");
  return body === undefined ? pending : pending.send(body);
}

function postSignIn(body?: string | object) {
  const pending = request(app).post("/api/auth/sessions");
  return body === undefined ? pending : pending.send(body);
}

function postConfirm(body?: string | object) {
  const pending = request(app).post("/api/auth/confirmations");
  return body === undefined ? pending : pending.send(body);
}

function postResend(body?: string | object) {
  const pending = request(app).post("/api/auth/confirmation-emails");
  return body === undefined ? pending : pending.send(body);
}

function postResetEmail(body?: string | object) {
  const pending = request(app).post("/api/auth/password-reset-emails");
  return body === undefined ? pending : pending.send(body);
}

function postReset(body?: string | object) {
  const pending = request(app).post("/api/auth/password-resets");
  return body === undefined ? pending : pending.send(body);
}

function postVerifyResetCode(body?: string | object) {
  const pending = request(app).post("/api/auth/password-reset-verifications");
  return body === undefined ? pending : pending.send(body);
}

function putPassword(body?: string | object, token: string | null = ACCESS_TOKEN) {
  const pending = request(app).put("/api/auth/password");
  if (token !== null) {
    pending.set("Authorization", `Bearer ${token}`);
  }
  return body === undefined ? pending : pending.send(body);
}

// Hides the error log for tests that expect a 500 (the error handler logs real failures
// for the team, which would just clutter the test output here)
function silenceErrorLog() {
  jest.spyOn(console, "error").mockImplementation(() => {});
}

// ---------------------------------------------------------------------------
// Inputs shared by the sign-up and sign-in tests
// ---------------------------------------------------------------------------

// Addresses that look close to a Calvin email but must be rejected
const OUTSIDE_ADDRESSES: [string, string][] = [
  ["a Gmail address", "jdoe@gmail.com"],
  ["another school's address", "jdoe@hope.edu"],
  ["calvin.com instead of calvin.edu", "jdoe@calvin.com"],
  ["a domain that only ends in calvin.edu", "jdoe@notcalvin.edu"],
  ["calvin.edu followed by another domain", "jdoe@calvin.edu.evil.com"],
  ["a subdomain of calvin.edu", "jdoe@mail.calvin.edu"],
  ["calvin.edu hidden before a second @", "jdoe@calvin.edu@gmail.com"],
  ["no name before the @", "@calvin.edu"],
  ["no @ at all", "jdoe.calvin.edu"],
  ["a space inside the address", "j doe@calvin.edu"],
];

// Attack-style or malformed addresses that still end in @calvin.edu. Real Calvin addresses only
// use letters, digits, and . _ + - before the @ (at most 64 characters), so anything else is
// refused before Supabase sees it, and can never become a student's starting display name
const INJECTION_ADDRESSES: [string, string][] = [
  ["an SQL comment", "admin'--@calvin.edu"],
  ["an SQL statement without spaces", 'x";drop/**/table/**/users;--@calvin.edu'],
  ["an HTML script tag", "<script>alert(1)</script>@calvin.edu"],
  ["a null byte", "jdoe\u0000@calvin.edu"],
  ["a percent-encoded quote", "jdoe%27@calvin.edu"],
  ["a backslash", "jdoe\\x@calvin.edu"],
  ["more than 64 characters before the @", `${"a".repeat(65)}@calvin.edu`],
];

// A real-looking address using every character Calvin addresses may contain
const ADDRESS_WITH_EVERY_ALLOWED_CHARACTER = "first.last_2+games-x@calvin.edu";

// Request bodies that are missing the email or password, or have them in the wrong form
const INCOMPLETE_BODIES: [string, object][] = [
  ["no email", { password: PASSWORD }],
  ["no password", { email: EMAIL }],
  ["an empty email", { email: "", password: PASSWORD }],
  ["an email of only spaces", { email: "   ", password: PASSWORD }],
  ["an empty password", { email: EMAIL, password: "" }],
  ["an email that is not text", { email: 12345, password: PASSWORD }],
  ["a password that is not text", { email: EMAIL, password: 12345 }],
  ["an empty object", {}],
  ["a JSON array instead of an object", [EMAIL, PASSWORD]],
];

// Reset the fakes between tests so one test's Supabase answer never leaks into the next;
// restoreAllMocks also undoes any console.error silencing
beforeEach(() => {
  jest.resetAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ===========================================================================
// POST /api/auth/accounts
// ===========================================================================
describe("POST /api/auth/accounts", () => {
  describe("accepted calvin.edu address", () => {
    it("creates the account and tells the student to check their inbox", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(201);
      // Only the message comes back: no Supabase user object, id, or token
      expect(response.body).toEqual({ message: CHECK_INBOX });
    });

    it("sends the email, password and first name to Supabase exactly once", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      await postSignUp(SIGN_UP_BODY);

      expect(mockedSignUp).toHaveBeenCalledTimes(1);
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp());
    });

    it("trims spaces and lowercases the email before sending it to Supabase", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, email: "  JDoe12@Calvin.EDU  " });

      expect(response.status).toBe(201);
      // Stored lowercase, so "JDoe12@" and "jdoe12@" can't become two different accounts
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp());
    });

    it("passes the password through unchanged", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());
      // Spaces and capitals are a real part of a password, so nothing may trim or lowercase it
      const password = "  My Pass! Word 9  ";

      await postSignUp({ ...SIGN_UP_BODY, password });

      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(EMAIL, password));
    });

    it.each([
      ["a plain student address", "jdoe12@calvin.edu"],
      ["a name with a dot", "jane.doe@calvin.edu"],
      ["a name with a dash and digits", "first-last2@calvin.edu"],
      ["an all-capitals address", "JDOE12@CALVIN.EDU"],
    ])("accepts %s (%s)", async (_label, email) => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, email });

      expect(response.status).toBe(201);
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(email.toLowerCase()));
    });

    it("accepts a retry for an address that was never confirmed", async () => {
      // If someone signed up with this address but never clicked the link (a typo, or someone
      // else typing a classmate's email), Supabase treats a new sign-up as a retry and sends a
      // fresh confirmation email. That must be a success, not "already registered", or the real
      // owner of the address could be locked out of ever signing up.
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({ message: CHECK_INBOX });
    });
  });

  describe("first name", () => {
    it("trims the first name and saves it with the new account", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, firstName: "  Jordan  " });

      expect(response.status).toBe(201);
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(EMAIL, PASSWORD, "Jordan"));
    });

    it("squeezes runs of spaces inside the name down to one", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      await postSignUp({ ...SIGN_UP_BODY, firstName: "Mary    Jane" });

      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(EMAIL, PASSWORD, "Mary Jane"));
    });

    // Real first names come in many shapes; none of these may be turned away
    it.each([
      ["two words", "Mary Jane"],
      ["a hyphen", "Jean-Luc"],
      ["a straight apostrophe", "O'Brien"],
      ["a curly apostrophe (what phone keyboards type)", "D’Angelo"],
      ["accented letters", "José"],
      ["an umlaut", "Zoë"],
      ["Vietnamese letters", "Nguyễn"],
      ["initials with periods", "J.R."],
      ["exactly 50 letters", "a".repeat(50)],
    ])("accepts a first name with %s (%s)", async (_label, firstName) => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, firstName });

      expect(response.status).toBe(201);
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(EMAIL, PASSWORD, firstName));
    });

    it.each([
      ["no first name", { email: EMAIL, password: PASSWORD }],
      ["an empty first name", { ...SIGN_UP_BODY, firstName: "" }],
      ["a first name of only spaces", { ...SIGN_UP_BODY, firstName: "   " }],
      ["a first name that is not text", { ...SIGN_UP_BODY, firstName: 42 }],
    ])("returns 400 for %s and never calls Supabase", async (_label, body) => {
      const response = await postSignUp(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: FIRST_NAME_REQUIRED });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("returns 400 for a first name longer than 50 characters and never calls Supabase", async () => {
      const response = await postSignUp({ ...SIGN_UP_BODY, firstName: "a".repeat(51) });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: FIRST_NAME_TOO_LONG });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    // The first name is shown to other students, so anything that isn't a plain name is refused
    it.each([
      ["an HTML tag", "<b>Jordan</b>"],
      ["an SQL statement", "Robert'); DROP TABLE users;--"],
      ["digits", "Jordan2"],
      ["an emoji", "Jordan \u{1F600}"],
      ["a line break inside it", "Jor\ndan"],
      ["a null byte", "Jor\u0000dan"],
      ["no letters at all", "-- . --"],
    ])("returns 400 for a first name with %s and never calls Supabase", async (_label, firstName) => {
      const response = await postSignUp({ ...SIGN_UP_BODY, firstName });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: FIRST_NAME_CHARACTERS });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("checks the email and password before the first name", async () => {
      // A form with a bad email AND no first name gets the email message, so the student
      // fixes one thing at a time, starting with the same message as before first names existed
      const response = await postSignUp({ email: "jdoe@gmail.com", password: PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: CALVIN_ONLY });
    });
  });

  describe("rejected outside address", () => {
    it.each(OUTSIDE_ADDRESSES)(
      "rejects %s (%s) with 400 and never calls Supabase",
      async (_label, email) => {
        const response = await postSignUp({ email, password: PASSWORD });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: CALVIN_ONLY });
        // The server stopped it on its own: Supabase never saw the request
        expect(mockedSignUp).not.toHaveBeenCalled();
      },
    );
  });

  describe("missing or invalid input", () => {
    it.each(INCOMPLETE_BODIES)("returns 400 for %s", async (_label, body) => {
      const response = await postSignUp(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: REQUIRED });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("returns 400 when the request has no body at all", async () => {
      const response = await postSignUp();

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: REQUIRED });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("returns 400 when the body is not valid JSON", async () => {
      const response = await request(app)
        .post("/api/auth/accounts")
        .set("Content-Type", "application/json")
        .send("{ not json");

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: "Invalid JSON body" });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });
  });

  describe("injection-style or oversized input", () => {
    it.each(INJECTION_ADDRESSES)(
      "rejects an address with %s with 400 and never calls Supabase",
      async (_label, email) => {
        const response = await postSignUp({ email, password: PASSWORD });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: CALVIN_ONLY });
        expect(mockedSignUp).not.toHaveBeenCalled();
      },
    );

    it("still accepts real Calvin address styles (dots, underscores, plus, hyphens, digits)", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, email: ADDRESS_WITH_EVERY_ALLOWED_CHARACTER });

      expect(response.status).toBe(201);
      expect(mockedSignUp).toHaveBeenCalledWith(supabaseSignUp(ADDRESS_WITH_EVERY_ALLOWED_CHARACTER));
    });

    it("rejects a password longer than 72 characters with 400 and never calls Supabase", async () => {
      // Supabase can't store more than 72 bytes of a password, so don't send it a longer one
      const response = await postSignUp({ email: EMAIL, password: "p".repeat(73) });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: PASSWORD_TOO_LONG });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("measures the password in bytes, so 72 accented letters (144 bytes) are too long", async () => {
      const response = await postSignUp({ email: EMAIL, password: "é".repeat(72) });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: PASSWORD_TOO_LONG });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("accepts a password of exactly 72 characters", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      // "Pp1!" covers the capital, lowercase, number, and special char rules; the rest pads it to 72
      const response = await postSignUp({ ...SIGN_UP_BODY, password: "Pp1!" + "p".repeat(68) });

      expect(response.status).toBe(201);
      expect(mockedSignUp).toHaveBeenCalledTimes(1);
    });
  });

  describe("already-registered email", () => {
    it("returns 409 when Supabase hides an existing account behind an empty identities list", async () => {
      mockedSignUp.mockResolvedValue(signUpAlreadyRegistered());

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: ALREADY_REGISTERED });
    });

    // When email confirmations are off, Supabase reports an existing account as an error
    // instead; both codes below are ones it uses for "this email is taken"
    it.each(["user_already_exists", "email_exists"])(
      "returns 409 when Supabase reports the error code %s",
      async (code) => {
        mockedSignUp.mockResolvedValue(supabaseError(code, "User already registered", 422));

        const response = await postSignUp(SIGN_UP_BODY);

        expect(response.status).toBe(409);
        expect(response.body).toEqual({ error: ALREADY_REGISTERED });
      },
    );
  });

  describe("password rules", () => {
    // Each message names exactly what's missing, so the student knows what to fix
    it.each([
      ["too short", "Abcde1!", "Password needs at least 8 characters"],
      ["no capital letter", "abcdef1!", "Password needs a capital letter"],
      ["no lowercase letter", "ABCDEF1!", "Password needs a lowercase letter"],
      ["no number", "Abcdefg!", "Password needs a number"],
      ["no special character", "Abcdefg1", "Password needs a special character"],
      [
        "no capital letter, no number, and no special character",
        "abcdefgh",
        "Password needs a capital letter, a number, and a special character",
      ],
      [
        "too short, no capital letter, no number, and no special character",
        "abc",
        "Password needs at least 8 characters, a capital letter, a number, and a special character",
      ],
    ])("returns 400 for a password that is %s and never calls Supabase", async (_label, password, message) => {
      const response = await postSignUp({ ...SIGN_UP_BODY, password });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: message });
      expect(mockedSignUp).not.toHaveBeenCalled();
    });

    it("accepts a password of exactly 8 characters that meets every rule", async () => {
      mockedSignUp.mockResolvedValue(signUpCreated());

      const response = await postSignUp({ ...SIGN_UP_BODY, password: "Abcdef1!" });

      expect(response.status).toBe(201);
    });

    it("checks the first name before the password rules", async () => {
      // One message at a time: a missing first name is reported before a weak password
      const response = await postSignUp({ email: EMAIL, password: "abc" });

      expect(response.body).toEqual({ error: FIRST_NAME_REQUIRED });
    });

    it("returns 400 with the full list of rules if Supabase still says the password is too weak", async () => {
      // A backup, in case the Supabase dashboard's rules are ever stricter than ours
      mockedSignUp.mockResolvedValue(
        supabaseError("weak_password", "Password should contain at least one character...", 422),
      );

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: WEAK_PASSWORD });
    });
  });

  describe("rate limits", () => {
    // Supabase limits how many confirmation emails a project can send per hour, and how many
    // auth requests can come in. Hitting either must give a clear 429, not a vague 500.
    it.each([
      ["too many confirmation emails sent", "over_email_send_rate_limit"],
      ["too many requests", "over_request_rate_limit"],
    ])("returns 429 with a clear message when Supabase reports %s (%s)", async (_label, code) => {
      mockedSignUp.mockResolvedValue(supabaseError(code, "Rate limit exceeded", 429));

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(429);
      expect(response.body).toEqual({ error: TOO_MANY });
    });
  });

  describe("Supabase failures", () => {
    it("returns 500 without leaking Supabase's message for an unexpected error", async () => {
      silenceErrorLog();
      mockedSignUp.mockResolvedValue(
        supabaseError("unexpected_failure", "secret internal details", 500),
      );

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
    });

    it("returns 500 when Supabase can't be reached at all", async () => {
      silenceErrorLog();
      mockedSignUp.mockRejectedValue(new Error("fetch failed"));

      const response = await postSignUp(SIGN_UP_BODY);

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
    });
  });
});

// ===========================================================================
// POST /api/auth/sessions
// ===========================================================================
describe("POST /api/auth/sessions", () => {
  describe("verified student", () => {
    it("signs in and returns the user id and access token", async () => {
      mockedSignIn.mockResolvedValue(signInVerified());

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(200);
      // Only what the app needs: the refresh token and Supabase's user object stay on the server
      expect(response.body).toEqual({ userId: USER_ID, accessToken: ACCESS_TOKEN });
    });

    it("trims spaces and lowercases the email before sending it to Supabase", async () => {
      mockedSignIn.mockResolvedValue(signInVerified());

      await postSignIn({ email: "  JDoe12@Calvin.EDU ", password: PASSWORD });

      expect(mockedSignIn).toHaveBeenCalledTimes(1);
      expect(mockedSignIn).toHaveBeenCalledWith({ email: EMAIL, password: PASSWORD });
    });

    it("creates the student's profile on sign-in, named with the first name from sign-up", async () => {
      mockedSignIn.mockResolvedValue(signInVerified({ first_name: FIRST_NAME }));

      await postSignIn({ email: EMAIL, password: PASSWORD });

      // New accounts have no users-table row until now. The name is the first name the student
      // typed when signing up; they can change it later on their profile
      expect(mockedEnsureUserRow).toHaveBeenCalledTimes(1);
      expect(mockedEnsureUserRow).toHaveBeenCalledWith({
        id: USER_ID,
        name: FIRST_NAME,
        school_email: EMAIL,
        email_verified: true,
        email_verified_at: "2026-11-13T12:00:00Z",
      });
    });

    it("names accounts made before sign-up asked for a first name with the start of their email", async () => {
      // Nothing was saved with these accounts, so fall back to the part of the email before the @
      mockedSignIn.mockResolvedValue(signInVerified({}));

      await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(mockedEnsureUserRow).toHaveBeenCalledWith(expect.objectContaining({ name: "jdoe12" }));
    });

    it("doesn't trust a saved first name that breaks the name rules", async () => {
      // What's saved with an account can be changed outside our sign-up form, so it's checked
      // again with the same rules before it becomes the name other students see
      mockedSignIn.mockResolvedValue(signInVerified({ first_name: "<b>Jordan</b>" }));

      await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(mockedEnsureUserRow).toHaveBeenCalledWith(expect.objectContaining({ name: "jdoe12" }));
    });

    it("still signs in a student whose older password doesn't meet the new rules", async () => {
      // The rules only apply when choosing a new password; accounts made before them keep working
      mockedSignIn.mockResolvedValue(signInVerified());

      const response = await postSignIn({ email: EMAIL, password: "oldpass" });

      expect(response.status).toBe(200);
      expect(mockedSignIn).toHaveBeenCalledWith({ email: EMAIL, password: "oldpass" });
    });
  });

  describe("blocked unverified user", () => {
    it("returns 403 with a clear message when Supabase says the email is not confirmed", async () => {
      mockedSignIn.mockResolvedValue(supabaseError("email_not_confirmed", "Email not confirmed"));

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: NOT_VERIFIED });
    });

    it("never hands an access token to an unverified user", async () => {
      mockedSignIn.mockResolvedValue(supabaseError("email_not_confirmed", "Email not confirmed"));

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.body).not.toHaveProperty("accessToken");
      expect(response.body).not.toHaveProperty("userId");
    });

    // Safety net: if "Confirm email" is ever switched off in the Supabase dashboard, Supabase
    // signs unconfirmed users in. The server must still check the confirmation itself.
    it.each([
      ["null", null],
      ["missing", undefined],
    ])(
      "still returns 403 if Supabase signs the user in but email_confirmed_at is %s",
      async (_label, confirmedAt) => {
        const answer = signInVerified();
        answer.data.user.email_confirmed_at = confirmedAt as unknown as string;
        mockedSignIn.mockResolvedValue(answer);

        const response = await postSignIn({ email: EMAIL, password: PASSWORD });

        expect(response.status).toBe(403);
        expect(response.body).toEqual({ error: NOT_VERIFIED });
      },
    );

    it("doesn't create a profile for a user whose email isn't confirmed", async () => {
      // The hardest case: Supabase signs them in anyway, so the confirmation check has to
      // happen BEFORE the profile row is written
      const answer = signInVerified();
      answer.data.user.email_confirmed_at = null as unknown as string;
      mockedSignIn.mockResolvedValue(answer);

      await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(mockedEnsureUserRow).not.toHaveBeenCalled();
    });
  });

  describe("injection-style or oversized input", () => {
    it.each(INJECTION_ADDRESSES)(
      "rejects an address with %s with 400, never calls Supabase, and writes no profile",
      async (_label, email) => {
        const response = await postSignIn({ email, password: PASSWORD });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: CALVIN_ONLY });
        expect(mockedSignIn).not.toHaveBeenCalled();
        expect(mockedEnsureUserRow).not.toHaveBeenCalled();
      },
    );

    it("still accepts real Calvin address styles (dots, underscores, plus, hyphens, digits)", async () => {
      mockedSignIn.mockResolvedValue(signInVerified());

      const response = await postSignIn({ email: ADDRESS_WITH_EVERY_ALLOWED_CHARACTER, password: PASSWORD });

      expect(response.status).toBe(200);
      expect(mockedSignIn).toHaveBeenCalledWith({
        email: ADDRESS_WITH_EVERY_ALLOWED_CHARACTER,
        password: PASSWORD,
      });
    });

    it("rejects a password longer than 72 characters with 400 and never calls Supabase", async () => {
      // No account can have a longer password, so there's nothing to ask Supabase
      const response = await postSignIn({ email: EMAIL, password: "p".repeat(73) });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: PASSWORD_TOO_LONG });
      expect(mockedSignIn).not.toHaveBeenCalled();
    });
  });

  describe("wrong email or password", () => {
    it("returns 401 with one message for an unknown email or a wrong password", async () => {
      // Supabase uses the same code for both, so nobody can tell which emails have accounts
      mockedSignIn.mockResolvedValue(
        supabaseError("invalid_credentials", "Invalid login credentials"),
      );

      const response = await postSignIn({ email: EMAIL, password: "wrong-password" });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: BAD_LOGIN });
    });

    it("doesn't create a profile when the email or password is wrong", async () => {
      mockedSignIn.mockResolvedValue(
        supabaseError("invalid_credentials", "Invalid login credentials"),
      );

      await postSignIn({ email: EMAIL, password: "wrong-password" });

      expect(mockedEnsureUserRow).not.toHaveBeenCalled();
    });
  });

  describe("rate limits", () => {
    // Repeated sign-in attempts (e.g. someone guessing passwords) get rate-limited by Supabase
    it("returns 429 with a clear message when Supabase reports too many requests", async () => {
      mockedSignIn.mockResolvedValue(
        supabaseError("over_request_rate_limit", "Rate limit exceeded", 429),
      );

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(429);
      expect(response.body).toEqual({ error: TOO_MANY });
    });
  });

  describe("rejected outside address", () => {
    it.each(OUTSIDE_ADDRESSES)(
      "rejects %s (%s) with 400 and never calls Supabase",
      async (_label, email) => {
        const response = await postSignIn({ email, password: PASSWORD });

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: CALVIN_ONLY });
        expect(mockedSignIn).not.toHaveBeenCalled();
      },
    );
  });

  describe("missing or invalid input", () => {
    it.each(INCOMPLETE_BODIES)("returns 400 for %s", async (_label, body) => {
      const response = await postSignIn(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: REQUIRED });
      expect(mockedSignIn).not.toHaveBeenCalled();
    });

    it("returns 400 when the request has no body at all", async () => {
      const response = await postSignIn();

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: REQUIRED });
      expect(mockedSignIn).not.toHaveBeenCalled();
    });
  });

  describe("Supabase failures", () => {
    it("returns 500 without leaking Supabase's message for an unexpected error", async () => {
      silenceErrorLog();
      mockedSignIn.mockResolvedValue(
        supabaseError("unexpected_failure", "secret internal details", 500),
      );

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
    });

    it("returns 500 when Supabase can't be reached at all", async () => {
      silenceErrorLog();
      mockedSignIn.mockRejectedValue(new Error("fetch failed"));

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
    });

    it("returns 500 and no token when the student's profile can't be saved", async () => {
      // Signing in without a profile would leave the app with nothing to show, so fail clearly
      silenceErrorLog();
      mockedSignIn.mockResolvedValue(signInVerified());
      mockedEnsureUserRow.mockRejectedValue(new Error("ensureUserRow failed: database down"));

      const response = await postSignIn({ email: EMAIL, password: PASSWORD });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error" });
      expect(response.body).not.toHaveProperty("accessToken");
    });
  });
});

// ===========================================================================
// CORS: the web version of the app runs on a different port, so the browser asks first
// ===========================================================================
// ===========================================================================
// POST /api/auth/confirmations: confirm the account with the code from the email
// ===========================================================================
describe("POST /api/auth/confirmations", () => {
  describe("right code", () => {
    it("confirms the account and signs the student in", async () => {
      // A right code confirms the email AND starts a session, like a sign-in
      mockedVerifyOtp.mockResolvedValue(signInVerified());

      const response = await postConfirm({ email: EMAIL, code: CODE });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ userId: USER_ID, accessToken: ACCESS_TOKEN });
      expect(mockedVerifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: CODE, type: "email" });
    });

    it("creates the student's profile, named with the first name from sign-up", async () => {
      mockedVerifyOtp.mockResolvedValue(signInVerified({ first_name: FIRST_NAME }));

      await postConfirm({ email: EMAIL, code: CODE });

      expect(mockedEnsureUserRow).toHaveBeenCalledWith({
        id: USER_ID,
        name: FIRST_NAME,
        school_email: EMAIL,
        email_verified: true,
        email_verified_at: "2026-11-13T12:00:00Z",
      });
    });

    it("trims and lowercases the email, and ignores spaces inside the code", async () => {
      mockedVerifyOtp.mockResolvedValue(signInVerified());

      await postConfirm({ email: "  JDoe12@Calvin.EDU ", code: " 123 456 " });

      expect(mockedVerifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: CODE, type: "email" });
    });
  });

  describe("wrong or expired code", () => {
    it("returns 400 with a clear message and creates no profile", async () => {
      // Supabase uses one error code for a wrong code and an expired one
      mockedVerifyOtp.mockResolvedValue(
        supabaseError("otp_expired", "Token has expired or is invalid", 403),
      );

      const response = await postConfirm({ email: EMAIL, code: CODE });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: BAD_CODE });
      expect(mockedEnsureUserRow).not.toHaveBeenCalled();
    });
  });

  describe("missing or invalid input", () => {
    it.each([
      ["no code", { email: EMAIL }],
      ["an empty code", { email: EMAIL, code: "" }],
      ["a 5-digit code", { email: EMAIL, code: "12345" }],
      ["a 7-digit code", { email: EMAIL, code: "1234567" }],
      ["letters instead of digits", { email: EMAIL, code: "abcdef" }],
      ["a code that is not text", { email: EMAIL, code: 123456 }],
    ])("returns 400 for %s and never calls Supabase", async (_label, body) => {
      const response = await postConfirm(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: CODE_REQUIRED });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 when the email is missing", async () => {
      const response = await postConfirm({ code: CODE });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: EMAIL_REQUIRED });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 for a non-Calvin email and never calls Supabase", async () => {
      const response = await postConfirm({ email: "jdoe@gmail.com", code: CODE });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: CALVIN_ONLY });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });
  });

  it("returns 429 when Supabase reports too many attempts", async () => {
    mockedVerifyOtp.mockResolvedValue(supabaseError("over_request_rate_limit", "Rate limit", 429));

    const response = await postConfirm({ email: EMAIL, code: CODE });

    expect(response.status).toBe(429);
    expect(response.body).toEqual({ error: TOO_MANY });
  });

  it("returns 500 without leaking Supabase's message for an unexpected error", async () => {
    silenceErrorLog();
    mockedVerifyOtp.mockResolvedValue(supabaseError("unexpected_failure", "secret details", 500));

    const response = await postConfirm({ email: EMAIL, code: CODE });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
  });
});

// ===========================================================================
// POST /api/auth/confirmation-emails: send a new confirmation email (Resend code)
// ===========================================================================
describe("POST /api/auth/confirmation-emails", () => {
  it("asks Supabase to send a new code and tells the student", async () => {
    mockedResend.mockResolvedValue({ data: {}, error: null });

    const response = await postResend({ email: "  JDoe12@Calvin.EDU " });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ message: CODE_SENT });
    expect(mockedResend).toHaveBeenCalledWith({ type: "signup", email: EMAIL });
  });

  it("returns 400 when the email is missing", async () => {
    const response = await postResend({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: EMAIL_REQUIRED });
    expect(mockedResend).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-Calvin email and never calls Supabase", async () => {
    const response = await postResend({ email: "jdoe@gmail.com" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: CALVIN_ONLY });
    expect(mockedResend).not.toHaveBeenCalled();
  });

  it.each(["over_email_send_rate_limit", "over_request_rate_limit"])(
    "returns 429 with the try-again message when Supabase reports %s",
    async (code) => {
      // Supabase waits about a minute between emails to the same address
      mockedResend.mockResolvedValue(supabaseError(code, "Rate limit", 429));

      const response = await postResend({ email: EMAIL });

      expect(response.status).toBe(429);
      expect(response.body).toEqual({ error: TOO_MANY });
    },
  );

  it("returns 500 without leaking Supabase's message for an unexpected error", async () => {
    silenceErrorLog();
    mockedResend.mockResolvedValue(supabaseError("unexpected_failure", "secret details", 500));

    const response = await postResend({ email: EMAIL });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
  });
});

// ===========================================================================
// POST /api/auth/password-reset-emails: "Forgot password?" emails a 6-digit code
// ===========================================================================
describe("POST /api/auth/password-reset-emails", () => {
  it("asks Supabase to email a reset code and gives the same reply whether or not an account exists", async () => {
    // Supabase doesn't say whether the email has an account, and neither do we, so nobody can
    // use this to find out who has an account
    mockedResetEmail.mockResolvedValue({ data: {}, error: null });

    const response = await postResetEmail({ email: "  JDoe12@Calvin.EDU " });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ message: RESET_SENT });
    expect(mockedResetEmail).toHaveBeenCalledWith(EMAIL);
  });

  it("returns 400 when the email is missing", async () => {
    const response = await postResetEmail({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: EMAIL_REQUIRED });
    expect(mockedResetEmail).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-Calvin email and never calls Supabase", async () => {
    const response = await postResetEmail({ email: "jdoe@gmail.com" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: CALVIN_ONLY });
    expect(mockedResetEmail).not.toHaveBeenCalled();
  });

  it.each(["over_email_send_rate_limit", "over_request_rate_limit"])(
    "returns 429 with the try-again message when Supabase reports %s",
    async (code) => {
      mockedResetEmail.mockResolvedValue(supabaseError(code, "Rate limit", 429));

      const response = await postResetEmail({ email: EMAIL });

      expect(response.status).toBe(429);
      expect(response.body).toEqual({ error: TOO_MANY });
    },
  );

  it("returns 500 without leaking Supabase's message for an unexpected error", async () => {
    silenceErrorLog();
    mockedResetEmail.mockResolvedValue(supabaseError("unexpected_failure", "secret details", 500));

    const response = await postResetEmail({ email: EMAIL });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
  });
});

// ===========================================================================
// POST /api/auth/password-resets: check the reset code, save the new password, sign in
// ===========================================================================
describe("POST /api/auth/password-resets", () => {
  // A complete, valid reset form
  const RESET_BODY = { email: EMAIL, code: CODE, newPassword: NEW_PASSWORD };

  describe("right code and a good new password", () => {
    it("saves the new password and signs the student in", async () => {
      // A right reset code starts a session, like a sign-in
      mockedVerifyOtp.mockResolvedValue(signInVerified());
      mockedUpdateUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });

      const response = await postReset(RESET_BODY);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ userId: USER_ID, accessToken: ACCESS_TOKEN });
      // "recovery" is Supabase's name for a forgot-password code
      expect(mockedVerifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: CODE, type: "recovery" });
      expect(mockedUpdateUser).toHaveBeenCalledWith(USER_ID, { password: NEW_PASSWORD });
    });

    it("trims and lowercases the email, and ignores spaces inside the code", async () => {
      mockedVerifyOtp.mockResolvedValue(signInVerified());
      mockedUpdateUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });

      await postReset({ ...RESET_BODY, email: "  JDoe12@Calvin.EDU ", code: " 123 456 " });

      expect(mockedVerifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: CODE, type: "recovery" });
    });

    it("creates the student's profile if they never signed in before", async () => {
      // Someone can forget their password before ever signing in; they still need a profile
      mockedVerifyOtp.mockResolvedValue(signInVerified({ first_name: FIRST_NAME }));
      mockedUpdateUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });

      await postReset(RESET_BODY);

      expect(mockedEnsureUserRow).toHaveBeenCalledWith(
        expect.objectContaining({ id: USER_ID, name: FIRST_NAME, school_email: EMAIL }),
      );
    });
  });

  describe("wrong or expired code", () => {
    it("returns 400 with a clear message and leaves the password alone", async () => {
      mockedVerifyOtp.mockResolvedValue(
        supabaseError("otp_expired", "Token has expired or is invalid", 403),
      );

      const response = await postReset(RESET_BODY);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: BAD_CODE });
      expect(mockedUpdateUser).not.toHaveBeenCalled();
    });
  });

  describe("new password problems", () => {
    // Checked before the code, so a weak password never uses up the student's code
    it("returns 400 naming what's missing and never checks the code", async () => {
      const response = await postReset({ ...RESET_BODY, newPassword: "abcdefgh" });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: "Password needs a capital letter, a number, and a special character",
      });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it.each([
      ["no new password", { email: EMAIL, code: CODE }],
      ["an empty new password", { ...RESET_BODY, newPassword: "" }],
      ["a new password that is not text", { ...RESET_BODY, newPassword: 12345678 }],
    ])("returns 400 for %s and never checks the code", async (_label, body) => {
      const response = await postReset(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: NEW_PASSWORD_REQUIRED });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 for a new password longer than 72 bytes", async () => {
      const response = await postReset({ ...RESET_BODY, newPassword: "Pp1" + "p".repeat(70) });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: PASSWORD_TOO_LONG });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 with the full list of rules if Supabase still says the password is too weak", async () => {
      mockedVerifyOtp.mockResolvedValue(signInVerified());
      mockedUpdateUser.mockResolvedValue(supabaseError("weak_password", "Password is weak", 422));

      const response = await postReset(RESET_BODY);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: WEAK_PASSWORD });
    });
  });

  describe("missing or invalid email or code", () => {
    it("returns 400 when the email is missing", async () => {
      const response = await postReset({ code: CODE, newPassword: NEW_PASSWORD });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: EMAIL_REQUIRED });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 for a non-Calvin email", async () => {
      const response = await postReset({ ...RESET_BODY, email: "jdoe@gmail.com" });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: CALVIN_ONLY });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });

    it("returns 400 for a code that isn't 6 digits", async () => {
      const response = await postReset({ ...RESET_BODY, code: "12345" });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: CODE_REQUIRED });
      expect(mockedVerifyOtp).not.toHaveBeenCalled();
    });
  });

  it("returns 429 when Supabase reports too many attempts", async () => {
    mockedVerifyOtp.mockResolvedValue(supabaseError("over_request_rate_limit", "Rate limit", 429));

    const response = await postReset(RESET_BODY);

    expect(response.status).toBe(429);
    expect(response.body).toEqual({ error: TOO_MANY });
  });

  it("returns 500 without leaking Supabase's message when saving the password fails", async () => {
    silenceErrorLog();
    mockedVerifyOtp.mockResolvedValue(signInVerified());
    mockedUpdateUser.mockResolvedValue(supabaseError("unexpected_failure", "secret details", 500));

    const response = await postReset(RESET_BODY);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
  });
});

// ===========================================================================
// Two-step forgot-password flow:
// 1) POST /api/auth/password-reset-verifications -> verify the code once
// 2) PUT /api/auth/password -> save new password (unlimited retries on bad passwords)
// ===========================================================================
describe("POST /api/auth/password-reset-verifications", () => {
  it("verifies the recovery code, ensures a profile row, and returns a session token", async () => {
    mockedVerifyOtp.mockResolvedValue(signInVerified({ first_name: FIRST_NAME }));

    const response = await postVerifyResetCode({ email: "  JDoe12@Calvin.EDU ", code: " 123 456 " });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: USER_ID, accessToken: ACCESS_TOKEN });
    expect(mockedVerifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: CODE, type: "recovery" });
    expect(mockedEnsureUserRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: USER_ID, name: FIRST_NAME, school_email: EMAIL }),
    );
  });

  it("returns 400 when the code is wrong or expired", async () => {
    mockedVerifyOtp.mockResolvedValue(
      supabaseError("otp_expired", "Token has expired or is invalid", 403),
    );

    const response = await postVerifyResetCode({ email: EMAIL, code: "000000" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: BAD_CODE });
  });

  it("returns 400 for an invalid email or malformed code without calling Supabase", async () => {
    const badEmail = await postVerifyResetCode({ email: "jdoe@gmail.com", code: CODE });
    const badCode = await postVerifyResetCode({ email: EMAIL, code: "12345" });

    expect(badEmail.status).toBe(400);
    expect(badEmail.body).toEqual({ error: CALVIN_ONLY });
    expect(badCode.status).toBe(400);
    expect(badCode.body).toEqual({ error: CODE_REQUIRED });
    expect(mockedVerifyOtp).not.toHaveBeenCalled();
  });
});

describe("PUT /api/auth/password", () => {
  beforeEach(() => {
    mockedGetClaims.mockResolvedValue({
      data: { claims: { sub: USER_ID, role: "authenticated" } },
      error: null,
    });
  });

  it("rejects unauthenticated requests with 401", async () => {
    const response = await putPassword({ newPassword: NEW_PASSWORD }, null);

    expect(response.status).toBe(401);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("lets a verified user retry multiple weak passwords before succeeding with a valid one", async () => {
    const missingSpecial = await putPassword({ newPassword: "Password1" });
    expect(missingSpecial.status).toBe(400);
    expect(missingSpecial.body).toEqual({ error: "Password needs a special character" });

    const missingCapAndSpecial = await putPassword({ newPassword: "password1" });
    expect(missingCapAndSpecial.status).toBe(400);
    expect(missingCapAndSpecial.body).toEqual({
      error: "Password needs a capital letter and a special character",
    });
    expect(mockedUpdateUser).not.toHaveBeenCalled();

    mockedUpdateUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });
    const ok = await putPassword({ newPassword: NEW_PASSWORD });

    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ message: PASSWORD_UPDATED });
    expect(mockedUpdateUser).toHaveBeenCalledWith(USER_ID, { password: NEW_PASSWORD });
    expect(mockedVerifyOtp).not.toHaveBeenCalled();
  });
});

describe("CORS for /api/auth", () => {
  it("answers the browser's preflight for sign-up and allows POST with a JSON body", async () => {
    const response = await request(app)
      .options("/api/auth/accounts")
      .set("Origin", "http://localhost:8081")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "Content-Type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
    expect(response.headers["access-control-allow-headers"]).toContain("Content-Type");
  });
});
