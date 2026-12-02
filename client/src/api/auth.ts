// The app's side of student sign-up and sign-in.
//
// These functions only talk to our server (POST /api/auth/accounts and
// POST /api/auth/sessions). The server does all the real checking: calvin.edu only,
// verified email, already-registered, and so on. So the app sends exactly what the student
// typed and, when something's wrong, passes the server's message straight to the screen.
import { API_BASE_URL } from "./events";
import { ApiError } from "./errors";

// Shown when the request never reaches the server (no connection, or the server isn't running)
export const NETWORK_ERROR =
  "Can't reach the USports server. Check your connection and try again.";

// What a successful sign-in returns: who signed in, and a token for later requests
export type SignInResult = {
  userId: string;
  accessToken: string;
};

/**
 * Creates a student account. The server checks the email is a calvin.edu address and the
 * first name follows the name rules, and Supabase then emails a confirmation link; the account
 * can't sign in until it's clicked. The first name becomes the student's profile name.
 *
 * @param firstName - The first name exactly as typed (the server trims and checks it)
 * @param email - The email exactly as typed (the server trims and lowercases it)
 * @param password - The password exactly as typed
 * @returns The server's message telling the student to check their inbox
 * @throws Error with the server's message for a missing or invalid first name, a non-Calvin
 *   email, an already-registered email, a weak password, or too many attempts; NETWORK_ERROR
 *   if the server can't be reached; or a general "Something went wrong (status)" message for
 *   an unreadable reply
 */
export async function signUp(firstName: string, email: string, password: string): Promise<string> {
  const body = (await postJson("/api/auth/accounts", { firstName, email, password })) as {
    message: string;
  };
  return body.message;
}

/**
 * Signs a student in. Only works once they've clicked the confirmation link in their email.
 *
 * @param email - The email exactly as typed (the server trims and lowercases it)
 * @param password - The password exactly as typed
 * @returns The student's user id and an access token
 * @throws Error with the server's message for an unverified email, a wrong email or password,
 *   a non-Calvin email, or too many attempts; NETWORK_ERROR if the server can't be reached;
 *   or a general "Something went wrong (status)" message for an unreadable reply
 */
export async function signIn(email: string, password: string): Promise<SignInResult> {
  return (await postJson("/api/auth/sessions", { email, password })) as SignInResult;
}

/**
 * Confirms a new account with the 6-digit code from the confirmation email. A right code also
 * signs the student in, so the app can go straight to the feed.
 *
 * @param email - The email the account was created with, exactly as typed
 * @param code - The code exactly as typed (the server ignores spaces inside it)
 * @returns The student's user id and an access token, like signIn
 * @throws ApiError with the server's message for a wrong or expired code, a malformed code or
 *   email, or too many attempts; NETWORK_ERROR if the server can't be reached
 */
export async function confirmSignUp(email: string, code: string): Promise<SignInResult> {
  return (await postJson("/api/auth/confirmations", { email, code })) as SignInResult;
}

/**
 * Asks the server to send a new confirmation email with a new code ("Resend code").
 *
 * @param email - The email the account was created with, exactly as typed
 * @returns The server's message saying a new code is on its way
 * @throws ApiError with the server's message when asked again too soon (about a minute between
 *   emails) or for a non-Calvin email; NETWORK_ERROR if the server can't be reached
 */
export async function resendCode(email: string): Promise<string> {
  const body = (await postJson("/api/auth/confirmation-emails", { email })) as { message: string };
  return body.message;
}

/**
 * "Forgot password?": asks the server to email a 6-digit reset code. Also used for the reset
 * step's "Resend code" button.
 *
 * @param email - The account's email, exactly as typed
 * @returns The server's message (the same whether or not the email has an account)
 * @throws ApiError with the server's message for a non-Calvin email or when asked again too soon;
 *   NETWORK_ERROR if the server can't be reached
 */
export async function requestPasswordReset(email: string): Promise<string> {
  const body = (await postJson("/api/auth/password-reset-emails", { email })) as { message: string };
  return body.message;
}

/**
 * Step 1 of finishing "Forgot password?": verifies the 6-digit reset code and returns a
 * session token so the student can choose a new password with unlimited tries.
 *
 * @param email - The account's email, exactly as typed
 * @param code - The 6-digit code from the reset email
 * @returns The student's user id and an access token for updating their password
 */
export async function verifyPasswordResetCode(email: string, code: string): Promise<SignInResult> {
  return (await requestJson("/api/auth/password-reset-verifications", "POST", {
    email,
    code,
  })) as SignInResult;
}

/**
 * Step 2 of finishing "Forgot password?": saves the new password using the verified reset
 * session token. Can be retried as many times as needed if the new password breaks a rule.
 *
 * @param newPassword - The new password exactly as typed (the server checks the password rules)
 * @param accessToken - Access token returned by verifyPasswordResetCode
 * @returns The server's confirmation message
 */
export async function updatePassword(newPassword: string, accessToken: string): Promise<string> {
  const body = (await requestJson(
    "/api/auth/password",
    "PUT",
    { newPassword },
    accessToken,
  )) as { message: string };
  return body.message;
}

/**
 * Finishes "Forgot password?": sends the code from the reset email and the new password. On
 * success the server saves the password and signs the student in, so the app can open the feed.
 *
 * @param email - The account's email, exactly as typed
 * @param code - The code exactly as typed (the server ignores spaces inside it)
 * @param newPassword - The new password exactly as typed (the server checks the password rules)
 * @returns The student's user id and an access token, like signIn
 * @throws ApiError with the server's message for a wrong or expired code, a new password that
 *   breaks the rules, or too many attempts; NETWORK_ERROR if the server can't be reached
 */
export async function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<SignInResult> {
  return (await postJson("/api/auth/password-resets", { email, code, newPassword })) as SignInResult;
}

// Sends the given fields as JSON to a server path and returns the parsed reply.
// Shared by every function above because the request and error handling are identical.
async function postJson(path: string, fields: Record<string, string>): Promise<unknown> {
  return requestJson(path, "POST", fields);
}

async function requestJson(
  path: string,
  method: "POST" | "PUT",
  fields: Record<string, string>,
  accessToken?: string,
): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(fields),
    });
  } catch {
    // fetch only throws when the request never got a reply at all
    throw new Error(NETWORK_ERROR);
  }

  // A reply that isn't JSON (e.g. an HTML error page) becomes null instead of crashing
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    // The server always sends { error: "..." } for problems; show that message as-is. The status
    // goes along too, so a screen can react to one kind of failure (e.g. 403 = not confirmed yet)
    throw new ApiError(
      body?.error ?? `Something went wrong (${response.status}). Please try again.`,
      response.status,
    );
  }

  return body;
}
