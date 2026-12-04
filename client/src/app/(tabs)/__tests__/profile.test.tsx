import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { router } from "expo-router";
import * as eventApi from "../../../api/events";
import * as profileApi from "../../../api/profile";
import { clearSession, loadSession, saveSession } from "../../../api/session";
import * as sportsApi from "../../../api/sports";
import { EventProvider, useEvents } from "../../../context/EventContext";
import { ProfileProvider } from "../../../context/ProfileContext";
import { pickProfilePhoto } from "../../../utils/pickProfilePhoto";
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

// "Add photo" opens the phone's photo library, which tests don't have; each test decides what
// the student "chooses"
jest.mock("../../../utils/pickProfilePhoto", () => ({ pickProfilePhoto: jest.fn() }));

// expo-image draws with native code; a plain View that keeps every prop lets tests read the
// photo's address (same fake as components/__tests__/Avatar.test.tsx)
jest.mock("expo-image", () => {
  const ReactActual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return { Image: (props: object) => ReactActual.createElement(View, props) };
});

const mockedPickPhoto = jest.mocked(pickProfilePhoto);

function daysFromNow(days: number, hour: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

const mockServerEvents: eventApi.ServerEvent[] = [
  {
    id: "1",
    name: "John D.'s Basketball Game",
    sport: "Basketball",
    venue: "Spoelhof Fieldhouse",
    dateTime: daysFromNow(1, 19),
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
    dateTime: daysFromNow(2, 17),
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
    // Provide all 8 sports from the server catalog and empty user_sports rows
    (sportsApi.fetchSportsCatalogApi as jest.Mock).mockResolvedValue([
      { id: 1, name: "Basketball", category: "team", typical_team_size: 5 },
      { id: 9, name: "Football", category: "team", typical_team_size: 7 },
      { id: 10, name: "Frisbee", category: "team", typical_team_size: 7 },
      { id: 11, name: "Rock Climbing", category: "individual", typical_team_size: 1 },
      { id: 2, name: "Soccer", category: "team", typical_team_size: 11 },
      { id: 12, name: "Spikeball", category: "team", typical_team_size: 2 },
      { id: 3, name: "Tennis", category: "racquet", typical_team_size: 1 },
      { id: 4, name: "Volleyball", category: "team", typical_team_size: 6 },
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
    await act(async () => fireEvent.press(getByText("Save")));

    expect(await findByText("Jordan K.")).toBeTruthy();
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

  it("hides past games and cancelled games from My Games", async () => {
    (eventApi.fetchEvents as jest.Mock).mockResolvedValue([
      { ...mockServerEvents[0], roster: [...mockServerEvents[0].roster, "You"] },
      {
        ...mockServerEvents[1],
        id: "3",
        sport: "Tennis",
        venue: "Huizenga Tennis Courts",
        dateTime: daysFromNow(-1, 18),
        roster: ["Alex B.", "You"],
      },
      {
        ...mockServerEvents[1],
        id: "4",
        sport: "Volleyball",
        venue: "Van Noord Arena",
        status: "cancelled",
        roster: ["Alex B.", "You"],
      },
    ]);

    const { findByText, queryByText } = await renderWithProviders(<ProfileScreen />);

    expect(await findByText("📍 Spoelhof Fieldhouse")).toBeTruthy();
    expect(queryByText("📍 Huizenga Tennis Courts")).toBeNull();
    expect(queryByText("📍 Van Noord Arena")).toBeNull();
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
  // Verifies a signed-in student can open "+ Add Sport", open the sport dropdown, pick a sport and skill tier, and see it in My Sports
  it("adds a sport and skill level from the dropdown menu to the student's profile", async () => {
    saveSession({
      userId: "11111111-1111-1111-1111-111111111111",
      accessToken: "token-abc",
    });

    const { findByTestId, getByTestId, queryByTestId } = await renderWithProviders(
      <ProfileScreen />,
    );

    // Open "+ Add Sport": dropdown is collapsed by default instead of showing all sports at once
    const openAddButton = await findByTestId("open-add-sport-button");
    await act(async () => fireEvent.press(openAddButton));
    expect(queryByTestId("sport-dropdown-menu")).toBeNull();

    // Open the dropdown and verify all server sports are listed, then select Soccer
    await act(async () => fireEvent.press(getByTestId("sport-dropdown-trigger")));
    expect(getByTestId("sport-dropdown-menu")).toBeTruthy();
    expect(getByTestId("catalog-sport-9")).toHaveTextContent("Football");
    expect(getByTestId("catalog-sport-10")).toHaveTextContent("Frisbee");
    expect(getByTestId("catalog-sport-11")).toHaveTextContent("Rock Climbing");
    expect(getByTestId("catalog-sport-12")).toHaveTextContent("Spikeball");

    await act(async () => fireEvent.press(getByTestId("catalog-sport-2")));
    expect(queryByTestId("sport-dropdown-menu")).toBeNull();

    await act(async () =>
      fireEvent.press(getByTestId("sport-skill-option-Advanced")),
    );
    await act(async () => fireEvent.press(getByTestId("save-sport-button")));

    // Confirm the API received lowercase "advanced" and default isLookingForPlayers: false
    expect(sportsApi.saveMyProfileSportApi).toHaveBeenCalledWith({
      sportId: 2,
      skillLevel: "advanced",
      isLookingForPlayers: false,
    });
    // Verify the saved row renders the sport name and formatted skill level
    const savedRow = await findByTestId("user-sport-row-2");
    expect(savedRow).toHaveTextContent(/Soccer/);
    expect(savedRow).toHaveTextContent(/Advanced/);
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

  // A saved sport can have no skill level (null in the database). It must still show, without a
  // level, instead of crashing the whole app (found while preparing the usability test)
  it("shows a saved sport that has no skill level instead of crashing", async () => {
    saveSession({
      userId: "11111111-1111-1111-1111-111111111111",
      accessToken: "token-abc",
    });
    (sportsApi.fetchMyProfileSportsApi as jest.Mock).mockResolvedValue([
      {
        sportId: 1,
        sportName: "Basketball",
        category: "Court",
        skillLevel: null,
        isLookingForPlayers: false,
      },
    ]);

    const { findByTestId } = await renderWithProviders(<ProfileScreen />);

    // The row renders with the sport's name (and simply no level next to it)
    const row = await findByTestId("user-sport-row-1");
    expect(row).toHaveTextContent("Basketball", { exact: false });
  });

  // Verifies a signed-in student can edit an existing sport's skill level (e.g. Beginner -> Advanced)
  it("edits an existing sport's skill level on the student's profile", async () => {
    saveSession({
      userId: "11111111-1111-1111-1111-111111111111",
      accessToken: "token-abc",
    });
    (sportsApi.fetchMyProfileSportsApi as jest.Mock).mockResolvedValue([
      {
        sportId: 1,
        sportName: "Basketball",
        category: "Court",
        skillLevel: "beginner",
        isLookingForPlayers: false,
      },
    ]);

    const { findByTestId, getByTestId } = await renderWithProviders(
      <ProfileScreen />,
    );

    // Tap Edit on Basketball, switch skill level from Beginner to Advanced, and submit
    const editButton = await findByTestId("edit-sport-1");
    await act(async () => fireEvent.press(editButton));
    await act(async () =>
      fireEvent.press(getByTestId("sport-skill-option-Advanced")),
    );
    await act(async () => fireEvent.press(getByTestId("save-sport-button")));

    // Confirm PUT /api/profile/sports is called with "advanced" and the row updates
    expect(sportsApi.saveMyProfileSportApi).toHaveBeenCalledWith({
      sportId: 1,
      skillLevel: "advanced",
      isLookingForPlayers: false,
    });
    const updatedRow = await findByTestId("user-sport-row-1");
    expect(updatedRow).toHaveTextContent(/Basketball/);
    expect(updatedRow).toHaveTextContent(/Advanced/);
  });

  // ----- Profile photo (#104) -----

  // The test student, their photo's address before and after a change, and a "chosen" photo
  const STUDENT_ID = "11111111-1111-1111-1111-111111111111";
  const OLD_PHOTO_URL = "https://example.supabase.co/storage/v1/object/public/avatars/1111.jpg?v=1";
  const NEW_PHOTO_URL = "https://example.supabase.co/storage/v1/object/public/avatars/1111.jpg?v=2";
  const PICKED = { uri: "file:///cache/shrunk.jpg", base64: "/9j/shrunk" };

  // The test student's profile as the server returns it, with the given photo address
  const studentWithPhoto = (profilePhotoUrl: string | null) => ({
    id: STUDENT_ID,
    name: "You",
    schoolEmail: "student@calvin.edu",
    classYear: 2027,
    bio: null,
    profilePhotoUrl,
  });

  // Signs the test student in on this "device"; their saved profile has the given photo
  const signInWithPhoto = (profilePhotoUrl: string | null) => {
    (profileApi.fetchProfile as jest.Mock).mockResolvedValue(studentWithPhoto(profilePhotoUrl));
    saveSession({ userId: STUDENT_ID, accessToken: "token-abc" });
  };

  it("shows the first letter and an Add photo button for a student without a photo", async () => {
    signInWithPhoto(null);
    const { findByText, getByTestId, queryByTestId } = await renderWithProviders(<ProfileScreen />);

    expect(await findByText("Y")).toBeTruthy();
    expect(getByTestId("change-photo-button")).toHaveTextContent("Add photo");
    expect(queryByTestId("profile-avatar-photo")).toBeNull();
  });

  it("shows the saved photo instead of the letter, with a Change photo button", async () => {
    signInWithPhoto(OLD_PHOTO_URL);
    const { findByTestId, getByTestId, queryByText } = await renderWithProviders(<ProfileScreen />);

    expect((await findByTestId("profile-avatar-photo")).props.source).toEqual({ uri: OLD_PHOTO_URL });
    expect(getByTestId("change-photo-button")).toHaveTextContent("Change photo");
    expect(queryByText("Y")).toBeNull();
  });

  it("lets a student who joined before photos existed swap the letter for a photo", async () => {
    signInWithPhoto(null);
    mockedPickPhoto.mockResolvedValue(PICKED);
    (profileApi.uploadProfilePhotoApi as jest.Mock).mockResolvedValue(studentWithPhoto(NEW_PHOTO_URL));
    const { findByText, findByTestId, getByTestId } = await renderWithProviders(<ProfileScreen />);
    await findByText("student@calvin.edu"); // the profile has loaded

    await act(async () => fireEvent.press(getByTestId("change-photo-button")));

    // The shrunk photo is what gets sent
    expect(profileApi.uploadProfilePhotoApi).toHaveBeenCalledWith(PICKED.base64);
    expect((await findByTestId("profile-avatar-photo")).props.source).toEqual({ uri: NEW_PHOTO_URL });
    expect(getByTestId("change-photo-button")).toHaveTextContent("Change photo");
  });

  it("shows the new photo, not the old one, after changing it", async () => {
    signInWithPhoto(OLD_PHOTO_URL);
    mockedPickPhoto.mockResolvedValue(PICKED);
    (profileApi.uploadProfilePhotoApi as jest.Mock).mockResolvedValue(studentWithPhoto(NEW_PHOTO_URL));
    const { findByTestId, getByTestId } = await renderWithProviders(<ProfileScreen />);
    await findByTestId("profile-avatar-photo");

    await act(async () => fireEvent.press(getByTestId("change-photo-button")));

    await waitFor(() =>
      expect(getByTestId("profile-avatar-photo").props.source).toEqual({ uri: NEW_PHOTO_URL }),
    );
  });

  it("changes nothing when the student closes the photo library without choosing", async () => {
    signInWithPhoto(null);
    mockedPickPhoto.mockResolvedValue(null);
    const { findByText, getByTestId, queryByTestId } = await renderWithProviders(<ProfileScreen />);
    await findByText("student@calvin.edu");

    await act(async () => fireEvent.press(getByTestId("change-photo-button")));

    expect(profileApi.uploadProfilePhotoApi).not.toHaveBeenCalled();
    expect(queryByTestId("profile-photo-error")).toBeNull();
    expect(getByTestId("change-photo-button")).toHaveTextContent("Add photo");
  });

  it("shows the server's message and keeps the old photo when saving fails", async () => {
    signInWithPhoto(OLD_PHOTO_URL);
    mockedPickPhoto.mockResolvedValue(PICKED);
    (profileApi.uploadProfilePhotoApi as jest.Mock).mockRejectedValue(
      new Error("That photo is too large. Please choose another one"),
    );
    const { findByTestId, getByTestId } = await renderWithProviders(<ProfileScreen />);
    await findByTestId("profile-avatar-photo");

    await act(async () => fireEvent.press(getByTestId("change-photo-button")));

    expect(await findByTestId("profile-photo-error")).toHaveTextContent(
      "That photo is too large. Please choose another one",
    );
    expect(getByTestId("profile-avatar-photo").props.source).toEqual({ uri: OLD_PHOTO_URL });
  });

  it("says Saving photo... and can't be pressed again while the photo uploads", async () => {
    signInWithPhoto(null);
    mockedPickPhoto.mockResolvedValue(PICKED);
    // An upload the test finishes by hand, so it can look at the screen mid-upload
    let finishUpload!: (profile: profileApi.ServerProfile) => void;
    (profileApi.uploadProfilePhotoApi as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishUpload = resolve;
        }),
    );
    const { findByText, getByTestId } = await renderWithProviders(<ProfileScreen />);
    await findByText("student@calvin.edu");

    // Pressed WITHOUT await: the press only finishes once the upload does
    fireEvent.press(getByTestId("change-photo-button"));

    await waitFor(() =>
      expect(getByTestId("change-photo-button")).toHaveTextContent("Saving photo..."),
    );
    expect(getByTestId("change-photo-button")).toBeDisabled();

    await act(async () => finishUpload(studentWithPhoto(NEW_PHOTO_URL)));
    expect(getByTestId("change-photo-button")).toHaveTextContent("Change photo");
  });
});
