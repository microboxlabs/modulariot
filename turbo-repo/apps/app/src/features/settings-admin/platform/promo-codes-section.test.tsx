import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../data/json-client";
import PromoCodesSection from "./promo-codes-section";
import type { ProductOffer, PromoCode } from "./product-billing";

const hook = vi.hoisted(() => ({
  codes: [] as PromoCode[],
  offers: [] as ProductOffer[],
  offersLoading: false,
  create: vi.fn(),
  deactivate: vi.fn(),
}));

vi.mock("./product-billing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./product-billing")>()),
  usePromoCodes: () => ({
    codes: hook.codes,
    isLoading: false,
    error: null,
    create: hook.create,
    deactivate: hook.deactivate,
  }),
  useProductOffers: () => ({
    offers: hook.offers,
    isLoading: hook.offersLoading,
    error: null,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dict = {
  promoCodes: {
    deactivate: "Deactivate",
    deactivateConfirm: "Confirm",
    active: "Active",
    inactive: "Inactive",
    empty: "No codes",
    create: "Create code",
    noOffers: "Trama has no offers sold online.",
    fields: { code: "Code", introPrice: "Intro price", introMonths: "Months" },
  },
};

const promo: PromoCode = {
  code: "BETA-2026",
  product: "trama",
  offers: ["PRO"],
  introPrice: 9900,
  introMonths: 3,
  maxRedemptions: 50,
  redemptions: 2,
  validFrom: null,
  validUntil: "2027-01-31T23:59:59Z",
  active: true,
  createdAt: "2026-12-04T12:00:00Z",
};

const offers: ProductOffer[] = [
  {
    code: "PRO",
    name: "Pro",
    currency: "CLP",
    monthlyPrice: 19900,
    purchasable: true,
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    currency: "CLP",
    monthlyPrice: null,
    purchasable: false,
  },
];

describe("PromoCodesSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hook.codes = [promo];
    hook.offers = offers;
    hook.offersLoading = false;
  });

  it("lists each code with its redemptions and status", () => {
    render(<PromoCodesSection dict={dict} lang="en" />);

    expect(screen.getByText("BETA-2026")).toBeInTheDocument();
    expect(screen.getByText("2 / 50")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("deactivates a code only after confirmation", async () => {
    hook.deactivate.mockResolvedValue({ ...promo, active: false });
    render(<PromoCodesSection dict={dict} lang="en" />);

    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(hook.deactivate).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });

    expect(hook.deactivate).toHaveBeenCalledWith("BETA-2026");
  });

  it("offers only the offers sold online", () => {
    render(<PromoCodesSection dict={dict} lang="en" />);

    expect(screen.getByLabelText("Pro (PRO)")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Enterprise (ENTERPRISE)")
    ).not.toBeInTheDocument();
  });

  it("shows the empty catalog message only after offers load", () => {
    hook.offers = [];
    hook.offersLoading = true;
    const { rerender } = render(<PromoCodesSection dict={dict} lang="en" />);

    expect(screen.queryByText(dict.promoCodes.noOffers)).toBeNull();
    expect(screen.getByRole("button", { name: "Create code" })).toBeDisabled();

    hook.offersLoading = false;
    rerender(<PromoCodesSection dict={dict} lang="en" />);
    expect(screen.getByText(dict.promoCodes.noOffers)).toBeInTheDocument();
  });

  it("creates a code and shows the backend's refusal with its code", async () => {
    hook.create.mockRejectedValue(
      new ApiError({
        status: 409,
        url: "/x",
        message: "The code already exists",
        code: "promo_code_exists",
      })
    );
    render(<PromoCodesSection dict={dict} lang="en" />);

    fireEvent.change(screen.getByLabelText("Code"), {
      target: { value: "beta-2026" },
    });
    fireEvent.click(screen.getByLabelText("Pro (PRO)"));
    fireEvent.change(screen.getByLabelText("Intro price"), {
      target: { value: "9900" },
    });
    fireEvent.change(screen.getByLabelText("Months"), {
      target: { value: "3" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create code" }));
    });

    expect(hook.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "BETA-2026",
        offers: ["PRO"],
        introPrice: 9900,
        introMonths: 3,
      })
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The code already exists (promo_code_exists)"
      )
    );
  });
});
