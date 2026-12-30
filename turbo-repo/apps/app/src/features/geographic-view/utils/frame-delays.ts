/** A frame that reached the platform this late (in seconds) gets a ring. */
export const LATE_FRAME_S = 600;

type Frame = {
  timestamp: string;
  longitude: number | null;
  latitude: number | null;
  received_at?: string | null;
  delay_s?: number | null;
};

/** Seconds between the frame's GPS time and its arrival, or null if unknown. */
export function frameDelay(frame: Frame | null | undefined): number | null {
  if (!frame) return null;
  if (typeof frame.delay_s === "number" && Number.isFinite(frame.delay_s))
    return frame.delay_s;
  if (!frame.received_at) return null;
  const sent = new Date(frame.timestamp).getTime();
  const received = new Date(frame.received_at).getTime();
  if (Number.isNaN(sent) || Number.isNaN(received)) return null;
  return Math.round((received - sent) / 1000);
}

export function isLate(frame: Frame): boolean {
  const delay = frameDelay(frame);
  return delay !== null && delay >= LATE_FRAME_S;
}
