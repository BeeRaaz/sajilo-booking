// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ loginAction: vi.fn() }));
vi.mock("@/lib/auth/actions", () => actions);

const { LoginForm } = await import("./login-form");

const fill = async (email: string, password: string) => {
  if (email) await userEvent.type(screen.getByLabelText("Email"), email);
  if (password)
    await userEvent.type(screen.getByLabelText("Password"), password);
};
const submit = () =>
  userEvent.click(screen.getByRole("button", { name: "Log in" }));

beforeEach(() => {
  actions.loginAction.mockReset();
  actions.loginAction.mockResolvedValue({ ok: false });
});

describe("LoginForm", () => {
  it("asks for both fields when sent empty", async () => {
    render(<LoginForm />);

    await submit();

    expect(await screen.findByText("Email is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(actions.loginAction).not.toHaveBeenCalled();
  });

  it("refuses an email that is not one", async () => {
    render(<LoginForm />);

    await fill("not-an-email", "whatever");
    await submit();

    expect(
      await screen.findByText("Enter a valid email address"),
    ).toBeInTheDocument();
    expect(actions.loginAction).not.toHaveBeenCalled();
  });

  it("does not judge the password's length: an old account may have a short one", async () => {
    render(<LoginForm />);

    await fill("asha@example.com", "short");
    await submit();

    await waitFor(() => expect(actions.loginAction).toHaveBeenCalledOnce());
  });

  it("sends the details, and where to go afterwards", async () => {
    render(<LoginForm next="/dashboard/businesses/b1" />);

    await fill("asha@example.com", "a-long-enough-password");
    await submit();

    await waitFor(() =>
      expect(actions.loginAction).toHaveBeenCalledExactlyOnceWith(
        { email: "asha@example.com", password: "a-long-enough-password" },
        "/dashboard/businesses/b1",
      ),
    );
  });

  it("sends no destination when there is none", async () => {
    render(<LoginForm />);

    await fill("asha@example.com", "a-long-enough-password");
    await submit();

    await waitFor(() => expect(actions.loginAction).toHaveBeenCalledOnce());
    expect(actions.loginAction.mock.calls[0][1]).toBeUndefined();
  });

  it("shows a refusal as one message, not under a field", async () => {
    actions.loginAction.mockResolvedValue({
      ok: false,
      message: "Incorrect email or password.",
    });
    render(<LoginForm />);

    await fill("asha@example.com", "a-long-enough-password");
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Incorrect email or password.",
    );
    expect(screen.getByLabelText("Email")).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows that it is working", async () => {
    actions.loginAction.mockReturnValue(new Promise(() => {}));
    render(<LoginForm />);

    await fill("asha@example.com", "a-long-enough-password");
    await submit();

    expect(
      await screen.findByRole("button", { name: "Logging in…" }),
    ).toBeDisabled();
  });

  it("lets password managers fill it in", () => {
    render(<LoginForm />);

    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "autocomplete",
      "email",
    );
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "type",
      "password",
    );
  });
});
