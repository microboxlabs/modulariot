import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
  withQuery,
} from "../../product-route";

/**
 * GET  /api/admin/platform/products/[product]/promotion-codes — page of codes (coupon, active, text, page, size)
 * POST … — create one; a null code is generated
 *
 * Proxies to Quarkus `/api/v1/platform/products/{product}/promotion-codes`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const CONTEXT = "/api/admin/platform/products/promotion-codes";
const FILTERS = ["coupon", "active", "text", "page", "size"] as const;

export async function GET(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(
    withQuery(
      `/api/v1/platform/products/${product}/promotion-codes`,
      request,
      FILTERS
    )
  );
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/promotion-codes`,
    { method: "POST", body: parsed.body }
  );
}
