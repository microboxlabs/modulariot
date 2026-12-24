import { describe, expect, it } from "vitest";
import type { SymptomSummary } from "@/features/symptoms/maintainer/maintainer-api";
import { minutosSinSenal } from "./use-umbral-sin-senal";

function sintoma(
  state: "OFF" | "TEST" | "ACTIVE",
  expression: string,
  whens: (string | null)[]
): SymptomSummary {
  return {
    definition: { state } as SymptomSummary["definition"],
    hasDraft: false,
    current: {
      spec: {
        measure: { expression, label: null, unit: "min" },
        levels: whens.map((when, i) => ({
          icu: i + 1,
          applies: true,
          when,
          response: null,
        })),
      },
    } as unknown as SymptomSummary["current"],
  };
}

describe("minutosSinSenal", () => {
  it("takes the lowest level of the lost-signal symptom", () => {
    expect(
      minutosSinSenal([
        sintoma("ACTIVE", "check.signal_lost_minutes", [
          "measure >= 30 && measure < 90",
          "measure >= 90",
        ]),
      ])
    ).toBe(30);
  });

  it("prefers the active symptom and ignores other measures", () => {
    expect(
      minutosSinSenal([
        sintoma("OFF", "check.signal_lost_minutes", ["measure >= 10"]),
        sintoma("ACTIVE", "speed", ["measure >= 1"]),
        sintoma("ACTIVE", "check.signal_lost_minutes", ["measure > 45"]),
      ])
    ).toBe(45);
  });

  it("is null without one", () => {
    expect(minutosSinSenal(undefined)).toBeNull();
    expect(
      minutosSinSenal([sintoma("ACTIVE", "speed", ["measure >= 1"])])
    ).toBeNull();
  });
});
