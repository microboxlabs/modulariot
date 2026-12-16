import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { auth, resolveTenantScope, quarkusAuthHeaders, notFound, redirect } =
  vi.hoisted(() => ({
    auth: vi.fn(),
    resolveTenantScope: vi.fn(),
    quarkusAuthHeaders: vi.fn(),
    notFound: vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    }),
    redirect: vi.fn(() => {
      throw new Error("NEXT_REDIRECT");
    }),
  }));

vi.mock("@/auth", () => ({ auth }));
vi.mock("next/navigation", () => ({ notFound, redirect }));
vi.mock("@/app/api/utils/tenant-scope", () => ({ resolveTenantScope }));
vi.mock("@/app/api/utils/quarkus-proxy", () => ({ quarkusAuthHeaders }));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  AccessUnavailableError,
  currentPermissions,
  guardPage,
  guardPlatformOwnerPage,
  hasAccess,
  requirePermission,
  requirePlatformOwner,
} from "./server-access";
import { ACCESS_UNAVAILABLE_DIGEST } from "./access-control";
import { ACCESS_RULES } from "./access-rules";

let userCounter = 0;

function freshSession() {
  userCounter += 1;
  return {
    user: { id: `u-${userCounter}`, email: `ana-${userCounter}@example.com` },
  };
}

function stubPermissions(permissions: string[]) {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ permissions }), { status: 200 })
      )
  );
}

describe("server access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.MIOT_MODULITH_URL = "http://modulith.test";
    resolveTenantScope.mockResolvedValue({
      resolved: true,
      scope: { activeOrg: { slug: "acme" } },
    });
    quarkusAuthHeaders.mockResolvedValue({ Authorization: "Bearer t" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("decides with the active org's permissions", async () => {
    stubPermissions(["coordination:kanban.view"]);

    await expect(
      hasAccess(freshSession() as never, ACCESS_RULES.kanban)
    ).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      "http://modulith.test/api/v1/orgs/acme/me/access",
      expect.anything()
    );
  });

  it("revokes a custom role permission on the next check for the same session", async () => {
    const session = freshSession();
    stubPermissions(["coordination:kanban.view"]);
    await expect(
      hasAccess(session as never, ACCESS_RULES.kanban)
    ).resolves.toBe(true);

    stubPermissions([]);
    await expect(
      hasAccess(session as never, ACCESS_RULES.kanban)
    ).resolves.toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/me/access"),
      expect.objectContaining({ cache: "no-store" })
    );
  });

  it("denies without the permission", async () => {
    stubPermissions(["calendar:view"]);

    await expect(
      hasAccess(freshSession() as never, ACCESS_RULES.kanban)
    ).resolves.toBe(false);
  });

  it("denies when the permissions cannot be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 502 }))
    );

    await expect(
      hasAccess(freshSession() as never, ACCESS_RULES.kanban)
    ).resolves.toBe(false);
  });

  it("denies when the organization cannot be resolved", async () => {
    resolveTenantScope.mockResolvedValue({
      resolved: false,
      response: new Response("", { status: 403 }),
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      hasAccess(freshSession() as never, ACCESS_RULES.kanban)
    ).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("opens a rule without permissions without asking the modulith", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(hasAccess(freshSession() as never, {})).resolves.toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("requirePermission answers 401 without a session and 403 when closed", async () => {
    auth.mockResolvedValueOnce(null);
    const anonymous = await requirePermission(ACCESS_RULES.adminConsole);
    expect(anonymous.authorized).toBe(false);
    if (!anonymous.authorized) expect(anonymous.response.status).toBe(401);

    auth.mockResolvedValueOnce(freshSession());
    stubPermissions([]);
    const denied = await requirePermission(ACCESS_RULES.adminConsole);
    expect(denied.authorized).toBe(false);
    if (!denied.authorized) expect(denied.response.status).toBe(403);

    auth.mockResolvedValueOnce(freshSession());
    stubPermissions(["admin:console"]);
    const allowed = await requirePermission(ACCESS_RULES.adminConsole);
    expect(allowed.authorized).toBe(true);
  });

  it("guardPage sends to sign-in without a session and to no-access when closed", async () => {
    auth.mockResolvedValueOnce(null);
    await expect(guardPage(ACCESS_RULES.finished, "/finished")).rejects.toThrow(
      "NEXT_REDIRECT"
    );
    expect(redirect).toHaveBeenLastCalledWith("/sign-in");

    auth.mockResolvedValueOnce(freshSession());
    stubPermissions([]);
    await expect(guardPage(ACCESS_RULES.finished, "/finished")).rejects.toThrow(
      "NEXT_REDIRECT"
    );
    expect(redirect).toHaveBeenLastCalledWith("/no-access?from=%2Ffinished");
    expect(notFound).not.toHaveBeenCalled();

    auth.mockResolvedValueOnce(freshSession());
    stubPermissions(["coordination:finished.view"]);
    await expect(
      guardPage(ACCESS_RULES.finished, "/finished")
    ).resolves.toBeUndefined();
  });

  async function expectUnavailable() {
    auth.mockResolvedValue(freshSession());
    await expect(
      guardPage(ACCESS_RULES.finished, "/finished")
    ).rejects.toMatchObject({
      name: "AccessUnavailableError",
      digest: ACCESS_UNAVAILABLE_DIGEST,
    });
    expect(redirect).not.toHaveBeenCalled();
    await expect(
      requirePermission(ACCESS_RULES.finished)
    ).resolves.toMatchObject({
      authorized: false,
      response: { status: 503 },
    });
  }

  it("offers retry and returns 503 when permissions cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 502 }))
    );
    await expectUnavailable();
  });

  it("offers retry and returns 503 when organization resolution fails", async () => {
    resolveTenantScope.mockResolvedValue({
      resolved: false,
      response: new Response("", { status: 502 }),
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expectUnavailable();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("checks permissions again after a timeout for the same session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"))
    );
    await expectUnavailable();
    await expect(currentPermissions("retry")).rejects.toThrow(
      AccessUnavailableError
    );
    await expect(currentPermissions()).resolves.toBeNull();

    stubPermissions(["coordination:finished.view"]);
    await expect(
      guardPage(ACCESS_RULES.finished, "/finished")
    ).resolves.toBeUndefined();
  });

  it("cannot grant access from a string instead of a permission list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ permissions: "coordination:finished.view" })
      )
    );
    await expectUnavailable();
  });

  it.each(["scope", "permissions"])(
    "keeps a 403 from %s as a denial",
    async (source) => {
      auth.mockResolvedValue(freshSession());
      const response = new Response("", { status: 403 });
      if (source === "scope") {
        resolveTenantScope.mockResolvedValue({ resolved: false, response });
      }
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      await expect(
        guardPage(ACCESS_RULES.finished, "/finished")
      ).rejects.toThrow("NEXT_REDIRECT");
      expect(redirect).toHaveBeenCalledWith("/no-access?from=%2Ffinished");
      await expect(
        requirePermission(ACCESS_RULES.finished)
      ).resolves.toMatchObject({
        authorized: false,
        response: { status: 403 },
      });
    }
  );

  it("requirePlatformOwner needs a platform owner, not admin:console", async () => {
    const fetchSpy = vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ roleCodes: [] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchSpy);
    auth.mockResolvedValue(freshSession());

    const orgAdmin = await requirePlatformOwner("/api/admin/logs");
    expect(orgAdmin.authorized).toBe(false);
    if (!orgAdmin.authorized) expect(orgAdmin.response.status).toBe(403);
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://modulith.test/api/v1/platform/roles/me",
      expect.anything()
    );
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("/me/access"),
      expect.anything()
    );

    fetchSpy.mockImplementation(
      async () =>
        new Response(JSON.stringify({ roleCodes: ["PLATFORM_OWNER"] }), {
          status: 200,
        })
    );
    const owner = await requirePlatformOwner("/api/admin/logs");
    expect(owner.authorized).toBe(true);
  });

  it("offers retry and returns 503 when platform roles cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 502 }))
    );
    auth.mockResolvedValue(freshSession());

    await expect(guardPlatformOwnerPage("/admin/console/logs")).rejects.toThrow(
      AccessUnavailableError
    );
    expect(redirect).not.toHaveBeenCalled();
    await expect(
      requirePlatformOwner("/api/admin/logs")
    ).resolves.toMatchObject({
      authorized: false,
      response: { status: 503 },
    });
  });

  it("guardPlatformOwnerPage sends a non-owner to no-access", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ roleCodes: [] }), { status: 200 })
        )
    );
    auth.mockResolvedValueOnce(freshSession());
    await expect(guardPlatformOwnerPage("/admin/console/logs")).rejects.toThrow(
      "NEXT_REDIRECT"
    );
    expect(redirect).toHaveBeenLastCalledWith(
      "/no-access?from=%2Fadmin%2Fconsole%2Flogs"
    );
  });

  it("currentPermissions is null without a session", async () => {
    auth.mockResolvedValueOnce(null);
    await expect(currentPermissions()).resolves.toBeNull();

    auth.mockResolvedValueOnce(freshSession());
    stubPermissions(["calendar:view"]);
    await expect(currentPermissions()).resolves.toEqual(["calendar:view"]);
  });
});
