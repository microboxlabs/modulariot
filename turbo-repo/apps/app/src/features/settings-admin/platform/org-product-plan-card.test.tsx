import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OrgProductPlanCard from "./org-product-plan-card";
import type { ProductPlan } from "./product-billing";

const hook = vi.hoisted(() => ({ plan: null as ProductPlan | null }));

vi.mock("./product-billing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./product-billing")>()),
  useOrgProductPlan: () => ({ plan: hook.plan, isLoading: false, error: null }),
}));

const dict = {
  productPlan: {
    none: "No plan in force.",
    offer: "Offer",
    source: "Source",
    validUntil: "Valid until",
    manage: "Manage in Products",
    readOnlyHelp: "Assigned in Products.",
    subAccount: "Uses the plan of {parent}.",
    statuses: { ACTIVE: "Active" },
    sources: { MANUAL: "Manual (courtesy)" },
  },
};

describe("OrgProductPlanCard", () => {
  beforeEach(() => {
    hook.plan = null;
  });

  it("shows the plan in force with its source and links to Products", () => {
    hook.plan = {
      product: "trama",
      status: "ACTIVE",
      offer: { code: "PRO", name: "Pro" },
      validUntil: null,
      source: "MANUAL",
    };
    render(
      <OrgProductPlanCard slug="acme" parentSlug={null} dict={dict} lang="en" />
    );

    expect(
      screen.getByText("Pro (PRO)", { selector: "dd" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Manual (courtesy)", { selector: "dd" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Manage in Products" })
    ).toHaveAttribute(
      "href",
      "/en/users/settings/products/trama?section=subscribers&q=acme"
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("points a sub-account to its parent", () => {
    hook.plan = {
      product: "trama",
      status: "NONE",
      offer: null,
      validUntil: null,
      source: null,
    };
    render(
      <OrgProductPlanCard
        slug="acme-north"
        parentSlug="acme"
        dict={dict}
        lang="en"
      />
    );

    expect(screen.getByText("No plan in force.")).toBeInTheDocument();
    expect(screen.getByText("Uses the plan of acme.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Manage in Products" })
    ).toHaveAttribute(
      "href",
      "/en/users/settings/products/trama?section=subscribers&q=acme"
    );
  });
});
