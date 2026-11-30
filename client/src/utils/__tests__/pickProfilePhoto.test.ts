// Tests for pickProfilePhoto (src/utils/pickProfilePhoto.ts): opens the photo library, then
// shrinks the chosen photo to a small square JPEG by itself, so students never think about size.
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PHOTO_QUALITY, PHOTO_UNREADABLE, pickProfilePhoto } from "../pickProfilePhoto";

// Fake the phone's photo library and image resizer; each test picks what they "return"
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
}));

const mockedLaunch = jest.mocked(ImagePicker.launchImageLibraryAsync);
const mockedManipulate = jest.mocked(ImageManipulator.manipulate);

// The shrunk photo the fake resizer "saves"
const SAVED = { uri: "file:///cache/shrunk.jpg", width: 256, height: 256, base64: "/9j/shrunk" };

// A fake resizer: each step records what it was asked and hands itself back, like the real one
function fakeManipulator(saved: Partial<typeof SAVED> = SAVED) {
  const image = { saveAsync: jest.fn().mockResolvedValue(saved) };
  const context = {
    crop: jest.fn().mockReturnThis(),
    resize: jest.fn().mockReturnThis(),
    renderAsync: jest.fn().mockResolvedValue(image),
  };
  mockedManipulate.mockReturnValue(context as never);
  return { context, image };
}

// The photo library "returns" one photo of the given size
function choosePhoto(width: number, height: number) {
  mockedLaunch.mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///photos/pick.jpg", width, height }],
  } as never);
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe("pickProfilePhoto", () => {
  it("opens the photo library for photos only, with a square crop", async () => {
    choosePhoto(256, 256);
    fakeManipulator();

    await pickProfilePhoto();

    expect(mockedLaunch).toHaveBeenCalledWith({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
  });

  it("returns null and shrinks nothing when the student closes the library", async () => {
    mockedLaunch.mockResolvedValue({ canceled: true, assets: null } as never);

    await expect(pickProfilePhoto()).resolves.toBeNull();
    expect(mockedManipulate).not.toHaveBeenCalled();
  });

  it("shrinks the photo to a 256×256 JPEG and returns it for preview and upload", async () => {
    choosePhoto(1200, 1200);
    const { context, image } = fakeManipulator();

    await expect(pickProfilePhoto()).resolves.toEqual({ uri: SAVED.uri, base64: SAVED.base64 });

    expect(mockedManipulate).toHaveBeenCalledWith("file:///photos/pick.jpg");
    expect(context.resize).toHaveBeenCalledWith({ width: 256, height: 256 });
    expect(image.saveAsync).toHaveBeenCalledWith({
      format: SaveFormat.JPEG,
      compress: PHOTO_QUALITY,
      base64: true,
    });
  });

  it.each([
    ["a wide photo", 1600, 900, { originX: 350, originY: 0, width: 900, height: 900 }],
    ["a tall photo", 900, 1600, { originX: 0, originY: 350, width: 900, height: 900 }],
  ])(
    "cuts the middle square out of %s before shrinking (the web has no crop screen)",
    async (_kind, width, height, square) => {
      choosePhoto(width, height);
      const { context } = fakeManipulator();

      await pickProfilePhoto();

      expect(context.crop).toHaveBeenCalledWith(square);
      // Crop first, then resize, or the photo would be squashed
      expect(context.crop.mock.invocationCallOrder[0]).toBeLessThan(
        context.resize.mock.invocationCallOrder[0],
      );
    },
  );

  it("throws a clear message if the shrunk photo comes back without its data", async () => {
    choosePhoto(256, 256);
    fakeManipulator({ uri: SAVED.uri, base64: undefined });

    await expect(pickProfilePhoto()).rejects.toThrow(PHOTO_UNREADABLE);
  });
});
