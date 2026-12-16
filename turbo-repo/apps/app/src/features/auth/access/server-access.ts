import "server-only";
import { z } from "zod";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { logger } from "@/lib/logger";
import { modulithHost } from "@/lib/modulith-host";
import { resolveTenantScope } from "@/app/api/utils/tenant-scope";
import { quarkusAuthHeaders } from "@/app/api/utils/quarkus-proxy";
import { PLATFORM_OWNER_ROLE } from "@/features/settings-admin/platform/platform.types";
import {
  ACCESS_UNAVAILABLE_DIGEST,
  decideAccess,
  describeRule,
  type AccessRule,
} from "./access-control";

type Verdict = "allow" | "deny" | "unavailable";
type GrantRead = string[] | null | "unavailable";
const grants = z.array(z.string());

export class AccessUnavailableError extends Error {
  // Next.js omits the original error message in production.
  readonly digest = ACCESS_UNAVAILABLE_DIGEST;

  constructor() {
    super("Access could not be verified");
    this.name = "AccessUnavailableError";
  }
}

async function readGrants(
  path: string,
  field: "permissions" | "roleCodes"
): Promise<GrantRead> {
  try {
    const headers = await quarkusAuthHeaders();
    if (!headers) return null;
    const res = await fetch(`${modulithHost()}/api/v1/${path}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
    const body = (await res.json()) as Record<string, unknown>;
    return grants.parse(body[field]);
  } catch (err) {
    logger.error({ err, path }, "Failed to load the caller's access");
    return "unavailable";
  }
}

async function loadPermissions(session: Session): Promise<GrantRead> {
  if (!session.user) return null;
  const scope = await resolveTenantScope();
  if (!scope.resolved) {
    return scope.response.status >= 500 ? "unavailable" : null;
  }
  const org = encodeURIComponent(scope.scope.activeOrg.slug);
  return readGrants(`orgs/${org}/me/access`, "permissions");
}

async function decideRule(
  session: Session,
  rule: AccessRule
): Promise<Verdict> {
  if ((rule.requiredPermissions?.length ?? 0) === 0) return "allow";
  const permissions = await loadPermissions(session);
  if (permissions === "unavailable") return "unavailable";
  return decideAccess(rule, permissions) ? "allow" : "deny";
}

async function decidePlatformOwner(): Promise<Verdict> {
  const roles = await readGrants("platform/roles/me", "roleCodes");
  if (roles === "unavailable") return "unavailable";
  return roles?.includes(PLATFORM_OWNER_ROLE) ? "allow" : "deny";
}

export async function currentPermissions(
  onUnavailable: "omit" | "retry" = "omit"
): Promise<string[] | null> {
  const session = await auth();
  if (!session?.user) return null;
  const permissions = await loadPermissions(session);
  if (permissions !== "unavailable") return permissions;
  if (onUnavailable === "retry") throw new AccessUnavailableError();
  return null;
}

export async function hasAccess(
  session: Session,
  rule: AccessRule
): Promise<boolean> {
  return (await decideRule(session, rule)) === "allow";
}

export async function isPlatformOwner(): Promise<boolean> {
  return (await decidePlatformOwner()) === "allow";
}

type PermissionResult =
  | { authorized: true; session: Session }
  | { authorized: false; response: NextResponse };

/** API route gate: 401 without a session, 403 on denial, 503 on a failed read. */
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
  return authorize(decidePlatformOwner, PLATFORM_OWNER_ROLE, context);
}

async function authorize(
  decide: (session: Session) => Promise<Verdict>,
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
  const verdict = await decide(session);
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
  await guard(decidePlatformOwner, PLATFORM_OWNER_ROLE, context);
}

async function guard(
  decide: (session: Session) => Promise<Verdict>,
  key: string,
  context: string
): Promise<void> {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  const verdict = await decide(session);
  if (verdict === "allow") return;
  if (verdict === "unavailable") throw new AccessUnavailableError();
  logger.warn(
    { userEmail: session.user.email, key, context },
    "Forbidden: caller lacks the required access"
  );
  redirect(`/no-access?from=${encodeURIComponent(context)}`);
}
