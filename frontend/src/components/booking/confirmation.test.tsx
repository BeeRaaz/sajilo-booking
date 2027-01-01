// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Confirmation } from "./confirmation";

const booking = {
  id: "b1",
  service_id: "s1",
  status: "pending" as const,
  starts_at: "2027-01-11T04:15:00Z",
  ends_at: "2027-01-11T04:45:00Z",
  client_first_name: "Sita",
  client_last_name: "Rai",
  client_email: "sita@example.com",
  client_phone: "+977 9801234567",
  created_at: "2027-01-01T00:00:00Z",
};

function setup(onBookAnother = vi.fn()) {
  render(
    <Confirmation
      booking={booking}
      businessName="Lotus Salon"
      serviceName="Haircut"
      timeZone="Asia/Kathmandu"
      onBookAnother={onBookAnother}
    />,
  );
  return onBookAnother;
}

describe("Confirmation", () => {
  it("announces the booking and what was booked, on the business's clock", () => {
    setup();

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Booking received" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Haircut")).toBeInTheDocument();
    expect(screen.getByText("Mon 11 Jan 2027")).toBeInTheDocument();
    expect(screen.getByText("10:00–10:30")).toBeInTheDocument();
    expect(screen.getByText("Sita Rai")).toBeInTheDocument();
  });

  it("is honest that the business still has to confirm", () => {
    setup();

    expect(
      screen.getByText(/Lotus Salon will confirm your booking/),
    ).toHaveTextContent("It is not final until they do");
  });

  it("mentions the phone number they may be called on", () => {
    setup();

    expect(screen.getByText(/\+977 9801234567/)).toBeInTheDocument();
  });

  it("does not show the email back on screen", () => {
    setup();

    expect(screen.queryByText(/sita@example.com/)).toBeNull();
  });

  it("lets the client start over", async () => {
    const onBookAnother = setup();

    await userEvent.click(
      screen.getByRole("button", { name: "Book another time" }),
    );

    expect(onBookAnother).toHaveBeenCalledOnce();
  });
});
