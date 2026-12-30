import { describe, expect, it } from "vitest";
import { frameDelay, isLate, LATE_FRAME_S } from "./frame-delays";

const frame = (
  timestamp: string,
  longitude: number | null,
  extra: Record<string, unknown> = {}
) => ({ timestamp, longitude, latitude: 0, ...extra });

describe("frameDelay and isLate", () => {
  it("reads the delay the backend gives, else computes it", () => {
    expect(frameDelay(frame("2026-01-01T00:00:00Z", 0, { delay_s: 30 }))).toBe(
      30
    );
    expect(
      frameDelay(
        frame("2026-01-01T00:00:00Z", 0, {
          received_at: "2026-01-01T00:12:00Z",
        })
      )
    ).toBe(720);
    expect(frameDelay(frame("2026-01-01T00:00:00Z", 0))).toBeNull();
    expect(frameDelay(null)).toBeNull();
    expect(frameDelay(undefined)).toBeNull();
  });

  it("marks frames that arrived 10 min late or more", () => {
    expect(isLate(frame("t", 0, { delay_s: LATE_FRAME_S }))).toBe(true);
    expect(isLate(frame("t", 0, { delay_s: LATE_FRAME_S - 1 }))).toBe(false);
    expect(isLate(frame("t", 0))).toBe(false);
  });
});

describe("formatDelay", () => {
  it("reads as seconds, minutes or hours", async () => {
    const { formatDelay } =
      await import("../components/tooltips/pulse-tooltip");
    expect(formatDelay(45)).toBe("45 s");
    expect(formatDelay(720)).toBe("12 min");
    expect(formatDelay(7500)).toBe("2 h 5 min");
    expect(formatDelay(7200)).toBe("2 h");
  });
});
