import { describe, expect, it } from "vitest";

import {
  filterSettings,
  pages,
  visiblePages,
  DEV_PAGE_LABEL,
  STORYTELLING_PAGE_LABEL,
  DASHBOARD_SERVER_PAGE_LABEL,
} from "./pages";

function settingsHrefs(input: ReturnType<typeof visiblePages>): string[] {
  const settings = input.find((page) => page.label === "settings");
  return (settings?.items ?? []).map((item) => item.href ?? "");
}

describe("visiblePages", () => {
  it("shows only the work board BOARD_MODULE names, and neither before the config loads", () => {
    const boards = (module: string | null) =>
      visiblePages(false, false, false, module)
        .map((p) => p.label)
        .filter((l) => l === "kanban" || l === "trips");
    expect(boards("")).toEqual(["kanban", "trips"]);
    expect(boards("trips")).toEqual(["trips"]);
    expect(boards("kanban")).toEqual(["kanban"]);
    expect(boards(null)).toEqual([]);
  });

  it("shows only the dashboards DASHBOARD_MODULE names, and neither before the config loads", () => {
    const dashboards = (module: string | null) =>
      visiblePages(false, false, true, "", module)
        .map((p) => p.label)
        .filter((l) => l === "home" || l === DASHBOARD_SERVER_PAGE_LABEL);
    expect(dashboards("")).toEqual([DASHBOARD_SERVER_PAGE_LABEL, "home"]);
    expect(dashboards("server")).toEqual([DASHBOARD_SERVER_PAGE_LABEL]);
    expect(dashboards("legacy")).toEqual(["home"]);
    expect(dashboards(null)).toEqual([]);
  });

  it("shows My tasks, Where is my load and Collaborators only with the kanban model", () => {
    const legacy = (module: string | null) =>
      visiblePages(false, false, false, module)
        .map((p) => p.label)
        .filter((l) =>
          ["tasks", "whereIsMyLoad", "collaboratorsManagement"].includes(l)
        );
    const all = ["tasks", "collaboratorsManagement", "whereIsMyLoad"];
    expect(legacy("")).toEqual(all);
    expect(legacy("kanban")).toEqual(all);
    expect(legacy("trips")).toEqual([]);
    expect(legacy(null)).toEqual([]);
  });

  it("hides the Dev section unless dev tools are on", () => {
    expect(
      visiblePages(false, false, false).some((p) => p.label === DEV_PAGE_LABEL)
    ).toBe(false);
    expect(
      visiblePages(true, false, false).some((p) => p.label === DEV_PAGE_LABEL)
    ).toBe(true);
  });

  it("hides Storytelling unless storytelling testing is on", () => {
    expect(
      visiblePages(false, false, false).some(
        (p) => p.label === STORYTELLING_PAGE_LABEL
      )
    ).toBe(false);
    expect(
      visiblePages(false, true, false).some(
        (p) => p.label === STORYTELLING_PAGE_LABEL
      )
    ).toBe(true);
  });

  it("hides the dashboard workspace unless ENABLE_DASHBOARD_SERVER is on", () => {
    expect(
      visiblePages(false, false, false).some(
        (p) => p.label === DASHBOARD_SERVER_PAGE_LABEL
      )
    ).toBe(false);
    expect(
      visiblePages(false, false, true).some(
        (p) => p.label === DASHBOARD_SERVER_PAGE_LABEL
      )
    ).toBe(true);
  });
});

describe("filterSettings", () => {
  it("hides Platform and Products from anyone who does not hold PLATFORM_OWNER", () => {
    const filtered = filterSettings(pages, {
      harness: true,
      platformOwner: false,
      trainer: true,
      gps: true,
      fleet: true,
    });

    expect(settingsHrefs(filtered)).not.toContain("/users/settings/platform");
    expect(settingsHrefs(filtered)).not.toContain("/users/settings/products");
    expect(settingsHrefs(filtered)).toContain("/users/settings/harness");
  });

  it("hides Harness when its deployment flag is off", () => {
    const filtered = filterSettings(pages, {
      harness: false,
      platformOwner: true,
      trainer: true,
      gps: true,
      fleet: true,
    });

    expect(settingsHrefs(filtered)).not.toContain("/users/settings/harness");
    expect(settingsHrefs(filtered)).toContain("/users/settings/platform");
  });

  it("hides both when neither gate is open", () => {
    const filtered = filterSettings(pages, {
      harness: false,
      platformOwner: false,
      trainer: false,
      gps: false,
      fleet: false,
    });

    expect(settingsHrefs(filtered)).toEqual([
      "/users/settings/organizations",
      "/users/settings/team",
      "/users/settings/symptoms",
      "/users/settings/trips",
      "/users/settings/communications",
      "/users/settings/selectables",
      "/users/settings/contact-book",
      "/users/settings/data-sources",
      "/users/settings/credentials",
      "/users/settings/connections",
    ]);
  });

  it("puts Platform above Organizations", () => {
    const hrefs = settingsHrefs(pages);

    expect(hrefs.indexOf("/users/settings/platform")).toBe(0);
    expect(hrefs.indexOf("/users/settings/platform")).toBeLessThan(
      hrefs.indexOf("/users/settings/organizations")
    );
  });

  it("leaves every entry in place when both gates are open", () => {
    const filtered = filterSettings(pages, {
      harness: true,
      platformOwner: true,
      trainer: true,
      gps: true,
      fleet: true,
    });

    expect(settingsHrefs(filtered)).toEqual(settingsHrefs(pages));
  });

  it("offers the learning workspace to trainers only", () => {
    const gates = {
      harness: true,
      platformOwner: true,
      gps: true,
      fleet: true,
    };
    expect(
      settingsHrefs(filterSettings(pages, { ...gates, trainer: true }))
    ).toContain("/harness/learning");
    expect(
      settingsHrefs(filterSettings(pages, { ...gates, trainer: false }))
    ).not.toContain("/harness/learning");
  });

  it("keeps only the job console and Settings, with the platform's entries, in the platform scope", () => {
    const filtered = filterSettings(pages, {
      harness: true,
      platformOwner: true,
      trainer: true,
      gps: true,
      fleet: true,
      platformScope: true,
    });
    expect(filtered.map((page) => page.label)).toEqual([
      "integrations",
      "settings",
    ]);
    expect(settingsHrefs(filtered)).toEqual([
      "/users/settings/platform",
      "/users/settings/products",
      "/users/settings/organizations",
      "/users/settings/symptoms",
      "/users/settings/communications",
      "/users/settings/credentials",
      "/users/settings/connections",
    ]);
  });

  it("offers GPS to those who may view it", () => {
    const gates = {
      harness: true,
      platformOwner: true,
      trainer: true,
      fleet: true,
    };
    expect(
      settingsHrefs(filterSettings(pages, { ...gates, gps: true }))
    ).toContain("/users/settings/gps");
    expect(
      settingsHrefs(filterSettings(pages, { ...gates, gps: false }))
    ).not.toContain("/users/settings/gps");
  });

  it("offers the fleet to those who may view it", () => {
    const gates = {
      harness: true,
      platformOwner: true,
      trainer: true,
      gps: true,
    };
    const labels = (fleet: boolean) =>
      filterSettings(pages, { ...gates, fleet }).map((page) => page.label);
    expect(labels(true)).toContain("fleet");
    expect(labels(false)).not.toContain("fleet");
  });

  it("touches no other page outside Settings", () => {
    const filtered = filterSettings(pages, {
      harness: false,
      platformOwner: false,
      trainer: false,
      gps: false,
      fleet: false,
    });

    expect(filtered.map((page) => page.label)).toEqual(
      pages.map((page) => page.label).filter((label) => label !== "fleet")
    );
  });
});
