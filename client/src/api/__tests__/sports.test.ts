import { API_BASE_URL } from "../events";
import { clearSession, loadSession, saveSession } from "../session";
import {
  deleteMyProfileSportApi,
  fetchMyProfileSportsApi,
  fetchSportsCatalogApi,
  saveMyProfileSportApi,
} from "../sports";

// Test fixtures representing a signed-in student's local session
const USER_ID = "11111111-1111-1111-1111-111111111111";
const TOKEN = "test-jwt-token";

describe("sports API client", () => {
  // Preserve the global fetch implementation so we can restore it after each test
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    // Save a signed-in student session before each test so authHeaders() sends a Bearer token
    saveSession({ userId: USER_ID, accessToken: TOKEN });
  });

  afterEach(() => {
    // Clear the simulated local session and restore global.fetch between tests
    clearSession();
    global.fetch = originalFetch;
  });

  // Verifies GET /api/sports fetches the public catalog of available sports
  it("fetches the sports catalog via GET /api/sports", async () => {
    const catalog = [
      { id: 1, name: "Basketball", category: "Court", typical_team_size: 10 },
      { id: 2, name: "Soccer", category: "Field", typical_team_size: 22 },
    ];
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => catalog,
    } as Response);

    const result = await fetchSportsCatalogApi();

    expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/sports`);
    expect(result).toEqual(catalog);
  });

  // Verifies fetchSportsCatalogApi surfaces the server's error message when the request fails
  it("throws a clear error when GET /api/sports fails", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: async () => ({ error: "Database unavailable" }),
    } as Response);

    await expect(fetchSportsCatalogApi()).rejects.toThrow("Database unavailable");
  });

  // Verifies GET /api/profile/sports sends the student's Bearer token and returns their saved sports
  it("fetches the signed-in student's profile sports with Authorization header", async () => {
    const savedSports = [
      {
        sportId: 1,
        sportName: "Basketball",
        category: "Court",
        skillLevel: "intermediate",
        isLookingForPlayers: true,
      },
    ];
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => savedSports,
    } as Response);

    const result = await fetchMyProfileSportsApi();

    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/profile/sports`,
      expect.objectContaining({
        headers: {
          Authorization: `Bearer ${TOKEN}`,
        },
      }),
    );
    expect(result).toEqual(savedSports);
  });

  // Verifies a 401 response on GET /api/profile/sports clears the expired local session
  it("forgets the sign-in when GET /api/profile/sports receives 401", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: "Please sign in" }),
    } as Response);

    await expect(fetchMyProfileSportsApi()).rejects.toThrow("Please sign in");
    expect(loadSession()).toBeNull();
  });

  // Verifies PUT /api/profile/sports sends JSON body and auth headers, and returns the saved row
  it("saves a profile sport via PUT /api/profile/sports", async () => {
    const savedRow = {
      sportId: 2,
      sportName: "Soccer",
      category: "Field",
      skillLevel: "advanced" as const,
      isLookingForPlayers: false,
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => savedRow,
    } as Response);

    const result = await saveMyProfileSportApi({
      sportId: 2,
      skillLevel: "advanced",
      isLookingForPlayers: false,
    });

    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/profile/sports`,
      expect.objectContaining({
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
        body: JSON.stringify({
          sportId: 2,
          skillLevel: "advanced",
          isLookingForPlayers: false,
        }),
      }),
    );
    expect(result).toEqual(savedRow);
  });

  // Verifies a 401 rejection on save forgets the expired local session
  it("forgets the sign-in when the server rejects the token on PUT /api/profile/sports", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: "Please sign in" }),
    } as Response);

    await expect(
      saveMyProfileSportApi({
        sportId: 1,
        skillLevel: "beginner",
      }),
    ).rejects.toThrow("Please sign in");
    expect(loadSession()).toBeNull();
  });

  // Verifies DELETE /api/profile/sports/:sportId sends the auth header and resolves on 204
  it("deletes a profile sport via DELETE /api/profile/sports/:sportId", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => null,
    } as Response);

    await expect(deleteMyProfileSportApi(2)).resolves.toBeUndefined();

    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/profile/sports/2`,
      expect.objectContaining({
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${TOKEN}`,
        },
      }),
    );
  });

  // Verifies a 404 or 401 error on DELETE surfaces the server message and clears invalid sessions
  it("forgets the sign-in when DELETE /api/profile/sports/:sportId receives 401", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: "Please sign in" }),
    } as Response);

    await expect(deleteMyProfileSportApi(2)).rejects.toThrow("Please sign in");
    expect(loadSession()).toBeNull();
  });
});