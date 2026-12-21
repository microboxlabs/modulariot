import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
  validSlug,
} from "@/app/api/admin/platform/products/product-route";

/**
 * GET /api/admin/platform/orgs/[slug]/products/[product]/plan — the organization's plan in force
 * PUT /api/admin/platform/orgs/[slug]/products/[product]/plan — set a manual plan
 *
 * Proxies to Quarkus `/api/v1/platform/orgs/{slug}/products/{product}/plan`. Platform owners only. Not the
 * organization route: it can add a non-member caller to the organization by email domain.
 */
interface RouteParams {
  params: Promise<{ slug: string; product: string }>;
}

const CONTEXT = "/api/admin/platform/orgs/products/plan";

function upstream(slug: string, product: string): string {
  return `/api/v1/platform/orgs/${encodeURIComponent(slug)}/products/${product}/plan`;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { slug, product } = await params;
  if (!validProduct(product) || !validSlug(slug)) return invalidPath();
  return forwardToQuarkus(upstream(slug, product));
}

export async function PUT(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const { slug, product } = await params;
  if (!validProduct(product) || !validSlug(slug)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(upstream(slug, product), {
    method: "PUT",
    body: parsed.body,
  });
}
