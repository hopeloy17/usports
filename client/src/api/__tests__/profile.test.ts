import { API_BASE_URL } from "../events";
import {
  DEFAULT_USER_ID,
  fetchProfile,
  PHOTO_NETWORK_ERROR,
  resetFallbackProfile,
  updateProfileApi,
  uploadProfilePhotoApi,
} from "../profile";
import { clearSession, loadSession, saveSession } from "../session";

// The signed-in student's sign-in token: the server reads who's asking from it
const TOKEN = "token-abc";

// What the server says when the token is missing, made up, or expired
const SIGN_IN_EXPIRED = "Your sign-in has expired. Please sign in again";

describe("profile API client", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetFallbackProfile();
    // Each test starts signed in
    clearSession();
    saveSession({ userId: DEFAULT_USER_ID, accessToken: TOKEN });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("fetches the profile, saying who's asking with the sign-in token (no x-user-id)", async () => {
    const mockProfile = {
      id: DEFAULT_USER_ID,
      name: "Taylor Swift",
      schoolEmail: "ts@calvin.edu",
      classYear: 2027,
      bio: "Music and soccer lover",
      profilePhotoUrl: null,
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => mockProfile,
    } as Response);

    const result = await fetchProfile(DEFAULT_USER_ID);

    expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/profile`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
      },
    });
    expect(result).toEqual(mockProfile);
  });

  it("throws an error when fetchProfile response is not ok", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
      json: async () => ({ error: "Profile not found" }),
    } as Response);

    await expect(fetchProfile(DEFAULT_USER_ID)).rejects.toThrow(
      "Profile not found",
    );
  });

  it("returns fallback profile when fetchProfile encounters a network error", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("Network failure"));

    const result = await fetchProfile(DEFAULT_USER_ID);
    expect(result).toHaveProperty("id", DEFAULT_USER_ID);
    expect(result).toHaveProperty("name", "You");
  });

  it("updates the profile via PUT /api/profile", async () => {
    const updatedProfile = {
      id: DEFAULT_USER_ID,
      name: "Jordan K.",
      schoolEmail: "student@calvin.edu",
      classYear: 2028,
      bio: "Volleyball player",
      profilePhotoUrl: null,
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => updatedProfile,
    } as Response);

    const result = await updateProfileApi(DEFAULT_USER_ID, {
      name: "Jordan K.",
      bio: "Volleyball player",
      classYear: 2028,
    });

    expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({
        name: "Jordan K.",
        bio: "Volleyball player",
        classYear: 2028,
      }),
    });
    expect(result).toEqual(updatedProfile);
  });

  it("throws error with server message on validation failure (400)", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: async () => ({ error: "Invalid name" }),
    } as Response);

    await expect(
      updateProfileApi(DEFAULT_USER_ID, { name: "" }),
    ).rejects.toThrow("Invalid name");
  });

  it("throws error with server message on server failure (500)", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: async () => ({ error: "Internal server error" }),
    } as Response);

    await expect(
      updateProfileApi(DEFAULT_USER_ID, { name: "Test" }),
    ).rejects.toThrow("Internal server error");
  });

  // A rejected (expired or invalid) sign-in token: show the server's message and forget the
  // sign-in, so the app sends the student back to the sign-in screen
  function serverRejectsToken() {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: SIGN_IN_EXPIRED }),
    } as Response);
  }

  it("forgets the sign-in when the server rejects the token while loading the profile", async () => {
    serverRejectsToken();

    await expect(fetchProfile(DEFAULT_USER_ID)).rejects.toThrow(SIGN_IN_EXPIRED);
    expect(loadSession()).toBeNull();
  });

  it("forgets the sign-in when the server rejects the token while saving the profile", async () => {
    serverRejectsToken();

    await expect(updateProfileApi(DEFAULT_USER_ID, { name: "Test" })).rejects.toThrow(SIGN_IN_EXPIRED);
    expect(loadSession()).toBeNull();
  });
});

describe("uploadProfilePhotoApi", () => {
  const originalFetch = global.fetch;

  // A shrunk photo as base64 text (any text works here; the server checks it)
  const PHOTO = "/9j/4AAQSkZJRg==";
  const PHOTO_URL = "https://example.supabase.co/storage/v1/object/public/avatars/abc.jpg?v=1";
  const SAVED_PROFILE = {
    id: DEFAULT_USER_ID,
    name: "Jordan",
    schoolEmail: "jdoe12@calvin.edu",
    classYear: null,
    bio: null,
    profilePhotoUrl: PHOTO_URL,
  };

  beforeEach(() => {
    // Each test starts signed in
    clearSession();
    saveSession({ userId: DEFAULT_USER_ID, accessToken: TOKEN });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("sends the photo to PUT /api/profile/photo with the sign-in token and returns the profile", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => SAVED_PROFILE } as Response);

    const result = await uploadProfilePhotoApi(PHOTO);

    expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/profile/photo`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ photo: PHOTO }),
    });
    expect(result).toEqual(SAVED_PROFILE);
  });

  it("uses the token it's handed instead, for a student who just confirmed their account", async () => {
    // Right after sign-up, the new student isn't saved on this device yet
    clearSession();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => SAVED_PROFILE } as Response);

    await uploadProfilePhotoApi(PHOTO, "brand-new-token");

    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/profile/photo`,
      expect.objectContaining({
        headers: { "Content-Type": "application/json", Authorization: "Bearer brand-new-token" },
      }),
    );
  });

  it("throws the server's message word for word", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: async () => ({ error: "That photo is too large. Please choose another one" }),
    } as Response);

    await expect(uploadProfilePhotoApi(PHOTO)).rejects.toThrow(
      "That photo is too large. Please choose another one",
    );
  });

  it("forgets an expired sign-in (401), like the other profile calls", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: SIGN_IN_EXPIRED }),
    } as Response);

    await expect(uploadProfilePhotoApi(PHOTO)).rejects.toThrow(SIGN_IN_EXPIRED);
    expect(loadSession()).toBeNull();
  });

  it("throws a clear message when the server can't be reached (photos aren't kept offline)", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Network request failed"));

    await expect(uploadProfilePhotoApi(PHOTO)).rejects.toThrow(PHOTO_NETWORK_ERROR);
  });
});
