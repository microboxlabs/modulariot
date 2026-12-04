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

import {
  GET as listPromos,
  POST as createPromo,
} from "./[product]/promo-codes/route";
import { POST as deactivatePromo } from "./[product]/promo-codes/[code]/deactivate/route";
import { GET as listOffers } from "./[product]/offers/route";
import {
  GET as getPlan,
  PUT as putPlan,
} from "../orgs/[slug]/products/[product]/plan/route";

const FORWARDED = { ok: true };
const request = new Request("http://localhost");
const product = { params: Promise.resolve({ product: "trama" }) };
const promo = {
  params: Promise.resolve({ product: "trama", code: "BETA-2026" }),
};
const orgPlan = {
  params: Promise.resolve({ slug: "acme sa", product: "trama" }),
};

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

describe("product discount codes proxy", () => {
  it("forwards the list", async () => {
    await listPromos(request, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/products/trama/promo-codes"
    );
  });

  it("forwards a creation with its body", async () => {
    const body = {
      code: "BETA-2026",
      offers: ["PRO"],
      introPrice: 9900,
      introMonths: 3,
      maxRedemptions: 50,
      validFrom: null,
      validUntil: "2027-01-01T00:00:00Z",
    };

    await createPromo(jsonRequest("POST", body), product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/products/trama/promo-codes",
      { method: "POST", body }
    );
  });

  it("answers 400 to an unparseable body", async () => {
    const bad = new Request("http://localhost", {
      method: "POST",
      body: "not json",
    });

    const response = await createPromo(bad, product);

    expect(response.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards a deactivation", async () => {
    await deactivatePromo(request, promo);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/products/trama/promo-codes/BETA-2026/deactivate",
      { method: "POST", body: {} }
    );
  });

  it("refuses a code or product that is not a plain segment", async () => {
    const badCode = await deactivatePromo(request, {
      params: Promise.resolve({ product: "trama", code: "../x" }),
    });
    const badProduct = await listPromos(request, {
      params: Promise.resolve({ product: "a/b" }),
    });

    expect(badCode.status).toBe(400);
    expect(badProduct.status).toBe(400);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("forwards the offers list", async () => {
    await listOffers(request, product);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/products/trama/offers"
    );
  });
});

describe("organization product plan proxy", () => {
  it("reads the plan through the platform route with the slug encoded", async () => {
    await getPlan(request, orgPlan);

    expect(forwardToQuarkus).toHaveBeenCalledWith(
      "/api/v1/platform/orgs/acme%20sa/products/trama/plan"
    );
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

describe("platform owner gate", () => {
  it.each([
    ["list", () => listPromos(request, product)],
    ["create", () => createPromo(jsonRequest("POST", {}), product)],
    ["deactivate", () => deactivatePromo(request, promo)],
    ["offers", () => listOffers(request, product)],
    ["plan read", () => getPlan(request, orgPlan)],
    ["plan write", () => putPlan(jsonRequest("PUT", {}), orgPlan)],
  ])("refuses a non-owner on %s without forwarding", async (_name, call) => {
    denyAs(403);

    const response = await call();

    expect(response.status).toBe(403);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });

  it("refuses a caller without a session", async () => {
    denyAs(401);

    const response = await listPromos(request, product);

    expect(response.status).toBe(401);
    expect(forwardToQuarkus).not.toHaveBeenCalled();
  });
});
