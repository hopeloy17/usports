import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { router } from "expo-router";
import * as eventApi from "../../../api/events";
import * as profileApi from "../../../api/profile";
import { clearSession, loadSession, saveSession } from "../../../api/session";
import * as sportsApi from "../../../api/sports";
import { EventProvider, useEvents } from "../../../context/EventContext";
import { ProfileProvider } from "../../../context/ProfileContext";
import ProfileScreen from "../profile";

jest.mock("../../../api/events");
jest.mock("../../../api/profile");
jest.mock("../../../api/sports");
// Signing out navigates with router.replace; there's no real navigator in these tests, so fake
// just that and keep the rest of expo-router (the screen's <Link>) real
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  router: { replace: jest.fn() },
}));

const mockServerEvents: eventApi.ServerEvent[] = [
  {
    id: "1",
    name: "John D.'s Basketball Game",
    sport: "Basketball",
    venue: "Spoelhof Fieldhouse",
    dateTime: "2026-10-10T19:00:00.000Z",
    joinedCount: 6,
    minPlayers: 10,
    skillLevel: "Intermediate",
    status: "open",
    host: "John D.",
    roster: [
      "John D.",
      "Sarah M.",
      "Mike T.",
      "David L.",
      "Emma W.",
      "Chris P.",
    ],
  },
  {
    id: "2",
    name: "Alex B.'s Soccer Game",
    sport: "Soccer",
    venue: "Gainey Athletic Complex",
    dateTime: "2026-10-11T17:30:00.000Z",
    joinedCount: 2,
    minPlayers: 14,
    skillLevel: "Beginner",
    status: "open",
    host: "Alex B.",
    roster: ["Alex B.", "Gary L."],
  },
];

const renderWithProviders = async (component: React.ReactElement) => {
  return await render(
    <ProfileProvider>
      <EventProvider>{component}</EventProvider>
    </ProfileProvider>,
  );
};

describe("ProfileScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Nobody signed in on this "device" at the start of each test
    clearSession();
    (profileApi.fetchProfile as jest.Mock).mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      name: "You",
      schoolEmail: "student@calvin.edu",
      classYear: 2027,
      bio: null,
      profilePhotoUrl: null,
    });
    (profileApi.updateProfileApi as jest.Mock).mockImplementation(
      async (_userId: string, updates: profileApi.UpdateProfileInput) => ({
        id: "11111111-1111-1111-1111-111111111111",
        name: updates.name ?? "You",
        schoolEmail: "student@calvin.edu",
        classYear: updates.classYear ?? 2027,
        bio: updates.bio ?? null,
        profilePhotoUrl: null,
      }),
    );
    (eventApi.fetchEvents as jest.Mock).mockResolvedValue(
      mockServerEvents.map((e) => ({ ...e, roster: [...e.roster] })),
    );
    (eventApi.joinEventApi as jest.Mock).mockImplementation(
      async (id: string, participant: string) => {
        const target = mockServerEvents.find((e) => e.id === id)!;
        return {
          ...target,
          joinedCount: target.joinedCount + 1,
          roster: [...target.roster, participant === "11111111-1111-1111-1111-111111111111" ? "You" : participant],
        };
      },
    );
    // Provide default sports catalog and empty user_sports rows for signed-in profile tests
    (sportsApi.fetchSportsCatalogApi as jest.Mock).mockResolvedValue([
      { id: 1, name: "Basketball", category: "Court", typical_team_size: 10 },
      { id: 2, name: "Soccer", category: "Field", typical_team_size: 22 },
    ]);
    (sportsApi.fetchMyProfileSportsApi as jest.Mock).mockResolvedValue([]);
    (sportsApi.saveMyProfileSportApi as jest.Mock).mockImplementation(
      async (input: sportsApi.SaveUserSportInput) => ({
        sportId: input.sportId,
        sportName: input.sportId === 2 ? "Soccer" : "Basketball",
        category: input.sportId === 2 ? "Field" : "Court",
        skillLevel: input.skillLevel,
        isLookingForPlayers: input.isLookingForPlayers ?? false,
      }),
    );
    (sportsApi.deleteMyProfileSportApi as jest.Mock).mockResolvedValue(undefined);
  });

  it("renders the profile details and empty games state", async () => {
    const { findByText } = await renderWithProviders(<ProfileScreen />);

    expect(await findByText("student@calvin.edu")).toBeTruthy();
    expect(await findByText("Intermediate")).toBeTruthy();
    expect(await findByText("You haven't joined any games yet.")).toBeTruthy();
  });

  it("edits the display name and skill level", async () => {
    const { findByText, getByText, getByPlaceholderText } =
      await renderWithProviders(<ProfileScreen />);

    expect(await findByText("Edit Profile")).toBeTruthy();

    await act(async () => fireEvent.press(getByText("Edit Profile")));
    await act(async () =>
      fireEvent.changeText(getByPlaceholderText("Your name"), "Jordan K."),
    );
    await act(async () => fireEvent.press(getByText("Advanced")));
    await act(async () => fireEvent.press(getByText("Save")));

    expect(await findByText("Jordan K.")).toBeTruthy();
    expect(await findByText("Advanced")).toBeTruthy();
    expect(profileApi.updateProfileApi).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ name: "Jordan K." }),
    );
  });

  it("shows a clear error when server rejects profile update on validation failure", async () => {
    (profileApi.updateProfileApi as jest.Mock).mockRejectedValueOnce(
      new Error("Invalid name"),
    );

    const { findByText, getByText, getByPlaceholderText, findByTestId } =
      await renderWithProviders(<ProfileScreen />);

    await act(async () => fireEvent.press(getByText("Edit Profile")));
    await act(async () =>
      fireEvent.changeText(getByPlaceholderText("Your name"), "Invalid Name!"),
    );
    await act(async () => fireEvent.press(getByText("Save")));

    const errorMessage = await findByTestId("profile-error-message");
    expect(errorMessage).toHaveTextContent("Invalid name");
  });

  it("shows a clear error when server returns an internal server error (500)", async () => {
    (profileApi.updateProfileApi as jest.Mock).mockRejectedValueOnce(
      new Error("Internal server error"),
    );

    const { findByText, getByText, getByPlaceholderText, findByTestId } =
      await renderWithProviders(<ProfileScreen />);

    await act(async () => fireEvent.press(getByText("Edit Profile")));
    await act(async () =>
      fireEvent.changeText(getByPlaceholderText("Your name"), "Sam P."),
    );
    await act(async () => fireEvent.press(getByText("Save")));

    const errorMessage = await findByTestId("profile-error-message");
    expect(errorMessage).toHaveTextContent("Internal server error");
  });

  it("lists games the user has joined", async () => {
    let toggleJoin: (id: string) => Promise<void> = async () => {};
    let eventsLength = 0;
    const JoinHelper = () => {
      const { toggleJoin: tj, events } = useEvents();
      toggleJoin = tj;
      eventsLength = events.length;
      return null;
    };

    const { findByText } = await renderWithProviders(
      <>
        <JoinHelper />
        <ProfileScreen />
      </>,
    );

    await waitFor(() => expect(eventsLength).toBeGreaterThan(0));

    await act(async () => {
      await toggleJoin("1");
    });

    expect(await findByText("Basketball")).toBeTruthy();
    expect(await findByText("📍 Spoelhof Fieldhouse")).toBeTruthy();
  });

  it("has a Sign out button that forgets the student and goes back to the sign-in screen", async () => {
    // Someone is signed in on this device
    saveSession({ userId: "11111111-1111-1111-1111-111111111111", accessToken: "token-abc" });
    const { getByRole } = await renderWithProviders(<ProfileScreen />);

    await fireEvent.press(getByRole("button", { name: "Sign out" }));

    // Forgotten on this device, so a reload won't sign them back in
    expect(loadSession()).toBeNull();
    // replace (not push) so the back button can't return to the signed-out profile
    expect(router.replace).toHaveBeenCalledWith("/sign-in");
  });
  // Verifies a signed-in student can add a sport with a chosen skill tier and see it in My Sports
  it("adds a sport and skill level to the student's profile", async () => {
    saveSession({
      userId: "11111111-1111-1111-1111-111111111111",
      accessToken: "token-abc",
    });

    const { findByTestId, getByTestId } = await renderWithProviders(
      <ProfileScreen />,
    );

    // Wait for the sports catalog chip to load, then select Soccer + Advanced + Looking for players
    const soccerChip = await findByTestId("catalog-sport-2");
    await act(async () => fireEvent.press(soccerChip));
    await act(async () =>
      fireEvent.press(getByTestId("sport-skill-option-Advanced")),
    );
    await act(async () =>
      fireEvent.press(getByTestId("looking-for-players-toggle")),
    );
    await act(async () => fireEvent.press(getByTestId("save-sport-button")));

    // Confirm the API received lowercase "advanced" and the saved row appears in My Sports
    expect(sportsApi.saveMyProfileSportApi).toHaveBeenCalledWith({
      sportId: 2,
      skillLevel: "advanced",
      isLookingForPlayers: true,
    });
    // Verify the saved row renders the sport name, formatted skill level, and looking-for-players badge
    const savedRow = await findByTestId("user-sport-row-2");
    expect(savedRow).toHaveTextContent(/Soccer/);
    expect(savedRow).toHaveTextContent(/Advanced • Looking for players/);
  });

  // Verifies a signed-in student can remove a saved sport from their profile
  it("removes a saved sport from the student's profile", async () => {
    saveSession({
      userId: "11111111-1111-1111-1111-111111111111",
      accessToken: "token-abc",
    });
    (sportsApi.fetchMyProfileSportsApi as jest.Mock).mockResolvedValue([
      {
        sportId: 1,
        sportName: "Basketball",
        category: "Court",
        skillLevel: "intermediate",
        isLookingForPlayers: false,
      },
    ]);

    const { findByTestId, queryByTestId } = await renderWithProviders(
      <ProfileScreen />,
    );

    // Wait for Basketball to render, then press its Remove button
    const removeButton = await findByTestId("remove-sport-1");
    await act(async () => fireEvent.press(removeButton));

    expect(sportsApi.deleteMyProfileSportApi).toHaveBeenCalledWith(1);
    expect(queryByTestId("user-sport-row-1")).toBeNull();
  });
});
