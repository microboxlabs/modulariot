import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
  validPromoCode,
} from "../../../../product-route";

/**
 * POST /api/admin/platform/products/[product]/promo-codes/[code]/deactivate — stop a discount code.
 * Proxies to Quarkus `/api/v1/platform/products/{product}/promo-codes/{code}/deactivate`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string; code: string }>;
}

export async function POST(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/promo-codes/deactivate"
  );
  if (refused) return refused;
  const { product, code } = await params;
  if (!validProduct(product) || !validPromoCode(code)) return invalidPath();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/promo-codes/${code}/deactivate`,
    { method: "POST", body: {} }
  );
}
