import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import PricesModal from "./prices-modal";
import { usePrices } from "./products-api";
import type { Currency, Price } from "./products.types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dict = en.pages.userSettings.products.plans as unknown as I18nRecord;

const CURRENCIES: Currency[] = [
  { code: "CLP", name: "Chilean Peso", decimals: 0 },
  { code: "USD", name: "US Dollar", decimals: 2 },
];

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

function renderModal(onSave = vi.fn().mockResolvedValue(true)) {
  render(
    <PricesModal
      offer={{ code: "PRO", name: "Pro" }}
      prices={prices}
      currencies={CURRENCIES}
      lang="en"
      onClose={vi.fn()}
      onSave={onSave}
      dict={dict}
      currencyDict={
        en.pages.userSettings.products.currency as unknown as I18nRecord
      }
    />
  );
  return onSave;
}

describe("PricesModal", () => {
  it.each(["24.50", "-5"])(
    "keeps and rejects an invalid price %j",
    async (value) => {
      const onSave = renderModal();
      const amount = screen.getByLabelText("Amount (whole number)");
      fireEvent.change(amount, { target: { value } });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save prices" }));
      });

      expect(amount).toHaveValue(value);
      expect(onSave).not.toHaveBeenCalled();
    }
  );

  it("names the payment provider and offers only listed currencies", async () => {
    renderModal();

    expect(screen.getByText("Mercado Pago")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Currency 1"), {
      target: { value: "peso" },
    });

    expect(
      await screen.findByRole("option", { name: /CLP/ })
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /USD/ })).toBeNull();
  });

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

    expect(onSave).toHaveBeenCalledWith(
      [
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
      ],
      [1]
    );
  });

  it("keeps the editor open when another edit changed the active prices", async () => {
    renderModal(vi.fn().mockResolvedValue(false));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save prices" }));
    });

    expect(
      screen.getByText(
        "The prices changed. Close this editor and reopen it to load the current prices."
      )
    ).toBeInTheDocument();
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

it("refuses a stale editor before sending a price replacement", async () => {
  const monthly = prices[0]!;
  const annual = { ...prices[1]!, active: true };
  const fetchPrices = vi
    .fn()
    .mockResolvedValueOnce(Response.json([monthly]))
    .mockResolvedValueOnce(Response.json([monthly, annual]));
  vi.stubGlobal("fetch", fetchPrices);
  try {
    const { result } = renderHook(() => usePrices("trama", "PRO"));
    await waitFor(() => expect(result.current.prices).toEqual([monthly]));

    await act(async () => {
      await expect(
        result.current.save([{ ...monthly, amount: 21990 }], [monthly.id])
      ).resolves.toBe(false);
    });

    expect(fetchPrices.mock.calls).toEqual([
      ["/app/api/admin/platform/products/trama/offers/PRO/prices"],
      ["/app/api/admin/platform/products/trama/offers/PRO/prices"],
    ]);
    expect(result.current.prices).toEqual([monthly, annual]);
  } finally {
    vi.unstubAllGlobals();
  }
});
