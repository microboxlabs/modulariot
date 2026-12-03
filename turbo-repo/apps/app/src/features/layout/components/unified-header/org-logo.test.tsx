import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const site = vi.hoisted(() => ({
  logoUrlLight: null as string | null,
  logoUrlDark: null as string | null,
}));
vi.mock("@/features/common/providers/client-api.provider", () => ({
  useUserSite: () => site,
}));

import { OrgLogo } from "./org-logo";

const sources = () =>
  screen.getAllByAltText("Logo").map((img) => img.getAttribute("src"));

describe("OrgLogo", () => {
  beforeEach(() => {
    site.logoUrlLight = null;
    site.logoUrlDark = null;
  });

  it("shows nothing without a logo", () => {
    render(<OrgLogo alt="Logo" />);
    expect(screen.queryByTestId("org-logo")).toBeNull();
  });

  it("shows the domain's logo in both themes when it has only one", () => {
    render(<OrgLogo initialLogo="/domain.svg" alt="Logo" />);
    expect(new Set(sources())).toEqual(new Set(["/domain.svg"]));
    expect(screen.getByTestId("org-logo")).toHaveClass(
      "lg:flex",
      "lg:dark:flex"
    );
  });

  it("prefers the user's site logos to the domain's", () => {
    site.logoUrlLight = "/site-light.svg";
    site.logoUrlDark = "/site-dark.svg";
    render(<OrgLogo initialLogo="/domain.svg" alt="Logo" />);
    expect(sources()).toEqual(["/site-light.svg", "/site-dark.svg"]);
  });

  it("shows a site's only logo just in its theme", () => {
    site.logoUrlLight = "/site-light.svg";
    render(<OrgLogo initialLogo="/domain.svg" alt="Logo" />);
    expect(sources()).toEqual(["/site-light.svg"]);
    expect(screen.getByTestId("org-logo")).toHaveClass("lg:dark:hidden");
  });
});
