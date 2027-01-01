// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ signupAction: vi.fn() }));
vi.mock("@/lib/auth/actions", () => actions);

const { SignupForm } = await import("./signup-form");

const good = {
  "First name": "Asha",
  "Last name": "Gurung",
  Email: "asha@example.com",
  Password: "a-long-enough-password",
};

const fill = async (over: Record<string, string> = {}) => {
  for (const [label, value] of Object.entries({ ...good, ...over })) {
    if (value) await userEvent.type(screen.getByLabelText(label), value);
  }
};
const submit = () =>
  userEvent.click(screen.getByRole("button", { name: "Create account" }));

beforeEach(() => {
  actions.signupAction.mockReset();
  actions.signupAction.mockResolvedValue({ ok: false });
  render(<SignupForm />);
});

describe("SignupForm", () => {
  it("asks for every field when sent empty", async () => {
    await submit();

    for (const message of [
      "First name is required",
      "Last name is required",
      "Email is required",
      "Password must be at least 12 characters",
    ]) {
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(actions.signupAction).not.toHaveBeenCalled();
  });

  it("refuses a password under 12 characters", async () => {
    await fill({ Password: "elevenchars" });
    await submit();

    expect(
      await screen.findByText("Password must be at least 12 characters"),
    ).toBeInTheDocument();
    expect(actions.signupAction).not.toHaveBeenCalled();
  });

  it("accepts a password of exactly 12", async () => {
    await fill({ Password: "twelve-chars" });
    await submit();

    await waitFor(() => expect(actions.signupAction).toHaveBeenCalledOnce());
  });

  it("tells people the rule up front", () => {
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(
      "At least 12 characters.",
    );
  });

  it("sends the details to the action", async () => {
    await fill();
    await submit();

    await waitFor(() =>
      expect(actions.signupAction).toHaveBeenCalledExactlyOnceWith({
        first_name: "Asha",
        last_name: "Gurung",
        email: "asha@example.com",
        password: "a-long-enough-password",
      }),
    );
  });

  it("shows 'email already used' under the email field", async () => {
    actions.signupAction.mockResolvedValue({
      ok: false,
      fieldErrors: { email: "An account with this email already exists" },
    });
    await fill();
    await submit();

    expect(
      await screen.findByText("An account with this email already exists"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows a general failure as a message", async () => {
    actions.signupAction.mockResolvedValue({
      ok: false,
      message: "Could not reach the server.",
    });
    await fill();
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server.",
    );
  });

  it("shows that it is working", async () => {
    actions.signupAction.mockReturnValue(new Promise(() => {}));
    await fill();
    await submit();

    expect(
      await screen.findByRole("button", { name: "Creating account…" }),
    ).toBeDisabled();
  });

  it("suggests a new password to password managers", () => {
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  });
});
