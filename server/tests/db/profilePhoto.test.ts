// Tests for uploadProfilePhoto (src/db/index.ts): saves a student's profile photo to Supabase
// Storage and returns its public address. The Supabase client is faked, so nothing is uploaded.
import { uploadProfilePhoto } from "../../src/db";
import { supabase } from "../../src/db/client";

// Fake the Supabase client. Only storage is used here; `from` (the table API) is just there
// because src/db/index.ts expects it
jest.mock("../../src/db/client", () => ({
  supabase: {
    from: jest.fn(),
    storage: { from: jest.fn() },
  },
}));

const mockedStorageFrom = jest.mocked(supabase.storage.from);

const USER_ID = "11111111-1111-4111-8111-111111111111";

// The address Supabase gives this student's photo
const PUBLIC_URL = `https://example.supabase.co/storage/v1/object/public/avatars/${USER_ID}.jpg`;

// Stand-in photo bytes (this layer doesn't check them; the profile service does)
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

// Fakes the "avatars" bucket; `uploadError` null means the upload works
function fakeBucket(uploadError: { message: string } | null = null) {
  const bucket = {
    upload: jest.fn().mockResolvedValue({
      data: uploadError ? null : { path: `${USER_ID}.jpg` },
      error: uploadError,
    }),
    getPublicUrl: jest.fn().mockReturnValue({ data: { publicUrl: PUBLIC_URL } }),
  };
  mockedStorageFrom.mockReturnValue(bucket as never);
  return bucket;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("uploadProfilePhoto", () => {
  it("saves the photo as avatars/<user id>.jpg, replacing any older photo", async () => {
    const bucket = fakeBucket();

    await uploadProfilePhoto(USER_ID, PHOTO);

    expect(mockedStorageFrom).toHaveBeenCalledWith("avatars");
    expect(bucket.upload).toHaveBeenCalledWith(`${USER_ID}.jpg`, PHOTO, {
      contentType: "image/jpeg",
      // One file per student: a new photo overwrites the old one, so no leftovers pile up
      upsert: true,
    });
  });

  it("returns the photo's public address", async () => {
    const bucket = fakeBucket();

    await expect(uploadProfilePhoto(USER_ID, PHOTO)).resolves.toBe(PUBLIC_URL);
    expect(bucket.getPublicUrl).toHaveBeenCalledWith(`${USER_ID}.jpg`);
  });

  it("throws, naming the student, when Supabase refuses the upload", async () => {
    fakeBucket({ message: "Bucket not found" });

    await expect(uploadProfilePhoto(USER_ID, PHOTO)).rejects.toThrow(
      `uploadProfilePhoto failed for user ${USER_ID}: Bucket not found`,
    );
  });
});
