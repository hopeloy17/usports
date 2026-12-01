import { StyleSheet } from "react-native";

// Shared Calvin University color palette used across all screens.
// Classic Maroon (#8C2131) and Classic Gold (#F3CD00) match the 2026 Calvin brand standards PDF.
export const colors = {
  primary: "#8C2131",
  primaryDark: "#5E1420",
  background: "#FAF7F5",
  surface: "#FFFFFF",
  surfaceMuted: "#F4EFEA",
  border: "#E6DDD8",
  inputBorder: "#CFC4BE",
  textPrimary: "#1E1416",
  textSecondary: "#4D4144",
  textMuted: "#736669",
  glassTint: "rgba(140, 33, 49, 0.16)",
  surfaceTranslucent: "rgba(255, 255, 255, 0.96)",

  // Calvin brand accents & tinted surfaces
  calvinMaroon: "#8C2131",     // Classic Maroon: primary actions, headers, links, focus rings
  calvinGold: "#F3CD00",       // Classic Gold: accents only (fails contrast as text on white)
  heroBackground: "#2A0B12",   // Deep maroon behind hero headers and dark pills
  maroonTint: "#FDF2F4",       // Soft maroon tint for status/highlight cards
  maroonBorder: "#ECCAD0",     // Border matching maroonTint
  goldTint: "#FEF8D6",         // Soft gold tint for accent pills (pair with primaryDark text)
  goldBorder: "#E5C100",       // Border matching goldTint
  // Input borders need 3:1 contrast with white (WCAG 1.4.11); inputBorder is softer for secondary outlines
  inputBorderStrong: "#867D78",

  // Message boxes: tinted background, border in the same hue, dark text (all >= 4.5:1)
  errorBackground: "#FEE2E2",
  errorBorder: "#EF4444",
  errorText: "#B91C1C",
  successBackground: "#DCFCE7",
  successBorder: "#22C55E",
  successText: "#166534",

  // Alerts and status pills (high contrast with white text)
  success: "#16794C",
  danger: "#C81E2B",
  caution: "#B45309",
  information: "#4A5568",
};

// The three states a game can be in; the server decides which one applies
export type EventStatus = "open" | "full" | "cancelled";

// Badge background for each status: open = green, full = blue, cancelled = red
export const statusColors: Record<EventStatus, string> = {
  open: colors.success,
  full: colors.information,
  cancelled: colors.danger,
};

// Styles used on more than one screen/component.
// Compose with local styles for tweaks, e.g. style={[commonStyles.card, styles.myCard]}
// Note: children of <Link asChild> need StyleSheet.flatten([...]) instead of an array.
export const commonStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    fontSize: 24,
    fontWeight: "bold",
    color: "white",
    padding: 20,
    paddingTop: 60,
    backgroundColor: colors.calvinMaroon,
    borderBottomWidth: 3,
    borderBottomColor: colors.calvinGold,
  },

  // Any card that is shown in the app
  card: {
    backgroundColor: colors.surface,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: "0px 3px 10px rgba(42, 11, 18, 0.08)",
    elevation: 2,
  },

  // The component that holds the game title and status pill
  gameTitleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: 10,
  },
  sportText: { fontSize: 18, fontWeight: "bold", color: colors.textPrimary },
  skillBadge: {
    fontSize: 12,
    fontWeight: "600",
    backgroundColor: colors.goldTint,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: "hidden",
    color: colors.primaryDark,
  },
  detailText: { fontSize: 14, color: colors.textSecondary },
  headcountText: { fontSize: 14, fontWeight: "700", color: colors.primary },
  button: {
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: { color: "white", fontSize: 16, fontWeight: "bold" },
});
