import { describe, expect, it } from "vitest";
import { formatDateRange } from "./date-range";

const NOW = new Date(2026, 10, 20, 12, 0).getTime();

describe("formatDateRange", () => {
  // Intl puts thin spaces around the dash; compare with plain ones.
  const plain = (text: string) => text.replaceAll(/\s/gu, " ");

  it("shows a range this year without the year", () => {
    expect(
      plain(
        formatDateRange(
          { from: "2026-11-01 00:00:00", to: "2026-11-20 23:59:59" },
          "en",
          NOW
        )
      )
    ).toBe("Nov 1 – 20");
  });

  it("shows one date for a single day", () => {
    expect(
      plain(
        formatDateRange(
          { from: "2026-11-20 00:00:00", to: "2026-11-20 23:59:59" },
          "en",
          NOW
        )
      )
    ).toBe("Nov 20");
  });

  it("adds the year for another year", () => {
    expect(
      plain(
        formatDateRange(
          { from: "2025-12-01 00:00:00", to: "2026-01-10 23:59:59" },
          "en",
          NOW
        )
      )
    ).toBe("Dec 1, 2025 – Jan 10, 2026");
  });
});
