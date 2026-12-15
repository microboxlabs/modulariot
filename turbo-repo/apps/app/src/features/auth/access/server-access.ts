import "server-only";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { logger } from "@/lib/logger";
import { modulithHost } from "@/lib/modulith-host";
import { resolveTenantScope } from "@/app/api/utils/tenant-scope";
import { quarkusAuthHeaders } from "@/app/api/utils/quarkus-proxy";
import { PLATFORM_OWNER_ROLE } from "@/features/settings-admin/platform/platform.types";
import { decideAccess, describeRule, type AccessRule } from "./access-control";

async function fetchPermissions(org: string): Promise<string[]> {
  const headers = await quarkusAuthHeaders();
  if (!headers) throw new Error("No session");
  const res = await fetch(
    `${modulithHost()}/api/v1/orgs/${encodeURIComponent(org)}/me/access`,
    { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) }
  );
  if (!res.ok) throw new Error(`GET me/access → ${res.status}`);
  const body = (await res.json()) as { permissions?: string[] };
  return body.permissions ?? [];
}

/**
 * The caller's permissions in the active organization. `unavailable` marks a failed read
 * (backend down, timeout) as opposed to a real answer, so a hiccup is never taken for a denial.
 */
async function loadAccess(
  session: Session
): Promise<{ permissions: string[] | null; unavailable: boolean }> {
  if (!session.user) return { permissions: null, unavailable: false };
  const scope = await resolveTenantScope();
  if (!scope.resolved) {
    return { permissions: null, unavailable: scope.response.status >= 500 };
  }
  const org = scope.scope.activeOrg.slug;
  try {
    return { permissions: await fetchPermissions(org), unavailable: false };
  } catch (err) {
    logger.error({ err, org }, "Failed to load the caller's permissions");
    return { permissions: null, unavailable: true };
  }
}

/** The caller's permissions in the active organization; `null` when they cannot be loaded. */
async function loadPermissions(session: Session): Promise<string[] | null> {
  return (await loadAccess(session)).permissions;
}

/** Thrown by a page gate when access could not be decided: the page's error boundary offers a retry. */
export class AccessUnavailableError extends Error {
  constructor() {
    super("Access could not be verified: the backend is unavailable");
    this.name = "AccessUnavailableError";
  }
}

type Verdict = "allow" | "deny" | "unavailable";

async function decideRule(
  session: Session,
  rule: AccessRule
): Promise<Verdict> {
  if ((rule.requiredPermissions?.length ?? 0) === 0) return "allow";
  const { permissions, unavailable } = await loadAccess(session);
  if (unavailable) return "unavailable";
  return decideAccess(rule, permissions) ? "allow" : "deny";
}

/** The signed-in caller's permissions in the active organization; null without a session or when unreadable. */
export async function currentPermissions(): Promise<string[] | null> {
  const session = await auth();
  return session?.user ? loadPermissions(session) : null;
}

/** Decides one gate for a session with its permissions in the active organization. */
export async function hasAccess(
  session: Session,
  rule: AccessRule
): Promise<boolean> {
  if ((rule.requiredPermissions?.length ?? 0) === 0) return true;
  return decideAccess(rule, await loadPermissions(session));
}

/** Whether the caller holds `PLATFORM_OWNER`; false when the modulith cannot be read. */
export async function isPlatformOwner(): Promise<boolean> {
  try {
    const headers = await quarkusAuthHeaders();
    if (!headers) return false;
    const res = await fetch(`${modulithHost()}/api/v1/platform/roles/me`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`GET platform/roles/me → ${res.status}`);
    const body = (await res.json()) as { roleCodes?: unknown };
    return (
      Array.isArray(body.roleCodes) &&
      body.roleCodes.includes(PLATFORM_OWNER_ROLE)
    );
  } catch (err) {
    logger.error({ err }, "Failed to load the caller's platform roles");
    return false;
  }
}

type PermissionResult =
  | { authorized: true; session: Session }
  | { authorized: false; response: NextResponse };

/** API route gate: 401 without a session, 403 when the gate is closed. */
export async function requirePermission(
  rule: AccessRule,
  context?: string
): Promise<PermissionResult> {
  return authorize(
    (session) => decideRule(session, rule),
    describeRule(rule),
    context
  );
}

/**
 * API route gate for operations that affect the whole deployment, not one
 * organization: only a platform owner passes.
 */
export async function requirePlatformOwner(
  context?: string
): Promise<PermissionResult> {
  return authorize(() => isPlatformOwner(), PLATFORM_OWNER_ROLE, context);
}

async function authorize(
  decide: (session: Session) => Promise<boolean | Verdict>,
  key: string,
  context?: string
): Promise<PermissionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  const verdict = normalize(await decide(session));
  if (verdict === "allow") {
    return { authorized: true, session };
  }
  if (verdict === "unavailable") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Access could not be verified" },
        { status: 503 }
      ),
    };
  }
  logger.warn(
    { userEmail: session.user.email, key, context },
    "Forbidden: caller lacks the required access"
  );
  return {
    authorized: false,
    response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
  };
}

/** Server page gate. Sends the caller to the no-access page when the gate is closed. */
export async function guardPage(
  rule: AccessRule,
  context: string
): Promise<void> {
  await guard(
    (session) => decideRule(session, rule),
    describeRule(rule),
    context
  );
}

/** Server page gate for deployment-wide pages: only a platform owner passes. */
export async function guardPlatformOwnerPage(context: string): Promise<void> {
  await guard(() => isPlatformOwner(), PLATFORM_OWNER_ROLE, context);
}

function normalize(result: boolean | Verdict): Verdict {
  if (typeof result === "string") return result;
  return result ? "allow" : "deny";
}

async function guard(
  decide: (session: Session) => Promise<boolean | Verdict>,
  key: string,
  context: string
): Promise<void> {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  const verdict = normalize(await decide(session));
  if (verdict === "allow") return;
  if (verdict === "unavailable") throw new AccessUnavailableError();
  logger.warn(
    { userEmail: session.user.email, key, context },
    "Forbidden: caller lacks the required access"
  );
  redirect(`/no-access?from=${encodeURIComponent(context)}`);
}
