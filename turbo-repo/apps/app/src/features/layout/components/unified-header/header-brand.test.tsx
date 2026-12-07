import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const site = vi.hoisted(() => ({
  data: undefined as object | undefined,
  error: undefined as Error | undefined,
  logoUrlLight: null as string | null,
  logoUrlDark: null as string | null,
}));
vi.mock("@/features/common/providers/client-api.provider", () => ({
  useUserSite: () => site,
}));

import { HeaderBrand } from "./header-brand";

const sources = () =>
  screen.getAllByAltText("Logo").map((img) => img.getAttribute("src"));
const owl = () => screen.queryByRole("link", { name: "ModularIoT" });

describe("HeaderBrand", () => {
  beforeEach(() => {
    site.data = {};
    site.error = undefined;
    site.logoUrlLight = null;
    site.logoUrlDark = null;
  });

  it("shows only the owl for a domain without a logo", () => {
    render(<HeaderBrand alt="Logo" />);
    expect(owl()).not.toBeNull();
    expect(screen.queryByAltText("Logo")).toBeNull();
  });

  it("shows only the domain's logo when it has one", () => {
    render(<HeaderBrand initialLogo="/domain.svg" alt="Logo" />);
    expect(sources()).toEqual(["/domain.svg"]);
    expect(owl()).toBeNull();
  });

  it("prefers the user's site logos to the domain's", () => {
    site.logoUrlLight = "/site-light.svg";
    site.logoUrlDark = "/site-dark.svg";
    render(<HeaderBrand initialLogo="/domain.svg" alt="Logo" />);
    expect(sources()).toEqual(["/site-light.svg", "/site-dark.svg"]);
  });

  it.each(["logoUrlLight", "logoUrlDark"] as const)(
    "shows a site's only logo in both themes (%s)",
    (key) => {
      site[key] = "/site.svg";
      render(<HeaderBrand initialLogo="/domain.svg" alt="Logo" />);
      expect(new Set(sources())).toEqual(new Set(["/site.svg"]));
    }
  );

  it("falls back to the owl only once the site loaded without a logo", () => {
    site.data = undefined;
    const { rerender } = render(<HeaderBrand alt="Logo" />);
    expect(owl()).toBeNull();
    site.error = new Error("unavailable");
    rerender(<HeaderBrand alt="Logo" />);
    expect(owl()).not.toBeNull();
  });
});
