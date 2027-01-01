// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ deleteAvailabilityAction: vi.fn() }));
vi.mock("@/lib/dashboard/actions", () => actions);

const { DeleteWindowButton } = await import("./delete-window-button");

const BIZ = "11111111-1111-4111-8111-111111111111";
const WIN = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  actions.deleteAvailabilityAction.mockReset();
  actions.deleteAvailabilityAction.mockResolvedValue({ ok: true });
  render(
    <DeleteWindowButton
      businessId={BIZ}
      availabilityId={WIN}
      label="Remove Monday 09:00–17:00"
    />,
  );
});

describe("DeleteWindowButton", () => {
  it("is named for the window it removes, so screen readers can tell them apart", () => {
    expect(
      screen.getByRole("button", { name: "Remove Monday 09:00–17:00" }),
    ).toHaveTextContent("Remove");
  });

  it("removes that window of that business", async () => {
    await userEvent.click(screen.getByRole("button"));

    expect(actions.deleteAvailabilityAction).toHaveBeenCalledExactlyOnceWith(
      BIZ,
      WIN,
    );
  });

  it("shows why a removal failed", async () => {
    actions.deleteAvailabilityAction.mockResolvedValue({
      ok: false,
      message: "Availability window not found",
    });

    await userEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Availability window not found",
    );
  });

  it("has a plain fallback when the refusal has no message", async () => {
    actions.deleteAvailabilityAction.mockResolvedValue({ ok: false });

    await userEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
  });
});
