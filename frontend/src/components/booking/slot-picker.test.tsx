// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SlotPicker, type SlotsState } from "./slot-picker";

const slot = (startsAt: string) => ({
  starts_at: startsAt,
  ends_at: startsAt,
});

function setup(state: SlotsState, selected: string | null = null) {
  const onSelect = vi.fn();
  const onRetry = vi.fn();

  render(
    <SlotPicker
      state={state}
      date="2027-01-11"
      timeZone="Asia/Kathmandu"
      selected={selected}
      onSelect={onSelect}
      onRetry={onRetry}
    />,
  );
  return { onSelect, onRetry };
}

describe("SlotPicker", () => {
  it("shows nothing before a service and day are chosen", () => {
    const { container } = render(
      <SlotPicker
        state={{ status: "idle" }}
        date=""
        timeZone="UTC"
        selected={null}
        onSelect={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("says it is loading, politely", () => {
    setup({ status: "loading" });

    expect(screen.getByRole("status")).toHaveTextContent("Loading free times…");
  });

  it("shows a failure as an alert with a way to try again", async () => {
    const { onRetry } = setup({ status: "error", message: "Could not reach." });

    expect(screen.getByRole("alert")).toHaveTextContent("Could not reach.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("tells the visitor a day has no free times, naming the day", () => {
    setup({ status: "ready", slots: [] });

    expect(screen.getByRole("status")).toHaveTextContent(
      "No free times on Monday 11 January 2027. Please try another day.",
    );
  });

  it("lists the times on the business's own clock", () => {
    setup({
      status: "ready",
      slots: [slot("2027-01-11T03:15:00Z"), slot("2027-01-11T03:30:00Z")],
    });

    const group = screen.getByRole("group", {
      name: "Free times on Monday 11 January 2027",
    });
    expect(
      Array.from(group.querySelectorAll("button")).map((b) => b.textContent),
    ).toEqual(["09:00", "09:15"]);
  });

  it("reports which time was chosen", async () => {
    const first = slot("2027-01-11T03:15:00Z");
    const { onSelect } = setup({ status: "ready", slots: [first] });

    await userEvent.click(screen.getByRole("button", { name: "09:00" }));

    expect(onSelect).toHaveBeenCalledWith(first);
  });

  it("marks only the chosen time as pressed", () => {
    setup(
      {
        status: "ready",
        slots: [slot("2027-01-11T03:15:00Z"), slot("2027-01-11T03:30:00Z")],
      },
      "2027-01-11T03:30:00Z",
    );

    expect(screen.getByRole("button", { name: "09:00" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "09:15" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
