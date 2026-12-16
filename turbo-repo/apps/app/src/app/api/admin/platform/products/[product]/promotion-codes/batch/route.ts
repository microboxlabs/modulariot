import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "../../../product-route";

/** POST /api/admin/platform/products/[product]/promotion-codes/batch → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string }>;
}

export async function POST(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/promotion-codes/batch"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/promotion-codes/batch`,
    { method: "POST", body: parsed.body }
  );
}
