import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
  withQuery,
} from "../../product-route";

/** GET /api/admin/platform/products/[product]/subscribers (status, offer, source, text, page, size). Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string }>;
}

const FILTERS = ["status", "offer", "source", "text", "page", "size"] as const;

export async function GET(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/subscribers"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(
    withQuery(
      `/api/v1/platform/products/${product}/subscribers`,
      request,
      FILTERS
    )
  );
}
