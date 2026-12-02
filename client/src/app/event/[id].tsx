import { Stack, useLocalSearchParams, router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import StatusBadge from "../../components/StatusBadge";
import { useEvents } from "../../context/EventContext";
import { formatEventDateTime } from "../../utils/formatEventTime";
import { colors, commonStyles } from "../../styles/common";

// Imports fontawesome for using glyphs
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";

export default function EventDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { error, events, toggleJoin } = useEvents();

  // Find the exact event from our master list
  const event = events.find((e) => e.id === id);

  // If the event is not found, display an error message
  if (!event) return <Text style={{ padding: 40 }}>Event not found.</Text>;

  const isFull =
    event.status === "full" ||
    (event.maxPlayers !== undefined && event.joinedCount >= event.maxPlayers);
  const canLeave = event.isJoinedByMe && event.status !== "cancelled";
  const canJoin = !event.isJoinedByMe && !isFull && event.status !== "cancelled";

  return (
    <ScrollView
      style={commonStyles.container}
      contentContainerStyle={styles.content}
      
      // Push content below the translucent native header instead of under it (iOS)
      contentInsetAdjustmentBehavior="automatic"
    >
      {/* Sets the title for the popup and adds close button */}
      <Stack.Screen options={{
        title: `${event.sport} Game`,
        headerRight: () => (
          <Pressable onPress={() => router.dismiss()} accessibilityRole="button" accessibilityLabel="Close">
            <FontAwesomeIcon icon={faXmark} size={20} color="white" />
          </Pressable>
        ),
      }} />

      {/* Display the event details in a card-like format */}
      <View style={[commonStyles.card, styles.headerCard]}>
        <View style={commonStyles.gameTitleContainer}>
          <Text style={styles.title}>{event.name}</Text>
          <StatusBadge status={event.status} style={{ alignSelf: "center" }} />
        </View>
        <Text style={styles.subtitle}>📍 {event.venue}</Text>
        <Text style={styles.subtitle}>🕒 {formatEventDateTime(event.dateTime)}</Text>
        {event.skillLevel && <Text style={[commonStyles.skillBadge, styles.skillBadge]}>{event.skillLevel}</Text>}
      </View>

      {Boolean(event.description) && (
        <View style={[commonStyles.card, styles.descriptionCard]}>
          <Text style={styles.descriptionTitle}>Description</Text>
          <Text style={styles.descriptionText}>{event.description}</Text>
        </View>
      )}

      <View style={styles.statusCard}>
        <Text style={styles.statusTitle}>Game Status</Text>
        <Text testID="event-headcount" style={styles.statusText}>
          {event.joinedCount}/{event.minPlayers} players joined
        </Text>
        {event.joinedCount < event.minPlayers && (
          <Text style={styles.warningText}>
            Needs {event.minPlayers - event.joinedCount} more players to happen.
          </Text>
        )}
      </View>

      {error && (
        <Text testID="event-action-error" style={styles.errorText}>
          {error}
        </Text>
      )}

      <Pressable
        testID="join-leave-button"
        style={[
          commonStyles.button,
          styles.joinButton,
          event.isJoinedByMe && styles.leaveButton,
          !canJoin && !canLeave && styles.disabledButton,
        ]}
        disabled={!canJoin && !canLeave}
        onPress={() => {
          void toggleJoin(event.id).catch(() => undefined);
        }}
      >
        <Text
          style={[
            commonStyles.buttonText,
            styles.joinButtonText,
            event.isJoinedByMe && styles.leaveButtonText,
          ]}
        >
          {event.isJoinedByMe
            ? "Leave Game"
            : isFull
              ? "Game Full"
              : event.status === "cancelled"
                ? "Game Cancelled"
                : "Join Game"}
        </Text>
      </Pressable>

      <View style={styles.rosterSection}>
        <Text style={commonStyles.sectionTitle}>Roster</Text>
        {event.roster.map((player, index) => (
          <View key={index} testID={`roster-item-${player}`} style={styles.rosterItem}>
            <Text style={styles.rosterName}>
              {player} {player === event.host ? "(Host)" : ""}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, padding: 20, paddingBottom: 40, gap: 20 },
  headerCard: { padding: 20 },
  title: {
    flexShrink: 1,
    fontSize: 24,
    fontWeight: "bold",
    color: colors.textPrimary,
  },
  subtitle: { fontSize: 16, color: colors.textSecondary, marginBottom: 12 },
  skillBadge: { alignSelf: "flex-start", fontSize: 14, paddingHorizontal: 10 },
  descriptionCard: { padding: 16 },
  descriptionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: 6,
  },
  descriptionText: {
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  statusCard: {
    backgroundColor: colors.maroonTint,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.maroonBorder,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.primaryDark,
    marginBottom: 4,
  },
  statusText: { fontSize: 18, fontWeight: "bold", color: colors.primary },
  warningText: { fontSize: 14, fontWeight: "500", color: colors.caution, marginTop: 8 },
  joinButton: { padding: 16 },
  leaveButton: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.danger,
  },
  joinButtonText: { fontSize: 18 },
  leaveButtonText: { color: colors.danger },
  disabledButton: { opacity: 0.6 },
  errorText: { color: colors.danger, textAlign: "center" },
  rosterSection: { marginTop: 10 },
  rosterItem: {
    padding: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.calvinGold,
  },
  rosterName: { fontSize: 16, color: colors.textSecondary, fontWeight: "500" },
});
