import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ApiError } from "../data/json-client";
import CancelSubscriptionModal from "./cancel-subscription-modal";
import type { Subscriber } from "./products.types";

const api = vi.hoisted(() => ({ cancelSubscription: vi.fn() }));
vi.mock("./products-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./products-api")>()),
  cancelSubscription: api.cancelSubscription,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dict = en.pages.userSettings.products.subscriber as unknown as I18nRecord;
const SUBSCRIPTION = "8f14e45f-ceea-467a-9b1c-2f3d4e5a6b7c";

const subscriber: Subscriber = {
  organization: { slug: "acme", name: "Acme" },
  members: 3,
  plan: {
    status: "ACTIVE",
    offer: { code: "PRO", name: "Pro" },
    source: "SUBSCRIPTION",
    validUntil: "2027-01-31T00:00:00Z",
  },
  subscription: {
    id: SUBSCRIPTION,
    status: "ACTIVE",
    offer: "PRO",
    period: "MONTHLY",
    amount: 19990,
    listAmount: 19990,
    currency: "CLP",
    paidUntil: "2027-01-31T00:00:00Z",
    lastChargeAt: "2026-12-31T00:00:00Z",
    promotionCode: null,
    createdAt: "2026-10-01T00:00:00Z",
    canceledAt: null,
    canceledBy: null,
    cancelReason: null,
  },
};

function renderModal(subject: Subscriber = subscriber, onCanceled = vi.fn()) {
  render(
    <CancelSubscriptionModal
      product="trama"
      subscriber={subject}
      onClose={vi.fn()}
      onCanceled={onCanceled}
      dict={dict}
      lang="en"
    />
  );
  return onCanceled;
}

describe("CancelSubscriptionModal", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the organization, the plan and the paid date", () => {
    renderModal();

    expect(
      screen.getByText("Cancel the subscription of Acme")
    ).toBeInTheDocument();
    expect(screen.getByText(/the Pro plan/)).toBeInTheDocument();
    expect(screen.getByText(/Jan 31, 2027/)).toBeInTheDocument();
  });

  it("names the contracted offer when a manual plan takes precedence", () => {
    renderModal({
      ...subscriber,
      plan: {
        ...subscriber.plan,
        source: "MANUAL",
        offer: { code: "TEAM", name: "Team" },
      },
    });

    expect(screen.getByText(/the PRO plan/)).toBeInTheDocument();
  });

  it("omits the paid period when canceling an unpaid subscription", () => {
    renderModal({
      ...subscriber,
      subscription: {
        ...subscriber.subscription!,
        status: "PENDING",
        paidUntil: null,
      },
    });

    expect(screen.getByText(/the Pro plan/)).toBeInTheDocument();
    expect(screen.queryByText(/keeps access/)).not.toBeInTheDocument();
  });

  it("refuses to cancel without a reason", async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Cancel subscription" })
      );
    });

    expect(api.cancelSubscription).not.toHaveBeenCalled();
    expect(
      screen.getByText("Type the reason, up to 500 characters.")
    ).toBeInTheDocument();
  });

  it("cancels with the reason typed", async () => {
    api.cancelSubscription.mockResolvedValue({});
    const onCanceled = renderModal();

    fireEvent.change(
      screen.getByLabelText("Reason (required, it is recorded)"),
      {
        target: { value: " Asked by e-mail " },
      }
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Cancel subscription" })
      );
    });

    expect(api.cancelSubscription).toHaveBeenCalledWith(
      "trama",
      SUBSCRIPTION,
      "Asked by e-mail"
    );
    expect(onCanceled).toHaveBeenCalled();
  });

  it("shows the backend's refusal", async () => {
    api.cancelSubscription.mockRejectedValue(
      new ApiError({
        status: 502,
        url: "/x",
        message: "Provider down",
        code: "billing_provider_error",
      })
    );
    renderModal();

    fireEvent.change(
      screen.getByLabelText("Reason (required, it is recorded)"),
      {
        target: { value: "Fraud" },
      }
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Cancel subscription" })
      );
    });

    expect(
      screen.getByText("Provider down (billing_provider_error)")
    ).toBeInTheDocument();
  });
});
