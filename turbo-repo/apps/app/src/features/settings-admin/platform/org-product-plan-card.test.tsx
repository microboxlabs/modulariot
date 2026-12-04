import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OrgProductPlanCard from "./org-product-plan-card";
import type { ProductOffer, ProductPlan } from "./product-billing";

const hook = vi.hoisted(() => ({
  plan: null as ProductPlan | null,
  save: vi.fn(),
}));

vi.mock("./product-billing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./product-billing")>()),
  useOrgProductPlan: () => ({
    plan: hook.plan,
    isLoading: false,
    error: null,
    save: hook.save,
  }),
  useProductOffers: () => ({
    offers: [
      {
        code: "PRO",
        name: "Pro",
        currency: "CLP",
        monthlyPrice: 19900,
        purchasable: true,
      },
    ] satisfies ProductOffer[],
    isLoading: false,
    error: null,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dict = {
  productPlan: {
    none: "No plan in force.",
    offer: "Offer",
    source: "Source",
    validUntil: "Valid until",
    save: "Set plan",
    subAccount: "Uses the plan of {parent}.",
    statuses: { ACTIVE: "Active" },
    sources: { MANUAL: "Manual (courtesy)" },
  },
};

describe("OrgProductPlanCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hook.plan = null;
  });

  it("shows the plan in force with its source", () => {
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
  });

  it("sets a manual plan", async () => {
    hook.plan = {
      product: "trama",
      status: "NONE",
      offer: null,
      validUntil: null,
      source: null,
    };
    hook.save.mockResolvedValue(hook.plan);
    render(
      <OrgProductPlanCard slug="acme" parentSlug={null} dict={dict} lang="en" />
    );
    expect(screen.getByText("No plan in force.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Offer"), {
      target: { value: "PRO" },
    });
    fireEvent.change(screen.getByLabelText("Source"), {
      target: { value: "PROMO" },
    });
    fireEvent.change(screen.getByLabelText("Valid until"), {
      target: { value: "2099-06-30" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Set plan" }));
    });

    expect(hook.save).toHaveBeenCalledWith({
      offer: "PRO",
      source: "PROMO",
      validUntil: "2099-06-30T23:59:59Z",
    });
  });

  it("points a sub-account to its parent instead of offering the form", () => {
    render(
      <OrgProductPlanCard
        slug="acme-north"
        parentSlug="acme"
        dict={dict}
        lang="en"
      />
    );

    expect(screen.getByText("Uses the plan of acme.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Set plan" })
    ).not.toBeInTheDocument();
  });
});
