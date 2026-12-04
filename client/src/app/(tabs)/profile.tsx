import { Link, router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useEvents } from "../../context/EventContext";
import {
  SKILL_LEVELS,
  SkillLevel,
  useProfile,
} from "../../context/ProfileContext";
import GameCard from "../../components/GameCard";
import Avatar from "../../components/Avatar";
import { colors, commonStyles } from "../../styles/common";
import { isUpcomingActiveEvent } from "../../utils/filterEvents";
import { pickProfilePhoto } from "../../utils/pickProfilePhoto";

// Capitalizes a database lowercase skill tier ("intermediate") for display ("Intermediate")
// A saved sport can have no level (null in the database): show nothing rather than crash
function formatSkillLabel(skillLevel: string | null | undefined): string {
  if (!skillLevel) return "";
  return skillLevel.charAt(0).toUpperCase() + skillLevel.slice(1);
}

// Main profile tab: displays student identity, saved sports & skill levels, joined games, and sign-out
export default function ProfileScreen() {
  const {
    profile,
    availableSports,
    userSports,
    updateProfile,
    saveUserSport,
    removeUserSport,
    changeProfilePhoto,
    error: profileError,
    signOut,
  } = useProfile();
  const { events } = useEvents();

  // Local form state for editing the student's display name and overall skill tier
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.displayName);
  const [draftSkill, setDraftSkill] = useState<SkillLevel>(profile.skillLevel);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // State for adding or updating a sport in the "My Sports" card
  // Controls whether the "+ Add Sport" / "Edit" sport form and its dropdown menu are expanded
  const [isSportPickerOpen, setIsSportPickerOpen] = useState(false);
  const [isSportDropdownOpen, setIsSportDropdownOpen] = useState(false);
  const [selectedSportId, setSelectedSportId] = useState<number | null>(null);
  const [selectedSportSkill, setSelectedSportSkill] = useState<SkillLevel>("Intermediate");
  const [lookingForPlayers, setLookingForPlayers] = useState(false);
  const [sportError, setSportError] = useState<string | null>(null);
  const [isSavingSport, setIsSavingSport] = useState(false);

  // State for the "Add photo" / "Change photo" button under the avatar
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);

  // Filter campus events down to upcoming, non-cancelled games this student has joined
  // (the avatar's letter now comes from the Avatar component)
  const myGames = events.filter((e) => e.isJoinedByMe && isUpcomingActiveEvent(e));

  // Opens the inline identity editor populated with the student's current name and skill tier
  const startEditing = () => {
    setDraftName(profile.displayName);
    setDraftSkill(profile.skillLevel);
    setErrorMessage(null);
    setIsEditing(true);
  };

  // Saves the updated profile information
  const saveProfile = async () => {
    const name = draftName.trim();
    if (!name) {
      setErrorMessage("Display name cannot be blank");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      await updateProfile({ displayName: name, skillLevel: draftSkill });
      setIsEditing(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to update profile";
      setErrorMessage(message);
    } finally {
      setIsSaving(false);
    }
  };

  // Saves the selected sport and skill tier to user_sports via the profile context
  const handleSaveSport = async () => {
    const targetSportId = selectedSportId ?? availableSports[0]?.id;
    if (!targetSportId) {
      setSportError("Select a sport first");
      return;
    }

    setIsSavingSport(true);
    setSportError(null);
    try {
      await saveUserSport(targetSportId, selectedSportSkill, lookingForPlayers);
      setIsSportPickerOpen(false);
    } catch (err) {
      setSportError(
        err instanceof Error ? err.message : "Failed to save sport",
      );
    } finally {
      setIsSavingSport(false);
    }
  };

  // Opens the sport picker defaulted to the first sport not yet saved on the profile
  const handleOpenAddSport = () => {
    const firstUnsaved = availableSports.find(
      (sport) => !userSports.some((saved) => saved.sportId === sport.id),
    );
    setSportError(null);
    setSelectedSportId(firstUnsaved?.id ?? availableSports[0]?.id ?? null);
    setSelectedSportSkill("Intermediate");
    setLookingForPlayers(false);
    setIsSportDropdownOpen(false);
    setIsSportPickerOpen(true);
  };

  // Closes the sport picker
  const handleCloseSportPicker = () => {
    setIsSportDropdownOpen(false);
    setIsSportPickerOpen(false);
    setSportError(null);
  };

  // Populates the sport editor below with an already-saved sport so the student can update its skill tier
  const handleSelectSavedSportForEdit = (item: {
    sportId: number;
    skillLevel: string | null;
    isLookingForPlayers: boolean;
  }) => {
    setSportError(null);
    setSelectedSportId(item.sportId);
    // A sport saved without a level starts the picker at Beginner, so the student can choose one
    setSelectedSportSkill(
      item.skillLevel ? (formatSkillLabel(item.skillLevel) as SkillLevel) : "Beginner",
    );
    setLookingForPlayers(item.isLookingForPlayers);
    setIsSportDropdownOpen(false);
    setIsSportPickerOpen(true);
  };

  // Removes a saved sport from the student's profile
  const handleRemoveSport = async (sportId: number) => {
    setSportError(null);
    try {
      await removeUserSport(sportId);
    } catch (err) {
      setSportError(
        err instanceof Error ? err.message : "Failed to remove sport",
      );
    }
  };

  // "Add photo" / "Change photo": the student picks a photo (shrunk by pickProfilePhoto), then
  // it's saved to their profile. Closing the library without choosing changes nothing
  const handleChangePhoto = async () => {
    setPhotoError(null);
    try {
      const photo = await pickProfilePhoto();
      if (!photo) return; // `finally` still runs
      setIsSavingPhoto(true);
      await changeProfilePhoto(photo.base64);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Couldn't save your photo. Please try again.");
    } finally {
      setIsSavingPhoto(false);
    }
  };

  // Forgets this student on this device, then goes to the sign-in screen
  // (replace, not push, so the back button can't return to the signed-out profile)
  const handleSignOut = () => {
    signOut();
    router.replace("/sign-in");
  };

  // Default to the first sport in the catalog if the user hasn't picked one yet
  const activeSportId = selectedSportId ?? availableSports[0]?.id ?? null;
  const activeSport = availableSports.find((sport) => sport.id === activeSportId) ?? availableSports[0];

  return (
    <ScrollView style={commonStyles.container} contentContainerStyle={styles.content}>
      <StatusBar style="light" />
      <Text style={commonStyles.header}>Profile</Text>

      { /* Identity card: avatar, name, email, skill tier */ }
      <View style={[commonStyles.card, styles.card]}>
        <View style={styles.identityRow}>
          {/* Photo (or first letter), with the button to add or change it underneath */}
          <View style={styles.avatarColumn}>
            <Avatar testID="profile-avatar" name={profile.displayName} photoUrl={profile.photoUrl} />
            <Pressable
              testID="change-photo-button"
              accessibilityRole="button"
              style={styles.photoButton}
              // Small text, so stretch the tap area to about 44 points
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={handleChangePhoto}
              disabled={isSavingPhoto}
            >
              <Text style={[styles.photoButtonText, isSavingPhoto && styles.disabled]}>
                {isSavingPhoto ? "Saving photo..." : profile.photoUrl ? "Change photo" : "Add photo"}
              </Text>
            </Pressable>
          </View>
          <View style={styles.identityText}>
            <Text testID="profile-name" style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.email}>{profile.email}</Text>
          </View>
        </View>

        {/* Why the photo wasn't saved (the server's message, or a network problem) */}
        {photoError && (
          <View style={styles.errorContainer}>
            <Text testID="profile-photo-error" accessibilityRole="alert" style={styles.errorText}>
              {photoError}
            </Text>
          </View>
        )}

        {profileError && !isEditing && (
          <View style={styles.errorContainer}>
            <Text testID="profile-load-error" style={styles.errorText}>
              {profileError}
            </Text>
          </View>
        )}

        {isEditing ? (
          <View style={styles.form}>
            {errorMessage && (
              <View style={styles.errorContainer}>
                <Text testID="profile-error-message" style={styles.errorText}>
                  {errorMessage}
                </Text>
              </View>
            )}

            <Text style={styles.label}>Display Name</Text>
            <TextInput
              testID="display-name-input"
              style={styles.input}
              value={draftName}
              onChangeText={setDraftName}
              placeholder="Your name"
              autoCapitalize="words"
            />

            <View style={styles.buttonRow}>
              <Pressable
                style={[commonStyles.button, styles.button, styles.secondaryButton]}
                onPress={() => {
                  setErrorMessage(null);
                  setIsEditing(false);
                }}
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="save-profile-button"
                style={[
                  commonStyles.button,
                  styles.button,
                  (!draftName.trim() || isSaving) && styles.disabled,
                ]}
                onPress={saveProfile}
                disabled={!draftName.trim() || isSaving}
              >
                <Text style={commonStyles.buttonText}>
                  {isSaving ? "Saving..." : "Save"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <Pressable
              testID="edit-profile-button"
              style={[commonStyles.button, styles.button, styles.secondaryButton]}
              onPress={startEditing}
            >
              <Text style={styles.secondaryButtonText}>Edit Profile</Text>
            </Pressable>
          </>
        )}
      </View>
      
      {/* My Sports card: displays persisted user_sports rows and lets the student add or update one */}
      <View style={[commonStyles.card, styles.card]}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.cardHeading}>My Sports</Text>
          {availableSports.length > 0 && !isSportPickerOpen && (
            <Pressable
              testID="open-add-sport-button"
              style={styles.addSportTrigger}
              onPress={handleOpenAddSport}
            >
              <Text style={styles.addSportTriggerText}>+ Add Sport</Text>
            </Pressable>
          )}
        </View>

        {sportError && (
          <View style={styles.errorContainer}>
            <Text testID="profile-sport-error" style={styles.errorText}>
              {sportError}
            </Text>
          </View>
        )}

        {/* List of sports currently saved on the student's profile */}
        {userSports.length === 0 ? (
          <Text style={styles.emptyText}>
            {"No sports added yet. Pick a sport below to set your skill level."}
          </Text>
        ) : (
          <View style={styles.savedSportsList}>
            {userSports.map((item) => (
              <View
                key={item.sportId}
                testID={`user-sport-row-${item.sportId}`}
                style={styles.savedSportRow}
              >
                <View style={styles.savedSportInfo}>
                  <Text style={styles.savedSportName}>{item.sportName}</Text>
                  <Text style={styles.savedSportMeta}>
                    {formatSkillLabel(item.skillLevel)}
                    {/* TODO: Re-enable/delete once the team decides if is_looking_for_players triggers game notifications */}
                    {/* {item.isLookingForPlayers ? " • Open to play" : ""} */}
                  </Text>
                </View>

                {/* Action buttons to edit the saved sport's skill level or remove it */}
                <View style={styles.savedSportActions}>
                  <Pressable
                    testID={`edit-sport-${item.sportId}`}
                    onPress={() => handleSelectSavedSportForEdit(item)}
                    style={styles.editSportButton}
                  >
                    <Text style={styles.editSportText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    testID={`remove-sport-${item.sportId}`}
                    onPress={() => handleRemoveSport(item.sportId)}
                    style={styles.removeSportButton}
                  >
                    <Text style={styles.removeSportText}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Collapsible picker to add a new sport or update an existing sport's skill tier */}
        {isSportPickerOpen && availableSports.length > 0 && (
          <View style={styles.sportPickerForm}>
            {/* Dropdown menu listing every sport in the database catalog */}
            <Text style={styles.label}>Select Sport</Text>
            <Pressable
              testID="sport-dropdown-trigger"
              accessibilityRole="button"
              accessibilityLabel="Select sport"
              accessibilityState={{ expanded: isSportDropdownOpen }}
              style={[
                styles.dropdownTrigger,
                isSportDropdownOpen && styles.dropdownTriggerOpen,
              ]}
              onPress={() => setIsSportDropdownOpen((open) => !open)}
            >
              <Text style={styles.dropdownTriggerText}>
                {activeSport?.name ?? "Choose a sport"}
              </Text>
              <Text style={styles.dropdownChevron}>
                {isSportDropdownOpen ? "▴" : "▾"}
              </Text>
            </Pressable>

            {isSportDropdownOpen && (
              <ScrollView
                testID="sport-dropdown-menu"
                style={styles.dropdownMenu}
                nestedScrollEnabled
              >
                {availableSports.map((sport, index) => {
                  const isSelected = activeSportId === sport.id;
                  return (
                    <Pressable
                      key={sport.id}
                      testID={`catalog-sport-${sport.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      style={[
                        styles.dropdownOption,
                        index > 0 && styles.dropdownOptionBorder,
                        isSelected && styles.dropdownOptionSelected,
                      ]}
                      onPress={() => {
                        setSelectedSportId(sport.id);
                        setIsSportDropdownOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.dropdownOptionText,
                          isSelected && styles.dropdownOptionTextSelected,
                        ]}
                      >
                        {sport.name}
                      </Text>
                      {isSelected && <Text style={styles.dropdownCheck}>✓</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {/* Skill tier selector for the chosen sport (Beginner / Intermediate / Advanced) */}
            <Text style={styles.label}>Skill Level for Sport</Text>
            <View style={styles.skillRow}>
              {SKILL_LEVELS.map((level) => (
                <Pressable
                  key={level}
                  testID={`sport-skill-option-${level}`}
                  style={[
                    styles.skillOption,
                    selectedSportSkill === level && styles.skillOptionSelected,
                  ]}
                  onPress={() => setSelectedSportSkill(level)}
                >
                  <Text
                    style={[
                      styles.skillOptionText,
                      selectedSportSkill === level && styles.skillOptionTextSelected,
                    ]}
                  >
                    {level}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* TODO: Re-enable/delete once the team decides if is_looking_for_players triggers game notifications
            <Pressable
              testID="looking-for-players-toggle"
              style={styles.lookingToggleRow}
              onPress={() => setLookingForPlayers((prev) => !prev)}
            >
              <Text style={styles.label}>
                {lookingForPlayers ? "☑ Looking for players" : "☐ Looking for players"}
              </Text>
            </Pressable>
            */}

            {/* Cancel and Save/Update buttons for the sport picker */}
            <View style={styles.buttonRow}>
              <Pressable
                testID="cancel-sport-button"
                style={[commonStyles.button, styles.button, styles.secondaryButton]}
                onPress={handleCloseSportPicker}
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="save-sport-button"
                style={[
                  commonStyles.button,
                  styles.button,
                  isSavingSport && styles.disabled,
                ]}
                onPress={handleSaveSport}
                disabled={isSavingSport}
              >
                <Text style={commonStyles.buttonText}>
                  {isSavingSport
                    ? "Saving..."
                    : userSports.some((s) => s.sportId === activeSportId)
                      ? "Update Sport"
                      : "Save Sport"}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      { /* Games the current user has joined */ }
      <View>
        <Text style={[commonStyles.sectionTitle, styles.sectionTitle]}>My Games</Text>
        {myGames.length === 0 ? (
          <View style={[commonStyles.card, styles.card]}>
            {/* Written as a string so the apostrophe doesn't need escaping in JSX */}
            <Text style={styles.emptyText}>
              {"You haven't joined any games yet."}
            </Text>
            <Link href="/(tabs)" asChild>
              <Pressable>
                <Text style={styles.linkText}>Find a game →</Text>
              </Pressable>
            </Link>
          </View>
        ) : (
          <View style={styles.gameList}>
            {myGames.map((game) => (
              <GameCard key={game.id} game={game} />
            ))}
          </View>
        )}
      </View>

      { /* Sign out: last on the page, so it's never pressed by accident on the way to something else */ }
      <Pressable
        testID="sign-out-button"
        accessibilityRole="button"
        style={[commonStyles.button, styles.signOutButton]}
        onPress={handleSignOut}
      >
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 40, gap: 16 },
  card: { marginHorizontal: 16, gap: 12 },
  // Header row aligning "My Sports & Skill Levels" with the "+ Add Sport" button
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // Heading style for cards with internal titles (such as My Sports & Skill Levels)
  cardHeading: { fontSize: 17, fontWeight: "700", color: colors.textPrimary }, 
  addSportTrigger: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  addSportTriggerText: { color: "white", fontSize: 13, fontWeight: "700" },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  // The avatar with its "Add photo" / "Change photo" button centered underneath
  avatarColumn: { alignItems: "center", gap: 4 },
  photoButton: { paddingVertical: 4 },
  photoButtonText: { fontSize: 13, fontWeight: "600", color: colors.primary },
  identityText: { flex: 1 },
  name: { fontSize: 20, fontWeight: "bold", color: colors.textPrimary },
  email: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  skillInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },
  form: { gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  skillRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  skillOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    alignItems: "center",
  },
  skillOptionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  skillOptionText: { fontSize: 13, color: colors.textSecondary },
  skillOptionTextSelected: { color: "white", fontWeight: "600" },
  // Rows displaying each sport already persisted in user_sports
  savedSportsList: { gap: 8 },
  savedSportRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  savedSportInfo: { flex: 1 },
  savedSportName: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  savedSportMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  // Horizontal container for Edit and Remove actions on a saved sport row
  savedSportActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  editSportButton: { paddingVertical: 4, paddingHorizontal: 8 },
  editSportText: { fontSize: 13, fontWeight: "600", color: colors.primary },
  removeSportButton: { paddingVertical: 4, paddingHorizontal: 8 },
  removeSportText: { fontSize: 13, fontWeight: "600", color: colors.errorText },
  // Interactive sport dropdown and toggles for adding or updating a profile sport
  sportPickerForm: { gap: 8, marginTop: 4 },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.surface,
    marginBottom: 4,
  },
  dropdownTriggerOpen: {
    borderColor: colors.primary,
  },
  dropdownTriggerText: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  dropdownChevron: { fontSize: 14, fontWeight: "700", color: colors.primary },
  dropdownMenu: {
    maxHeight: 220,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.surface,
    marginBottom: 4,
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  dropdownOptionBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dropdownOptionSelected: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  dropdownOptionText: { fontSize: 14, color: colors.textSecondary },
  dropdownOptionTextSelected: { color: colors.primary, fontWeight: "700" },
  dropdownCheck: { fontSize: 14, fontWeight: "700", color: colors.primary },
  lookingToggleRow: { paddingVertical: 4 },
  buttonRow: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  secondaryButtonText: { color: colors.primary, fontSize: 16, fontWeight: "bold" },
  disabled: { opacity: 0.5 },
  errorContainer: {
    padding: 10,
    backgroundColor: colors.errorBackground,
    borderColor: colors.errorBorder,
    borderWidth: 1,
    borderRadius: 8,
    marginBottom: 8,
  },
  errorText: {
    color: colors.errorText,
    fontSize: 13,
    fontWeight: "600",
  },
  sectionTitle: { marginHorizontal: 16 },
  gameList: { paddingHorizontal: 16, gap: 12 },
  emptyText: { fontSize: 14, color: colors.textMuted },
  linkText: { fontSize: 14, fontWeight: "600", color: colors.primary },
  // Outlined like "Edit Profile", with dark red text (about 6.5:1 on white): clearly a
  // "leave" action without looking like a dangerous one (signing out loses nothing)
  signOutButton: {
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
  },
  signOutText: { color: colors.errorText, fontSize: 16, fontWeight: "bold" },
});
