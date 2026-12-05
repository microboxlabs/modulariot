import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validNumericId,
  validProduct,
} from "../../../../product-route";

/** POST /api/admin/platform/products/[product]/coupons/[id]/deactivate → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; id: string }>;
}

export async function POST(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/coupons/deactivate"
  );
  if (refused) return refused;
  const { product, id } = await params;
  if (!validProduct(product) || !validNumericId(id)) return invalidPath();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/coupons/${id}/deactivate`,
    { method: "POST", body: {} }
  );
}
