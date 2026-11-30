// Tests for Avatar (src/components/Avatar.tsx): a student's photo, or their first letter.
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";
import Avatar from "../Avatar";

// expo-image draws with native code Jest doesn't have. A plain View that keeps every prop lets
// tests read the photo's address and pretend it failed to load
jest.mock("expo-image", () => {
  const ReactActual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return { Image: (props: object) => ReactActual.createElement(View, props) };
});

const PHOTO_URL = "https://example.supabase.co/storage/v1/object/public/avatars/abc.jpg?v=1";

describe("Avatar", () => {
  it("shows the first letter of the name when there's no photo", async () => {
    const { getByText, getByLabelText, queryByTestId } = await render(
      <Avatar name="jordan" testID="avatar" />,
    );

    expect(getByText("J")).toBeTruthy();
    expect(queryByTestId("avatar-photo")).toBeNull();
    expect(getByLabelText("No profile photo yet")).toBeTruthy();
  });

  it("shows a question mark when there's no name yet either", async () => {
    const { getByText } = await render(<Avatar name="   " />);

    expect(getByText("?")).toBeTruthy();
  });

  it("shows the photo instead of the letter, saved on the phone for next time", async () => {
    const { getByTestId, getByLabelText, queryByText } = await render(
      <Avatar name="Jordan" photoUrl={PHOTO_URL} testID="avatar" />,
    );

    const photo = getByTestId("avatar-photo");
    expect(photo.props.source).toEqual({ uri: PHOTO_URL });
    expect(photo.props.cachePolicy).toBe("disk");
    expect(queryByText("J")).toBeNull();
    expect(getByLabelText("Profile photo")).toBeTruthy();
  });

  it("falls back to the letter if the photo can't load", async () => {
    const { getByTestId, getByText, queryByTestId } = await render(
      <Avatar name="Jordan" photoUrl={PHOTO_URL} testID="avatar" />,
    );

    await fireEvent(getByTestId("avatar-photo"), "error");

    expect(getByText("J")).toBeTruthy();
    expect(queryByTestId("avatar-photo")).toBeNull();
  });

  it("tries again when a new photo replaces one that failed", async () => {
    const screen = await render(<Avatar name="Jordan" photoUrl={PHOTO_URL} testID="avatar" />);
    await fireEvent(screen.getByTestId("avatar-photo"), "error");

    await screen.rerender(<Avatar name="Jordan" photoUrl={`${PHOTO_URL}2`} testID="avatar" />);

    expect(screen.getByTestId("avatar-photo").props.source).toEqual({ uri: `${PHOTO_URL}2` });
  });

  it("is a circle of the size and color asked for", async () => {
    const { getByTestId } = await render(
      <Avatar name="Jordan" size={40} color="#8C2131" testID="avatar" />,
    );

    expect(StyleSheet.flatten(getByTestId("avatar").props.style)).toMatchObject({
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: "#8C2131",
    });
  });
});
