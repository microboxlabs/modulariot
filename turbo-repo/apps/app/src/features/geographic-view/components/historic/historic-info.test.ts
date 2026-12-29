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

  it("gives the delay when the last pulse arrived late", () => {
    const tarde = [
      { speed: 50, delay_s: 900 },
      { speed: 60, delay_s: 5 },
    ] as HistoricSignal[];
    expect(infoEn(10_000, tarde, [0, 60_000], [], []).retrasoSeg).toBe(900);
    expect(infoEn(70_000, tarde, [0, 60_000], [], []).retrasoSeg).toBeNull();
  });

  it("gives the leg from the previous pulse and the distance so far", () => {
    const conDistancia = [
      { speed: 0, distance: 0 },
      { speed: 50, distance: 1200 },
      { speed: 50, distance: 800 },
    ] as HistoricSignal[];
    const info = infoEn(70_000, conDistancia, [0, 60_000, 120_000], [], []);
    expect(info.tramoM).toBe(1200);
    expect(info.recorridoM).toBe(1200);
    expect(
      infoEn(130_000, conDistancia, [0, 60_000, 120_000], [], []).recorridoM
    ).toBe(2000);
  });
});
