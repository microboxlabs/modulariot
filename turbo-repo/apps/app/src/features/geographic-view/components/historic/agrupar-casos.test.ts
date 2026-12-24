import { describe, expect, it } from "vitest";
import { agruparCasos } from "./agrupar-casos";

const p = (id: string, lon: number, nivel: number) => ({
  id,
  longitude: lon,
  latitude: -30,
  nivel,
});

describe("agruparCasos", () => {
  it("junta los cercanos con el peor nivel y deja los lejanos sueltos", () => {
    const r = agruparCasos(
      [p("a", -71.2, 1), p("b", -71.2001, 3), p("c", -60, 0)],
      5
    );
    expect(r.map((g) => g.cantidad)).toEqual([1, 2]);
    const grupo = r.find((g) => g.cantidad === 2)!;
    expect(grupo.nivel).toBe(3);
    expect(grupo.miembros.map((m) => m.id).sort()).toEqual(["a", "b"]);
  });

  it("al acercar se separan", () => {
    const r = agruparCasos([p("a", -71.2, 1), p("b", -71.201, 3)], 17);
    expect(r.map((g) => g.cantidad)).toEqual([1, 1]);
  });

  it("los del mismo punto siguen agrupados en el zoom máximo del mapa", () => {
    const r = agruparCasos([p("a", -71.2, 1), p("b", -71.2, 3)], 22);
    expect(r.map((g) => g.cantidad)).toEqual([2]);
  });

  it("agrupa por distancia en pantalla también pasado el zoom 16", () => {
    // ~10 m: ~20 px en zoom 17 (juntos), ~80 px en zoom 19 (separados)
    const casos = [p("a", -71.2, 1), p("b", -71.2001, 3)];
    expect(agruparCasos(casos, 17).map((g) => g.cantidad)).toEqual([2]);
    expect(agruparCasos(casos, 19).map((g) => g.cantidad)).toEqual([1, 1]);
  });

  it("ordena de menor a mayor nivel: el peor se dibuja encima", () => {
    const r = agruparCasos([p("a", 0, 4), p("b", 50, 0), p("c", 100, 2)], 3);
    expect(r.map((g) => g.nivel)).toEqual([0, 2, 4]);
  });
});
