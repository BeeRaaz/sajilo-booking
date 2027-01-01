// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createBooking = vi.fn();
vi.mock("@/lib/booking/api", () => ({
  createBooking: (...args: unknown[]) => createBooking(...args),
}));

const { DetailsForm } = await import("./details-form");

const made = { id: "b1", status: "pending" };

function setup() {
  const onBooked = vi.fn();
  const onTaken = vi.fn();

  render(
    <DetailsForm
      slug="salon"
      serviceId="svc-1"
      startsAt="2027-01-11T04:15:00Z"
      onBooked={onBooked}
      onTaken={onTaken}
    />,
  );
  return { onBooked, onTaken };
}

async function fillIn(over: Partial<Record<string, string>> = {}) {
  const values = {
    "First name": "Sita",
    "Last name": "Rai",
    Email: "sita@example.com",
    Phone: "+977 9801234567",
    ...over,
  };
  for (const [label, value] of Object.entries(values)) {
    const field = screen.getByLabelText(label);
    await userEvent.clear(field);
    if (value) await userEvent.type(field, value);
  }
}

const submit = () =>
  userEvent.click(screen.getByRole("button", { name: "Book this time" }));

beforeEach(() => createBooking.mockReset());

describe("DetailsForm", () => {
  it("asks for every detail when sent empty, and books nothing", async () => {
    setup();

    await submit();

    for (const message of [
      "First name is required",
      "Last name is required",
      "Email is required",
      "Phone number is required",
    ]) {
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("ties each error to its field, for screen readers", async () => {
    setup();

    await submit();

    const email = screen.getByLabelText("Email");
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(email).toHaveAccessibleDescription("Email is required");
  });

  it("explains a bad email and phone number in words", async () => {
    setup();

    await fillIn({ Email: "nope", Phone: "123" });
    await submit();

    expect(
      await screen.findByText("Enter a valid email address"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Enter a phone number with 7 to 20 digits/),
    ).toBeInTheDocument();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("sends the details, trimmed, with the chosen service and time", async () => {
    createBooking.mockResolvedValue({ ok: true, booking: made });
    setup();

    await fillIn({ "First name": "  Sita  ", Email: " sita@example.com " });
    await submit();

    await waitFor(() => expect(createBooking).toHaveBeenCalledOnce());
    expect(createBooking).toHaveBeenCalledWith(
      "salon",
      "svc-1",
      "2027-01-11T04:15:00Z",
      {
        first_name: "Sita",
        last_name: "Rai",
        email: "sita@example.com",
        phone: "+977 9801234567",
      },
    );
  });

  it("hands the booking over once it is made", async () => {
    createBooking.mockResolvedValue({ ok: true, booking: made });
    const { onBooked, onTaken } = setup();

    await fillIn();
    await submit();

    await waitFor(() => expect(onBooked).toHaveBeenCalledExactlyOnceWith(made));
    expect(onTaken).not.toHaveBeenCalled();
  });

  it("shows that it is working, and cannot be sent twice meanwhile", async () => {
    let finish: (value: unknown) => void = () => {};
    createBooking.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    setup();

    await fillIn();
    await submit();

    const button = await screen.findByRole("button", { name: "Booking…" });
    expect(button).toBeDisabled();

    finish({ ok: true, booking: made });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Book this time" }),
      ).toBeEnabled(),
    );
    expect(createBooking).toHaveBeenCalledOnce();
  });

  it("reports a time someone else took, without showing an error here", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "taken",
      message: "That time is no longer available. Please pick another.",
    });
    const { onBooked, onTaken } = setup();

    await fillIn();
    await submit();

    await waitFor(() =>
      expect(onTaken).toHaveBeenCalledExactlyOnceWith(
        "That time is no longer available. Please pick another.",
      ),
    );
    expect(onBooked).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("puts the API's complaints under the right fields", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "invalid",
      message: "Please check your details.",
      fieldErrors: { email: "That email cannot be used" },
    });
    setup();

    await fillIn();
    await submit();

    expect(
      await screen.findByText("That email cannot be used"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows any other failure as a message and keeps what was typed", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "other",
      message: "Too many attempts. Please try again later.",
    });
    const { onBooked } = setup();

    await fillIn();
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Please try again later.",
    );
    expect(screen.getByLabelText("First name")).toHaveValue("Sita");
    expect(onBooked).not.toHaveBeenCalled();
  });

  it("clears an old failure when sent again", async () => {
    createBooking
      .mockResolvedValueOnce({ ok: false, reason: "other", message: "Boom." })
      .mockResolvedValueOnce({ ok: true, booking: made });
    setup();

    await fillIn();
    await submit();
    await screen.findByText("Boom.");
    await submit();

    await waitFor(() => expect(screen.queryByText("Boom.")).toBeNull());
  });

  it("uses the right keyboards and autofill hints on a phone", () => {
    setup();

    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "autocomplete",
      "email",
    );
    expect(screen.getByLabelText("Phone")).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText("First name")).toHaveAttribute(
      "autocomplete",
      "given-name",
    );
    expect(screen.getByLabelText("Last name")).toHaveAttribute(
      "autocomplete",
      "family-name",
    );
  });
});
