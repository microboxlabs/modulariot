import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidJson,
  invalidPath,
  readJson,
  refusedUnlessOwner,
  validOffer,
  validProduct,
} from "../../../product-route";

/** PUT /api/admin/platform/products/[product]/offers/[code] → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; code: string }>;
}

export async function PUT(request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/offers/offer"
  );
  if (refused) return refused;
  const { product, code } = await params;
  if (!validProduct(product) || !validOffer(code)) return invalidPath();
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/offers/${code}`,
    {
      method: "PUT",
      body: parsed.body,
    }
  );
}
