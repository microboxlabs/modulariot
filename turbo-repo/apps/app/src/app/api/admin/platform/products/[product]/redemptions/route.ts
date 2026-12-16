import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
  withQuery,
} from "../../product-route";

/** GET /api/admin/platform/products/[product]/redemptions (coupon, organization, text, page, size). Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const FILTERS = ["coupon", "organization", "text", "page", "size"] as const;

export async function GET(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/redemptions"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(
    withQuery(
      `/api/v1/platform/products/${product}/redemptions`,
      request,
      FILTERS
    )
  );
}
