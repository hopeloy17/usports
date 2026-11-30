// Route tests for PUT /api/profile/photo: a signed-in student saves a new profile photo.
//
// The app shrinks every photo to a small 256×256 JPEG and sends it as base64 text:
//   { "photo": "<base64>" }
// The server checks it really is a small JPEG (a safety net students won't hit, since the app
// already shrank it), saves it to Supabase Storage, and puts its address in
// users.profile_photo_url. Who's asking comes only from the sign-in token, like tests/profile.test.ts.

// Fake the database functions, including the new upload, so these tests never reach Supabase
jest.mock("../src/db", () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
  uploadProfilePhoto: jest.fn(),
}));

// Fake the sign-in token check (same as tests/profile.test.ts): "test-token:<id>" is a valid
// sign-in as <id>; any other token is invalid or expired
jest.mock("../src/auth/verifyAccessToken", () => ({
  verifyAccessToken: async (token: string) =>
    token.startsWith("test-token:") ? decodeURIComponent(token.slice("test-token:".length)) : null,
}));

import request from "supertest";
import { app } from "../src/app";
import { getProfile, updateProfile, uploadProfilePhoto } from "../src/db";

const mockedGetProfile = jest.mocked(getProfile);
const mockedUpdateProfile = jest.mocked(updateProfile);
const mockedUpload = jest.mocked(uploadProfilePhoto);

// The signed-in student, and someone else they might try to pose as
const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";

// Where Supabase Storage keeps this student's photo (the same address every time)
const STORAGE_URL = `https://example.supabase.co/storage/v1/object/public/avatars/${USER_ID}.jpg`;

// The server's messages (must match src/services/profileService.ts and src/middleware/errorHandler.ts)
const SIGN_IN_REQUIRED = "Please sign in";
const PHOTO_REQUIRED = "Please choose a photo";
const PHOTO_UNREADABLE = "That photo couldn't be read. Please choose another one";
const PHOTO_TOO_LARGE = "That photo is too large. Please choose another one";
const UPLOAD_TOO_LARGE = "That upload is too large. Please choose a smaller photo";

// Biggest photo the server takes (64 KB); the app's photos are about 30 KB
const MAX_PHOTO_BYTES = 64 * 1024;

// The Authorization header for a request signed in as `userId`
function signedInAs(userId: string): string {
  return `Bearer test-token:${encodeURIComponent(userId)}`;
}

// A fake JPEG `size` bytes long. Every JPEG starts with the bytes FF D8 FF; the rest is filler
function fakeJpeg(size = 20_000): Buffer {
  const bytes = Buffer.alloc(size, 0x11);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  return bytes;
}

// The first bytes of a PNG: a real image type, but not the JPEG the server stores
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// A users-table row as the database returns it (snake_case)
function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    name: "Jordan",
    school_email: "jdoe12@calvin.edu",
    email_verified: true,
    email_verified_at: "2026-11-01T00:00:00Z",
    class_year: 2027,
    bio: null,
    profile_photo_url: null,
    created_at: "2026-10-01T00:00:00Z",
    ...overrides,
  };
}

// Sends PUT /api/profile/photo, signed in as USER_ID, with the given body
function putPhoto(body: object) {
  return request(app)
    .put("/api/profile/photo")
    .set("Authorization", signedInAs(USER_ID))
    .send(body);
}

beforeEach(() => {
  jest.resetAllMocks();
  // Unless a test says otherwise: the student exists, the upload works, and the database
  // saves whatever it's given
  mockedGetProfile.mockResolvedValue(makeUserRow());
  mockedUpload.mockResolvedValue(STORAGE_URL);
  mockedUpdateProfile.mockImplementation(async (_userId, updates) => makeUserRow(updates));
});

// Undo the Date.now and console spies
afterEach(() => {
  jest.restoreAllMocks();
});

describe("PUT /api/profile/photo", () => {
  it("saves the photo and returns the profile with the photo's address", async () => {
    // Freeze the clock so the version number on the end of the address is known
    jest.spyOn(Date, "now").mockReturnValue(1000);
    const photo = fakeJpeg();

    const response = await putPhoto({ photo: photo.toString("base64") });

    expect(response.status).toBe(200);
    // Exactly the bytes the app sent are uploaded, for the signed-in student
    expect(mockedUpload).toHaveBeenCalledWith(USER_ID, photo);
    // The users table keeps only the address
    expect(mockedUpdateProfile).toHaveBeenCalledWith(USER_ID, {
      profile_photo_url: `${STORAGE_URL}?v=1000`,
    });
    expect(response.body).toMatchObject({ id: USER_ID, profilePhotoUrl: `${STORAGE_URL}?v=1000` });
  });

  it("gives each new photo a new address, so phones don't keep showing the old one", async () => {
    // The file name never changes (avatars/<id>.jpg); only the ?v= number tells photos apart
    const now = jest.spyOn(Date, "now");

    now.mockReturnValue(1000);
    const first = await putPhoto({ photo: fakeJpeg().toString("base64") });
    now.mockReturnValue(2000);
    const second = await putPhoto({ photo: fakeJpeg().toString("base64") });

    expect(first.body.profilePhotoUrl).toBe(`${STORAGE_URL}?v=1000`);
    expect(second.body.profilePhotoUrl).toBe(`${STORAGE_URL}?v=2000`);
  });

  it("accepts base64 split over several lines (some phones wrap it)", async () => {
    const photo = fakeJpeg();
    // A line break every 76 characters, the usual wrapping width
    const wrapped = photo.toString("base64").replace(/(.{76})/g, "$1\n");

    const response = await putPhoto({ photo: wrapped });

    expect(response.status).toBe(200);
    expect(mockedUpload).toHaveBeenCalledWith(USER_ID, photo);
  });

  it("accepts a JPEG of exactly 64 KB", async () => {
    const response = await putPhoto({ photo: fakeJpeg(MAX_PHOTO_BYTES).toString("base64") });

    expect(response.status).toBe(200);
  });

  it("returns 401 when the request has no sign-in token", async () => {
    const response = await request(app)
      .put("/api/profile/photo")
      .send({ photo: fakeJpeg().toString("base64") });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: SIGN_IN_REQUIRED });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("only changes the signed-in student's photo, whatever id the request claims", async () => {
    await request(app)
      .put("/api/profile/photo")
      .set("Authorization", signedInAs(USER_ID))
      .set("x-user-id", OTHER_USER_ID)
      .send({ photo: fakeJpeg().toString("base64") });

    expect(mockedUpload).toHaveBeenCalledWith(USER_ID, expect.any(Buffer));
    expect(mockedUpdateProfile).toHaveBeenCalledWith(USER_ID, expect.anything());
  });

  it.each([
    ["no photo at all", {}],
    ["an empty photo", { photo: "" }],
    ["a photo that isn't text", { photo: 12345 }],
  ])("returns 400 for %s", async (_case, body) => {
    const response = await putPhoto(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: PHOTO_REQUIRED });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it.each([
    ["text that isn't base64", { photo: "not a photo!!" }],
    ["a PNG instead of a JPEG", { photo: PNG_START.toString("base64") }],
  ])("returns 400 for %s", async (_case, body) => {
    const response = await putPhoto(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: PHOTO_UNREADABLE });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 400 for a JPEG over 64 KB", async () => {
    const response = await putPhoto({ photo: fakeJpeg(MAX_PHOTO_BYTES + 1).toString("base64") });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: PHOTO_TOO_LARGE });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 413 (not a server crash) for a body far over the size limit", async () => {
    // About 150 KB: more than express.json() accepts (100 KB), so it never reaches the route
    const response = await putPhoto({ photo: "A".repeat(150_000) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({ error: UPLOAD_TOO_LARGE });
  });

  it("returns 404 without uploading when the student's profile doesn't exist", async () => {
    mockedGetProfile.mockResolvedValue(null);

    const response = await putPhoto({ photo: fakeJpeg().toString("base64") });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Profile not found" });
    // No file is left in storage for a student who isn't there
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking details, and saves no address, when the upload fails", async () => {
    mockedUpload.mockRejectedValue(
      new Error(`uploadProfilePhoto failed for user ${USER_ID}: Bucket not found`),
    );
    // The error handler logs unexpected errors; keep the test output clean
    jest.spyOn(console, "error").mockImplementation(() => {});

    const response = await putPhoto({ photo: fakeJpeg().toString("base64") });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
    expect(mockedUpdateProfile).not.toHaveBeenCalled();
  });
});

describe("PUT /api/profile (the regular profile edit)", () => {
  it("still can't set the photo address directly, so nobody can point it at another site", async () => {
    const response = await request(app)
      .put("/api/profile")
      .set("Authorization", signedInAs(USER_ID))
      .send({ profilePhotoUrl: "https://example.com/someone-else.jpg" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Field cannot be updated: profilePhotoUrl" });
    expect(mockedUpdateProfile).not.toHaveBeenCalled();
  });
});
