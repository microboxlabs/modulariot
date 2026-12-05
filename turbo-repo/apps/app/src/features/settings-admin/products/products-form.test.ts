import { describe, expect, it } from "vitest";
import {
  EMPTY_BATCH_DRAFT,
  EMPTY_CODE_DRAFT,
  EMPTY_COUPON_DRAFT,
  toBatch,
  toCancelReason,
  toCreateCode,
  toCreateCoupon,
  toCreateProduct,
  toPrices,
  toSetPlan,
  toUpdateCoupon,
  toUpdateProduct,
} from "./products-form";

const TODAY = "2026-12-04";

describe("product form", () => {
  const draft = {
    code: "atlas",
    name: " Atlas ",
    description: "",
    status: "ACTIVE" as const,
  };

  it("builds a creation with a trimmed name and no description", () => {
    expect(toCreateProduct(draft)).toEqual({
      ok: true,
      value: { code: "atlas", name: "Atlas", description: null },
    });
  });

  it("refuses a code the backend refuses", () => {
    expect(toCreateProduct({ ...draft, code: "Atlas" })).toEqual({
      ok: false,
      error: "code",
    });
  });

  it("keeps the status on an update and needs a name", () => {
    expect(toUpdateProduct({ ...draft, status: "ARCHIVED" })).toMatchObject({
      ok: true,
      value: { status: "ARCHIVED" },
    });
    expect(toUpdateProduct({ ...draft, name: " " })).toEqual({
      ok: false,
      error: "name",
    });
  });
});

describe("coupon form", () => {
  const base = {
    ...EMPTY_COUPON_DRAFT,
    name: "Launch",
    months: "3",
    offers: ["PRO"],
  };

  it("builds an intro price with its currency and a UTC window", () => {
    expect(
      toCreateCoupon({
        ...base,
        value: "4990",
        currency: "clp",
        validFrom: "2026-12-01",
        validUntil: "2027-01-31",
        maxRedemptions: "100",
      })
    ).toEqual({
      ok: true,
      value: {
        name: "Launch",
        type: "INTRO_PRICE",
        value: 4990,
        currency: "CLP",
        months: 3,
        offers: ["PRO"],
        validFrom: "2026-12-01T00:00:00Z",
        validUntil: "2027-01-31T23:59:59Z",
        maxRedemptions: 100,
      },
    });
  });

  it("sends no currency for a percentage and no value for a courtesy", () => {
    expect(
      toCreateCoupon({ ...base, type: "PERCENT_OFF", value: "20" })
    ).toMatchObject({ ok: true, value: { value: 20, currency: null } });
    expect(
      toCreateCoupon({ ...base, type: "COURTESY", value: "50" })
    ).toMatchObject({ ok: true, value: { value: null, currency: null } });
  });

  it.each([
    [{ type: "PERCENT_OFF" as const, value: "100" }, "value"],
    [{ value: "0" }, "value"],
    [{ value: "10", currency: "PESOS" }, "currency"],
    [{ value: "10", months: "37" }, "months"],
    [{ value: "10", offers: [] }, "offers"],
    [{ value: "10", maxRedemptions: "0" }, "maxRedemptions"],
    [
      { value: "10", validFrom: "2027-01-02", validUntil: "2027-01-01" },
      "window",
    ],
  ])("refuses %o with %s", (change, error) => {
    expect(toCreateCoupon({ ...base, ...change })).toEqual({
      ok: false,
      error,
    });
  });

  it("sends only the editable fields on an update", () => {
    expect(toUpdateCoupon({ ...base, value: "oops" })).toEqual({
      ok: true,
      value: {
        name: "Launch",
        offers: ["PRO"],
        validFrom: null,
        validUntil: null,
        maxRedemptions: null,
      },
    });
  });

  it("preserves exact UTC times for unchanged coupon dates", () => {
    const validFrom = "2026-12-01T14:30:00Z";
    const validUntil = "2026-12-31T12:00:00Z";
    expect(
      toUpdateCoupon(
        {
          ...base,
          name: "Renamed",
          validFrom: "2026-12-01",
          validUntil: "2026-12-31",
        },
        { validFrom, validUntil }
      )
    ).toMatchObject({
      ok: true,
      value: { name: "Renamed", validFrom, validUntil },
    });
  });
});

describe("promotion code form", () => {
  it("generates the code when none is typed", () => {
    expect(toCreateCode(7, EMPTY_CODE_DRAFT, TODAY)).toEqual({
      ok: true,
      value: {
        coupon: 7,
        code: null,
        maxRedemptions: null,
        organization: null,
        email: null,
        expiresAt: null,
      },
    });
  });

  it("restricts a typed code to one organization", () => {
    expect(
      toCreateCode(
        7,
        {
          ...EMPTY_CODE_DRAFT,
          code: "vip-acme",
          maxRedemptions: "1",
          restriction: "organization",
          organization: "acme",
          email: "ignored@example.com",
          expiresAt: "2027-03-31",
        },
        TODAY
      )
    ).toEqual({
      ok: true,
      value: {
        coupon: 7,
        code: "VIP-ACME",
        maxRedemptions: 1,
        organization: "acme",
        email: null,
        expiresAt: "2027-03-31T23:59:59Z",
      },
    });
  });

  it.each([
    [{ code: "a b" }, "code"],
    [{ restriction: "organization" as const }, "organization"],
    [{ restriction: "email" as const, email: "nope" }, "email"],
    [{ expiresAt: "2026-12-03" }, "expiresAt"],
  ])("refuses %o with %s", (change, error) => {
    expect(toCreateCode(7, { ...EMPTY_CODE_DRAFT, ...change }, TODAY)).toEqual({
      ok: false,
      error,
    });
  });

  it("builds a batch and refuses a count above 500", () => {
    expect(
      toBatch(7, { ...EMPTY_BATCH_DRAFT, count: "25", prefix: "launch" }, TODAY)
    ).toEqual({
      ok: true,
      value: { coupon: 7, count: 25, prefix: "LAUNCH", expiresAt: null },
    });
    expect(toBatch(7, { ...EMPTY_BATCH_DRAFT, count: "501" }, TODAY)).toEqual({
      ok: false,
      error: "count",
    });
    expect(
      toBatch(7, { ...EMPTY_BATCH_DRAFT, count: "1", prefix: "A-B" }, TODAY)
    ).toEqual({ ok: false, error: "prefix" });
  });
});

describe("prices form", () => {
  const row = {
    key: "a",
    currency: "clp",
    period: "MONTHLY" as const,
    amount: "19990",
    providers: ["MERCADOPAGO"],
  };

  it("builds the active prices", () => {
    expect(toPrices([row, { ...row, key: "b", period: "ANNUAL" }])).toEqual({
      ok: true,
      value: [
        {
          currency: "CLP",
          period: "MONTHLY",
          amount: 19990,
          providers: ["MERCADOPAGO"],
        },
        {
          currency: "CLP",
          period: "ANNUAL",
          amount: 19990,
          providers: ["MERCADOPAGO"],
        },
      ],
    });
  });

  it("names the row of a problem", () => {
    expect(toPrices([row, { ...row, key: "b" }])).toEqual({
      ok: false,
      error: "1:duplicate",
    });
    expect(toPrices([{ ...row, amount: "0" }])).toEqual({
      ok: false,
      error: "0:amount",
    });
    expect(toPrices([{ ...row, providers: [] }])).toEqual({
      ok: false,
      error: "0:providers",
    });
  });
});

describe("cancel and plan forms", () => {
  it("needs a reason of 1 to 500 characters", () => {
    expect(toCancelReason("  ")).toBeNull();
    expect(toCancelReason("x".repeat(501))).toBeNull();
    expect(toCancelReason(" Asked by e-mail ")).toBe("Asked by e-mail");
  });

  it("builds a manual plan to the end of the chosen day", () => {
    expect(
      toSetPlan(
        { offer: "PRO", source: "MANUAL", validUntil: "2027-06-30" },
        TODAY
      )
    ).toEqual({
      ok: true,
      value: {
        offer: "PRO",
        source: "MANUAL",
        validUntil: "2027-06-30T23:59:59Z",
      },
    });
    expect(
      toSetPlan({ offer: "", source: "MANUAL", validUntil: "" }, TODAY)
    ).toEqual({ ok: false, error: "offer" });
  });
});
