import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import {
  invalidPath,
  refusedUnlessOwner,
  validOffer,
  validProduct,
} from "../../../../product-route";

/** POST /api/admin/platform/products/[product]/offers/[code]/(archive|unarchive) → Quarkus, same path. Platform owners only. */
interface RouteParams {
  params: Promise<{ product: string; code: string; action: string }>;
}

const ACTIONS = new Set(["archive", "unarchive"]);

export async function POST(_request: Request, { params }: RouteParams) {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/offers/archive"
  );
  if (refused) return refused;
  const { product, code, action } = await params;
  if (!validProduct(product) || !validOffer(code) || !ACTIONS.has(action)) {
    return invalidPath();
  }
  return forwardToQuarkus(
    `/api/v1/platform/products/${product}/offers/${code}/${action}`,
    { method: "POST", body: {} }
  );
}
