import { API_BASE_URL } from "./events";
import { authHeaders, forgetSignInIfRejected } from "./session";

// Database enum values for self-reported skill tiers in user_sports
export type SkillLevelOption = "beginner" | "intermediate" | "advanced";

// A sport from the system-wide sports catalog (GET /api/sports)
export type CatalogSport = {
  id: number;
  name: string;
  category: string | null;
  typical_team_size: number | null;
};

// A sport proficiency entry saved on a student's profile (GET /api/profile/sports)
export type UserSportProfile = {
  sportId: number;
  sportName: string;
  category: string | null;
  skillLevel: SkillLevelOption;
  isLookingForPlayers: boolean;
};

// Request payload sent when adding or updating a sport on the student's profile
export type SaveUserSportInput = {
  sportId: number;
  skillLevel: SkillLevelOption;
  isLookingForPlayers?: boolean;
};

// Fetches the full catalog of sports available in the app so students can pick from real sport IDs
export async function fetchSportsCatalogApi(): Promise<CatalogSport[]> {
  const response = await fetch(`${API_BASE_URL}/api/sports`);

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    throw new Error(
      errorBody?.error ||
        `Failed to load sports catalog (${response.status} ${response.statusText})`,
    );
  }

  return (await response.json()) as CatalogSport[];
}

// Loads all sports and skill levels saved on the signed-in student's profile
export async function fetchMyProfileSportsApi(): Promise<UserSportProfile[]> {
  const response = await fetch(`${API_BASE_URL}/api/profile/sports`, {
    headers: {
      ...authHeaders(),
    },
  });

  if (!response.ok) {
    forgetSignInIfRejected(response);
    const errorBody = await response.json().catch(() => null);
    throw new Error(
      errorBody?.error ||
        `Failed to load profile sports (${response.status} ${response.statusText})`,
    );
  }

  return (await response.json()) as UserSportProfile[];
}

// Adds a new sport or updates an existing sport's skill level on the signed-in student's profile
export async function saveMyProfileSportApi(
  input: SaveUserSportInput,
): Promise<UserSportProfile> {
  const response = await fetch(`${API_BASE_URL}/api/profile/sports`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    forgetSignInIfRejected(response);
    const errorBody = await response.json().catch(() => null);
    throw new Error(
      errorBody?.error ||
        `Failed to save profile sport (${response.status} ${response.statusText})`,
    );
  }

  return (await response.json()) as UserSportProfile;
}

// Removes a sport entry from the signed-in student's profile
export async function deleteMyProfileSportApi(sportId: number): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/profile/sports/${sportId}`, {
    method: "DELETE",
    headers: {
      ...authHeaders(),
    },
  });

  if (!response.ok) {
    forgetSignInIfRejected(response);
    const errorBody = await response.json().catch(() => null);
    throw new Error(
      errorBody?.error ||
        `Failed to remove profile sport (${response.status} ${response.statusText})`,
    );
  }
}