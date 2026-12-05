import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import { refusedUnlessOwner } from "../../product-route";

/** Lists catalog currencies for platform owners. */
export async function GET() {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/catalog/currencies"
  );
  if (refused) return refused;
  return forwardToQuarkus("/api/v1/platform/products/catalog/currencies");
}
