import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import { refusedUnlessOwner } from "../product-route";

/** GET /api/admin/platform/products/currencies → Quarkus `/api/v1/platform/products/currencies`. Platform owners only. */
export async function GET() {
  const refused = await refusedUnlessOwner(
    "/api/admin/platform/products/currencies"
  );
  if (refused) return refused;
  return forwardToQuarkus("/api/v1/platform/products/currencies");
}
