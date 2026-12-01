import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));

vi.mock("@/auth", () => ({ auth }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { resolveTenantScope } from "./tenant-scope";

let userCounter = 0;

function stubScopes(response: Response) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
}

describe("resolveTenantScope", () => {
  beforeEach(() => {
    userCounter += 1;
    process.env.MIOT_MODULITH_URL = "http://modulith.test";
    auth.mockResolvedValue({
      user: { id: `u-${userCounter}`, email: "ana@example.com" },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("passes on the email_not_verified code", async () => {
    stubScopes(
      Response.json(
        { error: "Email not verified", code: "email_not_verified" },
        { status: 403 }
      )
    );

    const result = await resolveTenantScope();

    expect(result.resolved).toBe(false);
    if (result.resolved) return;
    expect(result.code).toBe("email_not_verified");
    expect(result.response.status).toBe(403);
    expect(await result.response.json()).toEqual({
      error: "Email not verified",
      code: "email_not_verified",
    });
  });

  it("answers 502 without a code for other modulith errors", async () => {
    stubScopes(new Response("{}", { status: 403 }));

    const result = await resolveTenantScope();

    expect(result.resolved).toBe(false);
    if (result.resolved) return;
    expect(result.code).toBeUndefined();
    expect(result.response.status).toBe(502);
  });

  it("answers 403 without a code when the caller has no organization", async () => {
    stubScopes(Response.json([], { status: 200 }));

    const result = await resolveTenantScope();

    expect(result.resolved).toBe(false);
    if (result.resolved) return;
    expect(result.code).toBeUndefined();
    expect(result.response.status).toBe(403);
  });
});
