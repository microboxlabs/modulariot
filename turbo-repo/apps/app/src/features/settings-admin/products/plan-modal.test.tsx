import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import PlanModal from "./plan-modal";
import type { Offer, OrganizationRef } from "./products.types";

const api = vi.hoisted(() => ({ setOrganizationPlan: vi.fn() }));
vi.mock("./products-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./products-api")>()),
  setOrganizationPlan: api.setOrganizationPlan,
}));
vi.mock("./code-modals", () => ({
  useTopLevelOrgs: () => [{ slug: "acme", displayName: "Acme", taxId: null }],
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const offer: Offer = {
  code: "PRO",
  name: "Pro",
  description: null,
  currency: "CLP",
  monthlyPrice: null,
  annualPrice: null,
  limits: {},
  features: {},
  sortOrder: 1,
  visible: true,
  purchasable: false,
  archived: false,
  prices: [],
};

function renderModal(organization: OrganizationRef | null) {
  const { subscriber, subscribers } = en.pages.userSettings.products;
  const onSaved = vi.fn();
  render(
    <PlanModal
      show
      product="trama"
      organization={organization}
      offers={[offer]}
      onClose={vi.fn()}
      onSaved={onSaved}
      dict={subscriber as unknown as I18nRecord}
      subscribersDict={subscribers as unknown as I18nRecord}
    />
  );
  return onSaved;
}

it.each([
  ["chosen in the picker", null, "acme"],
  ["fixed by the subscriber drawer", { slug: "other", name: "Other" }, "other"],
] as const)(
  "assigns a plan to the organization %s",
  async (_, organization, slug) => {
    api.setOrganizationPlan.mockReset();
    api.setOrganizationPlan.mockResolvedValue({});
    const onSaved = renderModal(organization);

    if (!organization) {
      const picker = screen.getByRole("combobox", { name: "Organization" });
      fireEvent.keyDown(picker, { key: "ArrowDown" });
      await waitFor(() =>
        expect(picker).toHaveAttribute("aria-activedescendant")
      );
      fireEvent.keyDown(picker, { key: "Enter" });
      await waitFor(() => expect(picker).toHaveValue("Acme"));
    }

    fireEvent.change(screen.getByRole("combobox", { name: "Plan" }), {
      target: { value: "PRO" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Assign plan" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.setOrganizationPlan).toHaveBeenCalledWith(slug, "trama", {
      offer: "PRO",
      source: "MANUAL",
      validUntil: null,
    });
  }
);
