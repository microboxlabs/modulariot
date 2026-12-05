import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "../../product-route";

/**
 * GET /api/admin/platform/products/[product]/offers — every offer, hidden and archived ones too, with its active prices
 * POST … — create an offer
 *
 * Proxies to Quarkus `/api/v1/platform/products/{product}/offers`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const CONTEXT = "/api/admin/platform/products/offers";

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(`/api/v1/platform/products/${product}/offers`);
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(`/api/v1/platform/products/${product}/offers`, {
    method: "POST",
    body: parsed.body,
  });
}
