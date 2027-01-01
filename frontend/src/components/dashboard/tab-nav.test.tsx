// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ usePathname: vi.fn() }));
vi.mock("next/navigation", () => navigation);

const { TabNav } = await import("./tab-nav");

const base = "/dashboard/businesses/b1";
const tabs = [
  { href: base, label: "Details" },
  { href: `${base}/services`, label: "Services" },
  { href: `${base}/bookings`, label: "Bookings" },
];

function at(pathname: string) {
  navigation.usePathname.mockReturnValue(pathname);
  render(<TabNav tabs={tabs} label="Salon sections" />);
  return screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
}

beforeEach(() => navigation.usePathname.mockReset());

describe("TabNav", () => {
  it("is a labelled navigation with a link per tab", () => {
    at(base);

    expect(
      screen.getByRole("navigation", { name: "Salon sections" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link").map((l) => l.getAttribute("href")),
    ).toEqual(tabs.map((t) => t.href));
  });

  it("marks the first tab only on its exact page", () => {
    expect(at(base)).toEqual(["Details"]);
  });

  it("does not keep the first tab marked on its sub pages", () => {
    expect(at(`${base}/services`)).toEqual(["Services"]);
  });

  it("keeps a tab marked on its own sub pages", () => {
    expect(at(`${base}/services/new`)).toEqual(["Services"]);
    expect(at(`${base}/bookings/anything/deeper`)).toContain("Bookings");
  });

  it("does not confuse a tab with a path that merely starts the same way", () => {
    expect(at(`${base}/services-extra`)).toEqual([]);
  });

  it("marks nothing on an unrelated page", () => {
    expect(at("/dashboard")).toEqual([]);
  });
});
