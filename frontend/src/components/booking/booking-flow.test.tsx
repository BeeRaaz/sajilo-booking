// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addDays,
  formatLongDate,
  MAX_DAYS_AHEAD,
  todayIn,
} from "@/lib/booking/dates";

const loadSlots = vi.fn();
const createBooking = vi.fn();
vi.mock("@/lib/booking/api", () => ({
  loadSlots: (...args: unknown[]) => loadSlots(...args),
  createBooking: (...args: unknown[]) => createBooking(...args),
}));

const { BookingFlow } = await import("./booking-flow");

const business = {
  name: "Lotus Salon",
  slug: "lotus-salon",
  timezone: "Asia/Kathmandu",
  services: [
    {
      id: "s-cut",
      name: "Haircut",
      description: null,
      duration: 30,
      price: "10.50",
    },
    {
      id: "s-col",
      name: "Colour",
      description: null,
      duration: 60,
      price: "40.00",
    },
  ],
};

const today = todayIn(business.timezone);
const DAY = addDays(today, 3);

// 09:00 and 09:15 in Kathmandu (UTC+5:45).
const nineAm = {
  starts_at: "2027-01-11T03:15:00Z",
  ends_at: "2027-01-11T03:45:00Z",
};
const nineFifteen = {
  starts_at: "2027-01-11T03:30:00Z",
  ends_at: "2027-01-11T04:00:00Z",
};
const booked = {
  id: "b1",
  service_id: "s-cut",
  status: "pending" as const,
  starts_at: nineAm.starts_at,
  ends_at: nineAm.ends_at,
  client_first_name: "Sita",
  client_last_name: "Rai",
  client_email: "sita@example.com",
  client_phone: "+977 9801234567",
  created_at: "2027-01-01T00:00:00Z",
};

const pickDay = (value: string) =>
  fireEvent.change(screen.getByLabelText("Day"), { target: { value } });
const pickService = (name: string) => userEvent.click(screen.getByText(name));
const times = () =>
  screen
    .queryAllByRole("button")
    .filter((b) => b.hasAttribute("aria-pressed"))
    .map((b) => b.textContent);

async function reachDetails() {
  render(<BookingFlow business={business} />);
  await pickService("Haircut");
  pickDay(DAY);
  await userEvent.click(await screen.findByRole("button", { name: "09:00" }));
  await screen.findByRole("heading", { name: "Your details" });
}

async function fillAndSubmit() {
  await userEvent.type(screen.getByLabelText("First name"), "Sita");
  await userEvent.type(screen.getByLabelText("Last name"), "Rai");
  await userEvent.type(screen.getByLabelText("Email"), "sita@example.com");
  await userEvent.type(screen.getByLabelText("Phone"), "+977 9801234567");
  await userEvent.click(screen.getByRole("button", { name: "Book this time" }));
}

beforeEach(() => {
  loadSlots.mockReset();
  createBooking.mockReset();
  loadSlots.mockResolvedValue({ ok: true, slots: [nineAm, nineFifteen] });
});

describe("BookingFlow: the steps", () => {
  it("starts with only the services", () => {
    render(<BookingFlow business={business} />);

    expect(
      screen.getByRole("group", { name: "Choose a service" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Pick a day")).toBeNull();
    expect(screen.queryByText("Pick a time")).toBeNull();
    expect(screen.queryByText("Your details")).toBeNull();
    expect(loadSlots).not.toHaveBeenCalled();
  });

  it("asks for a day once a service is chosen, within the booking window, in the business's zone", async () => {
    render(<BookingFlow business={business} />);

    await pickService("Haircut");

    const day = screen.getByLabelText("Day");
    expect(day).toHaveAttribute("min", today);
    expect(day).toHaveAttribute("max", addDays(today, MAX_DAYS_AHEAD));
    expect(
      screen.getByText("Times are in Asia/Kathmandu time."),
    ).toBeInTheDocument();
    expect(loadSlots).not.toHaveBeenCalled();
  });

  it("looks up free times for that service and day", async () => {
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);

    expect(
      await screen.findByRole("button", { name: "09:00" }),
    ).toBeInTheDocument();
    expect(loadSlots).toHaveBeenCalledExactlyOnceWith(
      "lotus-salon",
      "s-cut",
      DAY,
    );
    expect(times()).toEqual(["09:00", "09:15"]);
  });

  it("shows the loading message while it waits", async () => {
    loadSlots.mockReturnValue(new Promise(() => {}));
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);

    expect(await screen.findByText("Loading free times…")).toBeInTheDocument();
  });

  it("asks again when the day changes, and again when the service changes", async () => {
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);
    await screen.findByRole("button", { name: "09:00" });
    pickDay(addDays(DAY, 1));
    await waitFor(() => expect(loadSlots).toHaveBeenCalledTimes(2));
    await pickService("Colour");
    await waitFor(() => expect(loadSlots).toHaveBeenCalledTimes(3));

    expect(loadSlots).toHaveBeenLastCalledWith(
      "lotus-salon",
      "s-col",
      addDays(DAY, 1),
    );
  });

  it("shows the details form with a summary once a time is chosen", async () => {
    await reachDetails();

    expect(
      screen.getByText(`Haircut on ${formatLongDate(DAY)} at 09:00`),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("First name")).toBeInTheDocument();
  });

  it("clears the chosen time and the form when the service changes", async () => {
    await reachDetails();

    await pickService("Colour");

    await waitFor(() => expect(screen.queryByText("Your details")).toBeNull());
  });

  it("clears the chosen time and the form when the day changes", async () => {
    await reachDetails();

    pickDay(addDays(DAY, 1));

    await waitFor(() => expect(screen.queryByText("Your details")).toBeNull());
  });

  it("starts the form clean for a different time", async () => {
    await reachDetails();
    await userEvent.type(screen.getByLabelText("First name"), "Sita");

    await userEvent.click(screen.getByRole("button", { name: "09:15" }));

    expect(screen.getByLabelText("First name")).toHaveValue("");
  });
});

describe("BookingFlow: days that cannot be booked", () => {
  it.each([
    ["a day in the past", addDays(today, -1)],
    ["a day too far ahead", addDays(today, MAX_DAYS_AHEAD + 1)],
  ])("explains %s and asks the API nothing", async (_name, value) => {
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(value);

    expect(
      await screen.findByText(/^Choose a day from .* to .*\.$/),
    ).toBeInTheDocument();
    expect(loadSlots).not.toHaveBeenCalled();
    expect(screen.queryByText("Pick a time")).toBeNull();
  });

  it("accepts the last day of the window", async () => {
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(addDays(today, MAX_DAYS_AHEAD));

    await screen.findByRole("button", { name: "09:00" });
  });

  it("shows a day with no free times as such", async () => {
    loadSlots.mockResolvedValue({ ok: true, slots: [] });
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);

    expect(await screen.findByText(/No free times on/)).toBeInTheDocument();
    expect(screen.queryByText("Your details")).toBeNull();
  });
});

describe("BookingFlow: when loading times fails", () => {
  it("shows the reason and lets the visitor try again", async () => {
    loadSlots.mockResolvedValueOnce({
      ok: false,
      message: "Could not reach the server.",
    });
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("button", { name: "09:00" }),
    ).toBeInTheDocument();
    expect(loadSlots).toHaveBeenCalledTimes(2);
  });

  it("never lets a slow, outdated answer replace a newer one", async () => {
    let answerFirst: (value: unknown) => void = () => {};
    loadSlots
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce({ ok: true, slots: [nineFifteen] });
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);
    await pickService("Colour");
    expect(
      await screen.findByRole("button", { name: "09:15" }),
    ).toBeInTheDocument();

    answerFirst({ ok: true, slots: [nineAm] });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(times()).toEqual(["09:15"]);
  });

  it("does not let an outdated failure replace a newer answer either", async () => {
    let failFirst: (value: unknown) => void = () => {};
    loadSlots
      .mockReturnValueOnce(new Promise((resolve) => (failFirst = resolve)))
      .mockResolvedValueOnce({ ok: true, slots: [nineAm] });
    render(<BookingFlow business={business} />);

    await pickService("Haircut");
    pickDay(DAY);
    await pickService("Colour");
    await screen.findByRole("button", { name: "09:00" });

    failFirst({ ok: false, message: "Old failure" });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByText("Old failure")).toBeNull();
    expect(times()).toEqual(["09:00"]);
  });
});

describe("BookingFlow: booking", () => {
  it("shows the confirmation once booked", async () => {
    createBooking.mockResolvedValue({ ok: true, booking: booked });
    await reachDetails();

    await fillAndSubmit();

    expect(
      await screen.findByRole("heading", { name: "Booking received" }),
    ).toBeInTheDocument();
    expect(screen.getByText("09:00–09:30")).toBeInTheDocument();
    expect(screen.queryByText("Your details")).toBeNull();
    expect(screen.queryByText("Choose a service")).toBeNull();
    expect(createBooking).toHaveBeenCalledExactlyOnceWith(
      "lotus-salon",
      "s-cut",
      nineAm.starts_at,
      {
        first_name: "Sita",
        last_name: "Rai",
        email: "sita@example.com",
        phone: "+977 9801234567",
      },
    );
  });

  it("starts again from the confirmation with nothing selected", async () => {
    createBooking.mockResolvedValue({ ok: true, booking: booked });
    await reachDetails();
    await fillAndSubmit();
    await userEvent.click(
      await screen.findByRole("button", { name: "Book another time" }),
    );

    expect(
      screen.getByRole("group", { name: "Choose a service" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    expect(screen.queryByText("Pick a day")).toBeNull();
  });

  it("when the time was just taken: says so, refreshes the times and closes the form", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "taken",
      message: "That time is no longer available. Please pick another.",
    });
    await reachDetails();
    loadSlots.mockResolvedValue({ ok: true, slots: [nineFifteen] });

    await fillAndSubmit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "no longer available",
    );
    await waitFor(() => expect(times()).toEqual(["09:15"]));
    expect(screen.queryByText("Your details")).toBeNull();
    expect(loadSlots).toHaveBeenCalledTimes(2);
  });

  it("drops that notice as soon as a new time is chosen", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "taken",
      message: "That time is no longer available. Please pick another.",
    });
    await reachDetails();
    loadSlots.mockResolvedValue({ ok: true, slots: [nineFifteen] });
    await fillAndSubmit();
    await screen.findByRole("alert");

    await userEvent.click(await screen.findByRole("button", { name: "09:15" }));

    expect(screen.queryByText(/no longer available/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Your details" }),
    ).toBeInTheDocument();
  });

  it("keeps the form and what was typed after any other failure", async () => {
    createBooking.mockResolvedValue({
      ok: false,
      reason: "other",
      message: "Try later.",
    });
    await reachDetails();

    await fillAndSubmit();

    expect(await screen.findByText("Try later.")).toBeInTheDocument();
    expect(screen.getByLabelText("Last name")).toHaveValue("Rai");
    expect(loadSlots).toHaveBeenCalledOnce();
  });
});
