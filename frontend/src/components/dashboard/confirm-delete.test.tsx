// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDelete } from "./confirm-delete";

function setup(action = vi.fn().mockResolvedValue({ ok: false })) {
  render(
    <ConfirmDelete
      summary="Delete this service…"
      warning="This cannot be undone."
      confirmLabel="Yes, delete this service"
      action={action}
    />,
  );
  return action;
}

describe("ConfirmDelete", () => {
  it("does nothing until the visitor confirms, even if they open it", async () => {
    const action = setup();

    await userEvent.click(screen.getByText("Delete this service…"));

    expect(action).not.toHaveBeenCalled();
    expect(screen.getByText("This cannot be undone.")).toBeInTheDocument();
  });

  it("deletes only after the second, deliberate click", async () => {
    const action = setup();

    await userEvent.click(screen.getByText("Delete this service…"));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );

    expect(action).toHaveBeenCalledOnce();
  });

  it("starts closed", () => {
    setup();

    expect(
      screen.getByText("Delete this service…").closest("details"),
    ).not.toHaveAttribute("open");
  });

  it("shows the reason when the delete is refused, and stays put", async () => {
    const action = setup(
      vi.fn().mockResolvedValue({
        ok: false,
        message: "This service has bookings and cannot be deleted.",
      }),
    );

    await userEvent.click(screen.getByText("Delete this service…"));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "has bookings and cannot be deleted",
    );
    expect(action).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    ).toBeEnabled();
  });

  it("has a plain fallback when the refusal has no message", async () => {
    setup();

    await userEvent.click(screen.getByText("Delete this service…"));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
  });

  it("cannot be sent twice while deleting", async () => {
    let finish: (value: unknown) => void = () => {};
    const action = setup(
      vi.fn().mockReturnValue(new Promise((resolve) => (finish = resolve))),
    );

    await userEvent.click(screen.getByText("Delete this service…"));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );

    const busy = await screen.findByRole("button", { name: "Deleting…" });
    expect(busy).toBeDisabled();
    await userEvent.click(busy);
    expect(action).toHaveBeenCalledOnce();

    finish({ ok: false, message: "Failed." });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Failed."),
    );
  });

  it("clears an old error on the next attempt", async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, message: "First failure." })
      .mockResolvedValueOnce({ ok: false, message: "Second failure." });
    setup(action);

    await userEvent.click(screen.getByText("Delete this service…"));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );
    await screen.findByText("First failure.");
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete this service" }),
    );

    await screen.findByText("Second failure.");
    expect(screen.queryByText("First failure.")).toBeNull();
  });
});
