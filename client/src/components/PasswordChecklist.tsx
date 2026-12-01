// A live checklist of the password rules, shown under the password box when a student creates an
// account or picks a new password. Each rule turns green with a check as soon as the typed
// password meets it, so students know what's missing before they press the button.
//
// The rules must match the server's (PASSWORD_RULES in server/src/services/authService.ts), which
// makes the final decision. The letters are plain A-Z and a-z, like Supabase checks.
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../styles/common";

// The shortest password allowed (server: MIN_PASSWORD_LENGTH)
const MIN_PASSWORD_LENGTH = 8;

// Exact symbol set checked by Supabase GoTrue for `lower_upper_letters_digits_symbols`
// (must stay in sync with SPECIAL_CHAR_PATTERN in server/src/services/authService.ts)
const SPECIAL_CHAR_PATTERN = /[!@#$%^&*()_+\-=[\]{};':"|<>,./`~]/;

// Each rule: a short id (used in the testID), the words shown, and how to tell if it's met
const PASSWORD_RULES: { id: string; label: string; isMet: (password: string) => boolean }[] = [
  {
    id: "length",
    label: `At least ${MIN_PASSWORD_LENGTH} characters`,
    // [...password] counts whole characters, so an emoji or "é" counts as one, like the server
    isMet: (password) => [...password].length >= MIN_PASSWORD_LENGTH,
  },
  { id: "capital", label: "A capital letter", isMet: (password) => /[A-Z]/.test(password) },
  { id: "lowercase", label: "A lowercase letter", isMet: (password) => /[a-z]/.test(password) },
  { id: "number", label: "A number", isMet: (password) => /[0-9]/.test(password) },
  {
    id: "special",
    label: "A special character (e.g. !@#$%)",
    isMet: (password) => SPECIAL_CHAR_PATTERN.test(password),
  },
];

// The same rules as one sentence, for the password box's screen-reader hint
export const PASSWORD_HINT =
  "Use at least 8 characters with a capital letter, a lowercase letter, a number, and a special character.";

/**
 * Shows every password rule with a check (met) or an empty circle (not yet).
 *
 * @param password - What the student has typed so far
 */
export default function PasswordChecklist({ password }: { password: string }) {
  return (
    <View testID="password-checklist" style={styles.list}>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.isMet(password);
        return (
          <View
            key={rule.id}
            testID={`password-rule-${rule.id}`}
            style={styles.row}
            // One screen-reader stop per rule that says whether it's met, not just the words
            accessible
            accessibilityLabel={`${rule.label}: ${met ? "done" : "not yet"}`}
          >
            {/* Check mark or empty circle, plus a color change: never color alone */}
            <Text style={[styles.icon, met ? styles.iconMet : styles.iconNotMet]}>{met ? "✓" : "○"}</Text>
            <Text style={[styles.label, met && styles.labelMet]}>{rule.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  // Fixed width so the labels line up whether the icon is a check or a circle
  icon: { width: 16, fontSize: 14, fontWeight: "900", textAlign: "center" },
  iconMet: { color: colors.successText },
  iconNotMet: { color: colors.textMuted },
  label: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  labelMet: { color: colors.successText },
});
