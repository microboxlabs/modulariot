import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
  validUuid,
} from "../../../../product-route";

/** POST /api/admin/platform/products/[product]/subscriptions/[id]/cancel {reason} → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; id: string }>;
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/subscriptions/cancel"
  );
  if (refused) return refused;
  const { product, id } = await params;
  if (!validProduct(product) || !validUuid(id)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/subscriptions/${id}/cancel`,
    { method: "POST", body: parsed.body }
  );
}
