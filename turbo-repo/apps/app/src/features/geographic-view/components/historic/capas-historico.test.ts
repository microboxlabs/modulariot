import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  enOrdenDeDibujo,
  desplazamiento,
  destinoArrastre,
  moverA,
  ordenValido,
  useCapasHistorico,
  usePanelCapas,
} from "./capas-historico";

describe("drawing order", () => {
  it("draws the last one on top: the first row of the card goes last", () => {
    const r = enOrdenDeDibujo(
      { camion: ["truck"], sintomas: ["symptoms"], sinSenal: [], ruta: [] },
      ["camion", "sintomas"]
    );
    expect(r).toEqual(["symptoms", "truck"]);
  });

  it("follows the order the card sets", () => {
    const r = enOrdenDeDibujo(
      { camion: ["truck"], sintomas: ["symptoms"], sinSenal: [], ruta: [] },
      ["sintomas", "camion"]
    );
    expect(r).toEqual(["truck", "symptoms"]);
  });

  it("skips a layer that is turned off (empty)", () => {
    expect(
      enOrdenDeDibujo(
        { camion: [], sintomas: ["symptoms"], sinSenal: [], ruta: [] },
        ["camion", "sintomas"]
      )
    ).toEqual(["symptoms"]);
  });
});

describe("moving a row into a gap", () => {
  const o = ["camion", "sintomas", "sinSenal", "ruta"] as const;

  it("drops it at the start or at the end", () => {
    expect(moverA([...o], "ruta", 0)).toEqual([
      "ruta",
      "camion",
      "sintomas",
      "sinSenal",
    ]);
    expect(moverA([...o], "camion", 3)).toEqual([
      "sintomas",
      "sinSenal",
      "ruta",
      "camion",
    ]);
  });

  it("drops it between two rows without swapping with either", () => {
    // camión entre "sin señal" y "ruta": los del medio suben uno
    expect(moverA([...o], "camion", 2)).toEqual([
      "sintomas",
      "sinSenal",
      "camion",
      "ruta",
    ]);
    expect(moverA([...o], "ruta", 1)).toEqual([
      "camion",
      "ruta",
      "sintomas",
      "sinSenal",
    ]);
  });

  it("keeps the order when dropped back in its place", () => {
    expect(moverA([...o], "sintomas", 1)).toEqual([...o]);
  });

  it("clamps a drop past the ends", () => {
    expect(moverA([...o], "sintomas", -3)[0]).toBe("sintomas");
    expect(moverA([...o], "sintomas", 99).at(-1)).toBe("sintomas");
  });
});

describe("where a dragged row lands", () => {
  it("moves one slot per row height, rounding at half a row", () => {
    expect(destinoArrastre(0, 13, 28, 4)).toBe(0);
    expect(destinoArrastre(0, 15, 28, 4)).toBe(1);
    expect(destinoArrastre(3, -28 * 2, 28, 4)).toBe(1);
  });

  it("stops at the first and last slots", () => {
    expect(destinoArrastre(1, -500, 28, 4)).toBe(0);
    expect(destinoArrastre(1, 500, 28, 4)).toBe(3);
  });

  it("does not move without a row height", () => {
    expect(destinoArrastre(2, 100, 0, 4)).toBe(2);
  });
});

describe("rows sliding to open the gap", () => {
  it("dragging down: the rows in between go up one row", () => {
    // fila 0 hacia la posición 2
    expect([0, 1, 2, 3].map((j) => desplazamiento(j, 0, 2, 28))).toEqual([
      0, -28, -28, 0,
    ]);
  });

  it("dragging up: the rows in between go down one row", () => {
    // fila 3 hacia la posición 1
    expect([0, 1, 2, 3].map((j) => desplazamiento(j, 3, 1, 28))).toEqual([
      0, 28, 28, 0,
    ]);
  });

  it("nothing moves while it stays in its place", () => {
    expect([0, 1, 2, 3].map((j) => desplazamiento(j, 2, 2, 28))).toEqual([
      0, 0, 0, 0,
    ]);
  });
});

describe("what was saved", () => {
  it("adds layers missing from an older saved order", () => {
    expect(ordenValido(["sintomas", "camion"])).toEqual([
      "sintomas",
      "camion",
      "sinSenal",
      "ruta",
    ]);
  });

  it("keeps only known layers, with none missing or repeated", () => {
    expect(ordenValido(["sintomas", "sintomas", "x"])).toEqual([
      "sintomas",
      "camion",
      "sinSenal",
      "ruta",
    ]);
    expect(ordenValido("roto")).toEqual([
      "camion",
      "sintomas",
      "sinSenal",
      "ruta",
    ]);
  });
});

describe("useCapasHistorico", () => {
  beforeEach(() => localStorage.clear());

  it("starts with everything on, in the default order", () => {
    const { result } = renderHook(() => useCapasHistorico());
    expect(result.current.orden).toEqual([
      "camion",
      "sintomas",
      "sinSenal",
      "ruta",
    ]);
    for (const id of ["camion", "sintomas", "ruta", "sinSenal"] as const)
      expect(result.current.visible(id)).toBe(true);
  });

  it("turns a layer off and on, and remembers it", () => {
    const { result, unmount } = renderHook(() => useCapasHistorico());
    act(() => result.current.alternar("ruta"));
    expect(result.current.visible("ruta")).toBe(false);
    unmount();

    const otra = renderHook(() => useCapasHistorico());
    expect(otra.result.current.visible("ruta")).toBe(false);
    act(() => otra.result.current.alternar("ruta"));
    expect(otra.result.current.visible("ruta")).toBe(true);
  });

  it("remembers the order after a drag", () => {
    const { result, unmount } = renderHook(() => useCapasHistorico());
    act(() =>
      result.current.reordenar(["sintomas", "camion", "sinSenal", "ruta"])
    );
    unmount();

    const otra = renderHook(() => useCapasHistorico());
    expect(otra.result.current.orden).toEqual([
      "sintomas",
      "camion",
      "sinSenal",
      "ruta",
    ]);
  });
});

describe("usePanelCapas", () => {
  beforeEach(() => localStorage.clear());

  it("shows the panel by default and remembers hiding it", () => {
    const { result, unmount } = renderHook(() => usePanelCapas());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    unmount();

    const otra = renderHook(() => usePanelCapas());
    expect(otra.result.current[0]).toBe(false);
    act(() => otra.result.current[1](true));
    expect(otra.result.current[0]).toBe(true);
  });
});
