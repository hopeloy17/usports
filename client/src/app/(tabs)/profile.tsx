import { Link, router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useEvents } from "../../context/EventContext";
import {
  SKILL_LEVELS,
  SkillLevel,
  useProfile,
} from "../../context/ProfileContext";
import GameCard from "../../components/GameCard";
import { colors, commonStyles } from "../../styles/common";

// Capitalizes a database lowercase skill tier ("intermediate") for display ("Intermediate")
function formatSkillLabel(skillLevel: string): string {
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
  const [selectedSportId, setSelectedSportId] = useState<number | null>(null);
  const [selectedSportSkill, setSelectedSportSkill] = useState<SkillLevel>("Intermediate");
  const [lookingForPlayers, setLookingForPlayers] = useState(false);
  const [sportError, setSportError] = useState<string | null>(null);
  const [isSavingSport, setIsSavingSport] = useState(false);

  // Filter campus events down to games this student has joined, and derive their avatar initial
  const myGames = events.filter((e) => e.isJoinedByMe);
  const initials = profile.displayName.trim().charAt(0).toUpperCase() || "?";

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
    } catch (err) {
      setSportError(
        err instanceof Error ? err.message : "Failed to save sport",
      );
    } finally {
      setIsSavingSport(false);
    }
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

  // Forgets this student on this device, then goes to the sign-in screen
  // (replace, not push, so the back button can't return to the signed-out profile)
  const handleSignOut = () => {
    signOut();
    router.replace("/sign-in");
  };

  // Default to the first sport in the catalog if the user hasn't tapped a chip yet
  const activeSportId = selectedSportId ?? availableSports[0]?.id ?? null;

  return (
    <ScrollView style={commonStyles.container} contentContainerStyle={styles.content}>
      <Text style={commonStyles.header}>Profile</Text>

      { /* Identity card: avatar, name, email, skill tier */ }
      <View style={[commonStyles.card, styles.card]}>
        <View style={styles.identityRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.identityText}>
            <Text testID="profile-name" style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.email}>{profile.email}</Text>
          </View>
        </View>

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

            <Text style={styles.label}>Skill Level</Text>
            <View style={styles.skillRow}>
              {SKILL_LEVELS.map((level) => (
                <Pressable
                  key={level}
                  testID={`skill-option-${level}`}
                  style={[
                    styles.skillOption,
                    draftSkill === level && styles.skillOptionSelected,
                  ]}
                  onPress={() => setDraftSkill(level)}
                >
                  <Text
                    style={[
                      styles.skillOptionText,
                      draftSkill === level && styles.skillOptionTextSelected,
                    ]}
                  >
                    {level}
                  </Text>
                </Pressable>
              ))}
            </View>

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
            <View style={styles.skillInfoRow}>
              <Text style={styles.label}>Skill Level</Text>
              <Text style={commonStyles.skillBadge}>{profile.skillLevel}</Text>
            </View>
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
        <Text style={styles.cardHeading}>My Sports & Skill Levels</Text>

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
                    {item.isLookingForPlayers ? " • Looking for players" : ""}
                  </Text>
                </View>
                <Pressable
                  testID={`remove-sport-${item.sportId}`}
                  onPress={() => handleRemoveSport(item.sportId)}
                  style={styles.removeSportButton}
                >
                  <Text style={styles.removeSportText}>Remove</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        {/* Controls to add a new sport or update an existing sport's skill tier */}
        {availableSports.length > 0 && (
          <View style={styles.sportPickerForm}>
            {/* Selectable chips for every sport in the database catalog */}
            <Text style={styles.label}>Select Sport</Text>
            <View style={styles.sportChipsWrap}>
              {availableSports.map((sport) => (
                <Pressable
                  key={sport.id}
                  testID={`catalog-sport-${sport.id}`}
                  style={[
                    styles.sportChip,
                    activeSportId === sport.id && styles.sportChipSelected,
                  ]}
                  onPress={() => setSelectedSportId(sport.id)}
                >
                  <Text
                    style={[
                      styles.sportChipText,
                      activeSportId === sport.id && styles.sportChipTextSelected,
                    ]}
                  >
                    {sport.name}
                  </Text>
                </Pressable>
              ))}
            </View>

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

            {/* Toggle for whether the student is actively looking for pickup teammates */}
            <Pressable
              testID="looking-for-players-toggle"
              style={styles.lookingToggleRow}
              onPress={() => setLookingForPlayers((prev) => !prev)}
            >
              <Text style={styles.label}>
                {lookingForPlayers ? "☑ Looking for players" : "☐ Looking for players"}
              </Text>
            </Pressable>

            <Pressable
              testID="save-sport-button"
              style={[
                commonStyles.button,
                styles.secondaryButton,
                isSavingSport && styles.disabled,
              ]}
              onPress={handleSaveSport}
              disabled={isSavingSport}
            >
              <Text style={styles.secondaryButtonText}>
                {isSavingSport ? "Saving Sport..." : "Save Sport"}
              </Text>
            </Pressable>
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
  // Heading style for cards with internal titles (such as My Sports & Skill Levels)
  cardHeading: { fontSize: 17, fontWeight: "700", color: colors.textPrimary }, 
  identityRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "white", fontSize: 28, fontWeight: "bold" },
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
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputBorder,
  },
  savedSportInfo: { flex: 1 },
  savedSportName: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  savedSportMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  removeSportButton: { paddingVertical: 4, paddingHorizontal: 8 },
  removeSportText: { fontSize: 13, fontWeight: "600", color: colors.errorText },
  // Interactive sport chips and toggles for adding or updating a profile sport
  sportPickerForm: { gap: 8, marginTop: 4 },
  sportChipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 4 },
  sportChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.inputBorder,
  },
  sportChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  sportChipText: { fontSize: 13, color: colors.textSecondary },
  sportChipTextSelected: { color: "white", fontWeight: "600" },
  lookingToggleRow: { paddingVertical: 4 },
  buttonRow: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  secondaryButtonText: { color: colors.primary, fontSize: 16, fontWeight: "bold" },
  disabled: { opacity: 0.5 },
  errorContainer: {
    padding: 10,
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
    borderWidth: 1,
    borderRadius: 8,
    marginBottom: 8,
  },
  errorText: {
    color: "#B91C1C",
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
