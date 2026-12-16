import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { forwardToQuarkus, requirePlatformOwner } = vi.hoisted(() => ({
  forwardToQuarkus: vi.fn(),
  requirePlatformOwner: vi.fn(),
}));
vi.mock("@/app/api/utils/quarkus-proxy", () => ({ forwardToQuarkus }));
vi.mock("@/features/auth/access/server-access", () => ({
  requirePlatformOwner,
}));

import { GET as listProducts, POST as createProduct } from "./route";
import { PUT as updateProduct } from "./[product]/route";
import {
  GET as listOffers,
  POST as createOffer,
} from "./[product]/offers/route";
import { PUT as updateOffer } from "./[product]/offers/[code]/route";
import { POST as offerAction } from "./[product]/offers/[code]/[action]/route";
import { GET as listCurrencies } from "./catalog/currencies/route";
import {
  GET as listPrices,
  PUT as putPrices,
} from "./[product]/offers/[code]/prices/route";
import {
  GET as listCoupons,
  POST as createCoupon,
} from "./[product]/coupons/route";
import { PUT as updateCoupon } from "./[product]/coupons/[id]/route";
import { POST as deactivateCoupon } from "./[product]/coupons/[id]/deactivate/route";
import {
  GET as listCodes,
  POST as createCode,
} from "./[product]/promotion-codes/route";
import { POST as generateCodes } from "./[product]/promotion-codes/batch/route";
import { POST as deactivateCode } from "./[product]/promotion-codes/[code]/deactivate/route";
import { GET as listRedemptions } from "./[product]/redemptions/route";
import { GET as listSubscribers } from "./[product]/subscribers/route";
import { GET as summary } from "./[product]/summary/route";
import { GET as usage } from "./[product]/orgs/[slug]/usage/route";
import { POST as cancelSubscription } from "./[product]/subscriptions/[id]/cancel/route";
import {
  GET as getPlan,
  PUT as putPlan,
} from "../orgs/[slug]/products/[product]/plan/route";

const FORWARDED = { ok: true };
const SUBSCRIPTION = "8f14e45f-ceea-467a-9b1c-2f3d4e5a6b7c";
const BASE = "/api/v1/platform/products/trama";
const request = new Request("http://localhost");

function route<T extends Record<string, string>>(params: T) {
  return { params: Promise.resolve(params) };
}

const product = route({ product: "trama" });
const offer = route({ product: "trama", code: "PRO" });
const archive = route({ product: "trama", code: "PRO", action: "archive" });
const unarchive = route({ product: "trama", code: "PRO", action: "unarchive" });
const coupon = route({ product: "trama", id: "42" });
const code = route({ product: "trama", code: "BETA-2026" });
const org = route({ product: "trama", slug: "acme sa" });
const subscription = route({ product: "trama", id: SUBSCRIPTION });
const orgPlan = route({ slug: "acme sa", product: "trama" });

function jsonRequest(method: string, body: unknown): Request {
  return new Request("http://localhost", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function denyAs(status: number) {
  requirePlatformOwner.mockResolvedValue({
    authorized: false,
    response: NextResponse.json({ error: "Forbidden" }, { status }),
  });
}

beforeEach(() => {
  forwardToQuarkus.mockReset();
  forwardToQuarkus.mockResolvedValue(FORWARDED);
  requirePlatformOwner.mockReset();
  requirePlatformOwner.mockResolvedValue({ authorized: true, session: {} });
});

describe("products proxy", () => {
  it("forwards the list", async () => {
    await listProducts();

    expect(forwardToQuarkus).toHaveBeenCalledWith("/api/v1/platform/products");
  });

  it("forwards a creation with its body", async () => {
    const body = { code: "atlas", name: "Atlas", description: null };

    await createProduct(jsonRequest("POST", body));

    expect(forwardToQuarkus).toHaveBeenCalledWith("/api/v1/platform/products", {
      method: "POST",
      body,
    });
  });

  it("forwards an update with its body", async () => {
    const body = { name: "Trama", description: "Boards", status: "ARCHIVED" };

    await updateProduct(jsonRequest("PUT", body), product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(BASE, {
      method: "PUT",
      body,
    });
  });

  it("answers 400 to an unparseable body", async () => {
    const bad = new Request("http://localhost", {
      method: "POST",
      body: "not json",
    });

    const response = await createProduct(bad);

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });
});

describe("offers and prices proxy", () => {
  it("forwards the platform offers list", async () => {
    await listOffers(request, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(`${BASE}/offers`);
  });

  it("forwards the prices read and their replacement", async () => {
    const body = {
      prices: [
        {
          currency: "CLP",
          period: "MONTHLY",
          amount: 19990,
          providers: ["MERCADOPAGO"],
        },
      ],
    };

    await listPrices(request, offer);
    await putPrices(jsonRequest("PUT", body), offer);

    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      1,
      `${BASE}/offers/PRO/prices`
    );
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      2,
      `${BASE}/offers/PRO/prices`,
      { method: "PUT", body }
    );
  });
});

describe("offer writes and currencies proxy", () => {
  const body = {
    name: "Pro",
    description: "For growing teams.",
    limits: { members: 10 },
    features: { teams: true },
    sortOrder: 2,
    visible: true,
    purchasable: true,
  };

  it("forwards an offer creation with its body", async () => {
    const created = {
      ...body,
      code: "PRO",
      currency: "CLP",
      monthlyPrice: 19990,
      annualPrice: null,
    };

    await createOffer(jsonRequest("POST", created), product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(`${BASE}/offers`, {
      method: "POST",
      body: created,
    });
  });

  it("forwards an offer edit with its body", async () => {
    await updateOffer(jsonRequest("PUT", body), offer);

    expect(forwardToQuarkus).toHaveBeenCalledWith(`${BASE}/offers/PRO`, {
      method: "PUT",
      body,
    });
  });

  it("forwards archiving and unarchiving", async () => {
    await offerAction(request, archive);
    await offerAction(request, unarchive);

    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      1,
      `${BASE}/offers/PRO/archive`,
      { method: "POST", body: {} }
    );
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      2,
      `${BASE}/offers/PRO/unarchive`,
      { method: "POST", body: {} }
    );
  });

  it("refuses an unknown offer action or a code that is not a plain segment", async () => {
    const badAction = await offerAction(
      request,
      route({ product: "trama", code: "PRO", action: "delete" })
    );
    const badCode = await updateOffer(
      jsonRequest("PUT", body),
      route({ product: "trama", code: "../x" })
    );

    expect(badAction.status).toBe(400);
    expect(badCode.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("answers 400 to an unparseable offer body", async () => {
    const bad = new Request("http://localhost", { method: "POST", body: "x" });

    const response = await createOffer(bad, product);

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards the currencies list", async () => {
    await listCurrencies();

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/products/catalog/currencies"
    );
  });

  it("forwards edits for a product whose code is currencies", async () => {
    const body = { name: "Currencies", description: null, status: "ACTIVE" };
    await updateProduct(
      jsonRequest("PUT", body),
      route({ product: "currencies" })
    );

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/products/currencies",
      {
        method: "PUT",
        body,
      }
    );
  });
});

describe("coupons proxy", () => {
  it("forwards the list, a creation and an update", async () => {
    const created = {
      name: "Launch",
      type: "PERCENT_OFF",
      value: 20,
      currency: null,
      months: 3,
      offers: ["PRO"],
      validFrom: null,
      validUntil: null,
      maxRedemptions: 100,
    };
    const updated = {
      name: "Launch",
      offers: ["PRO"],
      validFrom: null,
      validUntil: null,
      maxRedemptions: 50,
    };

    await listCoupons(request, product);
    await createCoupon(jsonRequest("POST", created), product);
    await updateCoupon(jsonRequest("PUT", updated), coupon);

    expect(forwardToQuarkus).toHaveBeenNthCalledWith(1, `${BASE}/coupons`);
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(2, `${BASE}/coupons`, {
      method: "POST",
      body: created,
    });
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(3, `${BASE}/coupons/42`, {
      method: "PUT",
      body: updated,
    });
  });

  it("forwards a deactivation", async () => {
    await deactivateCoupon(request, coupon);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/coupons/42/deactivate`,
      { method: "POST", body: {} }
    );
  });

  it("refuses a coupon id that is not a number", async () => {
    const response = await deactivateCoupon(
      request,
      route({ product: "trama", id: "../x" })
    );

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });
});

describe("promotion codes proxy", () => {
  it("forwards only the known filters of the list", async () => {
    const listed = new Request(
      "http://localhost/x?coupon=42&active=true&text=beta&page=1&size=50&other=1&organization="
    );

    await listCodes(listed, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/promotion-codes?coupon=42&active=true&text=beta&page=1&size=50`
    );
  });

  it("forwards a creation, a batch and a deactivation", async () => {
    const created = {
      coupon: 42,
      code: null,
      maxRedemptions: 1,
      organization: "acme",
      email: null,
      expiresAt: null,
    };
    const batch = { coupon: 42, count: 10, prefix: "LAUNCH", expiresAt: null };

    await createCode(jsonRequest("POST", created), product);
    await generateCodes(jsonRequest("POST", batch), product);
    await deactivateCode(request, code);

    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      1,
      `${BASE}/promotion-codes`,
      { method: "POST", body: created }
    );
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      2,
      `${BASE}/promotion-codes/batch`,
      { method: "POST", body: batch }
    );
    expect(forwardToQuarkus).toHaveBeenNthCalledWith(
      3,
      `${BASE}/promotion-codes/BETA-2026/deactivate`,
      { method: "POST", body: {} }
    );
  });

  it("refuses a code or product that is not a plain segment", async () => {
    const badCode = await deactivateCode(
      request,
      route({ product: "trama", code: "../x" })
    );
    const badProduct = await listCodes(request, route({ product: "a/b" }));

    expect(badCode.status).toBe(400);
    expect(badProduct.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards the redemptions with their filters", async () => {
    const listed = new Request(
      "http://localhost/x?coupon=42&organization=acme&text=BETA"
    );

    await listRedemptions(listed, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/redemptions?coupon=42&organization=acme&text=BETA`
    );
  });
});

describe("subscribers proxy", () => {
  it("forwards the list with its filters", async () => {
    const listed = new Request(
      "http://localhost/x?status=ACTIVE&offer=PRO&source=SUBSCRIPTION&text=ac&page=0&size=50"
    );

    await listSubscribers(listed, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/subscribers?status=ACTIVE&offer=PRO&source=SUBSCRIPTION&text=ac&page=0&size=50`
    );
  });

  it("forwards the summary", async () => {
    await summary(request, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(`${BASE}/summary`);
  });

  it("forwards the usage of an organization with the slug encoded", async () => {
    const ranged = new Request(
      "http://localhost/x?from=2026-11-01&to=2026-11-30"
    );

    await usage(ranged, org);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/orgs/acme%20sa/usage?from=2026-11-01&to=2026-11-30`
    );
  });

  it("refuses a slug that would move up the upstream path", async () => {
    const response = await usage(
      request,
      route({ product: "trama", slug: ".." })
    );

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards a cancellation with its reason", async () => {
    const body = { reason: "Customer asked by e-mail" };

    await cancelSubscription(jsonRequest("POST", body), subscription);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      `${BASE}/subscriptions/${SUBSCRIPTION}/cancel`,
      { method: "POST", body }
    );
  });

  it("refuses a subscription id that is not a UUID", async () => {
    const response = await cancelSubscription(
      jsonRequest("POST", { reason: "x" }),
      route({ product: "trama", id: "1" })
    );

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });
});

describe("organization product plan proxy", () => {
  it("reads the plan through the platform route with the slug encoded", async () => {
    await getPlan(request, orgPlan);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/orgs/acme%20sa/products/trama/plan"
    );
  });

  it("refuses a slug that would move up the upstream path", async () => {
    const response = await getPlan(
      request,
      route({ slug: "..", product: "trama" })
    );

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards a manual plan to the platform endpoint", async () => {
    const body = {
      offer: "PRO",
      source: "MANUAL",
      validUntil: "2027-06-30T00:00:00Z",
    };

    await putPlan(jsonRequest("PUT", body), orgPlan);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/orgs/acme%20sa/products/trama/plan",
      { method: "PUT", body }
    );
  });
});

const CALLS: readonly [string, () => Promise<Response>][] = [
  ["products list", () => listProducts()],
  ["product create", () => createProduct(jsonRequest("POST", {}))],
  ["product update", () => updateProduct(jsonRequest("PUT", {}), product)],
  ["offers", () => listOffers(request, product)],
  ["offer create", () => createOffer(jsonRequest("POST", {}), product)],
  ["offer update", () => updateOffer(jsonRequest("PUT", {}), offer)],
  ["offer archive", () => offerAction(request, archive)],
  ["offer unarchive", () => offerAction(request, unarchive)],
  ["currencies", () => listCurrencies()],
  ["prices read", () => listPrices(request, offer)],
  ["prices write", () => putPrices(jsonRequest("PUT", {}), offer)],
  ["coupons list", () => listCoupons(request, product)],
  ["coupon create", () => createCoupon(jsonRequest("POST", {}), product)],
  ["coupon update", () => updateCoupon(jsonRequest("PUT", {}), coupon)],
  ["coupon deactivate", () => deactivateCoupon(request, coupon)],
  ["codes list", () => listCodes(request, product)],
  ["code create", () => createCode(jsonRequest("POST", {}), product)],
  ["codes batch", () => generateCodes(jsonRequest("POST", {}), product)],
  ["code deactivate", () => deactivateCode(request, code)],
  ["redemptions", () => listRedemptions(request, product)],
  ["subscribers", () => listSubscribers(request, product)],
  ["summary", () => summary(request, product)],
  ["usage", () => usage(request, org)],
  [
    "cancel",
    () =>
      cancelSubscription(jsonRequest("POST", { reason: "x" }), subscription),
  ],
  ["plan read", () => getPlan(request, orgPlan)],
  ["plan write", () => putPlan(jsonRequest("PUT", {}), orgPlan)],
];

describe("platform owner gate", () => {
  it.each(CALLS)(
    "refuses a non-owner on %s without forwarding",
    async (_name, call) => {
      denyAs(403);

      const response = await call();

      expect(response.status).toBe(403);
      expect(forwardToQuarkus).not.toHaveBeenCalled();
    }
  );

  it.each(CALLS)(
    "refuses a caller without a session on %s without forwarding",
    async (_name, call) => {
      denyAs(401);

      const response = await call();

      expect(response.status).toBe(401);
      expect(forwardToQuarkus).not.toHaveBeenCalled();
    }
  );
});
