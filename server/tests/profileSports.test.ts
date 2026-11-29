import request from "supertest";
import { app } from "../src/app";
import { verifyAccessToken } from "../src/auth/verifyAccessToken";
import * as db from "../src/db";
import { UnauthorizedError } from "../src/services/errors";

jest.mock("../src/auth/verifyAccessToken", () => ({
  verifyAccessToken: jest.fn(),
}));

jest.mock("../src/db", () => ({
  ...jest.requireActual("../src/db"),
  deleteUserSportRow: jest.fn(),
  getProfile: jest.fn(),
  getSportsList: jest.fn(),
  getUserSportsRows: jest.fn(),
  upsertUserSportRow: jest.fn(),
}));

const mockedVerifyAccessToken = jest.mocked(verifyAccessToken);
const mockedDeleteUserSportRow = jest.mocked(db.deleteUserSportRow);
const mockedGetProfile = jest.mocked(db.getProfile);
const mockedGetSportsList = jest.mocked(db.getSportsList);
const mockedGetUserSportsRows = jest.mocked(db.getUserSportsRows);
const mockedUpsertUserSportRow = jest.mocked(db.upsertUserSportRow);

const VALID_USER_ID = "11111111-1111-1111-1111-111111111111";

/**
 * Configures verifyAccessToken to resolve to the given userId for authenticated requests.
 */
function mockAuthenticatedUser(userId: string): void {
  mockedVerifyAccessToken.mockResolvedValue(userId);
}

describe("GET /api/sports", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns the catalog of available sports", async () => {
    const catalog = [
      { id: 1, name: "Basketball", category: "Court", typical_team_size: 10 },
      { id: 2, name: "Soccer", category: "Field", typical_team_size: 22 },
    ];
    mockedGetSportsList.mockResolvedValue(catalog);

    const response = await request(app).get("/api/sports");

    expect(response.status).toBe(200);
    expect(response.body).toEqual(catalog);
  });
});

describe("profile sports endpoints (/api/profile/sports)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedVerifyAccessToken.mockRejectedValue(new UnauthorizedError("Please sign in"));
    mockedGetProfile.mockResolvedValue({
      id: VALID_USER_ID,
      name: "Taylor",
      school_email: "taylor@calvin.edu",
      class_year: 2027,
      bio: null,
      profile_photo_url: null,
    });
  });

  it("rejects unauthenticated requests with 401", async () => {
    const response = await request(app).get("/api/profile/sports");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Please sign in" });
  });

  it("returns the signed-in user's profile sports in camelCase", async () => {
    mockAuthenticatedUser(VALID_USER_ID);
    mockedGetUserSportsRows.mockResolvedValue([
      {
        user_id: VALID_USER_ID,
        sport_id: 1,
        skill_level: "intermediate",
        is_looking_for_players: true,
        created_at: "2026-11-28T00:00:00.000Z",
        sports: { id: 1, name: "Basketball", category: "Court" },
      },
    ]);

    const response = await request(app)
      .get("/api/profile/sports")
      .set("Authorization", "Bearer valid-test-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        sportId: 1,
        sportName: "Basketball",
        category: "Court",
        skillLevel: "intermediate",
        isLookingForPlayers: true,
      },
    ]);
  });

  it("saves a sport and skill level via PUT /api/profile/sports", async () => {
    mockAuthenticatedUser(VALID_USER_ID);
    mockedUpsertUserSportRow.mockResolvedValue({
      user_id: VALID_USER_ID,
      sport_id: 2,
      skill_level: "advanced",
      is_looking_for_players: false,
      created_at: "2026-11-28T00:00:00.000Z",
      sports: { id: 2, name: "Soccer", category: "Field" },
    });

    const response = await request(app)
      .put("/api/profile/sports")
      .set("Authorization", "Bearer valid-test-token")
      .send({ sportId: 2, skillLevel: "advanced", isLookingForPlayers: false });

    expect(response.status).toBe(200);
    expect(mockedUpsertUserSportRow).toHaveBeenCalledWith(
      VALID_USER_ID,
      2,
      "advanced",
      false,
    );
    expect(response.body).toEqual({
      sportId: 2,
      sportName: "Soccer",
      category: "Field",
      skillLevel: "advanced",
      isLookingForPlayers: false,
    });
  });

  it("rejects invalid skill levels with 400", async () => {
    mockAuthenticatedUser(VALID_USER_ID);

    const response = await request(app)
      .put("/api/profile/sports")
      .set("Authorization", "Bearer valid-test-token")
      .send({ sportId: 2, skillLevel: "pro" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid skill level" });
    expect(mockedUpsertUserSportRow).not.toHaveBeenCalled();
  });

  it("rejects invalid sport ids with 400", async () => {
    mockAuthenticatedUser(VALID_USER_ID);

    const response = await request(app)
      .put("/api/profile/sports")
      .set("Authorization", "Bearer valid-test-token")
      .send({ sportId: -1, skillLevel: "beginner" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid sport id" });
    expect(mockedUpsertUserSportRow).not.toHaveBeenCalled();
  });

  it("deletes an existing profile sport with 204", async () => {
    mockAuthenticatedUser(VALID_USER_ID);
    mockedDeleteUserSportRow.mockResolvedValue(true);

    const response = await request(app)
      .delete("/api/profile/sports/2")
      .set("Authorization", "Bearer valid-test-token");

    expect(response.status).toBe(204);
    expect(mockedDeleteUserSportRow).toHaveBeenCalledWith(VALID_USER_ID, 2);
  });

  it("returns 404 when deleting a sport not on the user's profile", async () => {
    mockAuthenticatedUser(VALID_USER_ID);
    mockedDeleteUserSportRow.mockResolvedValue(false);

    const response = await request(app)
      .delete("/api/profile/sports/99")
      .set("Authorization", "Bearer valid-test-token");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Sport not found on profile" });
  });
});