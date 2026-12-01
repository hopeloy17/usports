// Tests for the app's sign-up / sign-in API functions (src/api/auth.ts).
//
// These functions only talk to our server: POST /api/auth/accounts (sign up) and
// POST /api/auth/sessions (sign in). The server does the real checking (calvin.edu only,
// verified email, etc.), so the app's job is to send what the student typed and pass the
// server's exact error message back to the screen, where the student can read it.
import { API_BASE_URL } from "../events";
import {
  NETWORK_ERROR,
  confirmSignUp,
  requestPasswordReset,
  resendCode,
  resetPassword,
  signIn,
  signUp,
  updatePassword,
  verifyPasswordResetCode,
} from "../auth";
import { ApiError } from "../errors";

// The 6-digit code from the confirmation email, and the server's messages about it
const CODE = "123456";
const BAD_CODE = "That code is wrong or has expired. Check your newest email, or tap Resend code";
const CODE_SENT = "We sent a new code to your calvin.edu inbox";
// The forgot-password messages
const RESET_SENT = "If an account uses that email, we sent it a 6-digit code";
const MISSING_RULES = "Password needs a capital letter and a number";
// A new password for a reset (meets every rule)
const NEW_PASSWORD = "Brand-new-pass5";

// A valid student, reused across tests
const FIRST_NAME = "Jordan";
const EMAIL = "jdoe12@calvin.edu";
const PASSWORD = "correct-horse-battery";
const USER_ID = "11111111-1111-4111-8111-111111111111";

// The server's messages (must match server/src/services/authService.ts)
const CHECK_INBOX = "Check your calvin.edu inbox to confirm your account";
const CALVIN_ONLY = "Please use your calvin.edu email address";
const ALREADY_REGISTERED = "An account with this email already exists";
const TOO_MANY = "Too many attempts; please wait a few minutes and try again";
const NOT_VERIFIED = "Please verify your email before signing in";
const BAD_LOGIN = "Invalid email or password";
const FIRST_NAME_REQUIRED = "Please enter your first name";

// Makes the next fetch answer with this status and JSON body, like the server would
function mockServerReply(status: number, body: unknown) {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

// Makes the next fetch answer with a body that isn't JSON (e.g. an HTML error page from a proxy)
function mockNonJsonReply(status: number) {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    json: async () => {
      throw new SyntaxError("Unexpected token < in JSON");
    },
  } as unknown as Response);
}

// Makes the next fetch fail before reaching the server (no Wi-Fi, server not running, ...)
function mockNetworkFailure() {
  globalThis.fetch = jest.fn().mockRejectedValue(new TypeError("Network request failed"));
}

describe("auth API client", () => {
  // Every test replaces fetch, so put the real one back afterwards
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  // =========================================================================
  // signUp -> POST /api/auth/accounts
  // =========================================================================
  describe("signUp", () => {
    it("posts the first name, email and password as JSON to /api/auth/accounts", async () => {
      mockServerReply(201, { message: CHECK_INBOX });

      await signUp(FIRST_NAME, EMAIL, PASSWORD);

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: FIRST_NAME, email: EMAIL, password: PASSWORD }),
      });
    });

    it("sends the first name and email exactly as typed, leaving clean-up to the server", async () => {
      // The server trims the name and trims + lowercases the email, so the app doesn't duplicate those rules
      mockServerReply(201, { message: CHECK_INBOX });

      await signUp("  Jordan ", "  JDoe12@Calvin.EDU ", PASSWORD);

      const [, options] = (globalThis.fetch as jest.Mock).mock.calls[0];
      expect(JSON.parse(options.body)).toEqual({
        firstName: "  Jordan ",
        email: "  JDoe12@Calvin.EDU ",
        password: PASSWORD,
      });
    });

    it("throws the server's message when the first name is missing", async () => {
      mockServerReply(400, { error: FIRST_NAME_REQUIRED });

      await expect(signUp("", EMAIL, PASSWORD)).rejects.toThrow(FIRST_NAME_REQUIRED);
    });

    it("returns the server's 'check your inbox' message on success", async () => {
      mockServerReply(201, { message: CHECK_INBOX });

      await expect(signUp(FIRST_NAME, EMAIL, PASSWORD)).resolves.toBe(CHECK_INBOX);
    });

    it("throws the server's message when the email isn't a calvin.edu address", async () => {
      mockServerReply(400, { error: CALVIN_ONLY });

      await expect(signUp(FIRST_NAME, "jdoe@gmail.com", PASSWORD)).rejects.toThrow(CALVIN_ONLY);
    });

    it("throws the server's message when the email is already registered", async () => {
      mockServerReply(409, { error: ALREADY_REGISTERED });

      await expect(signUp(FIRST_NAME, EMAIL, PASSWORD)).rejects.toThrow(ALREADY_REGISTERED);
    });

    it("throws the server's message when sign-ups are rate-limited", async () => {
      mockServerReply(429, { error: TOO_MANY });

      await expect(signUp(FIRST_NAME, EMAIL, PASSWORD)).rejects.toThrow(TOO_MANY);
    });

    it("throws a friendly message when the server can't be reached", async () => {
      mockNetworkFailure();

      await expect(signUp(FIRST_NAME, EMAIL, PASSWORD)).rejects.toThrow(NETWORK_ERROR);
    });

    it("throws a general message with the status code when the reply isn't JSON", async () => {
      mockNonJsonReply(502);

      await expect(signUp(FIRST_NAME, EMAIL, PASSWORD)).rejects.toThrow(
        "Something went wrong (502). Please try again.",
      );
    });
  });

  // =========================================================================
  // confirmSignUp -> POST /api/auth/confirmations
  // =========================================================================
  describe("confirmSignUp", () => {
    it("posts the email and code as JSON to /api/auth/confirmations", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token" });

      await confirmSignUp(EMAIL, CODE);

      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/confirmations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: EMAIL, code: CODE }),
      });
    });

    it("returns the user id and access token, since a right code also signs the student in", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token" });

      await expect(confirmSignUp(EMAIL, CODE)).resolves.toEqual({ userId: USER_ID, accessToken: "token" });
    });

    it("throws the server's message for a wrong or expired code", async () => {
      mockServerReply(400, { error: BAD_CODE });

      await expect(confirmSignUp(EMAIL, "000000")).rejects.toThrow(BAD_CODE);
    });
  });

  // =========================================================================
  // resendCode -> POST /api/auth/confirmation-emails
  // =========================================================================
  describe("resendCode", () => {
    it("posts the email as JSON to /api/auth/confirmation-emails and returns the server's message", async () => {
      mockServerReply(200, { message: CODE_SENT });

      await expect(resendCode(EMAIL)).resolves.toBe(CODE_SENT);
      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/confirmation-emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: EMAIL }),
      });
    });

    it("throws the server's message when resending too soon", async () => {
      mockServerReply(429, { error: TOO_MANY });

      await expect(resendCode(EMAIL)).rejects.toThrow(TOO_MANY);
    });
  });

  // =========================================================================
  // requestPasswordReset -> POST /api/auth/password-reset-emails ("Forgot password?")
  // =========================================================================
  describe("requestPasswordReset", () => {
    it("posts the email as JSON to /api/auth/password-reset-emails and returns the server's message", async () => {
      mockServerReply(200, { message: RESET_SENT });

      await expect(requestPasswordReset(EMAIL)).resolves.toBe(RESET_SENT);
      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/password-reset-emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: EMAIL }),
      });
    });

    it("throws the server's message when asked again too soon", async () => {
      mockServerReply(429, { error: TOO_MANY });

      await expect(requestPasswordReset(EMAIL)).rejects.toThrow(TOO_MANY);
    });
  });

  // =========================================================================
  // resetPassword -> POST /api/auth/password-resets
  // =========================================================================
  describe("resetPassword", () => {
    it("posts the email, code and new password as JSON to /api/auth/password-resets", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token" });

      await resetPassword(EMAIL, CODE, NEW_PASSWORD);

      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/password-resets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: EMAIL, code: CODE, newPassword: NEW_PASSWORD }),
      });
    });

    it("returns the user id and access token, since a successful reset also signs the student in", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token" });

      await expect(resetPassword(EMAIL, CODE, NEW_PASSWORD)).resolves.toEqual({
        userId: USER_ID,
        accessToken: "token",
      });
    });

    it("throws the server's message for a wrong or expired code", async () => {
      mockServerReply(400, { error: BAD_CODE });

      await expect(resetPassword(EMAIL, "000000", NEW_PASSWORD)).rejects.toThrow(BAD_CODE);
    });

    it("throws the server's message naming the password rules that are missing", async () => {
      mockServerReply(400, { error: MISSING_RULES });

      await expect(resetPassword(EMAIL, CODE, "abcdefgh")).rejects.toThrow(MISSING_RULES);
    });
  });

  // =========================================================================
  // verifyPasswordResetCode -> POST /api/auth/password-reset-verifications
  // =========================================================================
  describe("verifyPasswordResetCode", () => {
    it("posts the email and code and returns the verified user id and token", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "reset-token" });

      await expect(verifyPasswordResetCode(EMAIL, CODE)).resolves.toEqual({
        userId: USER_ID,
        accessToken: "reset-token",
      });
      expect(globalThis.fetch).toHaveBeenCalledWith(
        `${API_BASE_URL}/api/auth/password-reset-verifications`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: EMAIL, code: CODE }),
        },
      );
    });

    it("throws the server's message when the reset code is wrong or expired", async () => {
      mockServerReply(400, { error: BAD_CODE });

      await expect(verifyPasswordResetCode(EMAIL, "000000")).rejects.toThrow(BAD_CODE);
    });
  });

  // =========================================================================
  // updatePassword -> PUT /api/auth/password
  // =========================================================================
  describe("updatePassword", () => {
    it("sends PUT /api/auth/password with the Bearer token and newPassword", async () => {
      mockServerReply(200, { message: "Your password has been updated" });

      await expect(updatePassword(NEW_PASSWORD, "reset-token")).resolves.toBe(
        "Your password has been updated",
      );
      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/password`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer reset-token",
        },
        body: JSON.stringify({ newPassword: NEW_PASSWORD }),
      });
    });

    it("throws the server's message when the new password breaks a rule", async () => {
      mockServerReply(400, { error: "Password needs a special character" });

      await expect(updatePassword("Password1", "reset-token")).rejects.toThrow(
        "Password needs a special character",
      );
    });
  });

  // =========================================================================
  // Errors carry the HTTP status, so screens can react to a specific failure
  // =========================================================================
  it("throws an ApiError that carries the server's status code", async () => {
    mockServerReply(403, { error: NOT_VERIFIED });

    const error = await signIn(EMAIL, PASSWORD).catch((thrown) => thrown);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(403);
    expect(error.message).toBe(NOT_VERIFIED);
  });

  // =========================================================================
  // signIn -> POST /api/auth/sessions
  // =========================================================================
  describe("signIn", () => {
    it("posts the email and password as JSON to /api/auth/sessions", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token-123" });

      await signIn(EMAIL, PASSWORD);

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(globalThis.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/auth/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
      });
    });

    it("returns the user id and access token on success", async () => {
      mockServerReply(200, { userId: USER_ID, accessToken: "token-123" });

      await expect(signIn(EMAIL, PASSWORD)).resolves.toEqual({
        userId: USER_ID,
        accessToken: "token-123",
      });
    });

    it("throws the server's message when the email hasn't been verified", async () => {
      mockServerReply(403, { error: NOT_VERIFIED });

      await expect(signIn(EMAIL, PASSWORD)).rejects.toThrow(NOT_VERIFIED);
    });

    it("throws the server's message for a wrong email or password", async () => {
      mockServerReply(401, { error: BAD_LOGIN });

      await expect(signIn(EMAIL, "wrong-password")).rejects.toThrow(BAD_LOGIN);
    });

    it("throws the server's message when the email isn't a calvin.edu address", async () => {
      mockServerReply(400, { error: CALVIN_ONLY });

      await expect(signIn("jdoe@gmail.com", PASSWORD)).rejects.toThrow(CALVIN_ONLY);
    });

    it("throws a friendly message when the server can't be reached", async () => {
      mockNetworkFailure();

      await expect(signIn(EMAIL, PASSWORD)).rejects.toThrow(NETWORK_ERROR);
    });

    it("throws a general message with the status code when the reply isn't JSON", async () => {
      mockNonJsonReply(500);

      await expect(signIn(EMAIL, PASSWORD)).rejects.toThrow(
        "Something went wrong (500). Please try again.",
      );
    });
  });
});
