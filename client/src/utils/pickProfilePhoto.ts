// Lets a student choose a profile photo and shrinks it by itself, so they never have to think
// about file size. Used by the Profile tab ("Add photo") and the create-account form.
//
// Every photo comes out the same: a 256×256 JPEG of roughly 30 KB, sent to the server as base64
// text (see uploadProfilePhotoApi in api/profile.ts).
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

// Width and height of every saved profile photo, in pixels
export const PHOTO_SIZE = 256;

// JPEG quality from 0 (smallest file) to 1 (best). 0.7 keeps a 256×256 photo near 30 KB while
// still looking sharp at the sizes the app shows it
export const PHOTO_QUALITY = 0.7;

// Shown if the shrunk photo comes back without its data (rare, e.g. an unusual file format)
export const PHOTO_UNREADABLE = "That photo couldn't be read. Please choose another one.";

// A chosen photo, ready to use: `uri` to show it on screen now, `base64` to send to the server
export type PickedPhoto = { uri: string; base64: string };

/**
 * Opens the phone's photo library (no permission prompt is needed for this) and returns the
 * chosen photo, cropped square and shrunk. On the web it opens the file chooser instead, and it
 * must be called straight from a button press.
 *
 * @returns The shrunk photo, or null if the student closed the library without choosing
 * @throws Error(PHOTO_UNREADABLE) if the photo can't be read after shrinking
 */
export async function pickProfilePhoto(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], // photos only, no videos
    allowsEditing: true, // phones show a crop screen first
    aspect: [1, 1], // square crop on Android (iOS's crop screen is always square)
    quality: 1, // full quality here; shrinkToSquare does the compressing, once
  });

  if (result.canceled) return null;

  const { uri, width, height } = result.assets[0];
  return shrinkToSquare(uri, width, height);
}

// Cuts the middle square out of the photo, resizes it to PHOTO_SIZE, and saves it as a JPEG.
// The crop matters on the web (no crop screen) and for any photo that isn't square yet
async function shrinkToSquare(uri: string, width: number, height: number): Promise<PickedPhoto> {
  const side = Math.min(width, height);

  const image = await ImageManipulator.manipulate(uri)
    .crop({
      originX: Math.floor((width - side) / 2),
      originY: Math.floor((height - side) / 2),
      width: side,
      height: side,
    })
    .resize({ width: PHOTO_SIZE, height: PHOTO_SIZE })
    .renderAsync();

  const saved = await image.saveAsync({
    format: SaveFormat.JPEG,
    compress: PHOTO_QUALITY,
    base64: true,
  });

  if (!saved.base64) {
    throw new Error(PHOTO_UNREADABLE);
  }

  return { uri: saved.uri, base64: saved.base64 };
}
