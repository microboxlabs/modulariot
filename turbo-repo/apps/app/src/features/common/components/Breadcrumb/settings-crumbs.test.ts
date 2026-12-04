import { describe, expect, it } from "vitest";
import { settingsCrumbs } from "./settings-crumbs";

describe("settingsCrumbs", () => {
  const dict = { team: "Equipo" };

  it("puts the page after its section, which leads back", () => {
    expect(settingsCrumbs("team", dict, "/es/team", "Ana")).toEqual([
      "user",
      "settings",
      { label: "Equipo", href: "/es/team" },
      { label: "Ana" },
    ]);
  });

  it("ends at the section until the page's name is known", () => {
    expect(settingsCrumbs("team", dict, "/es/team", undefined)).toEqual([
      "user",
      "settings",
      "team",
    ]);
  });
});
