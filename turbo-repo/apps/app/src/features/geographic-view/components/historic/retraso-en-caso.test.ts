import { describe, expect, it } from "vitest";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { retrasoEnCaso } from "./historic-symptom-markers";

const pulso = (iso: string, delay_s: number | null) =>
  ({
    timestamp: iso,
    longitude: -71,
    latitude: -30,
    delay_s,
  }) as unknown as HistoricSignal;

const desde = Date.parse("2026-12-01T10:00:00Z");
const hasta = Date.parse("2026-12-01T11:00:00Z");

describe("retrasoEnCaso", () => {
  it("cuenta los pulsos tardíos del caso y el mayor retraso", () => {
    const r = retrasoEnCaso(
      [
        pulso("2026-12-01T10:05:00Z", 700),
        pulso("2026-12-01T10:10:00Z", 30),
        pulso("2026-12-01T10:20:00Z", 1800),
        // fuera del caso
        pulso("2026-12-01T12:00:00Z", 5000),
      ],
      desde,
      hasta
    );
    expect(r).toEqual({ cantidad: 2, maxSeg: 1800 });
  });

  it("sin pulsos tardíos no hay retraso", () => {
    expect(
      retrasoEnCaso(
        [
          pulso("2026-12-01T10:05:00Z", 10),
          pulso("2026-12-01T10:06:00Z", null),
        ],
        desde,
        hasta
      )
    ).toBeNull();
  });
});
