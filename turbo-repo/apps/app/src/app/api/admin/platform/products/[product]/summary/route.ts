import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validProduct,
} from "../../product-route";

/** GET /api/admin/platform/products/[product]/summary → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/summary"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  return forwardToQuarkus(`/api/v1/platform/products/${product}/summary`);
}
