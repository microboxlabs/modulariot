import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validOffer,
  validProduct,
} from "../../../../product-route";

/**
 * GET /api/admin/platform/products/[product]/offers/[code]/prices — every price of the offer
 * PUT … — replace its active prices
 *
 * Proxies to Quarkus `/api/v1/platform/products/{product}/offers/{code}/prices`. Platform owners only.
 */
interface RouteParams {
  params: Promise<{ product: string; code: string }>;
}

const CONTEXT = "/api/admin/platform/products/offers/prices";

async function upstream({ params }: RouteParams): Promise<string | null> {
  const { product, code } = await params;
  if (!validProduct(product) || !validOffer(code)) return null;
  return `/api/v1/platform/products/${product}/offers/${code}/prices`;
}

export async function GET(_request: Request, route: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const path = await upstream(route);
  if (!path) return invalidPath();
  return forwardToQuarkus(path);
}

export async function PUT(request: Request, route: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const path = await upstream(route);
  if (!path) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(path, { method: "PUT", body: parsed.body });
}
