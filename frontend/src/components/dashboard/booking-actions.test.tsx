// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BookingStatus } from "@/lib/dashboard/bookings";

const actions = vi.hoisted(() => ({ changeBookingStatusAction: vi.fn() }));
vi.mock("@/lib/dashboard/actions", () => actions);

const { BookingActions } = await import("./booking-actions");

const BIZ = "11111111-1111-4111-8111-111111111111";
const BOOKING = "44444444-4444-4444-8444-444444444444";

const show = (status: BookingStatus) =>
  render(
    <BookingActions businessId={BIZ} bookingId={BOOKING} status={status} />,
  );
const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

beforeEach(() => {
  actions.changeBookingStatusAction.mockReset();
  actions.changeBookingStatusAction.mockResolvedValue({ ok: true });
});

describe("BookingActions", () => {
  it.each([
    ["pending", ["Confirm", "Cancel booking"]],
    ["confirmed", ["Mark completed", "Cancel booking"]],
    ["completed", []],
    ["cancelled", []],
  ] as const)("offers a %s booking exactly %j", (status, expected) => {
    show(status);

    expect(buttons()).toEqual(expected);
  });

  it("renders nothing at all for a finished booking", () => {
    const { container } = render(
      <BookingActions
        businessId={BIZ}
        bookingId={BOOKING}
        status="completed"
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["pending", "Confirm", "confirmed"],
    ["pending", "Cancel booking", "cancelled"],
    ["confirmed", "Mark completed", "completed"],
    ["confirmed", "Cancel booking", "cancelled"],
  ] as const)("a %s booking: '%s' asks for %s", async (status, label, next) => {
    show(status);

    await userEvent.click(screen.getByRole("button", { name: label }));

    expect(actions.changeBookingStatusAction).toHaveBeenCalledExactlyOnceWith(
      BIZ,
      BOOKING,
      next,
    );
  });

  it("cannot be clicked twice while the change is in flight", async () => {
    let finish: (value: unknown) => void = () => {};
    actions.changeBookingStatusAction.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    show("pending");

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled(),
    );
    expect(
      screen.getByRole("button", { name: "Cancel booking" }),
    ).toBeDisabled();

    finish({ ok: true });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled(),
    );
  });

  it("explains a refused change, such as one made elsewhere in the meantime", async () => {
    actions.changeBookingStatusAction.mockResolvedValue({
      ok: false,
      message: "A cancelled booking cannot be changed to confirmed",
    });
    show("pending");

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A cancelled booking cannot be changed to confirmed",
    );
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });

  it("uses a plain fallback message when the refusal has none", async () => {
    actions.changeBookingStatusAction.mockResolvedValue({ ok: false });
    show("pending");

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
  });

  it("clears an old error when another change is tried", async () => {
    actions.changeBookingStatusAction
      .mockResolvedValueOnce({ ok: false, message: "Nope." })
      .mockResolvedValueOnce({ ok: true });
    show("pending");

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await screen.findByText("Nope.");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(screen.queryByText("Nope.")).toBeNull());
  });
});
