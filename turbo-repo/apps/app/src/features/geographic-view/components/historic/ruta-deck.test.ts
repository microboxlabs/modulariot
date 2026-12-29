import { describe, expect, it } from "vitest";
import {
  capasRuta,
  capasSinSenal,
  colorCorrida,
  corridasPorDemora,
  flechasEnRuta,
  punteado,
} from "./ruta-deck";

describe("route arrows in deck.gl", () => {
  // un tramo al este, sobre el ecuador: ~2.2 km a zoom 10 son ~0.04° por 80 px
  const alEste: [number, number][] = [
    [0, 0],
    [1, 0],
  ];

  it("spaces them like Mapbox: the first at half a gap, then every gap", () => {
    const z = 10;
    const f = flechasEnRuta([alEste], z, 80);
    const pxPorGrado = (512 * 2 ** z) / 360;
    const enPx = f.map((x) => x.posicion[0] * pxPorGrado);
    expect(enPx[0]).toBeCloseTo(40, 3);
    expect(enPx[1] - enPx[0]).toBeCloseTo(80, 3);
  });

  it("doubles them one zoom level in (the line is twice as long on screen)", () => {
    const a = flechasEnRuta([alEste], 8).length;
    const b = flechasEnRuta([alEste], 9).length;
    expect(b).toBeGreaterThanOrEqual(a * 2 - 1);
    expect(b).toBeLessThanOrEqual(a * 2 + 1);
  });

  it("turns them with the line: east 0°, north 90°, west 180°", () => {
    const este = flechasEnRuta([alEste], 10)[0].angulo;
    const norte = flechasEnRuta(
      [
        [
          [0, 0],
          [0, 1],
        ],
      ],
      10
    )[0].angulo;
    const oeste = flechasEnRuta(
      [
        [
          [1, 0],
          [0, 0],
        ],
      ],
      10
    )[0].angulo;
    expect(este).toBeCloseTo(0, 5);
    expect(norte).toBeCloseTo(90, 5);
    expect(Math.abs(oeste)).toBeCloseTo(180, 5);
  });

  it("carries the spacing across the points of a stretch", () => {
    const z = 10;
    const pxPorGrado = (512 * 2 ** z) / 360;
    const corto = 30 / pxPorGrado; // tramos de 30 px
    const tramo: [number, number][] = [0, 1, 2, 3, 4, 5].map((i) => [
      i * corto,
      0,
    ]);
    const enPx = flechasEnRuta([tramo], z, 80).map(
      (x) => x.posicion[0] * pxPorGrado
    );
    expect(enPx[0]).toBeCloseTo(40, 3);
    expect(enPx[1]).toBeCloseTo(120, 3);
  });

  it("puts none on an empty or single-point stretch", () => {
    expect(flechasEnRuta([[], [[0, 0]]], 10)).toEqual([]);
  });
});

describe("the route and no-signal layers", () => {
  it("draws the route line (arrows need a canvas, absent in tests)", () => {
    const ids = capasRuta(
      [
        {
          camino: [
            [0, 0],
            [1, 0],
          ],
          tarde: false,
        },
      ],
      []
    ).map((l) => l.id);
    expect(ids[0]).toBe("historic-route-line");
  });

  it("draws the gap casing under the dashed line", () => {
    const ids = capasSinSenal([], 10).map((l) => l.id);
    expect(ids.slice(0, 2)).toEqual([
      "historic-gaps-casing",
      "historic-gaps-line",
    ]);
  });
});

describe("the dashed no-signal line", () => {
  const z = 10;
  const pxPorGrado = (512 * 2 ** z) / 360;

  it("cuts 5 px dashes every 8.75 px, like Mapbox's [2, 1.5] at 2.5 px", () => {
    const largo = 100 / pxPorGrado;
    const t = punteado([0, 0], [largo, 0], z, 5, 3.75);
    expect(t).toHaveLength(Math.ceil(100 / 8.75));
    expect((t[0][1][0] - t[0][0][0]) * pxPorGrado).toBeCloseTo(5, 3);
    expect((t[1][0][0] - t[0][0][0]) * pxPorGrado).toBeCloseTo(8.75, 3);
  });

  it("never runs past the end of the gap", () => {
    const largo = 12 / pxPorGrado;
    const t = punteado([0, 0], [largo, 0], z, 5, 3.75);
    expect(t.at(-1)![1][0]).toBeLessThanOrEqual(largo);
  });

  it("keeps a huge gap at high zoom to a bounded number of dashes", () => {
    expect(punteado([0, 0], [10, 0], 18, 5, 3.75).length).toBeLessThanOrEqual(
      2001
    );
  });
});

describe("late pulses on the route", () => {
  const a: [number, number] = [0, 0];
  const b: [number, number] = [1, 0];
  const c: [number, number] = [2, 0];
  const d: [number, number] = [3, 0];

  it("keeps a stretch whole when nothing came late", () => {
    expect(corridasPorDemora([[a, b, c]], [[false, false, false]])).toEqual([
      { camino: [a, b, c], tarde: false },
    ]);
  });

  it("grays the segments that end on a late pulse, joined to their neighbours", () => {
    expect(
      corridasPorDemora([[a, b, c, d]], [[false, false, true, false]])
    ).toEqual([
      { camino: [a, b], tarde: false },
      { camino: [b, c], tarde: true },
      { camino: [c, d], tarde: false },
    ]);
  });

  it("keeps consecutive late segments in one gray run", () => {
    expect(corridasPorDemora([[a, b, c]], [[false, true, true]])).toEqual([
      { camino: [a, b, c], tarde: true },
    ]);
  });

  it("splits each stretch on its own", () => {
    expect(
      corridasPorDemora(
        [
          [a, b],
          [c, d],
        ],
        [
          [false, true],
          [false, false],
        ]
      )
    ).toEqual([
      { camino: [a, b], tarde: true },
      { camino: [c, d], tarde: false },
    ]);
  });
});

describe("corridasPorDemora with condition levels", () => {
  it("splits where the open condition changes and colors by it", () => {
    const a: [number, number] = [0, 0];
    const b: [number, number] = [1, 0];
    const c: [number, number] = [2, 0];
    const d: [number, number] = [3, 0];
    const corridas = corridasPorDemora(
      [[a, b, c, d]],
      [[false, false, false, false]],
      [[-1, -1, 3, 3]]
    );
    expect(corridas).toEqual([
      { camino: [a, b], tarde: false },
      { camino: [b, c, d], tarde: false, nivel: 3 },
    ]);
    expect(colorCorrida(corridas[1]).slice(0, 3)).toEqual([225, 29, 72]);
  });
});

describe("route arrows on a jittery line", () => {
  it("points them where the line goes and never piles them up", () => {
    const z = 12;
    // al este, con pulsos que saltan de un lado a otro y retroceden un poco
    const zigzag: [number, number][] = [];
    for (let i = 0; i < 200; i++)
      zigzag.push([i * 0.0005 - (i % 2) * 0.0007, (i % 2) * 0.0003]);
    const f = flechasEnRuta([zigzag], z, 80);
    expect(f.length).toBeGreaterThan(0);
    for (const x of f) expect(Math.abs(x.angulo)).toBeLessThan(30);
    const pxPorGrado = (512 * 2 ** z) / 360;
    for (let i = 1; i < f.length; i++) {
      const dx = (f[i].posicion[0] - f[i - 1].posicion[0]) * pxPorGrado;
      expect(Math.abs(dx)).toBeGreaterThanOrEqual(40);
    }
  });
});
