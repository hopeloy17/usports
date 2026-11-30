// A student's round profile picture: their photo if they have one, otherwise the first letter
// of their name on a colored circle (what the Profile tab always showed).
// Used on the Profile tab and the create-account form; the mini profile (#105) can reuse it.
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../styles/common";

type AvatarProps = {
  // The student's name; its first letter shows when there's no photo
  name: string;
  // The photo's address, or a just-picked photo's local uri; null/undefined means no photo
  photoUrl?: string | null;
  // Width and height in points (64 is the Profile tab's size)
  size?: number;
  // Circle color behind the letter
  color?: string;
  // Also names the photo inside it: "<testID>-photo"
  testID?: string;
};

export default function Avatar({
  name,
  photoUrl,
  size = 64,
  color = colors.primary,
  testID,
}: AvatarProps) {
  // The address that failed to load, if any. Remembered per address, so a new photo gets a fresh try
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  // The photo to show, or null to show the letter instead
  const photo = photoUrl && photoUrl !== failedUrl ? photoUrl : null;
  const letter = name.trim().charAt(0).toUpperCase() || "?";
  const circle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View
      testID={testID}
      style={[styles.circle, circle, { backgroundColor: color }]}
      // One screen-reader stop that says whether there's a photo (the name is shown beside it)
      accessible
      accessibilityRole="image"
      accessibilityLabel={photo ? "Profile photo" : "No profile photo yet"}
    >
      {photo ? (
        <Image
          testID={testID ? `${testID}-photo` : undefined}
          source={{ uri: photo }}
          style={circle}
          contentFit="cover" // fill the circle without stretching
          cachePolicy="disk" // kept on the phone, so it shows right away next time
          // A broken or deleted photo falls back to the letter instead of an empty circle
          onError={() => setFailedUrl(photo)}
        />
      ) : (
        // The letter grows with the circle (28 on the Profile tab's 64-point avatar)
        <Text style={[styles.letter, { fontSize: Math.round(size * 0.44) }]}>{letter}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // overflow: hidden clips the square photo to the circle
  circle: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  letter: { color: "white", fontWeight: "bold" },
});
