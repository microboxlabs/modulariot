import { describe, expect, it } from "vitest";
import {
  claveImagen,
  marcadorOscuro,
  svgParaFondoOscuro,
} from "./compose-icono";

describe("marker theme by map", () => {
  it("is light over dark maps and dark over light ones", () => {
    for (const s of ["satellite", "hybrid", "dark"])
      expect(marcadorOscuro(s)).toBe(false);
    for (const s of ["streets", "light", "outdoors"])
      expect(marcadorOscuro(s)).toBe(true);
  });
});

describe("symptom icons on a dark marker", () => {
  it("turns the dark gray light and the white dark, keeping other colors", () => {
    const svg =
      '<svg><path fill="#374151"/><path fill="white"/><path fill="#9CA3AF"/><path stroke="#374151"/></svg>';
    expect(svgParaFondoOscuro(svg)).toBe(
      '<svg><path fill="#E5E7EB"/><path fill="#1F2937"/><path fill="#9CA3AF"/><path stroke="#E5E7EB"/></svg>'
    );
  });

  it("swaps both ways without turning the new light gray dark again", () => {
    const r = svgParaFondoOscuro(
      '<path fill="#FFFFFF"/><path fill="#374151"/>'
    );
    expect(r).toBe('<path fill="#1F2937"/><path fill="#E5E7EB"/>');
  });
});

describe("marker image key", () => {
  const p = {
    icono: { url: "/a.svg", width: 40, height: 40 },
    condicion: null,
    nivel: 2,
    cantidad: 1,
  };

  it("changes with the theme, the duration and grouping", () => {
    const base = claveImagen(p, false);
    expect(claveImagen(p, true)).not.toBe(base);
    expect(claveImagen({ ...p, etiqueta: "6 min" }, false)).not.toBe(base);
    expect(claveImagen({ ...p, cantidad: 3 }, false)).not.toBe(base);
  });
});
