import { NextResponse } from "next/server";
import { requirePlatformOwner } from "@/features/auth/access/server-access";

const PRODUCT = /^[a-z0-9_-]{1,64}$/;
const PROMO_CODE = /^[A-Za-z0-9_-]{1,40}$/;

export function validProduct(product: string): boolean {
  return PRODUCT.test(product);
}

export function validPromoCode(code: string): boolean {
  return PROMO_CODE.test(code);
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
