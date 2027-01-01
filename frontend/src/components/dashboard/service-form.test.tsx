// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  createServiceAction: vi.fn(),
  updateServiceAction: vi.fn(),
}));
vi.mock("@/lib/dashboard/actions", () => actions);

const { ServiceForm } = await import("./service-form");

const BIZ = "11111111-1111-4111-8111-111111111111";
const SVC = "22222222-2222-4222-8222-222222222222";

const type = async (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  if (text) await userEvent.type(field, text);
};

beforeEach(() => {
  actions.createServiceAction.mockReset();
  actions.updateServiceAction.mockReset();
  actions.createServiceAction.mockResolvedValue({ ok: false });
  actions.updateServiceAction.mockResolvedValue({ ok: true });
});

describe("ServiceForm: adding", () => {
  beforeEach(() => {
    render(<ServiceForm businessId={BIZ} />);
  });

  it("has no 'offered' switch: a new service is always on", () => {
    expect(screen.queryByLabelText("Offered to clients")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Add service" }),
    ).toBeInTheDocument();
  });

  it("asks for a name, length and price when sent empty", async () => {
    await userEvent.click(screen.getByRole("button", { name: "Add service" }));

    expect(
      await screen.findByText("Service name is required"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter the length in whole minutes"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/price/i, { selector: "[role=alert]" }),
    ).toBeInTheDocument();
    expect(actions.createServiceAction).not.toHaveBeenCalled();
  });

  it.each([
    ["Length (minutes)", "abc"],
    ["Length (minutes)", "0"],
    ["Length (minutes)", "1441"],
    ["Length (minutes)", "12.5"],
    ["Price", "ten"],
    ["Price", "-5"],
    ["Price", "1.234"],
  ])("refuses %s of %j", async (label, value) => {
    await type("Service name", "Haircut");
    await type("Length (minutes)", "30");
    await type("Price", "10");
    await type(label, value);

    await userEvent.click(screen.getByRole("button", { name: "Add service" }));

    await waitFor(() =>
      expect(screen.getByLabelText(label)).toHaveAttribute(
        "aria-invalid",
        "true",
      ),
    );
    expect(actions.createServiceAction).not.toHaveBeenCalled();
  });

  it("sends the length and price as typed, for the server to convert", async () => {
    await type("Service name", "Haircut");
    await type("Description (optional)", "Wash and cut");
    await type("Length (minutes)", "45");
    await type("Price", "10.50");

    await userEvent.click(screen.getByRole("button", { name: "Add service" }));

    await waitFor(() =>
      expect(actions.createServiceAction).toHaveBeenCalledOnce(),
    );
    expect(actions.createServiceAction).toHaveBeenCalledWith(BIZ, {
      name: "Haircut",
      description: "Wash and cut",
      duration: "45",
      price: "10.50",
      is_active: true,
    });
    expect(actions.updateServiceAction).not.toHaveBeenCalled();
  });

  it("puts the API's complaint under the right field", async () => {
    actions.createServiceAction.mockResolvedValue({
      ok: false,
      fieldErrors: { name: "You already have a service with that name" },
    });
    await type("Service name", "Haircut");
    await type("Length (minutes)", "30");
    await type("Price", "10");

    await userEvent.click(screen.getByRole("button", { name: "Add service" }));

    expect(
      await screen.findByText("You already have a service with that name"),
    ).toBeInTheDocument();
  });
});

describe("ServiceForm: editing", () => {
  const defaults = {
    name: "Haircut",
    description: "Wash and cut",
    duration: "30",
    price: "10.50",
    is_active: true,
  };

  beforeEach(() => {
    render(
      <ServiceForm businessId={BIZ} serviceId={SVC} defaults={defaults} />,
    );
  });

  it("starts with what the service has", () => {
    expect(screen.getByLabelText("Service name")).toHaveValue("Haircut");
    expect(screen.getByLabelText("Length (minutes)")).toHaveValue("30");
    expect(screen.getByLabelText("Price")).toHaveValue("10.50");
    expect(screen.getByLabelText("Offered to clients")).toBeChecked();
  });

  it("can hide a service without deleting it", async () => {
    await userEvent.click(screen.getByLabelText("Offered to clients"));

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(actions.updateServiceAction).toHaveBeenCalledOnce(),
    );
    expect(actions.updateServiceAction).toHaveBeenCalledWith(BIZ, SVC, {
      ...defaults,
      is_active: false,
    });
    expect(actions.createServiceAction).not.toHaveBeenCalled();
  });

  it("says it saved", async () => {
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Changes saved.",
    );
  });

  it("does not say it saved when it did not", async () => {
    actions.updateServiceAction.mockResolvedValue({
      ok: false,
      message: "Not found",
    });

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not found");
    expect(screen.queryByText("Changes saved.")).toBeNull();
  });
});
