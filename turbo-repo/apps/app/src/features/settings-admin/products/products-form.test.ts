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
  toCreateOffer,
  toUpdateOffer,
  toDefinitions,
  keyFromName,
  type DefinitionRow,
  type OfferDraft,
} from "./products-form";

const TODAY = "2026-12-04";

describe("product form", () => {
  const draft = {
    code: "atlas",
    name: " Atlas ",
    description: "",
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

  it("needs a name", () => {
    expect(toCreateProduct({ ...draft, name: " " })).toEqual({
      ok: false,
      error: "name",
    });
  });
});

const CURRENCIES = new Map([
  ["CLP", 0],
  ["USD", 2],
]);

describe("currencies from the list", () => {
  const row = {
    key: "a",
    currency: "CLP",
    period: "MONTHLY" as const,
    amount: "19990",
    providers: ["MERCADOPAGO"],
  };

  it("refuses a three-letter code that is not a platform currency", () => {
    expect(toPrices([{ ...row, currency: "PEP" }], CURRENCIES)).toEqual({
      ok: false,
      error: "0:currency",
    });
    expect(
      toCreateCoupon(
        {
          ...EMPTY_COUPON_DRAFT,
          name: "Launch",
          value: "4990",
          currency: "PEP",
          months: "3",
          offers: ["PRO"],
        },
        CURRENCIES
      )
    ).toEqual({ ok: false, error: "currency" });
  });

  it("takes a listed currency", () => {
    expect(
      toPrices([{ ...row, currency: "USD", amount: "24" }], CURRENCIES)
    ).toMatchObject({ ok: true, value: [{ currency: "USD", amount: 24 }] });
  });
});

describe("coupon months", () => {
  const draft = {
    ...EMPTY_COUPON_DRAFT,
    name: "Launch",
    value: "4990",
    offers: ["PRO"],
  };

  it.each(["0", "37", "1.5", "", "x"])("refuses %j", (months) => {
    expect(toCreateCoupon({ ...draft, months })).toEqual({
      ok: false,
      error: "months",
    });
  });

  it.each(["1", "36"])("takes %j", (months) => {
    expect(toCreateCoupon({ ...draft, months })).toMatchObject({ ok: true });
  });

  it.each(["24.50", "-5"])("rejects an invalid coupon amount %j", (value) => {
    expect(toCreateCoupon({ ...draft, value })).toEqual({
      ok: false,
      error: "value",
    });
  });
});

describe("plan form", () => {
  const draft: OfferDraft = {
    code: "PRO",
    name: " Pro ",
    description: "  For growing teams. ",
    currency: "CLP",
    monthlyPrice: "19990",
    annualPrice: "",
    sortOrder: "2",
    visible: true,
    purchasable: true,
    limits: {
      members: { unlimited: false, value: "10" },
      boards: { unlimited: true, value: "" },
    },
    features: { teams: true },
  };

  it("builds a creation with limits and features in definition order", () => {
    expect(
      toCreateOffer(draft, ["members", "boards"], ["teams", "saml"], CURRENCIES)
    ).toEqual({
      ok: true,
      value: {
        code: "PRO",
        currency: "CLP",
        name: "Pro",
        description: "For growing teams.",
        monthlyPrice: 19990,
        annualPrice: null,
        limits: { members: 10, boards: null },
        features: { teams: true, saml: false },
        sortOrder: 2,
        visible: true,
        purchasable: true,
      },
    });
  });

  it("names the limit that is neither a number nor unlimited", () => {
    expect(
      toUpdateOffer(
        { ...draft, limits: { members: { unlimited: false, value: "" } } },
        ["members"],
        []
      )
    ).toEqual({ ok: false, error: "limit:members" });
  });

  it("needs a monthly price to sell a new plan online", () => {
    expect(toCreateOffer({ ...draft, monthlyPrice: "" }, [], [])).toEqual({
      ok: false,
      error: "monthlyPrice",
    });
    expect(
      toCreateOffer({ ...draft, monthlyPrice: "", purchasable: false }, [], [])
    ).toMatchObject({ ok: true, value: { monthlyPrice: null } });
  });

  it("sends no prices on an edit, so the backend keeps them", () => {
    const result = toUpdateOffer({ ...draft, monthlyPrice: "" }, [], []);

    expect(result.ok).toBe(true);
    expect(result.ok && result.value).not.toHaveProperty("monthlyPrice");
    expect(result.ok && result.value).not.toHaveProperty("annualPrice");
  });

  it("sends an empty description on an edit, so the backend clears it", () => {
    expect(
      toUpdateOffer({ ...draft, description: "   " }, [], [])
    ).toMatchObject({ ok: true, value: { description: "" } });
  });

  it("refuses a description over 280 characters", () => {
    expect(
      toUpdateOffer({ ...draft, description: "x".repeat(281) }, [], [])
    ).toEqual({ ok: false, error: "description" });
    expect(
      toCreateOffer({ ...draft, description: ` ${"x".repeat(280)} ` }, [], [])
    ).toMatchObject({ ok: true, value: { description: "x".repeat(280) } });
  });

  it("counts each Unicode code point once", () => {
    const description = "😀".repeat(280);
    expect(toUpdateOffer({ ...draft, description }, [], [])).toMatchObject({
      ok: true,
      value: { description },
    });
    expect(
      toUpdateOffer({ ...draft, description: description + "😀" }, [], [])
    ).toEqual({ ok: false, error: "description" });
  });

  it.each(["a/b", "PRO-1", "1PRO", "A".repeat(33)])(
    "refuses an invalid offer code %j",
    (code) => {
      expect(toCreateOffer({ ...draft, code }, [], [])).toEqual({
        ok: false,
        error: "code",
      });
    }
  );

  it("refuses a currency off the list", () => {
    expect(
      toCreateOffer({ ...draft, currency: "PEP" }, [], [], CURRENCIES)
    ).toEqual({ ok: false, error: "currency" });
  });
});

describe("definitions form", () => {
  const row = (patch: Partial<DefinitionRow>): DefinitionRow => ({
    id: "x",
    key: "members",
    name: "Miembros",
    unit: "",
    saved: true,
    removed: false,
    ...patch,
  });

  it("leaves removed rows out and trims", () => {
    expect(
      toDefinitions(
        [row({}), row({ id: "y", key: "boards", removed: true })],
        [row({ id: "z", key: "teams", name: " Equipos ", unit: "x" })]
      )
    ).toEqual({
      ok: true,
      value: {
        limitDefinitions: [{ key: "members", name: "Miembros", unit: null }],
        featureDefinitions: [{ key: "teams", name: "Equipos" }],
      },
    });
  });

  it("names the kind and row of a bad key, a duplicate and a long unit", () => {
    expect(toDefinitions([row({ key: "Members" })], [])).toEqual({
      ok: false,
      error: "limits:0:key",
    });
    expect(toDefinitions([], [row({}), row({ id: "y" })])).toEqual({
      ok: false,
      error: "features:1:duplicate",
    });
    expect(toDefinitions([row({ unit: "x".repeat(17) })], [])).toEqual({
      ok: false,
      error: "limits:0:unit",
    });
  });

  it("derives a key from a name", () => {
    expect(keyFromName("Tableros compartidos")).toBe("tablerosCompartidos");
    expect(keyFromName("Refresco mínimo (s)")).toBe("refrescoMinimoS");
    expect(keyFromName("2 factores")).toBe("factores");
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
