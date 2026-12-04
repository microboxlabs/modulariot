import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validNumericId,
  validProduct,
} from "../../../product-route";

/** PUT /api/admin/platform/products/[product]/coupons/[id] → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; id: string }>;
}

export async function PUT(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/coupons/update"
  );
  if (refused) return refused;
  const { product, id } = await params;
  if (!validProduct(product) || !validNumericId(id)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/coupons/${id}`,
    { method: "PUT", body: parsed.body }
  );
}
