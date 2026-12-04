import { describe, expect, it } from "vitest";
import {
  EMPTY_PROMO_DRAFT,
  toPromoCodeRequest,
  toSetPlanRequest,
  type PromoCodeDraft,
} from "./product-billing-form";

const valid: PromoCodeDraft = {
  code: " beta-2026 ",
  offers: ["PRO"],
  introPrice: "9900",
  introMonths: "3",
  maxRedemptions: "",
  validFrom: "2026-12-01",
  validUntil: "2027-01-31",
};

describe("toPromoCodeRequest", () => {
  it("builds the backend request, upper-cased, with UTC day bounds", () => {
    expect(toPromoCodeRequest(valid)).toEqual({
      ok: true,
      value: {
        code: "BETA-2026",
        offers: ["PRO"],
        introPrice: 9900,
        introMonths: 3,
        maxRedemptions: null,
        validFrom: "2026-12-01T00:00:00Z",
        validUntil: "2027-01-31T23:59:59Z",
      },
    });
  });

  it("sends null dates when left empty", () => {
    const result = toPromoCodeRequest({
      ...valid,
      validFrom: "",
      validUntil: "",
      maxRedemptions: "50",
    });

    expect(result.ok && result.value).toMatchObject({
      maxRedemptions: 50,
      validFrom: null,
      validUntil: null,
    });
  });

  it.each([
    [{ code: "ab" }, "code"],
    [{ code: "BETA 2026" }, "code"],
    [{ offers: [] }, "offers"],
    [{ introPrice: "0" }, "introPrice"],
    [{ introPrice: "9.5" }, "introPrice"],
    [{ introMonths: "25" }, "introMonths"],
    [{ introMonths: "0" }, "introMonths"],
    [{ maxRedemptions: "0" }, "maxRedemptions"],
    [{ maxRedemptions: "2147483648" }, "maxRedemptions"],
    [{ introPrice: "9007199254740993" }, "introPrice"],
    [{ validFrom: "2027-02-01", validUntil: "2027-01-31" }, "window"],
  ] as const)("refuses %o as %s", (change, error) => {
    expect(toPromoCodeRequest({ ...valid, ...change })).toEqual({
      ok: false,
      error,
    });
  });

  it("refuses an empty form on the code first", () => {
    expect(toPromoCodeRequest(EMPTY_PROMO_DRAFT)).toEqual({
      ok: false,
      error: "code",
    });
  });
});

describe("toSetPlanRequest", () => {
  it("sends the offer, source and the end of the chosen day", () => {
    expect(
      toSetPlanRequest(
        { offer: "PRO", source: "PROMO", validUntil: "2027-06-30" },
        "2026-12-04"
      )
    ).toEqual({
      ok: true,
      value: {
        offer: "PRO",
        source: "PROMO",
        validUntil: "2027-06-30T23:59:59Z",
      },
    });
  });

  it("sends no end when the date is empty", () => {
    const result = toSetPlanRequest(
      { offer: "PRO", source: "MANUAL", validUntil: "" },
      "2026-12-04"
    );

    expect(result.ok && result.value.validUntil).toBeNull();
  });

  it("needs an offer and a date not in the past", () => {
    expect(
      toSetPlanRequest(
        { offer: "", source: "MANUAL", validUntil: "" },
        "2026-12-04"
      )
    ).toEqual({ ok: false, error: "offer" });
    expect(
      toSetPlanRequest(
        { offer: "PRO", source: "MANUAL", validUntil: "2026-12-03" },
        "2026-12-04"
      )
    ).toEqual({ ok: false, error: "validUntil" });
  });
});
