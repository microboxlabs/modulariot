import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "../../product-route";

/**
 * GET  /api/admin/platform/products/[product]/promo-codes — the product's discount codes
 * POST /api/admin/platform/products/[product]/promo-codes — create one
 *
 * Proxies to Quarkus `/api/v1/platform/products/{product}/promo-codes`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const CONTEXT = "/api/admin/platform/products/promo-codes";

function upstream(product: string): string {
  return `/api/v1/platform/products/${product}/promo-codes`;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(upstream(product));
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(upstream(product), {
    method: "POST",
    body: parsed.body,
  });
}
