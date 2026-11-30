import { NextFunction, Request, Response } from "express";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from "../services/errors";

// express.json() throws this kind of error when a request body is not valid JSON
function isInvalidJsonError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === "entity.parse.failed"
  );
}

// What the app shows when a request body is bigger than express.json() accepts (100 KB).
// In practice only a photo that skipped the app's shrinking can be this big
const UPLOAD_TOO_LARGE = "That upload is too large. Please choose a smaller photo";

// express.json() throws this kind of error when a request body is over its size limit
function isTooLargeError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: unknown }).type === "entity.too.large"
  );
}

// Turns errors thrown by the services into JSON responses with the right status code.
// Express only treats middleware as an error handler when it takes all four arguments.
export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (error instanceof ValidationError) {
    response.status(400).json({ error: error.message });
    return;
  }

  if (isInvalidJsonError(error)) {
    response.status(400).json({ error: "Invalid JSON body" });
    return;
  }

  // Too big to read: a clear 413 instead of a logged 500
  if (isTooLargeError(error)) {
    response.status(413).json({ error: UPLOAD_TOO_LARGE });
    return;
  }

  if (error instanceof NotFoundError) {
    response.status(404).json({ error: error.message });
    return;
  }

  if (error instanceof ConflictError) {
    response.status(409).json({ error: error.message });
    return;
  }

  // Wrong email or password at sign-in
  if (error instanceof UnauthorizedError) {
    response.status(401).json({ error: error.message });
    return;
  }

  // Signed-in identity is known but not allowed in yet (e.g. email not confirmed)
  if (error instanceof ForbiddenError) {
    response.status(403).json({ error: error.message });
    return;
  }

  // Rate-limited (e.g. too many sign-up emails this hour): the caller should wait and retry
  if (error instanceof TooManyRequestsError) {
    response.status(429).json({ error: error.message });
    return;
  }

  // Anything else is a bug or an outage: log it for the team, but keep details from the client
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
}
