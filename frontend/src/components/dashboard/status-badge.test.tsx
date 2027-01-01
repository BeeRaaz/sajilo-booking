// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BOOKING_STATUSES } from "@/lib/dashboard/bookings";

import { StatusBadge } from "./status-badge";

describe("StatusBadge", () => {
  it.each(BOOKING_STATUSES)("says %s in words", (status) => {
    render(<StatusBadge status={status} />);

    expect(
      screen.getByText(status[0].toUpperCase() + status.slice(1)),
    ).toBeInTheDocument();
  });

  it("does not rely on colour alone: every status has its own wording", () => {
    const words = BOOKING_STATUSES.map((status) => {
      const { container, unmount } = render(<StatusBadge status={status} />);
      const text = container.textContent;
      unmount();
      return text;
    });

    expect(new Set(words).size).toBe(BOOKING_STATUSES.length);
  });
});
