import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "../../product-route";

/**
 * GET  /api/admin/platform/products/[product]/coupons — the product's coupons
 * POST … — create one
 *
 * Proxies to Quarkus `/api/v1/platform/products/{product}/coupons`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const CONTEXT = "/api/admin/platform/products/coupons";

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(`/api/v1/platform/products/${product}/coupons`);
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(`/api/v1/platform/products/${product}/coupons`, {
    method: "POST",
    body: parsed.body,
  });
}
