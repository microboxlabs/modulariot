import { auth } from "@/auth";
import { NextResponse, NextRequest } from "next/server";

import { forwardControlTowerMap } from "@/app/api/utils/control-tower-map";
import { tripIdOf } from "@/features/symptoms/model/treatment-link";

/**
 * A trip's geofences from the modulith. The optional asset identifies the
 * truck when a service code is shared by several trips.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({
      status: 401,
    });
  }

  const tripId = tripIdOf(req.nextUrl.searchParams.get("tripId"));
  if (!tripId)
    return NextResponse.json({ error: "Missing tripId" }, { status: 400 });

  const assetId = req.nextUrl.searchParams.get("assetId");
  const response = await forwardControlTowerMap(
    `trips/${encodeURIComponent(tripId)}/geofences`,
    assetId ? `?assetId=${encodeURIComponent(assetId)}` : ""
  );
  if (!response.ok) return response;
  return NextResponse.json({ data: await response.json() });
}
