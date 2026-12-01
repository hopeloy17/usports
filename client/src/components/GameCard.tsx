import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Event } from "../context/EventContext";
import { colors, commonStyles } from "../styles/common";
import StatusBadge from "./StatusBadge";
import { formatEventDateTime } from "../utils/formatEventTime";

type GameCardProps = {
  game: Event;
  onPress?: () => void;
};

export default function GameCard({ game, onPress }: GameCardProps) {
  { /* Return a card that displays the game details and navigates to the event when pressed */ }
  return (
    <Link href={`/event/${game.id}`} asChild>
      <Pressable testID={`game-card-${game.id}`} style={commonStyles.card} onPress={onPress}>
        {/* Displays the game title, status, and skill level */}
        <View style={styles.cardHeader}>
          <View style={commonStyles.gameTitleContainer}>
            <Text style={commonStyles.sportText}>{game.sport}</Text>
            <StatusBadge status={game.status} />
          </View>
          {game.skillLevel && <Text style={commonStyles.skillBadge}>{game.skillLevel}</Text>}
        </View>

        {/* Displays the game location and time */}
        <Text style={[commonStyles.detailText, styles.detailText]}>📍 {game.venue}</Text>
        <Text style={[commonStyles.detailText, styles.detailText]}>🕒 {formatEventDateTime(game.dateTime)}</Text>

        {game.description ? (
          <Text style={styles.descriptionText} numberOfLines={2}>
            {game.description}
          </Text>
        ) : null}

        <View style={styles.footer}>
          <Text testID={`game-card-headcount-${game.id}`} style={commonStyles.headcountText}>
            {game.joinedCount}/{game.minPlayers} joined
          </Text>
          <Text style={styles.joinPrompt}>View Details →</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  detailText: { marginBottom: 6 },
  descriptionText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: 6,
    lineHeight: 18,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  joinPrompt: { fontSize: 14, fontWeight: "600", color: colors.calvinMaroon },
});
