// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ServicePicker } from "./service-picker";

const services = [
  {
    id: "s1",
    name: "Haircut",
    description: "Wash, cut and style",
    duration: 30,
    price: "10.50",
  },
  { id: "s2", name: "Colour", description: null, duration: 90, price: "40.00" },
];

describe("ServicePicker", () => {
  it("offers every service as one choice in a labelled group", () => {
    render(
      <ServicePicker
        services={services}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("group", { name: "Choose a service" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("shows length and price, and the description when there is one", () => {
    render(
      <ServicePicker
        services={services}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByText("30 min · 10.50")).toBeInTheDocument();
    expect(screen.getByText("1 h 30 min · 40.00")).toBeInTheDocument();
    expect(screen.getByText("Wash, cut and style")).toBeInTheDocument();
  });

  it("starts with nothing chosen", () => {
    render(
      <ServicePicker
        services={services}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });

  it("marks the chosen service", () => {
    render(
      <ServicePicker services={services} selectedId="s2" onSelect={vi.fn()} />,
    );

    expect(screen.getByRole("radio", { name: /Colour/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Haircut/ })).not.toBeChecked();
  });

  it("reports the id of the service clicked", async () => {
    const onSelect = vi.fn();
    render(
      <ServicePicker
        services={services}
        selectedId={null}
        onSelect={onSelect}
      />,
    );

    await userEvent.click(screen.getByText("Haircut"));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("s1");
  });

  it("can be chosen with the keyboard", async () => {
    const onSelect = vi.fn();
    render(
      <ServicePicker
        services={services}
        selectedId={null}
        onSelect={onSelect}
      />,
    );

    await userEvent.tab();
    await userEvent.keyboard(" ");

    expect(onSelect).toHaveBeenCalledWith("s1");
  });
});
