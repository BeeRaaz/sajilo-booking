// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createBusinessAction: vi.fn(),
  updateBusinessAction: vi.fn(),
}));
vi.mock("@/lib/dashboard/actions", () => actions);

const { BusinessForm } = await import("./business-form");

const BIZ = "11111111-1111-4111-8111-111111111111";
const zones = ["Asia/Kathmandu", "Europe/London", "UTC"];

const type = async (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  if (text) await userEvent.type(field, text);
};

beforeEach(() => {
  actions.createBusinessAction.mockReset();
  actions.updateBusinessAction.mockReset();
  actions.createBusinessAction.mockResolvedValue({ ok: false });
  actions.updateBusinessAction.mockResolvedValue({ ok: true });
});

describe("BusinessForm: creating", () => {
  beforeEach(() => {
    render(<BusinessForm timeZones={zones} />);
  });

  it("starts empty with a Create button", () => {
    expect(screen.getByLabelText("Business name")).toHaveValue("");
    expect(screen.getByLabelText("Time zone")).toHaveValue("");
    expect(
      screen.getByRole("button", { name: "Create business" }),
    ).toBeInTheDocument();
  });

  it("asks for both fields when sent empty, and sends nothing", async () => {
    await userEvent.click(
      screen.getByRole("button", { name: "Create business" }),
    );

    expect(
      await screen.findByText("Business name is required"),
    ).toBeInTheDocument();
    expect(screen.getByText("Time zone is required")).toBeInTheDocument();
    expect(actions.createBusinessAction).not.toHaveBeenCalled();
  });

  it("refuses an unknown time zone with an example", async () => {
    await type("Business name", "Lotus Salon");
    await type("Time zone", "Mars/Olympus");

    await userEvent.click(
      screen.getByRole("button", { name: "Create business" }),
    );

    expect(
      await screen.findByText(
        "Unknown time zone. Use a name like Asia/Kathmandu",
      ),
    ).toBeInTheDocument();
    expect(actions.createBusinessAction).not.toHaveBeenCalled();
  });

  it("sends the trimmed values to the create action", async () => {
    await type("Business name", "  Lotus Salon ");
    await type("Time zone", "Asia/Kathmandu");

    await userEvent.click(
      screen.getByRole("button", { name: "Create business" }),
    );

    await waitFor(() =>
      expect(actions.createBusinessAction).toHaveBeenCalledExactlyOnceWith({
        name: "Lotus Salon",
        timezone: "Asia/Kathmandu",
      }),
    );
    expect(actions.updateBusinessAction).not.toHaveBeenCalled();
  });

  it("suggests every time zone it was given", () => {
    const options = document.querySelectorAll("datalist#time-zones option");

    expect(Array.from(options).map((o) => o.getAttribute("value"))).toEqual(
      zones,
    );
    expect(screen.getByLabelText("Time zone")).toHaveAttribute(
      "list",
      "time-zones",
    );
  });

  it("fills in the visitor's own time zone on request", async () => {
    await userEvent.click(
      screen.getByRole("button", { name: "Use my time zone" }),
    );

    expect(screen.getByLabelText("Time zone")).toHaveValue(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });

  it("shows the API's complaint under the right field", async () => {
    actions.createBusinessAction.mockResolvedValue({
      ok: false,
      fieldErrors: { name: "Name already used" },
    });
    await type("Business name", "Lotus Salon");
    await type("Time zone", "UTC");

    await userEvent.click(
      screen.getByRole("button", { name: "Create business" }),
    );

    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(screen.getByLabelText("Business name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows a general failure as a message", async () => {
    actions.createBusinessAction.mockResolvedValue({
      ok: false,
      message: "Could not reach the server.",
    });
    await type("Business name", "Lotus Salon");
    await type("Time zone", "UTC");

    await userEvent.click(
      screen.getByRole("button", { name: "Create business" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server.",
    );
  });
});

describe("BusinessForm: editing", () => {
  beforeEach(() => {
    render(
      <BusinessForm
        timeZones={zones}
        businessId={BIZ}
        defaults={{ name: "Lotus Salon", timezone: "Asia/Kathmandu" }}
      />,
    );
  });

  it("starts with what the business has, and a Save button", () => {
    expect(screen.getByLabelText("Business name")).toHaveValue("Lotus Salon");
    expect(screen.getByLabelText("Time zone")).toHaveValue("Asia/Kathmandu");
    expect(
      screen.getByRole("button", { name: "Save changes" }),
    ).toBeInTheDocument();
  });

  it("sends changes to the update action for this business, and says it saved", async () => {
    await type("Business name", "Lotus Spa");

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(actions.updateBusinessAction).toHaveBeenCalledExactlyOnceWith(
        BIZ,
        {
          name: "Lotus Spa",
          timezone: "Asia/Kathmandu",
        },
      ),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Changes saved.",
    );
    expect(actions.createBusinessAction).not.toHaveBeenCalled();
  });

  it("hides the saved message again on the next save", async () => {
    let finish: (value: unknown) => void = () => {};
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("status");
    actions.updateBusinessAction.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    finish({ ok: true });
  });

  it("does not say it saved when the save failed", async () => {
    actions.updateBusinessAction.mockResolvedValue({
      ok: false,
      message: "Not found",
    });

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not found");
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });
});
