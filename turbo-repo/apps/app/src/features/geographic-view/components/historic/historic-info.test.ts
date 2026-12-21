import { describe, expect, it } from "vitest";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { infoEn } from "./historic-info";
import type { Hueco } from "./historic-playback";

const p = (speed: number) => ({ speed }) as HistoricSignal;
const pulsos = [p(0), p(60), p(80)];
const tiempos = [0, 60_000, 3_600_000];
const hueco: Hueco = {
  desde: [0, 0],
  hasta: [0, 0],
  mitad: [0, 0],
  minutos: 59,
  desdeMs: 60_000,
  hastaMs: 3_600_000,
};
const segmento = { desde: 0, hasta: 30_000, nivel: 2, nombres: ["speeding"] };

describe("infoEn", () => {
  it("takes the last pulse's speed and the open symptom", () => {
    const info = infoEn(10_000, pulsos, tiempos, [hueco], [segmento]);
    expect(info.velocidad).toBe(0);
    expect(info.sintoma?.nombres).toEqual(["speeding"]);
    expect(info.hueco).toBeNull();
  });

  it("reports the silence, with no speed, inside a gap", () => {
    const info = infoEn(120_000, pulsos, tiempos, [hueco], [segmento]);
    expect(info.hueco?.minutos).toBe(59);
    expect(info.velocidad).toBeNull();
    expect(info.sintoma).toBeNull();
  });
});
