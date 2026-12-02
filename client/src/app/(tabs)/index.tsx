import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import GameCard from "../../components/GameCard";
import { useEvents } from "../../context/EventContext";
import { useEventFilters } from "../../context/EventFiltersContext";
import { SKILL_LEVELS, SkillLevel } from "../../context/ProfileContext";
import { colors, commonStyles } from "../../styles/common";
import { filterEvents, hasEventPassed, isUpcomingActiveEvent, toLocalDateString } from "../../utils/filterEvents";

type FilterOption = { label: string; value: string };

// Builds a chip for today and each of the next six days
function getUpcomingDateOptions(): FilterOption[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);

    let label = date.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
    if (offset === 0) label = "Today";
    if (offset === 1) label = "Tomorrow";

    return { label, value: toLocalDateString(date.toISOString()) };
  });
}

// Uses each name as both the chip label and the filter value
function toFilterOptions(names: readonly string[]): FilterOption[] {
  return names.map((name) => ({ label: name, value: name }));
}

type FilterChipProps = {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  onPress: () => void;
};

function FilterChip({ label, accessibilityLabel, selected, onPress }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

type FilterRowProps = {
  category: string;
  options: FilterOption[];
  selectedValue?: string;
  onSelect: (value?: string) => void;
};

// A sideways-scrolling row of chips: tap to select, tap again to clear
function FilterRow({ category, options, selectedValue, onSelect }: FilterRowProps) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {options.map((option) => (
        <FilterChip
          key={option.value}
          label={option.label}
          accessibilityLabel={`Filter by ${category}: ${option.label}`}
          selected={selectedValue === option.value}
          onPress={() => onSelect(selectedValue === option.value ? undefined : option.value)}
        />
      ))}
    </ScrollView>
  );
}

export default function EventFeedScreen() {
  const { events, error, loading, refreshEvents } = useEvents();
  const { filters, setFilters } = useEventFilters();
  const [isFilterDialogOpen, setIsFilterDialogOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);

  // Only offer sports that currently have upcoming, non-cancelled games
  const sportOptions = useMemo(
    () =>
      toFilterOptions(
        [...new Set(events.filter((event) => isUpcomingActiveEvent(event)).map((event) => event.sport))].sort(),
      ),
    [events],
  );
  // Built once per visit. Written as an arrow function because React's compiler (and its lint
  // rule) needs the function given to useMemo to be written out right here
  const dateOptions = useMemo(() => getUpcomingDateOptions(), []);
  const filteredEvents = filterEvents(events, filters);
  // Upcoming games the student joined that the host has since cancelled
  const cancelledJoinedGames = events.filter(
    (event) => event.isJoinedByMe && event.status === "cancelled" && !hasEventPassed(event),
  );
  const activeFilterCount = [filters.sport, filters.skillLevel, filters.date].filter(Boolean).length;
  const filtersButtonText = activeFilterCount > 0 ? `Filters (${activeFilterCount})` : "Filters";

  // Sport and date are server filters; skill remains a local presentation filter.
  const selectServerFilter = (nextFilters: typeof filters) => {
    setFilters(nextFilters);
    void refreshEvents({
      sport: nextFilters.sport,
      date: nextFilters.date,
    });
  };

  // Clears sport, skill and date in one tap. Goes through selectServerFilter so the server
  // sends the full game list again (sport and date are filtered there, not just on screen)
  const clearAllFilters = () => selectServerFilter({});

  return (
    <View style={commonStyles.container}>
      <StatusBar style="light" />
      {/* Header measures its height so the dialog can sit right below it */}
      <View onLayout={(layoutEvent) => setHeaderHeight(layoutEvent.nativeEvent.layout.height)}>
        <Text style={commonStyles.header}>Upcoming Games</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open filters"
          onPress={() => setIsFilterDialogOpen(true)}
          style={styles.filtersButton}
        >
          <Text style={styles.filtersButtonText}>{filtersButtonText}</Text>
          <Text style={styles.filtersButtonText}>{isFilterDialogOpen ? " ▴" : " ▾"}</Text>
        </Pressable>
      </View>

      {/* Filter dialog: floats over the list, closes on any tap outside it */}
      <Modal
        visible={isFilterDialogOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsFilterDialogOpen(false)}
      >
        <Pressable
          accessibilityLabel="Close filters"
          onPress={() => setIsFilterDialogOpen(false)}
          style={styles.backdrop}
        />
        <View style={[styles.dialog, { top: headerHeight }]}>
          <Text style={styles.dialogLabel}>Sport</Text>
          <FilterRow
            category="sport"
            options={sportOptions}
            selectedValue={filters.sport}
            onSelect={(sport) =>
              selectServerFilter({ ...filters, sport })
            }
          />
          <Text style={styles.dialogLabel}>Skill</Text>
          <FilterRow
            category="skill"
            options={toFilterOptions(SKILL_LEVELS)}
            selectedValue={filters.skillLevel}
            onSelect={(value) =>
              setFilters((current) => ({ ...current, skillLevel: value as SkillLevel | undefined }))
            }
          />
          <Text style={styles.dialogLabel}>Date</Text>
          <FilterRow
            category="date"
            options={dateOptions}
            selectedValue={filters.date}
            onSelect={(date) =>
              selectServerFilter({ ...filters, date })
            }
          />
          {/* Only offered when there is something to clear. Sits last so the chips above
              don't shift when it appears */}
          {activeFilterCount > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              onPress={clearAllFilters}
              style={styles.clearAllButton}
            >
              <Text style={styles.clearAllText}>Clear all</Text>
            </Pressable>
          )}
        </View>
      </Modal>

      {cancelledJoinedGames.map((game) => (
        <Text key={game.id} testID="cancelled-notice" style={styles.cancelledNotice}>
          A game you joined was cancelled: {game.name}
        </Text>
      ))}

      {loading && (
        <View testID="feed-loading" style={styles.feedback}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.feedbackText}>Loading games...</Text>
        </View>
      )}

      {error && (
        <View testID="feed-error" style={styles.feedback}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading games"
            onPress={() => void refreshEvents({ sport: filters.sport, date: filters.date })}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      )}

      {/* Display the list of events in a scrollable list */}
      <FlatList
        testID="feed-list"
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => <GameCard game={item} />}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {activeFilterCount > 0 ? "No games match your filters." : "No games yet. Check back soon or host one!"}
          </Text>
        }
      />
    </View>
  );
}


const styles = StyleSheet.create({
  filtersButton: {
    position: "absolute",
    right: 20,
    bottom: 16,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.heroBackground,
    borderWidth: 1,
    borderColor: "rgba(243, 205, 0, 0.55)",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filtersButtonText: { fontSize: 14, fontWeight: "700", color: colors.calvinGold },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(42, 11, 18, 0.35)" },
  dialog: {
    position: "absolute",
    left: 16,
    right: 16,
    paddingVertical: 14,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceTranslucent,
    boxShadow: "0px 8px 24px rgba(42, 11, 18, 0.18)",
    elevation: 6,
  },
  dialogLabel: { paddingHorizontal: 12, fontSize: 13, fontWeight: "600", color: colors.textSecondary },
  chipRow: { paddingHorizontal: 12, gap: 8 },
  // Text-only button on the right; minHeight keeps the tap area at the 44pt touch minimum
  clearAllButton: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  clearAllText: { fontSize: 14, fontWeight: "600", color: colors.primary },

  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: "500", color: colors.textSecondary },
  chipTextSelected: { color: "white", fontWeight: "600" },
  cancelledNotice: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    overflow: "hidden",
    fontSize: 14,
    fontWeight: "600",
    color: "white",
    backgroundColor: colors.danger,
  },
  listContent: { padding: 16, gap: 16 },
  emptyText: { textAlign: "center", marginTop: 32, fontSize: 16, color: colors.textMuted },
  feedback: { alignItems: "center", gap: 8, padding: 16 },
  feedbackText: { color: colors.textSecondary },
  errorText: { color: colors.danger, textAlign: "center" },
  retryText: { color: colors.primary, fontWeight: "600" },
});
