// Tests for PhotoPickerField (src/components/PhotoPickerField.tsx): the optional profile photo
// row on the create-account form. It picks and previews a photo; the sign-up screen uploads it.
import { fireEvent, render } from "@testing-library/react-native";
import React, { useState } from "react";
import PhotoPickerField from "../PhotoPickerField";
import { pickProfilePhoto, type PickedPhoto } from "../../utils/pickProfilePhoto";

// The phone's photo library isn't there in tests; each test decides what's "chosen"
jest.mock("../../utils/pickProfilePhoto", () => ({ pickProfilePhoto: jest.fn() }));

// expo-image draws with native code; a plain View that keeps every prop (see Avatar.test.tsx)
jest.mock("expo-image", () => {
  const ReactActual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return { Image: (props: object) => ReactActual.createElement(View, props) };
});

const mockedPickPhoto = jest.mocked(pickProfilePhoto);

const PICKED: PickedPhoto = { uri: "file:///cache/shrunk.jpg", base64: "/9j/shrunk" };

// The field's own message when a photo can't be used (must match PhotoPickerField.tsx)
const PICK_FAILED = "Couldn't use that photo. Please try another one.";

// Holds the chosen photo the way the sign-up screen does, and reports each change to `onChange`
function Form({
  onChange = () => {},
  disabled = false,
}: {
  onChange?: (photo: PickedPhoto | null) => void;
  disabled?: boolean;
}) {
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  return (
    <PhotoPickerField
      name="Jordan"
      photo={photo}
      onChange={(next) => {
        setPhoto(next);
        onChange(next);
      }}
      disabled={disabled}
    />
  );
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe("PhotoPickerField", () => {
  it("starts with the first letter and an Add photo button, marked optional", async () => {
    const { getByText, getByTestId, queryByTestId } = await render(<Form />);

    expect(getByText("Profile photo (optional)")).toBeTruthy();
    expect(getByText("J")).toBeTruthy();
    expect(getByTestId("signup-photo-pick")).toHaveTextContent("Add photo");
    expect(queryByTestId("signup-photo-remove")).toBeNull();
  });

  it("previews the chosen photo, with Change photo and Remove", async () => {
    mockedPickPhoto.mockResolvedValue(PICKED);
    const onChange = jest.fn();
    const { getByTestId } = await render(<Form onChange={onChange} />);

    await fireEvent.press(getByTestId("signup-photo-pick"));

    expect(onChange).toHaveBeenCalledWith(PICKED);
    expect(getByTestId("signup-avatar-photo").props.source).toEqual({ uri: PICKED.uri });
    expect(getByTestId("signup-photo-pick")).toHaveTextContent("Change photo");
    expect(getByTestId("signup-photo-remove")).toBeTruthy();
  });

  it("goes back to the letter after Remove", async () => {
    mockedPickPhoto.mockResolvedValue(PICKED);
    const onChange = jest.fn();
    const { getByTestId, getByText, queryByTestId } = await render(<Form onChange={onChange} />);
    await fireEvent.press(getByTestId("signup-photo-pick"));

    await fireEvent.press(getByTestId("signup-photo-remove"));

    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(getByText("J")).toBeTruthy();
    expect(queryByTestId("signup-avatar-photo")).toBeNull();
    expect(getByTestId("signup-photo-pick")).toHaveTextContent("Add photo");
  });

  it("keeps the chosen photo when the student closes the library without choosing another", async () => {
    mockedPickPhoto.mockResolvedValueOnce(PICKED).mockResolvedValueOnce(null);
    const onChange = jest.fn();
    const { getByTestId } = await render(<Form onChange={onChange} />);

    await fireEvent.press(getByTestId("signup-photo-pick"));
    await fireEvent.press(getByTestId("signup-photo-pick"));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getByTestId("signup-avatar-photo").props.source).toEqual({ uri: PICKED.uri });
  });

  it("says so when the photo can't be used", async () => {
    mockedPickPhoto.mockRejectedValue(new Error("Something native broke"));
    const { getByTestId, findByTestId } = await render(<Form />);

    await fireEvent.press(getByTestId("signup-photo-pick"));

    expect(await findByTestId("signup-photo-error")).toHaveTextContent(PICK_FAILED);
  });

  it("can't be used while the form is being sent", async () => {
    const { getByTestId } = await render(<Form disabled />);

    expect(getByTestId("signup-photo-pick")).toBeDisabled();
  });
});
