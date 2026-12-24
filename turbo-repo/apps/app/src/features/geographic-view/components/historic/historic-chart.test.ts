import { describe, expect, it } from "vitest";
import type { HistoricSignal } from "@/features/signal-history/types/historic-signal.type";
import { segmentosPorNivel, serieVelocidad } from "./historic-chart";
import { casosComoTramos } from "./use-casos-del-rango";
import type { SymptomTableResponse } from "@/features/symptoms/types/symptoms";

const p = (speed: number) => ({ speed }) as HistoricSignal;

describe("historic chart data", () => {
  it("breaks the speed line after a gap", () => {
    const serie = serieVelocidad(
      [p(50), p(60), p(40)],
      [0, 60_000, 3_600_000],
      [{ desdeMs: 60_000 }]
    );
    expect(serie).toEqual([
      [0, 50],
      [60_000, 60],
      [60_001, null],
      [3_600_000, 40],
    ]);
  });

  it("turns cases into stretches, an open one up to the range end", () => {
    const tramos = casosComoTramos(
      {
        data: [
          {
            id: "1",
            alertType: "speeding",
            icu_code: "2",
            date: "2026-12-17T10:00:00Z",
            endDate: "2026-12-17T10:30:00Z",
          },
          {
            id: "2",
            alertType: "lost",
            icu_code: "3",
            date: "2026-12-17T11:00:00Z",
            endDate: null,
          },
        ],
      } as unknown as SymptomTableResponse,
      Date.parse("2026-12-17T12:00:00Z")
    );
    expect(tramos.map((t) => [t.nombre, t.nivel, t.hasta])).toEqual([
      ["speeding", 2, Date.parse("2026-12-17T10:30:00Z")],
      ["lost", 3, Date.parse("2026-12-17T12:00:00Z")],
    ]);
  });

  it("flattens overlapping cases to the highest level at each moment", () => {
    const caso = (
      nombre: string,
      nivel: number,
      desde: number,
      hasta: number
    ) => ({
      id: nombre,
      nombre,
      nivel,
      desde,
      hasta,
      abierto: false,
      viaje: "",
      conductor: "",
      condicion: "",
      tratado: false,
    });
    expect(
      segmentosPorNivel(
        [caso("a", 1, 0, 100), caso("b", 3, 40, 60), caso("c", 1, 200, 300)],
        0,
        250
      )
    ).toEqual([
      { desde: 0, hasta: 40, nivel: 1, nombres: ["a"] },
      { desde: 40, hasta: 60, nivel: 3, nombres: ["b"] },
      { desde: 60, hasta: 100, nivel: 1, nombres: ["a"] },
      { desde: 200, hasta: 250, nivel: 1, nombres: ["c"] },
    ]);
  });
});
