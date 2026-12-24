import { describe, expect, it } from "vitest";
import { viajeEn, viajesDelRango } from "./viajes-del-rango";

describe("viajesDelRango", () => {
  it("splits into trips and the no-trip stretches between them", () => {
    const pulsos = [
      { tripid: "A" },
      { tripid: "A" },
      { tripid: "" },
      { tripid: "B" },
      { tripid: "B" },
      { tripid: "A" },
    ];
    const v = viajesDelRango(pulsos, [1, 2, 3, 4, 5, 6]);
    expect(v.map((x) => [x.id, x.sinViaje, x.desde, x.hasta])).toEqual([
      ["A", false, 1, 3],
      ["", true, 3, 4],
      ["B", false, 4, 6],
      ["A", false, 6, 6],
    ]);
    expect(viajeEn(v, 4.5)?.id).toBe("B");
    expect(viajeEn(v, 3.5)?.sinViaje).toBe(true);
    expect(viajeEn(v, null)).toBeNull();
  });

  it("returns nothing when no pulse has a trip", () => {
    expect(viajesDelRango([{ tripid: "" }, { tripid: "" }], [1, 2])).toEqual([]);
  });
});
