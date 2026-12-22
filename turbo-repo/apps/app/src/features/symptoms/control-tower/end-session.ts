import { modulithHost } from "@/lib/modulith-host";
import { logger } from "@/lib/logger";

const TIMEOUT_MS = 3000;

/** Marks the user who is signing out as offline in the operators card. Never fails: signing out goes on. */
export async function endControlTowerSession(token: string): Promise<void> {
  const baseUrl = process.env.MIOT_STREAMHUB_API_URL || modulithHost();
  if (!baseUrl) return;
  try {
    const response = await fetch(
      `${baseUrl.replace(/\/$/, "")}/api/v1/me/control-tower/session`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!response.ok) {
      logger.warn(
        { status: response.status },
        "Could not end the control tower session"
      );
    }
  } catch (error) {
    logger.warn({ error }, "Could not end the control tower session");
  }
}
