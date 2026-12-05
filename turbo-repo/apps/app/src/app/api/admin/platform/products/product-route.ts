import { NextResponse } from "next/server";
import { requirePlatformOwner } from "@/features/auth/access/server-access";

const PRODUCT = /^[a-z0-9_-]{1,64}$/;
const PROMO_CODE = /^[A-Za-z0-9_-]{1,40}$/;
const OFFER = /^[A-Za-z0-9_-]{1,40}$/;
const NUMERIC_ID = /^\d{1,18}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validProduct(product: string): boolean {
  return PRODUCT.test(product);
}

export function validPromoCode(code: string): boolean {
  return PROMO_CODE.test(code);
}

export function validOffer(code: string): boolean {
  return OFFER.test(code);
}

export function validNumericId(id: string): boolean {
  return NUMERIC_ID.test(id);
}

export function validUuid(id: string): boolean {
  return UUID.test(id);
}

/** Any non-empty slug except "." and "..", which would change the upstream path once encoded. */
export function validSlug(slug: string): boolean {
  return slug !== "" && slug !== "." && slug !== "..";
}

/** The upstream path with only the `allowed` query parameters of `request`, in that order. */
export function withQuery(
  path: string,
  request: Request,
  allowed: readonly string[]
): string {
  const source = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of allowed) {
    const value = source.get(key);
    if (value !== null && value !== "") query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

export function invalidPath() {
  return NextResponse.json({ error: "Invalid path" }, { status: 400 });
}

export function invalidJson() {
  return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
}

export async function readJson(
  request: Request
): Promise<{ body: unknown } | null> {
  try {
    return { body: await request.json() };
  } catch {
    return null;
  }
}

/** The 401/403 response for a caller who is not a platform owner, else null. */
export async function refusedUnlessOwner(
  context: string
): Promise<NextResponse | null> {
  const access = await requirePlatformOwner(context);
  return access.authorized ? null : access.response;
}
