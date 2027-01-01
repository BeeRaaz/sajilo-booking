// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ createAvailabilityAction: vi.fn() }));
vi.mock("@/lib/dashboard/actions", () => actions);

const { AvailabilityForm } = await import("./availability-form");

const BIZ = "11111111-1111-4111-8111-111111111111";
const add = () =>
  userEvent.click(screen.getByRole("button", { name: "Add hours" }));
const setTime = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  actions.createAvailabilityAction.mockReset();
  actions.createAvailabilityAction.mockResolvedValue({ ok: true });
  render(<AvailabilityForm businessId={BIZ} />);
});

describe("AvailabilityForm", () => {
  it("offers all seven days, Monday first, and a sensible default window", () => {
    const days = screen.getAllByRole("option").map((o) => o.textContent);

    expect(days).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(screen.getByLabelText("Day")).toHaveValue("monday");
    expect(screen.getByLabelText("Opens")).toHaveValue("09:00");
    expect(screen.getByLabelText("Closes")).toHaveValue("17:00");
  });

  it("sends the window as chosen, for this business", async () => {
    await userEvent.selectOptions(screen.getByLabelText("Day"), "friday");
    setTime("Opens", "10:30");
    setTime("Closes", "15:45");

    await add();

    await waitFor(() =>
      expect(actions.createAvailabilityAction).toHaveBeenCalledExactlyOnceWith(
        BIZ,
        {
          day_of_week: "friday",
          start_time: "10:30",
          end_time: "15:45",
        },
      ),
    );
  });

  it("refuses a window that ends before it starts, and sends nothing", async () => {
    setTime("Opens", "18:00");
    setTime("Closes", "09:00");

    await add();

    expect(
      await screen.findByText("End time must be after the start time"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Closes")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(actions.createAvailabilityAction).not.toHaveBeenCalled();
  });

  it("refuses a missing time in words", async () => {
    setTime("Opens", "");

    await add();

    expect(
      await screen.findByText("Start time must be a time like 09:30"),
    ).toBeInTheDocument();
    expect(actions.createAvailabilityAction).not.toHaveBeenCalled();
  });

  it("shows the API's refusal, such as an overlap, as a message", async () => {
    actions.createAvailabilityAction.mockResolvedValue({
      ok: false,
      message: "This window overlaps an existing window on the same day.",
    });

    await add();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "overlaps an existing window",
    );
  });

  it("puts the API's complaint about a time under that field", async () => {
    actions.createAvailabilityAction.mockResolvedValue({
      ok: false,
      fieldErrors: { end_time: "end_time must be a whole minute" },
    });

    await add();

    expect(
      await screen.findByText("end_time must be a whole minute"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Closes")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("clears an old failure on the next try", async () => {
    actions.createAvailabilityAction
      .mockResolvedValueOnce({ ok: false, message: "Overlap." })
      .mockResolvedValueOnce({ ok: true });

    await add();
    await screen.findByText("Overlap.");
    await add();

    await waitFor(() => expect(screen.queryByText("Overlap.")).toBeNull());
  });

  it("uses time inputs that step by the minute", () => {
    expect(screen.getByLabelText("Opens")).toHaveAttribute("type", "time");
    expect(screen.getByLabelText("Opens")).toHaveAttribute("step", "60");
  });
});
