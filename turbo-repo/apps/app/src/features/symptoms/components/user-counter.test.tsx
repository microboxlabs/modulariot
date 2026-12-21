import { describe, expect, it } from "vitest";
import type { UserState } from "@/features/common/providers/alfresco-api/alfresco-api.types";
import { elapsed, operatorState } from "./user-counter";

const user = (patch: Partial<UserState>) => ({ ...patch }) as UserState;

describe("operatorState", () => {
  it("tells free, treating, inactive and offline apart", () => {
    expect(operatorState(user({ status: "online", isTreating: false }))).toBe(
      "free"
    );
    expect(operatorState(user({ status: "online", isTreating: true }))).toBe(
      "treating"
    );
    expect(operatorState(user({ status: "offline" }))).toBe("offline");
    expect(operatorState(user({ status: "away" }))).toBe("inactive");
  });
});

describe("elapsed", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  it("reads hours and minutes, or minutes and seconds", () => {
    expect(elapsed("2026-12-16T10:55:00Z", now)).toBe("1h 5m");
    expect(elapsed("2026-12-16T11:56:40Z", now)).toBe("3m 20s");
    expect(elapsed("", now)).toBe("0s");
  });
});
