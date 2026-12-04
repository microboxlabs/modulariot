import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "@/app/api/admin/platform/products/product-route";

/**
 * GET /api/admin/platform/orgs/[slug]/products/[product]/plan — the organization's plan in force
 * PUT /api/admin/platform/orgs/[slug]/products/[product]/plan — set a manual plan
 *
 * GET proxies to Quarkus `/api/v1/orgs/{slug}/products/{product}/plan`: the platform route has no GET, and a
 * platform owner reads any organization. PUT proxies to `/api/v1/platform/orgs/{slug}/products/{product}/plan`.
 * Platform owners only.
 */
interface RouteParams {
  params: Promise<{ slug: string; product: string }>;
}

const CONTEXT = "/api/admin/platform/orgs/products/plan";

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { slug, product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(
    `/api/v1/orgs/${encodeURIComponent(slug)}/products/${product}/plan`
  );
}

export async function PUT(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { slug, product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/orgs/${encodeURIComponent(slug)}/products/${product}/plan`,
    { method: "PUT", body: parsed.body }
  );
}
