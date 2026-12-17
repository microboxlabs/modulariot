import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
  validSlug,
  withQuery,
} from "../../../../product-route";

/** GET /api/admin/platform/products/[product]/orgs/[slug]/usage (from, to) → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; slug: string }>;
}

export async function GET(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/orgs/usage"
  );
  if (refused) return refused;
  const { product, slug } = await params;
  if (!validProduct(product) || !validSlug(slug)) return invalidPath();
  return forwardToQuarkus(
    withQuery(
      `/api/v1/platform/products/${product}/orgs/${encodeURIComponent(slug)}/usage`,
      request,
      ["from", "to"]
    )
  );
}
