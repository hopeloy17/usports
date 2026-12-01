import { Picker } from "@react-native-picker/picker";
import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Calendar } from "react-native-calendars";
import { Stack, router } from "expo-router";
import { useEvents } from "../context/EventContext";
import {
  SKILL_LEVELS,
  SkillLevel,
  useProfile,
} from "../context/ProfileContext";
import { colors, commonStyles } from "../styles/common";

// Selectable options for the form's dropdowns and buttons
const SPORTS = [
  "Basketball",
  "Soccer",
  "Volleyball",
  "Tennis",
  "Football",
  "Frisbee",
  "Rock Climbing",
  "Spikeball"
];

export const CALVIN_VENUES = [
  "Spoelhof Fieldhouse",
  "Van Noord Arena",
  "Gainey Athletic Complex",
  "Hoogenboom Health & Rec Center",
  "Zuidema Soccer Stadium",
  "Huizenga Tennis Courts",
  "Venema Aquatic Center",
  "Strikwerda Climbing Wall",
  "Custom location",
];

export const VENUES = CALVIN_VENUES;

// Hours 1-12, quarter-hour slots, and player counts 2-30
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = ["00", "15", "30", "45"];
const MERIDIEMS = ["AM", "PM"];
const PLAYER_COUNTS = Array.from({ length: 29 }, (_, i) => i + 2);

// Local calendar date as YYYY-MM-DD. Not toISOString(), which shifts to UTC
// and can land on the wrong day.
const toDateString = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// 12-hour clock to 24-hour. Midnight and noon are the awkward cases: 12 AM is
// hour 0, while 12 PM stays 12.
const to24Hour = (hour: number, meridiem: string) => {
  if (meridiem === "AM") return hour === 12 ? 0 : hour;
  return hour === 12 ? 12 : hour + 12;
};

export default function CreateScreen() {
  // createEvent adds the game; profile supplies the host, so it's never typed in
  const { createEvent } = useEvents();
  const { profile } = useProfile();

  // Gets todays date
  const today = toDateString(new Date());

  // One piece of state per field
  const [sport, setSport] = useState(SPORTS[0]);
  const [venue, setVenue] = useState(CALVIN_VENUES[0]);
  const [customVenue, setCustomVenue] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(today);
  const [hour, setHour] = useState(7);
  const [minute, setMinute] = useState(MINUTES[0]);
  const [meridiem, setMeridiem] = useState("PM");
  const [minPlayers, setMinPlayers] = useState(10);
  const [maxPlayers, setMaxPlayers] = useState<number | undefined>(undefined);
  const [skillLevel, setSkillLevel] = useState<SkillLevel>("Intermediate");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Combine the separate date and time selections into the single ISO string
  const handleSubmit = async () => {
    setErrorMessage(null);

    const finalVenue =
      venue === "Custom location"
        ? customVenue.trim()
        : venue;

    if (venue === "Custom location" && !finalVenue) {
      setErrorMessage("Please specify a custom location");
      return;
    }

    const finalMinPlayers = Number(minPlayers);
    if (!finalMinPlayers || finalMinPlayers < 2) {
      setErrorMessage("Minimum players must be at least 2");
      return;
    }

    const finalMaxPlayers = maxPlayers ? Number(maxPlayers) : undefined;
    if (finalMaxPlayers !== undefined && finalMinPlayers > finalMaxPlayers) {
      setErrorMessage("Minimum players cannot be greater than maximum players");
      return;
    }

    const todayStr = toDateString(new Date());
    if (date < todayStr) {
      setErrorMessage("Event date cannot be in the past");
      return;
    }

    const [year, month, day] = date.split("-").map(Number);
    const dateTime = new Date(
      year,
      month - 1,
      day,
      to24Hour(hour, meridiem),
      Number(minute),
      0,
      0,
    );

    if (Number.isNaN(dateTime.getTime())) {
      setErrorMessage("Invalid date or time");
      return;
    }

    const finalDateTime = dateTime.toISOString();
    const finalHost = profile?.displayName?.trim() || "You";

    setIsSubmitting(true);
    try {
      await createEvent({
        sport,
        venue: finalVenue,
        description: description.trim(),
        dateTime: finalDateTime,
        minPlayers: finalMinPlayers,
        maxPlayers: finalMaxPlayers,
        skillLevel,
        host: finalHost,
      });

      // Close the popup and take the user to the homepage feed
      router.replace("/(tabs)");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create event";
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={[commonStyles.container, { paddingTop: 16 }]}
      contentContainerStyle={styles.content}
      // Let taps reach buttons while the keyboard is open
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: "Host a Game",
          headerLeft: () => (
            <Pressable
              onPress={() => router.replace("/(tabs)")}
              style={styles.headerBackButton}
              accessibilityLabel="Back to Home"
            >
              <Text style={styles.headerBackText}>‹ Home</Text>
            </Pressable>
          ),
        }}
      />

      {/* Sport as a grid of toggle buttons, venue as a dropdown, and description as a plain old textbox */}
      <View style={[commonStyles.card, styles.card]}>
        <Text style={styles.label}>Sport</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.buttonContainer}
        >
          {SPORTS.map((option) => (
            <Pressable
              key={option}
              testID={`sport-option-${option}`}
              onPress={() => setSport(option)}
              style={[
                styles.Button,
                option === sport && styles.ButtonSelected,
              ]}
            >
              <Text
                style={[
                  styles.ButtonText,
                  option === sport && styles.ButtonTextSelected,
                ]}
              >
                {option}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.label}>Venue</Text>
        <View style={styles.dropdownWrapper}>
          <Picker
            testID="venue-picker"
            selectedValue={venue}
            onValueChange={(val) => setVenue(val)}
            itemStyle={styles.dropdownPickerItem}
          >
            {CALVIN_VENUES.map((option) => (
              <Picker.Item key={option} label={option} value={option} />
            ))}
          </Picker>
        </View>

        {venue === "Custom location" && (
          <View style={styles.customLocationContainer}>
            <Text style={styles.customLocationPrompt}>Specify Custom Location</Text>
            <View style={styles.textInputWrapper}>
              <TextInput
                testID="custom-venue-input"
                style={styles.textInput}
                value={customVenue}
                onChangeText={setCustomVenue}
                placeholder="Enter custom location name..."
                placeholderTextColor={colors.textMuted}
                autoFocus
              />
            </View>
          </View>
        )}

        {/* Input a description of the event */}
        <Text style={styles.label}>Description</Text>
        <View style={styles.textInputWrapper}>
          <TextInput
            multiline
            maxLength={500}
            style={[styles.textInput, { textAlignVertical: "top", height: 100 }]}
            value={description}
            onChangeText={setDescription}
            placeholder="Add details about the game (e.g. gear to bring, skill expectations)..."
            placeholderTextColor={colors.textMuted}
          />
        </View>
      </View>

      {/* When the game happens: calendar for the day, three pickers for the time */}
      <View style={[commonStyles.card, styles.card]}>
        <Text style={styles.label}>Date</Text>
        {/* minDate blocks scheduling games in the past */}
        <Calendar
          testID="event-calendar"
          minDate={today}
          onDayPress={(day: { dateString: string }) => setDate(day.dateString)}
          markedDates={{
            [date]: { selected: true, selectedColor: colors.primary },
          }}
          theme={{
            todayTextColor: colors.primary,
            selectedDayBackgroundColor: colors.primary,
            selectedDayTextColor: "white",
            arrowColor: colors.primary,
            textDayFontWeight: "500",
            textMonthFontWeight: "700",
            monthTextColor: colors.textPrimary,
          }}
        />

        <Text style={styles.label}>Time</Text>
        <View style={styles.timeRow}>
          <View style={[styles.wheelPickerWrapper, styles.timePicker]}>
            <Picker selectedValue={hour} onValueChange={setHour} itemStyle={styles.wheelPicker}>
              {HOURS.map((option) => (
                <Picker.Item
                  key={option}
                  label={String(option)}
                  value={option}
                />
              ))}
            </Picker>
          </View>
          <View style={[styles.wheelPickerWrapper, styles.timePicker]}>
            <Picker selectedValue={minute} onValueChange={setMinute} itemStyle={styles.wheelPicker}>
              {MINUTES.map((option) => (
                <Picker.Item key={option} label={option} value={option} />
              ))}
            </Picker>
          </View>
          <View style={[styles.wheelPickerWrapper, styles.timePicker]}>
            <Picker selectedValue={meridiem} onValueChange={setMeridiem} itemStyle={styles.wheelPicker}>
              {MERIDIEMS.map((option) => (
                <Picker.Item key={option} label={option} value={option} />
              ))}
            </Picker>
          </View>
        </View>
      </View>

      {/* Headcount threshold and the skill tier the game is aimed at */}
      <View style={[commonStyles.card, styles.card]}>
        <Text style={styles.label}>Minimum Players</Text>
        <View style={styles.textInputWrapper}>
          <TextInput keyboardType="number-pad"
            testID="min-players-input"
            value={minPlayers.toString()}
            style={styles.textInput}
            onChangeText={(text) => setMinPlayers(+text.replace(/[^0-9]/g, ''))}
          />
        </View>

        <Text style={styles.label}>Maximum Players</Text>
        <View style={styles.textInputWrapper}>
          <TextInput keyboardType="number-pad"
            testID="max-players-input"
            value={(maxPlayers || '').toString()}
            style={styles.textInput}
            onChangeText={(text) => setMaxPlayers(+text.replace(/[^0-9]/g, ''))}
          />
        </View>

        <Text style={styles.label}>Skill Level</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.buttonContainer}
        >
          {SKILL_LEVELS.map((option) => (
            <Pressable
              key={option}
              onPress={() => setSkillLevel(option)}
              style={[
                styles.Button,
                skillLevel === option && styles.ButtonSelected,
              ]}
            >
              <Text
                style={[
                  styles.ButtonText,
                  skillLevel === option && styles.ButtonTextSelected,
                ]}
              >
                {option}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Submits the form or returns to the homepage */}
      {errorMessage && (
        <View style={styles.errorContainer} testID="error-banner">
          <Text testID="error-message" style={styles.errorText}>
            {errorMessage}
          </Text>
        </View>
      )}

      <View style={styles.actionRow}>
        <Pressable
          style={[commonStyles.button, styles.backButton, styles.secondaryButton]}
          onPress={() => router.replace("/(tabs)")}
          accessibilityLabel="Back to Home"
        >
          <Text style={styles.secondaryButtonText}>Back</Text>
        </Pressable>
        <Pressable
          testID="create-game-button"
          style={[commonStyles.button, styles.submitButton, isSubmitting && styles.disabled]}
          onPress={handleSubmit}
          disabled={isSubmitting}
        >
          <Text style={commonStyles.buttonText}>
            {isSubmitting ? "Creating Game..." : "Create Game"}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// Layout only; colors and card/button styling come from commonStyles
const styles = StyleSheet.create({
  content: { paddingBottom: 40, gap: 16 },
  card: { marginHorizontal: 16, gap: 12 },
  label: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },

  // Textbox selectors
  textInputWrapper: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  textInput: {
    padding: 12,
    fontSize: 16,
    color: colors.textPrimary,
  },

  // Dropdown selector
  dropdownWrapper: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: colors.surface,
    ...Platform.select({
      ios: { height: 120 },
      default: {},
    }),
  },
  dropdownPickerItem: {
    fontSize: 16,
    color: colors.textPrimary,
    ...Platform.select({
      ios: { height: 120 },
      default: {},
    }),
  },
  customLocationContainer: {
    marginTop: 8,
    gap: 6,
  },
  customLocationPrompt: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },

  // Wheel selectors
  wheelPickerWrapper: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 8,
    overflow: "hidden",
    ...Platform.select({
      ios: { height: 120 },
      default: {},       // web/Android stay compact — they render a real dropdown
    }),
  },
  wheelPicker: {
    fontSize: 16,
    color: colors.textPrimary,
    ...Platform.select({
      ios: { height: 120 },
      default: {},       // web/Android stay compact — they render a real dropdown
    }),
  },
  timeRow: { flexDirection: "row", gap: 8, height: 120 },
  timePicker: { flex: 1, height: 120 },

  // Buttons
  actionRow: {
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
  },
  backButton: {
    flex: 1,
  },
  submitButton: {
    flex: 2,
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  secondaryButtonText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "bold",
  },
  errorContainer: {
    marginHorizontal: 16,
    padding: 12,
    backgroundColor: colors.errorBackground,
    borderColor: colors.errorBorder,
    borderWidth: 1,
    borderRadius: 8,
    marginBottom: 8,
  },
  errorText: {
    color: colors.errorText,
    fontSize: 14,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.6,
  },
  headerBackButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerBackText: {
    fontSize: 16,
    color: "white",
    fontWeight: "600",
  },
  buttonContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
  },
  Button: {
    flex: 1,
    minWidth: 100,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
  },
  ButtonSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  ButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  ButtonTextSelected: {
    color: "white",
  },
});
