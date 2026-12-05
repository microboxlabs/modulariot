import { forwardToQuarkus } from "@/app/api/utils/quarkus-proxy";
import { invalidJson, readJson, refusedUnlessOwner } from "./product-route";

/** GET, POST /api/admin/platform/products → Quarkus `/api/v1/platform/products`. Platform owners only. */
const CONTEXT = "/api/admin/platform/products";
const UPSTREAM = "/api/v1/platform/products";

export async function GET() {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  return forwardToQuarkus(UPSTREAM);
}

export async function POST(request: Request) {
  const refused = await refusedUnlessOwner(CONTEXT);
  if (refused) return refused;
  const parsed = await readJson(request);
  if (!parsed) return invalidJson();
  return forwardToQuarkus(UPSTREAM, { method: "POST", body: parsed.body });
}
