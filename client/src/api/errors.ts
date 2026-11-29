// An error reply from our server: the message to show the student, plus the HTTP status code,
// so a screen can react to one kind of failure (for example 403 = "email not confirmed yet")
// without comparing message text, which could change.
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    // Keeps `instanceof ApiError` working after the code is compiled for older JavaScript
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}
