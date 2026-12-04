import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validProduct,
} from "../product-route";

/** PUT /api/admin/platform/products/[product] → Quarkus `/api/v1/platform/products/{product}`. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string }>;
}

export async function PUT(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/product"
  );
  if (refused) return refused;
  const { product } = await params;
  if (!validProduct(product)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(`/api/v1/platform/products/${product}`, {
    method: "PUT",
    body: parsed.body,
  });
}
