// The optional "Profile photo" row on the create-account form: a preview circle (the chosen
// photo, or the first letter of the name typed so far) with buttons to add, change, or remove it.
// It only picks and shrinks the photo. The sign-up screen uploads it once the account is
// confirmed, because only a signed-in student can save a photo.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Avatar from "./Avatar";
import { pickProfilePhoto, type PickedPhoto } from "../utils/pickProfilePhoto";
import { colors } from "../styles/common";

// Shown if the photo library can't be opened or the photo can't be read
const PICK_FAILED = "Couldn't use that photo. Please try another one.";

type PhotoPickerFieldProps = {
  // The first name typed so far, for the letter preview
  name: string;
  // The photo chosen so far, if any
  photo: PickedPhoto | null;
  // Called with a newly chosen photo, or null after Remove
  onChange: (photo: PickedPhoto | null) => void;
  // True while the form is being sent
  disabled?: boolean;
};

export default function PhotoPickerField({ name, photo, onChange, disabled = false }: PhotoPickerFieldProps) {
  const [error, setError] = useState<string | null>(null);

  // Opens the photo library; closing it without choosing keeps the current choice
  const handlePick = async () => {
    setError(null);
    try {
      const picked = await pickProfilePhoto();
      if (picked) onChange(picked);
    } catch {
      setError(PICK_FAILED);
    }
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Profile photo (optional)</Text>

      <View style={styles.row}>
        {/* Maroon circle to match the sign-up screen */}
        <Avatar testID="signup-avatar" name={name} photoUrl={photo?.uri} size={56} color={colors.calvinMaroon} />

        <View style={styles.buttons}>
          <Pressable
            testID="signup-photo-pick"
            accessibilityRole="button"
            style={styles.button}
            onPress={handlePick}
            disabled={disabled}
          >
            <Text style={styles.buttonText}>{photo ? "Change photo" : "Add photo"}</Text>
          </Pressable>

          {photo && (
            <Pressable
              testID="signup-photo-remove"
              accessibilityRole="button"
              accessibilityLabel="Remove photo"
              style={styles.button}
              onPress={() => onChange(null)}
              disabled={disabled}
            >
              <Text style={styles.buttonText}>Remove</Text>
            </Pressable>
          )}
        </View>
      </View>

      {error && (
        <Text testID="signup-photo-error" accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

// Matches the sign-up form: 15pt semibold labels, maroon links, 44pt-tall tap areas
const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  buttons: { flexDirection: "row", gap: 4 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  buttonText: { color: colors.calvinMaroon, fontSize: 15, fontWeight: "600" },
  error: { fontSize: 14, lineHeight: 20, color: colors.errorText },
});
