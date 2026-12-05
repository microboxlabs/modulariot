import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import OfferFormModal from "./offer-form-modal";
import type { Offer } from "./products.types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const products = en.pages.userSettings.products;
const dict = products.plans as unknown as I18nRecord;
const currencyDict = products.currency as unknown as I18nRecord;

const offer: Offer = {
  code: "PRO",
  name: "Pro",
  description: "For growing teams.",
  currency: "CLP",
  monthlyPrice: 19990,
  annualPrice: 199900,
  limits: { members: 10 },
  features: { teams: true },
  sortOrder: 2,
  visible: true,
  purchasable: true,
  archived: false,
  prices: [],
};

function renderForm(editing: Offer | null) {
  const onCreate = vi.fn().mockResolvedValue({ ...offer, code: "NEW" });
  const onUpdate = vi.fn().mockResolvedValue(offer);
  render(
    <OfferFormModal
      show
      editing={editing}
      limitDefinitions={[{ key: "members", name: "Members", unit: null }]}
      featureDefinitions={[{ key: "teams", name: "Teams" }]}
      nextOrder={10}
      currencies={[{ code: "CLP", name: "Chilean Peso", decimals: 0 }]}
      lang="en"
      onClose={vi.fn()}
      onCreate={onCreate}
      onUpdate={onUpdate}
      dict={dict}
      currencyDict={currencyDict}
    />
  );
  return { onCreate, onUpdate };
}

describe("OfferFormModal", () => {
  it("edits a plan without price fields and sends no prices", async () => {
    const { onUpdate } = renderForm(offer);

    expect(screen.queryByLabelText("Monthly price")).toBeNull();
    expect(screen.queryByLabelText("Annual price")).toBeNull();
    expect(
      screen.getByText("Change prices in Edit prices. Plan currency: CLP.")
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Description")).toHaveValue(
      "For growing teams."
    );
    expect(screen.getByText("18/280")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Pro plus" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const [code, request] = onUpdate.mock.calls[0];
    expect(code).toBe("PRO");
    expect(request).toMatchObject({
      name: "Pro plus",
      description: "",
      limits: { members: 10 },
    });
    expect(request).not.toHaveProperty("monthlyPrice");
    expect(request).not.toHaveProperty("annualPrice");
  });

  it("asks for currency and prices when creating", () => {
    renderForm(null);

    expect(screen.getByLabelText("Monthly price")).toBeInTheDocument();
    expect(screen.getByLabelText("Annual price")).toBeInTheDocument();
  });

  it("saves an existing description with 280 Unicode code points", async () => {
    const description = "😀".repeat(280);
    const { onUpdate } = renderForm({ ...offer, description });

    expect(screen.getByText("280/280")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(onUpdate).toHaveBeenCalledWith(
      "PRO",
      expect.objectContaining({ description })
    );
  });
});
