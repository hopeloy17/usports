// Tests for the live password checklist shown under the password box when creating an account or
// choosing a new password. Each rule (the same ones the server checks) turns to "done" as soon as
// the password meets it, so students see what's missing before they submit.
import { render } from "@testing-library/react-native";
import PasswordChecklist from "../PasswordChecklist";

// What a screen reader says for a rule, done or not (also how these tests read each rule's state)
const done = (label: string) => `${label}: done`;
const notYet = (label: string) => `${label}: not yet`;

describe("PasswordChecklist", () => {
  it("lists every password rule", async () => {
    const { getByText } = await render(<PasswordChecklist password="" />);

    expect(getByText("At least 8 characters")).toBeTruthy();
    expect(getByText("A capital letter")).toBeTruthy();
    expect(getByText("A lowercase letter")).toBeTruthy();
    expect(getByText("A number")).toBeTruthy();
    expect(getByText("A special character (e.g. !@#$%)")).toBeTruthy();
  });

  it("shows no rule as done before anything is typed", async () => {
    const { getByTestId } = await render(<PasswordChecklist password="" />);

    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe(notYet("At least 8 characters"));
    expect(getByTestId("password-rule-capital").props.accessibilityLabel).toBe(notYet("A capital letter"));
    expect(getByTestId("password-rule-lowercase").props.accessibilityLabel).toBe(notYet("A lowercase letter"));
    expect(getByTestId("password-rule-number").props.accessibilityLabel).toBe(notYet("A number"));
    expect(getByTestId("password-rule-special").props.accessibilityLabel).toBe(notYet("A special character (e.g. !@#$%)"));
  });

  it("marks only the rules the password meets as done", async () => {
    // 8 lowercase letters: long enough and has a lowercase letter, but no capital, number, or special char
    const { getByTestId } = await render(<PasswordChecklist password="abcdefgh" />);

    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe(done("At least 8 characters"));
    expect(getByTestId("password-rule-capital").props.accessibilityLabel).toBe(notYet("A capital letter"));
    expect(getByTestId("password-rule-lowercase").props.accessibilityLabel).toBe(done("A lowercase letter"));
    expect(getByTestId("password-rule-number").props.accessibilityLabel).toBe(notYet("A number"));
    expect(getByTestId("password-rule-special").props.accessibilityLabel).toBe(notYet("A special character (e.g. !@#$%)"));
  });

  it("does not mark the special character rule done when only letters and numbers are present", async () => {
    const { getByTestId } = await render(<PasswordChecklist password="Abcdefg1" />);

    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe(done("At least 8 characters"));
    expect(getByTestId("password-rule-capital").props.accessibilityLabel).toBe(done("A capital letter"));
    expect(getByTestId("password-rule-lowercase").props.accessibilityLabel).toBe(done("A lowercase letter"));
    expect(getByTestId("password-rule-number").props.accessibilityLabel).toBe(done("A number"));
    expect(getByTestId("password-rule-special").props.accessibilityLabel).toBe(notYet("A special character (e.g. !@#$%)"));
  });

  it("marks every rule as done for a password that meets them all", async () => {
    const { getByTestId } = await render(<PasswordChecklist password="Abcdef1!" />);

    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe(done("At least 8 characters"));
    expect(getByTestId("password-rule-capital").props.accessibilityLabel).toBe(done("A capital letter"));
    expect(getByTestId("password-rule-lowercase").props.accessibilityLabel).toBe(done("A lowercase letter"));
    expect(getByTestId("password-rule-number").props.accessibilityLabel).toBe(done("A number"));
    expect(getByTestId("password-rule-special").props.accessibilityLabel).toBe(done("A special character (e.g. !@#$%)"));
  });

  it("doesn't count a 7-character password as long enough", async () => {
    const { getByTestId } = await render(<PasswordChecklist password="Abcde1!" />);

    expect(getByTestId("password-rule-length").props.accessibilityLabel).toBe(notYet("At least 8 characters"));
  });
});
