import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ApiError } from "../data/json-client";
import CouponCodesDrawer from "./coupon-codes-drawer";
import type { BatchResult, Coupon, PromotionCode } from "./products.types";

const hook = vi.hoisted(() => ({
  codes: [] as PromotionCode[],
  create: vi.fn(),
  generate: vi.fn(),
  deactivate: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("./products-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./products-api")>()),
  usePromotionCodes: () => ({
    page: { items: hook.codes, total: hook.codes.length, page: 0, size: 50 },
    isLoading: false,
    error: null,
    create: hook.create,
    generate: hook.generate,
    deactivate: hook.deactivate,
  }),
  useRedemptions: () => ({
    page: { items: [], total: 0, page: 0, size: 50 },
    isLoading: false,
    error: null,
  }),
}));
vi.mock("../platform/use-platform-organizations", () => ({
  usePlatformOrganizations: () => ({ organizations: [], isLoading: false }),
}));
vi.mock("sonner", () => ({ toast }));

const dict = en.pages.userSettings.products as unknown as I18nRecord;

const coupon: Coupon = {
  id: 7,
  product: "trama",
  name: "Launch",
  type: "PERCENT_OFF",
  value: 20,
  currency: null,
  months: 3,
  offers: ["PRO"],
  validFrom: null,
  validUntil: null,
  maxRedemptions: 100,
  redemptions: 4,
  active: true,
  createdAt: "2026-12-01T00:00:00Z",
};

const code: PromotionCode = {
  id: 11,
  code: "LAUNCH-ABC",
  coupon: { id: 7, name: "Launch", type: "PERCENT_OFF" },
  maxRedemptions: 1,
  redemptions: 0,
  organization: null,
  email: null,
  expiresAt: null,
  active: true,
  createdAt: "2026-12-01T00:00:00Z",
};

function renderDrawer(onClose = vi.fn()) {
  return render(
    <CouponCodesDrawer
      product="trama"
      coupon={coupon}
      onClose={onClose}
      onChanged={vi.fn()}
      dict={dict}
      lang="en"
    />
  );
}

describe("CouponCodesDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hook.codes = [code];
  });

  it("lists the coupon's codes", () => {
    renderDrawer();

    expect(screen.getByText("Codes of Launch")).toBeInTheDocument();
    expect(screen.getByText("LAUNCH-ABC")).toBeInTheDocument();
    expect(screen.getByText("20 %")).toBeInTheDocument();
  });

  it("shows the shared coupon cap for a code without its own cap", () => {
    hook.codes = [{ ...code, maxRedemptions: null }];
    renderDrawer();

    expect(screen.getByText("0 / 100 shared")).toBeInTheDocument();
  });

  it("creates a typed code restricted to one e-mail", async () => {
    hook.create.mockResolvedValue({ ...code, code: "VIP-ONE" });
    renderDrawer();

    fireEvent.click(screen.getByRole("button", { name: "New code" }));
    fireEvent.change(screen.getByLabelText("Code (empty: generated)"), {
      target: { value: "vip-one" },
    });
    fireEvent.click(screen.getByLabelText("One e-mail"));
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "Buyer@Example.com" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create code" }));
    });

    expect(hook.create).toHaveBeenCalledWith({
      coupon: 7,
      code: "VIP-ONE",
      maxRedemptions: null,
      organization: null,
      email: "buyer@example.com",
      expiresAt: null,
    });
    expect(toast.success).toHaveBeenCalledWith("VIP-ONE was created.");
  });

  it("generates a batch and shows the codes", async () => {
    hook.generate.mockResolvedValue({
      coupon: code.coupon,
      codes: [
        { ...code, code: "GO-1" },
        { ...code, code: "GO-2" },
      ],
    });
    renderDrawer();

    fireEvent.click(screen.getByRole("button", { name: "Generate batch" }));
    fireEvent.change(screen.getByLabelText("Count (1 to 500)"), {
      target: { value: "2" },
    });
    fireEvent.change(
      screen.getByLabelText("Prefix (optional, up to 20 letters or digits)"),
      { target: { value: "go" } }
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    });

    expect(hook.generate).toHaveBeenCalledWith({
      coupon: 7,
      count: 2,
      prefix: "GO",
      expiresAt: null,
    });
    expect(screen.getByLabelText("Generated codes")).toHaveValue("GO-1\nGO-2");
  });

  it("keeps the batch dialog and drawer open when Escape is pressed during generation", async () => {
    const generation = Promise.withResolvers<BatchResult>();
    hook.generate.mockReturnValue(generation.promise);
    const onClose = vi.fn();
    renderDrawer(onClose);
    fireEvent.click(screen.getByRole("button", { name: "Generate batch" }));

    const count = screen.getByLabelText("Count (1 to 500)");
    fireEvent.change(count, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.keyDown(count, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      generation.resolve({ coupon: code.coupon, codes: [code] });
    });
    expect(screen.getByLabelText("Generated codes")).toHaveValue(code.code);
  });

  it("deactivates a code after the confirmation", async () => {
    hook.deactivate.mockResolvedValue({ ...code, active: false });
    renderDrawer();

    const row = screen.getByText("LAUNCH-ABC").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Deactivate" }));
    expect(
      screen.getByText("Deactivate the code LAUNCH-ABC?")
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Deactivate",
        })
      );
    });

    expect(hook.deactivate).toHaveBeenCalledWith("LAUNCH-ABC");
  });

  it("shows the backend's refusal text and code", async () => {
    hook.create.mockRejectedValue(
      new ApiError({
        status: 409,
        url: "/x",
        message: "The code already exists",
        code: "promo_code_exists",
      })
    );
    renderDrawer();

    fireEvent.click(screen.getByRole("button", { name: "New code" }));
    fireEvent.change(screen.getByLabelText("Code (empty: generated)"), {
      target: { value: "TAKEN" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create code" }));
    });

    await waitFor(() =>
      expect(
        screen.getByText("The code already exists (promo_code_exists)")
      ).toBeInTheDocument()
    );
  });
});
