// Tests for the sign-in / create-account screen (src/app/sign-in.tsx).
//
// The app opens on this screen. A student either signs in (and goes to the games feed) or
// creates an account with their calvin.edu email (and is told to check their inbox). Every
// error the server sends back must be shown word for word, so the student knows what to fix:
// a non-Calvin email, an already-registered email, or an email that isn't verified yet.
import { fireEvent, render, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";
import { router } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as authApi from "../../api/auth";
import type { SignInResult } from "../../api/auth";
import { ApiError } from "../../api/errors";
import * as profileApi from "../../api/profile";
import { pickProfilePhoto } from "../../utils/pickProfilePhoto";
import SignInScreen from "../sign-in";

// Fake the API so these tests never make real network calls; each test picks the answer
jest.mock("../../api/auth");

// The screen navigates with router.replace; there is no real navigator in these tests,
// so stub it out (its header is set in app/_layout.tsx, tested in _layout.test.tsx)
jest.mock("expo-router", () => ({
  router: { replace: jest.fn() },
}));

// The eye icon loads a font file, which Jest can't do; draw an empty placeholder instead
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);

// After signing in, the screen tells the profile context who signed in, so the app shows
// their profile and games. Fake the context so each test can check what it was told
const mockSetSignedInUser = jest.fn();
jest.mock("../../context/ProfileContext", () => ({
  useProfile: () => ({ setSignedInUser: mockSetSignedInUser }),
}));

// The photo chosen while creating an account is saved with the profile API once the code is
// right. Fake that call and the phone's photo library (each test decides what's "chosen")
jest.mock("../../api/profile");
jest.mock("../../utils/pickProfilePhoto", () => ({ pickProfilePhoto: jest.fn() }));

// expo-image draws with native code; a plain View that keeps every prop (see Avatar.test.tsx)
jest.mock("expo-image", () => {
  const ReactActual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return { Image: (props: object) => ReactActual.createElement(View, props) };
});

const mockedUpload = jest.mocked(profileApi.uploadProfilePhotoApi);
const mockedPickPhoto = jest.mocked(pickProfilePhoto);
const mockedSignIn = jest.mocked(authApi.signIn);
const mockedSignUp = jest.mocked(authApi.signUp);
const mockedConfirm = jest.mocked(authApi.confirmSignUp);
const mockedResend = jest.mocked(authApi.resendCode);
const mockedRequestReset = jest.mocked(authApi.requestPasswordReset);
const mockedVerifyResetCode = jest.mocked(authApi.verifyPasswordResetCode);
const mockedUpdatePassword = jest.mocked(authApi.updatePassword);
const mockedReplace = jest.mocked(router.replace);

// A valid student, reused across tests
const FIRST_NAME = "Jordan";
const EMAIL = "jdoe12@calvin.edu";
const PASSWORD = "correct-horse-battery";

// The server's messages (must match server/src/services/authService.ts)
const CHECK_INBOX = "Check your calvin.edu inbox to confirm your account";
const CALVIN_ONLY = "Please use your calvin.edu email address";
const ALREADY_REGISTERED = "An account with this email already exists";
const TOO_MANY = "Too many attempts; please wait a few minutes and try again";
const NOT_VERIFIED = "Please verify your email before signing in";
const BAD_LOGIN = "Invalid email or password";
const FIRST_NAME_REQUIRED = "Please enter your first name";
const BAD_CODE = "That code is wrong or has expired. Check your newest email, or tap Resend code";
const CODE_SENT = "We sent a new code to your calvin.edu inbox";
const RESET_SENT = "If an account uses that email, we sent it a 6-digit code";

// The 6-digit code from the confirmation email
const CODE = "123456";

// The password a forgot-password reset changes it to
const NEW_PASSWORD = "Brand-new-pass5";

// What screen readers hear on a new-password field: the same rules the checklist shows
const PASSWORD_HINT =
  "Use at least 8 characters with a capital letter, a lowercase letter, a number, and a special character.";

// Added after every "we sent you an email" message: Calvin's email can take a minute to
// deliver, and an early Resend would cancel the code that's still on its way
const SLOW_EMAIL_HINT = "It can take a minute or two to arrive. Check your Junk folder too.";

// The screen's own message when an unconfirmed student tries to sign in
const NEEDS_CODE =
  "Your account isn't confirmed yet. Type the code from your email below, or tap Resend code.";

// The screen's own wording for each mode (heading + one line on why)
const SIGN_IN_SUBTITLE = "Use your Calvin email to find pickup games.";
const SIGN_UP_SUBTITLE = "Use your Calvin email. Any sport, any skill level.";

// A request the test finishes by hand, so it can look at the screen while it's still waiting.
// Note: `await fireEvent.press(...)` waits for the press handler to finish (RNTL v14 returns
// the handler's promise), so tests that check the "in progress" state press WITHOUT await,
// look at the screen, then call resolve() and await the press to finish cleanly.
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

// Renders the screen and returns its queries plus helpers that act like a student.
// topInset = how much of the top edge the phone's status bar / notch covers (0 = nothing, like
// a web browser). The real app gets this from the SafeAreaProvider that Expo Router adds; tests
// add their own, because useSafeAreaInsets() throws without one
async function renderScreen({ topInset = 0 }: { topInset?: number } = {}) {
  const metrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 }, // a typical phone screen
    insets: { top: topInset, right: 0, bottom: 0, left: 0 },
  };
  const screen = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SignInScreen />
    </SafeAreaProvider>,
  );

  // Type into the email and password fields, found by their screen-reader labels
  const typeCredentials = async (email: string, password: string) => {
    await fireEvent.changeText(screen.getByLabelText("Calvin email"), email);
    await fireEvent.changeText(screen.getByLabelText("Password"), password);
  };

  // Type into the first name field (only there in create-account mode)
  const typeFirstName = async (firstName: string) => {
    await fireEvent.changeText(screen.getByLabelText("First name"), firstName);
  };

  // Press the main button (its text depends on the mode, so use its testID)
  const pressSubmit = async () => {
    await fireEvent.press(screen.getByTestId("auth-submit"));
  };

  // Press the link that switches between "Sign in" and "Create account"
  const toggleMode = async () => {
    await fireEvent.press(screen.getByTestId("auth-toggle-mode"));
  };

  return { ...screen, typeCredentials, typeFirstName, pressSubmit, toggleMode };
}

// Reset the fakes so one test's answers never leak into the next
beforeEach(() => {
  jest.resetAllMocks();
});

// ===========================================================================
// Sign in (the default mode)
// ===========================================================================
describe("SignInScreen: signing in", () => {
  it("starts in sign-in mode with labelled email and password fields", async () => {
    const { getByLabelText, getByTestId, getByText } = await renderScreen();

    expect(getByLabelText("Calvin email")).toBeTruthy();
    expect(getByLabelText("Password")).toBeTruthy();
    expect(getByText(SIGN_IN_SUBTITLE)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Sign in");
  });

  it("names the task in a heading screen readers can jump to", async () => {
    const { getByText } = await renderScreen();

    // The one heading on the screen says what this screen is for
    expect(getByText("Sign in to USports").props.accessibilityRole).toBe("header");
  });

  it("reads the logo to screen readers as one item named USports, not letter by letter", async () => {
    const { getByLabelText, getByText } = await renderScreen();

    // The ball tile + wordmark are one logo: a single screen-reader stop with a real name
    const logo = getByLabelText("USports");
    expect(logo.props.accessible).toBe(true); // its children aren't read out separately
    expect(logo.props.accessibilityRole).toBe("image"); // announced as a logo, like <img alt="USports">

    // Sighted students still see the all-caps wordmark
    expect(getByText("USPORTS")).toBeTruthy();
  });

  it("lets a password manager fill in the email and saved password", async () => {
    const { getByLabelText } = await renderScreen();

    // "username" pairs the email with the password, so autofill offers the saved login
    expect(getByLabelText("Calvin email").props.autoComplete).toBe("username");
    expect(getByLabelText("Calvin email").props.textContentType).toBe("username");
    expect(getByLabelText("Calvin email").props.autoCorrect).toBe(false);
    // Signing in uses an existing password
    expect(getByLabelText("Password").props.autoComplete).toBe("current-password");
    expect(getByLabelText("Password").props.textContentType).toBe("password");
  });

  it("turns off the browser's own focus outline on both fields (our maroon ring replaces it)", async () => {
    const { getByLabelText } = await renderScreen();

    // Chrome's default focus outline is `outline-style: auto`, which ignores outline-width,
    // so the style must switch to "solid" AND set the width to 0 to draw nothing
    for (const label of ["Calvin email", "Password"]) {
      const style = StyleSheet.flatten(getByLabelText(label).props.style);
      expect(style.outlineStyle).toBe("solid");
      expect(style.outlineWidth).toBe(0);
    }
  });

  it("keeps the form to a readable width on wide screens, lined up with the logo", async () => {
    const { getByTestId } = await renderScreen();

    // On a laptop the window can be 1000px+ wide, and a 1000px-wide email box is hard to scan.
    // The logo + slogan and the form each sit in a centered column: full width on phones,
    // never wider than 480px, so the two columns line up with each other
    for (const id of ["auth-hero-column", "auth-form-column"]) {
      const style = StyleSheet.flatten(getByTestId(id).props.style);
      expect(style.width).toBe("100%"); // phones: use the whole width
      expect(style.maxWidth).toBe(480); // laptops: stop growing here
      expect(style.alignSelf).toBe("center"); // and sit in the middle
    }

    // The logo is in the hero column; the fields and the button are in the form column
    expect(within(getByTestId("auth-hero-column")).getByText("USPORTS")).toBeTruthy();
    const form = within(getByTestId("auth-form-column"));
    expect(form.getByLabelText("Calvin email")).toBeTruthy();
    expect(form.getByLabelText("Password")).toBeTruthy();
    expect(form.getByTestId("auth-submit")).toBeTruthy();
  });

  // Phones cover different amounts of the top edge (clock, notch, Dynamic Island). The logo
  // should always start that strip + the same 24pt gap below it, not one fixed guess for every phone
  it.each([
    ["an iPhone with a Dynamic Island", 59, 83], // was 64: the logo nearly touched the island
    ["an iPhone SE (no notch)", 20, 44], // was 64: lots of empty maroon above the logo
    ["a web browser (nothing in the way)", 0, 24], // same gap as the hero's 24pt sides
  ])("starts the logo just below the status bar on %s", async (_phone, topInset, expectedPadding) => {
    const { getByTestId } = await renderScreen({ topInset });

    expect(StyleSheet.flatten(getByTestId("auth-hero").props.style).paddingTop).toBe(expectedPadding);
  });

  it("has a Show password button that reveals the password, then hides it again", async () => {
    const { getByLabelText } = await renderScreen();

    // Hidden to start, with an eye-icon button whose label says what it will do
    expect(getByLabelText("Password").props.secureTextEntry).toBe(true);
    expect(getByLabelText("Show password").props.accessibilityRole).toBe("button");

    // Reveal: the text is readable and the button's label flips to "Hide"
    await fireEvent.press(getByLabelText("Show password"));
    expect(getByLabelText("Password").props.secureTextEntry).toBe(false);
    expect(getByLabelText("Hide password")).toBeTruthy();

    // Hide again
    await fireEvent.press(getByLabelText("Hide password"));
    expect(getByLabelText("Password").props.secureTextEntry).toBe(true);
  });

  it("uses the keyboard's next key on email without submitting the form", async () => {
    const { getByLabelText, typeCredentials } = await renderScreen();
    const emailField = getByLabelText("Calvin email");

    // "next" (not "return") tells the student the keyboard moves on to the password
    expect(emailField.props.returnKeyType).toBe("next");

    // Pressing it must not send anything yet
    await typeCredentials(EMAIL, PASSWORD);
    await fireEvent(emailField, "submitEditing");
    expect(mockedSignIn).not.toHaveBeenCalled();
  });

  it("submits from the keyboard's go key on the password field", async () => {
    mockedSignIn.mockResolvedValue({ userId: "u1", accessToken: "token" });
    const { getByLabelText, typeCredentials } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    expect(getByLabelText("Password").props.returnKeyType).toBe("go");
    await fireEvent(getByLabelText("Password"), "submitEditing");

    expect(mockedSignIn).toHaveBeenCalledWith(EMAIL, PASSWORD);
  });

  it("hides the password as it is typed", async () => {
    const { getByLabelText } = await renderScreen();

    expect(getByLabelText("Password").props.secureTextEntry).toBe(true);
  });

  it("sets the email field up for typing an email address", async () => {
    const { getByLabelText } = await renderScreen();
    const emailField = getByLabelText("Calvin email");

    // Email keyboard, and no auto-capitalizing the first letter of the address
    expect(emailField.props.keyboardType).toBe("email-address");
    expect(emailField.props.autoCapitalize).toBe("none");
  });

  it("sends the typed email and password to signIn, not signUp", async () => {
    mockedSignIn.mockResolvedValue({ userId: "u1", accessToken: "token" });
    const { typeCredentials, pressSubmit } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(mockedSignIn).toHaveBeenCalledTimes(1);
    expect(mockedSignIn).toHaveBeenCalledWith(EMAIL, PASSWORD);
    expect(mockedSignUp).not.toHaveBeenCalled();
  });

  it("goes to the games feed after a successful sign-in", async () => {
    mockedSignIn.mockResolvedValue({ userId: "u1", accessToken: "token" });
    const { typeCredentials, pressSubmit } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    // replace (not push) so the back button can't return to the sign-in screen
    expect(mockedReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("switches the app to the student who signed in, before opening the feed", async () => {
    mockedSignIn.mockResolvedValue({ userId: "new-student-id", accessToken: "token" });
    const { typeCredentials, pressSubmit } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    // Their own profile and games from now on, not the demo student's. The whole sign-in
    // (id + token) is handed over, so it can be remembered on this device
    expect(mockSetSignedInUser).toHaveBeenCalledTimes(1);
    expect(mockSetSignedInUser).toHaveBeenCalledWith({ userId: "new-student-id", accessToken: "token" });
    // Switched first, so the feed never opens showing someone else
    expect(mockSetSignedInUser.mock.invocationCallOrder[0]).toBeLessThan(
      mockedReplace.mock.invocationCallOrder[0],
    );
  });

  it("doesn't switch students when sign-in fails", async () => {
    mockedSignIn.mockRejectedValue(new Error(BAD_LOGIN));
    const { typeCredentials, pressSubmit, findByText } = await renderScreen();

    await typeCredentials(EMAIL, "wrong-password");
    await pressSubmit();

    expect(await findByText(BAD_LOGIN)).toBeTruthy();
    expect(mockSetSignedInUser).not.toHaveBeenCalled();
  });

  it("takes an unconfirmed student to the code step instead of the feed", async () => {
    // The server answers 403 for an account whose email isn't confirmed yet
    mockedSignIn.mockRejectedValue(new ApiError(NOT_VERIFIED, 403));
    const { typeCredentials, pressSubmit, findByText, getByTestId, getByLabelText } =
      await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByText(NEEDS_CODE)).toBeTruthy();
    expect(getByLabelText("Confirmation code")).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Confirm");
    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("shows the server's message for a wrong email or password", async () => {
    mockedSignIn.mockRejectedValue(new Error(BAD_LOGIN));
    const { typeCredentials, pressSubmit, findByText } = await renderScreen();

    await typeCredentials(EMAIL, "wrong-password");
    await pressSubmit();

    expect(await findByText(BAD_LOGIN)).toBeTruthy();
    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("shows the server's message for a non-Calvin email", async () => {
    mockedSignIn.mockRejectedValue(new Error(CALVIN_ONLY));
    const { typeCredentials, pressSubmit, findByText } = await renderScreen();

    await typeCredentials("jdoe@gmail.com", PASSWORD);
    await pressSubmit();

    expect(await findByText(CALVIN_ONLY)).toBeTruthy();
  });

  it("shows the friendly message when the server can't be reached", async () => {
    mockedSignIn.mockRejectedValue(new Error(authApi.NETWORK_ERROR));
    const { typeCredentials, pressSubmit, findByText } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByText(authApi.NETWORK_ERROR)).toBeTruthy();
  });

  it("marks errors as alerts so screen readers announce them", async () => {
    mockedSignIn.mockRejectedValue(new Error(NOT_VERIFIED));
    const { typeCredentials, pressSubmit, findByTestId } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    const error = await findByTestId("auth-error");
    expect(error.props.accessibilityRole).toBe("alert");
    // The message is in words, never shown by color alone (docs: NFR-5)
    expect(error).toHaveTextContent(NOT_VERIFIED);
  });

  it("shows progress and ignores extra presses while signing in", async () => {
    const request = deferred<SignInResult>();
    mockedSignIn.mockReturnValue(request.promise);
    const { typeCredentials, getByTestId, findByText } = await renderScreen();

    await typeCredentials(EMAIL, PASSWORD);
    // First press starts the request; don't await it, since it's still in flight
    const firstPress = fireEvent.press(getByTestId("auth-submit"));
    expect(await findByText("Signing in...")).toBeTruthy();

    // A second press while waiting must not send a second request
    await fireEvent.press(getByTestId("auth-submit"));
    expect(mockedSignIn).toHaveBeenCalledTimes(1);

    // Finish the request so nothing is left running after the test
    request.resolve({ userId: "u1", accessToken: "token" });
    await firstPress;
  });

  it("clears the previous error when the student tries again", async () => {
    const retry = deferred<SignInResult>();
    mockedSignIn.mockRejectedValueOnce(new Error(BAD_LOGIN)).mockReturnValueOnce(retry.promise);
    const { typeCredentials, pressSubmit, findByText, getByTestId, queryByTestId } =
      await renderScreen();

    // First attempt fails and shows its error
    await typeCredentials(EMAIL, "wrong-password");
    await pressSubmit();
    expect(await findByText(BAD_LOGIN)).toBeTruthy();

    // Second attempt: while it's still running, the old error is already gone
    await typeCredentials(EMAIL, PASSWORD);
    const retryPress = fireEvent.press(getByTestId("auth-submit"));
    await waitFor(() => expect(queryByTestId("auth-error")).toBeNull());

    // Finish the retry so nothing is left running after the test
    retry.resolve({ userId: "u1", accessToken: "token" });
    await retryPress;
  });
});

// ===========================================================================
// Create an account
// ===========================================================================
describe("SignInScreen: creating an account", () => {
  it("switches to create-account mode from the link under the form", async () => {
    const { toggleMode, getByTestId, getByText } = await renderScreen();

    await toggleMode();

    expect(getByText("Create your account")).toBeTruthy();
    expect(getByText(SIGN_UP_SUBTITLE)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Create account");
    expect(getByTestId("auth-toggle-mode")).toHaveTextContent("Already have an account? Sign in");
  });

  it("asks the password manager for a new password when creating an account", async () => {
    const { toggleMode, getByLabelText } = await renderScreen();

    await toggleMode();

    // "new-password" lets iOS/Android suggest a strong password and save it
    expect(getByLabelText("Password").props.autoComplete).toBe("new-password");
    expect(getByLabelText("Password").props.textContentType).toBe("newPassword");
  });

  it("shows the password checklist under the field in create-account mode", async () => {
    const { toggleMode, getByTestId, getByLabelText } = await renderScreen();

    await toggleMode();

    // Visible before typing, so nobody learns the rules from an error
    expect(getByTestId("password-checklist")).toBeTruthy();
    // Screen readers hear the rules when they reach the password field
    expect(getByLabelText("Password").props.accessibilityHint).toBe(PASSWORD_HINT);
  });

  it("ticks off each rule in the checklist as the password is typed", async () => {
    const { toggleMode, getByTestId, getByLabelText } = await renderScreen();
    await toggleMode();

    await fireEvent.changeText(getByLabelText("Password"), "abcdefgh");

    // Long enough with a lowercase letter, but still no capital letter or number
    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe("At least 8 characters: done");
    expect(getByTestId("password-rule-capital").props.accessibilityLabel).toBe("A capital letter: not yet");
  });

  it("hides the password checklist again in sign-in mode", async () => {
    const { toggleMode, queryByTestId, getByLabelText } = await renderScreen();

    // Starts in sign-in mode: no checklist (signing in doesn't create a password)
    expect(queryByTestId("password-checklist")).toBeNull();
    expect(getByLabelText("Password").props.accessibilityHint).toBeUndefined();

    // Create account, then back to sign in: the checklist goes away again
    await toggleMode();
    await toggleMode();
    expect(queryByTestId("password-checklist")).toBeNull();
  });

  it("asks for a first name only when creating an account", async () => {
    const { toggleMode, queryByLabelText, getByLabelText, getByText } = await renderScreen();

    // Signing in doesn't need a name
    expect(queryByLabelText("First name")).toBeNull();

    await toggleMode();
    expect(getByText("First name")).toBeTruthy(); // the visible label
    expect(getByLabelText("First name")).toBeTruthy(); // the field screen readers find
  });

  it("sets up the first name field for typing a name", async () => {
    const { toggleMode, getByLabelText } = await renderScreen();

    await toggleMode();
    const field = getByLabelText("First name");

    // Capital first letter, no autocorrect turning names into words, and autofill offers their name
    expect(field.props.autoCapitalize).toBe("words");
    expect(field.props.autoCorrect).toBe(false);
    expect(field.props.autoComplete).toBe("given-name");
    expect(field.props.textContentType).toBe("givenName");
    // "next" moves on to the email instead of submitting
    expect(field.props.returnKeyType).toBe("next");
  });

  it("sends the typed first name, email and password to signUp, not signIn", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeFirstName, typeCredentials, pressSubmit } = await renderScreen();

    await toggleMode();
    await typeFirstName(FIRST_NAME);
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(mockedSignUp).toHaveBeenCalledTimes(1);
    expect(mockedSignUp).toHaveBeenCalledWith(FIRST_NAME, EMAIL, PASSWORD);
    expect(mockedSignIn).not.toHaveBeenCalled();
  });

  it("shows the server's message when the first name is missing", async () => {
    mockedSignUp.mockRejectedValue(new Error(FIRST_NAME_REQUIRED));
    const { toggleMode, typeCredentials, pressSubmit, findByText } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByText(FIRST_NAME_REQUIRED)).toBeTruthy();
  });

  it("after signing up, tells the student to check their inbox", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeCredentials, pressSubmit, findByTestId } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    const notice = await findByTestId("auth-notice");
    expect(notice).toHaveTextContent(CHECK_INBOX, { exact: false });
    // Announced to screen readers too
    expect(notice.props.accessibilityRole).toBe("alert");
  });

  it("after signing up, says the email can take a minute and may land in Junk", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeCredentials, pressSubmit, findByTestId } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByTestId("auth-notice")).toHaveTextContent(SLOW_EMAIL_HINT, { exact: false });
  });

  it("after signing up, asks for the code from the email and says where it was sent", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeCredentials, pressSubmit, findByTestId, getByLabelText, getByTestId, getByText } =
      await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();
    await findByTestId("auth-notice");

    expect(getByText("Enter your code")).toBeTruthy();
    expect(getByText(`We sent a 6-digit code to ${EMAIL}.`)).toBeTruthy();
    expect(getByLabelText("Confirmation code")).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Confirm");
  });

  it("doesn't switch students after signing up (they haven't signed in yet)", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeCredentials, pressSubmit, findByTestId } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();
    await findByTestId("auth-notice");

    expect(mockSetSignedInUser).not.toHaveBeenCalled();
  });

  it("does not go to the feed after signing up (the email isn't verified yet)", async () => {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const { toggleMode, typeCredentials, pressSubmit, findByTestId } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();
    await findByTestId("auth-notice");

    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("rejects a non-Calvin email with the server's message and stays in create-account mode", async () => {
    mockedSignUp.mockRejectedValue(new Error(CALVIN_ONLY));
    const { toggleMode, typeCredentials, pressSubmit, findByText, getByTestId } =
      await renderScreen();

    await toggleMode();
    await typeCredentials("jdoe@gmail.com", PASSWORD);
    await pressSubmit();

    expect(await findByText(CALVIN_ONLY)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Create account");
    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("shows the server's message for an already-registered email", async () => {
    mockedSignUp.mockRejectedValue(new Error(ALREADY_REGISTERED));
    const { toggleMode, typeCredentials, pressSubmit, findByText } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByText(ALREADY_REGISTERED)).toBeTruthy();
  });

  it("shows the server's message when sign-ups are rate-limited", async () => {
    mockedSignUp.mockRejectedValue(new Error(TOO_MANY));
    const { toggleMode, typeCredentials, pressSubmit, findByText } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();

    expect(await findByText(TOO_MANY)).toBeTruthy();
  });

  it("shows progress and ignores extra presses while creating the account", async () => {
    const request = deferred<string>();
    mockedSignUp.mockReturnValue(request.promise);
    const { toggleMode, typeCredentials, getByTestId, findByText } = await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    // First press starts the request; don't await it, since it's still in flight
    const firstPress = fireEvent.press(getByTestId("auth-submit"));
    expect(await findByText("Creating account...")).toBeTruthy();

    // A second press while waiting must not send a second request
    await fireEvent.press(getByTestId("auth-submit"));
    expect(mockedSignUp).toHaveBeenCalledTimes(1);

    // Finish the request so nothing is left running after the test
    request.resolve(CHECK_INBOX);
    await firstPress;
  });

  it("clears old errors and notices when switching between modes", async () => {
    mockedSignUp.mockRejectedValue(new Error(ALREADY_REGISTERED));
    const { toggleMode, typeCredentials, pressSubmit, findByText, queryByTestId } =
      await renderScreen();

    await toggleMode();
    await typeCredentials(EMAIL, PASSWORD);
    await pressSubmit();
    expect(await findByText(ALREADY_REGISTERED)).toBeTruthy();

    // Back to sign-in: the sign-up error no longer applies
    await toggleMode();

    expect(queryByTestId("auth-error")).toBeNull();
    expect(queryByTestId("auth-notice")).toBeNull();
  });

  it("switches back to sign-in mode from the same link", async () => {
    const { toggleMode, getByTestId, getByText } = await renderScreen();

    await toggleMode();
    await toggleMode();

    expect(getByText("Sign in to USports")).toBeTruthy();
    expect(getByText(SIGN_IN_SUBTITLE)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Sign in");
    expect(getByTestId("auth-toggle-mode")).toHaveTextContent("New to USports? Create an account");
  });
});

// ===========================================================================
// The code step: typing the 6-digit code from the confirmation email
// ===========================================================================
describe("SignInScreen: confirming with the code", () => {
  // Creates an account (the server's answer is faked) so the screen is at the code step
  async function renderAtCodeStep() {
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    const screen = await renderScreen();
    await screen.toggleMode();
    await screen.typeFirstName(FIRST_NAME);
    await screen.typeCredentials(EMAIL, PASSWORD);
    await screen.pressSubmit();
    await screen.findByLabelText("Confirmation code");

    const typeCode = async (code: string) => {
      await fireEvent.changeText(screen.getByLabelText("Confirmation code"), code);
    };
    return { ...screen, typeCode };
  }

  it("sets up the code field so the phone can fill in the code from the email", async () => {
    const { getByLabelText } = await renderAtCodeStep();
    const field = getByLabelText("Confirmation code");

    // Number keypad, and "one-time code" lets iOS and Android offer the code from the email
    expect(field.props.keyboardType).toBe("number-pad");
    expect(field.props.autoComplete).toBe("one-time-code");
    expect(field.props.textContentType).toBe("oneTimeCode");
    expect(field.props.maxLength).toBe(6);
  });

  it("sends the email and code, then opens the feed signed in", async () => {
    const confirmed: SignInResult = { userId: "user-1", accessToken: "token" };
    mockedConfirm.mockResolvedValue(confirmed);
    const { typeCode, pressSubmit } = await renderAtCodeStep();

    await typeCode(CODE);
    await pressSubmit();

    expect(mockedConfirm).toHaveBeenCalledWith(EMAIL, CODE);
    // A right code signs the student in, so there's no separate sign-in step
    expect(mockSetSignedInUser).toHaveBeenCalledWith(confirmed);
    expect(mockedReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("shows the server's message for a wrong or expired code and stays on the code step", async () => {
    mockedConfirm.mockRejectedValue(new ApiError(BAD_CODE, 400));
    const { typeCode, pressSubmit, findByText, getByTestId } = await renderAtCodeStep();

    await typeCode("000000");
    await pressSubmit();

    expect(await findByText(BAD_CODE)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Confirm");
    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("has a Resend code button that asks for a new email and says so", async () => {
    mockedResend.mockResolvedValue(CODE_SENT);
    const { getByTestId, findByTestId } = await renderAtCodeStep();

    await fireEvent.press(getByTestId("auth-resend"));

    expect(mockedResend).toHaveBeenCalledWith(EMAIL);
    const notice = await findByTestId("auth-notice");
    expect(notice).toHaveTextContent(CODE_SENT, { exact: false });
    expect(notice).toHaveTextContent(SLOW_EMAIL_HINT, { exact: false });
  });

  it("shows the server's try-again message when resending too soon", async () => {
    mockedResend.mockRejectedValue(new ApiError(TOO_MANY, 429));
    const { getByTestId, findByText } = await renderAtCodeStep();

    await fireEvent.press(getByTestId("auth-resend"));

    expect(await findByText(TOO_MANY)).toBeTruthy();
  });

  it("can go back to signing in from the code step", async () => {
    const { toggleMode, getByTestId, queryByLabelText } = await renderAtCodeStep();

    await toggleMode();

    expect(getByTestId("auth-submit")).toHaveTextContent("Sign in");
    expect(queryByLabelText("Confirmation code")).toBeNull();
  });
});

// ===========================================================================
// Forgot password: email a code, verify it first, then choose a new password
// ===========================================================================
describe("SignInScreen: forgot password", () => {
  const VERIFIED_RESET: SignInResult = { userId: "user-1", accessToken: "reset-token" };

  // Opens the forgot-password step from sign-in, with the email already typed on sign-in
  async function renderAtForgotStep() {
    const screen = await renderScreen();
    await fireEvent.changeText(screen.getByLabelText("Calvin email"), EMAIL);
    await fireEvent.press(screen.getByTestId("auth-forgot-password"));
    return screen;
  }

  // Step 2: the code was sent, so the screen asks ONLY for the 6-digit reset code
  async function renderAtResetCodeStep() {
    mockedRequestReset.mockResolvedValue(RESET_SENT);
    const screen = await renderAtForgotStep();
    await screen.pressSubmit();
    await screen.findByLabelText("Reset code");

    const typeResetCode = async (code: string) => {
      await fireEvent.changeText(screen.getByLabelText("Reset code"), code);
    };
    return { ...screen, typeResetCode };
  }

  // Step 3: the code was verified, so the screen asks ONLY for the new password
  async function renderAtNewPasswordStep() {
    mockedVerifyResetCode.mockResolvedValue(VERIFIED_RESET);
    const screen = await renderAtResetCodeStep();
    await screen.typeResetCode(CODE);
    await screen.pressSubmit();
    await screen.findByLabelText("New password");

    const typeNewPassword = async (newPassword: string) => {
      await fireEvent.changeText(screen.getByLabelText("New password"), newPassword);
    };
    return { ...screen, typeNewPassword };
  }

  it("shows a Forgot password? link only when signing in", async () => {
    const { getByTestId, queryByTestId, toggleMode } = await renderScreen();

    expect(getByTestId("auth-forgot-password")).toHaveTextContent("Forgot password?");

    // Creating an account has no password to forget yet
    await toggleMode();
    expect(queryByTestId("auth-forgot-password")).toBeNull();
  });

  it("asks only for the email, keeping what was typed on sign-in", async () => {
    const { getByText, getByTestId, getByLabelText, queryByLabelText } = await renderAtForgotStep();

    expect(getByText("Reset your password")).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Send code");
    expect(getByLabelText("Calvin email").props.value).toBe(EMAIL);
    expect(queryByLabelText("Password")).toBeNull();
  });

  it("sends the code, then asks only for the reset code before choosing a new password", async () => {
    const { getByTestId, getByLabelText, queryByLabelText, queryByTestId } =
      await renderAtResetCodeStep();

    expect(mockedRequestReset).toHaveBeenCalledWith(EMAIL);
    // The server's message is shown as-is, then the note that the email can take a minute
    expect(getByTestId("auth-notice")).toHaveTextContent(RESET_SENT, { exact: false });
    expect(getByTestId("auth-notice")).toHaveTextContent(SLOW_EMAIL_HINT, { exact: false });
    expect(getByTestId("auth-submit")).toHaveTextContent("Verify code");
    expect(getByLabelText("Reset code").props.autoComplete).toBe("one-time-code");
    expect(getByLabelText("Reset code").props.keyboardType).toBe("number-pad");
    expect(getByLabelText("Reset code").props.maxLength).toBe(6);
    // Email and new password are not shown on the code-verification step
    expect(queryByLabelText("Calvin email")).toBeNull();
    expect(queryByLabelText("New password")).toBeNull();
    expect(queryByTestId("password-checklist")).toBeNull();
  });

  it("shows the server's message and stays put if the code can't be sent", async () => {
    mockedRequestReset.mockRejectedValue(new ApiError(CALVIN_ONLY, 400));
    const { pressSubmit, findByText, getByTestId } = await renderAtForgotStep();

    await pressSubmit();

    expect(await findByText(CALVIN_ONLY)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Send code");
  });

  it("verifies the code, then takes the user to the new-password step with the checklist", async () => {
    const { getByTestId, getByLabelText, queryByLabelText, queryByTestId } =
      await renderAtNewPasswordStep();

    expect(mockedVerifyResetCode).toHaveBeenCalledWith(EMAIL, CODE);
    // Not signed into the feed until the new password is saved
    expect(mockSetSignedInUser).not.toHaveBeenCalled();
    expect(mockedReplace).not.toHaveBeenCalled();
    expect(getByTestId("auth-submit")).toHaveTextContent("Save new password");
    expect(queryByLabelText("Reset code")).toBeNull();
    expect(queryByTestId("auth-resend")).toBeNull();
    // "new-password" lets the phone suggest a strong password and save it, with the 5-rule checklist
    expect(getByLabelText("New password").props.autoComplete).toBe("new-password");
    expect(getByLabelText("New password").props.textContentType).toBe("newPassword");
    expect(getByLabelText("New password").props.accessibilityHint).toBe(PASSWORD_HINT);
    expect(getByTestId("password-checklist")).toBeTruthy();
  });

  it("shows the server's message for a wrong or expired code and stays on the code step", async () => {
    mockedVerifyResetCode.mockRejectedValue(new ApiError(BAD_CODE, 400));
    const { typeResetCode, pressSubmit, findByText, getByTestId, queryByLabelText } =
      await renderAtResetCodeStep();

    await typeResetCode("000000");
    await pressSubmit();

    expect(await findByText(BAD_CODE)).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Verify code");
    expect(queryByLabelText("New password")).toBeNull();
    expect(mockedReplace).not.toHaveBeenCalled();
  });

  it("lets the user try multiple passwords after verifying the code without needing another code", async () => {
    mockedUpdatePassword
      .mockRejectedValueOnce(new ApiError("Password needs a special character", 400))
      .mockRejectedValueOnce(
        new ApiError("Password needs a capital letter and a special character", 400),
      )
      .mockResolvedValueOnce("Your password has been updated");

    const { typeNewPassword, pressSubmit, findByText, getByTestId } =
      await renderAtNewPasswordStep();

    // First failed password attempt
    await typeNewPassword("Password1");
    await pressSubmit();
    expect(await findByText("Password needs a special character")).toBeTruthy();
    expect(getByTestId("auth-submit")).toHaveTextContent("Save new password");

    // Second failed password attempt: still on new-password step, no extra verify/resend calls
    await typeNewPassword("password1");
    await pressSubmit();
    expect(await findByText("Password needs a capital letter and a special character")).toBeTruthy();
    expect(mockedVerifyResetCode).toHaveBeenCalledTimes(1);
    expect(mockedRequestReset).toHaveBeenCalledTimes(1);

    // Valid password succeeds and finishes signing in
    await typeNewPassword(NEW_PASSWORD);
    await pressSubmit();

    expect(mockedUpdatePassword).toHaveBeenLastCalledWith(NEW_PASSWORD, VERIFIED_RESET.accessToken);
    expect(mockSetSignedInUser).toHaveBeenCalledWith(VERIFIED_RESET);
    expect(mockedReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("has a Resend code button on the reset-code step that sends another reset email", async () => {
    const { getByTestId, findByTestId } = await renderAtResetCodeStep();

    await fireEvent.press(getByTestId("auth-resend"));

    // Once for "Send code", once for "Resend code"; never the sign-up confirmation email
    expect(mockedRequestReset).toHaveBeenCalledTimes(2);
    expect(mockedResend).not.toHaveBeenCalled();
    expect(await findByTestId("auth-notice")).toHaveTextContent(SLOW_EMAIL_HINT, { exact: false });
  });

  it("can go back to signing in from the forgot-password step", async () => {
    const { toggleMode, getByTestId } = await renderAtForgotStep();

    expect(getByTestId("auth-toggle-mode")).toHaveTextContent("Remembered it? Sign in");
    await toggleMode();

    expect(getByTestId("auth-submit")).toHaveTextContent("Sign in");
  });
});

// ===========================================================================
// Optional profile photo while creating an account (#104)
// ===========================================================================
describe("SignInScreen: profile photo when creating an account", () => {
  // The photo the student "chooses" (already shrunk), and the sign-in a right code gives back
  const PICKED = { uri: "file:///cache/shrunk.jpg", base64: "/9j/shrunk" };
  const CONFIRMED: SignInResult = {
    userId: "22222222-2222-4222-8222-222222222222",
    accessToken: "brand-new-token",
  };

  type Screen = Awaited<ReturnType<typeof renderScreen>>;

  // Creates an account (choosing a photo first if asked), then types the right code
  async function signUpAndConfirm(screen: Screen, { choosePhoto }: { choosePhoto: boolean }) {
    await screen.toggleMode();
    await screen.typeFirstName(FIRST_NAME);
    await screen.typeCredentials(EMAIL, PASSWORD);
    if (choosePhoto) {
      mockedPickPhoto.mockResolvedValue(PICKED);
      await fireEvent.press(screen.getByTestId("signup-photo-pick"));
    }
    mockedSignUp.mockResolvedValue(CHECK_INBOX);
    await screen.pressSubmit();

    mockedConfirm.mockResolvedValue(CONFIRMED);
    await fireEvent.changeText(screen.getByLabelText("Confirmation code"), CODE);
    await screen.pressSubmit();
  }

  it("offers an optional photo when creating an account, but not when signing in", async () => {
    const screen = await renderScreen();
    expect(screen.queryByText("Profile photo (optional)")).toBeNull();

    await screen.toggleMode();

    expect(screen.getByText("Profile photo (optional)")).toBeTruthy();
    expect(screen.getByTestId("signup-photo-pick")).toHaveTextContent("Add photo");
  });

  it("previews the first letter of the name typed so far", async () => {
    const screen = await renderScreen();
    await screen.toggleMode();

    await screen.typeFirstName("jordan");

    expect(within(screen.getByTestId("signup-avatar")).getByText("J")).toBeTruthy();
  });

  it("saves the chosen photo with the new sign-in once the code is right, then opens the feed", async () => {
    mockedUpload.mockResolvedValue({} as profileApi.ServerProfile);
    const screen = await renderScreen();

    await signUpAndConfirm(screen, { choosePhoto: true });

    // Sent with the brand-new token: this device hasn't saved the sign-in yet
    expect(mockedUpload).toHaveBeenCalledWith(PICKED.base64, CONFIRMED.accessToken);
    // Saved BEFORE the app switches to the new student, so their profile loads with the photo
    expect(mockedUpload.mock.invocationCallOrder[0]).toBeLessThan(
      mockSetSignedInUser.mock.invocationCallOrder[0],
    );
    expect(mockSetSignedInUser).toHaveBeenCalledWith(CONFIRMED);
    expect(mockedReplace).toHaveBeenCalledWith("/(tabs)");
  });

  it("doesn't upload anything when no photo was chosen", async () => {
    const screen = await renderScreen();

    await signUpAndConfirm(screen, { choosePhoto: false });

    expect(mockedUpload).not.toHaveBeenCalled();
    expect(mockSetSignedInUser).toHaveBeenCalledWith(CONFIRMED);
  });

  it("still signs the student in if the photo can't be saved (they can add it on Profile)", async () => {
    mockedUpload.mockRejectedValue(new Error("Can't reach the USports server"));
    // The screen logs the failure for the team; keep the test output clean
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const screen = await renderScreen();

    await signUpAndConfirm(screen, { choosePhoto: true });

    expect(mockSetSignedInUser).toHaveBeenCalledWith(CONFIRMED);
    expect(mockedReplace).toHaveBeenCalledWith("/(tabs)");
    warn.mockRestore();
  });
});
