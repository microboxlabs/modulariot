import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import PricesModal from "./prices-modal";
import type { Price } from "./products.types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dict = en.pages.userSettings.products.plans as unknown as I18nRecord;

const prices: Price[] = [
  {
    id: 1,
    offer: "PRO",
    currency: "CLP",
    period: "MONTHLY",
    amount: 19990,
    providers: ["MERCADOPAGO"],
    active: true,
  },
  {
    id: 2,
    offer: "PRO",
    currency: "CLP",
    period: "ANNUAL",
    amount: 150000,
    providers: ["MERCADOPAGO"],
    active: false,
  },
];

function renderModal(onSave = vi.fn().mockResolvedValue([])) {
  render(
    <PricesModal
      offer={{ code: "PRO", name: "Pro" }}
      prices={prices}
      onClose={vi.fn()}
      onSave={onSave}
      dict={dict}
    />
  );
  return onSave;
}

describe("PricesModal", () => {
  it("edits the active prices and adds one", async () => {
    const onSave = renderModal();

    expect(screen.getAllByLabelText("Amount (whole number)")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Amount (whole number)"), {
      target: { value: "21990" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add price" }));
    const [, annual] = screen.getAllByLabelText("Period");
    fireEvent.change(annual, { target: { value: "ANNUAL" } });
    const [, annualAmount] = screen.getAllByLabelText("Amount (whole number)");
    fireEvent.change(annualAmount, { target: { value: "199900" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save prices" }));
    });

    expect(onSave).toHaveBeenCalledWith([
      {
        currency: "CLP",
        period: "MONTHLY",
        amount: 21990,
        providers: ["MERCADOPAGO"],
      },
      {
        currency: "CLP",
        period: "ANNUAL",
        amount: 199900,
        providers: ["MERCADOPAGO"],
      },
    ]);
  });

  it("names the row with a duplicate currency and period", async () => {
    const onSave = renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Add price" }));
    const [, second] = screen.getAllByLabelText("Amount (whole number)");
    fireEvent.change(second, { target: { value: "1" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save prices" }));
    });

    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Row 2: there is already a price with that currency and period."
      )
    ).toBeInTheDocument();
  });
});
