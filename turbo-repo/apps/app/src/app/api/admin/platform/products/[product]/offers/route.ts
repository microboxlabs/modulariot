import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
} from "../../product-route";

/**
 * GET /api/admin/platform/products/[product]/offers — the product's visible offers, for the discount code form.
 * Proxies to Quarkus `/api/v1/products/{product}/offers`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/offers"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(`/api/v1/products/${product}/offers`);
}
