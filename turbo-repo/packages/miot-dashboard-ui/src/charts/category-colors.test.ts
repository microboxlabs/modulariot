import { describe, expect, it } from "vitest";
import { categoryColorMap } from "./category-colors";
import { buildLegacyChartOption, type LegacyChartOptions } from "./legacy";

const palette = ["#a", "#b", "#c", "#d", "#e", "#f"];

describe("categoryColorMap", () => {
  it("gives a name the same color whatever the order", () => {
    const one = categoryColorMap(["Abierto", "Cerrado", "Pendiente"], palette);
    const two = categoryColorMap(["Pendiente", "Abierto", "Cerrado"], palette);
    expect(two).toEqual(one);
  });

  it("keeps a category's color when a category with the same palette index is removed", () => {
    const both = categoryColorMap(["a", "c"], palette);
    const onlyC = categoryColorMap(["c"], palette);
    expect(both.get("a")).toBe(palette[3]);
    expect(both.get("c")).toBe(both.get("a"));
    expect(onlyC.get("c")).toBe(both.get("c"));
  });

  it("hashes supplementary Unicode characters as single code points", () => {
    const colors = categoryColorMap(["🚚", "🚛"], palette);
    expect(colors.get("🚚")).toBe(palette[0]);
    expect(colors.get("🚛")).toBe(palette[2]);
  });

  it("uses a fixed color by name before the palette", () => {
    const map = categoryColorMap(["Abierto", "Cerrado"], palette, {
      Cerrado: "#00ff00",
    });
    expect(map.get("Cerrado")).toBe("#00ff00");
    expect(palette).toContain(map.get("Abierto"));
  });
});

describe("pie slice colors", () => {
  const config: LegacyChartOptions = {
    chartType: "pie",
    xAxisColumn: "state",
    series: [{ columnKey: "count", label: "Count" }],
    xAxisLabel: "",
    yAxisLabel: "",
    showLegend: true,
    colorPalette: "default",
    customColors: [],
    smooth: false,
    stacked: false,
    horizontal: false,
  };
  const colorsOf = (
    rows: Record<string, string>[],
    extra: Partial<LegacyChartOptions> = {},
    colorForValue?: (v: number) => string | undefined,
  ) => {
    const option = buildLegacyChartOption(
      { ...config, ...extra },
      rows,
      false,
      undefined,
      0,
      { colorForValue },
    );
    const [series] = option.series as {
      data: { name: string; itemStyle?: { color: string } }[];
    }[];
    return Object.fromEntries(
      series!.data.map((d) => [d.name, d.itemStyle?.color]),
    );
  };
  const day1 = [
    { state: "Entregado", count: "10" },
    { state: "En ruta", count: "5" },
    { state: "Fallido", count: "2" },
  ];

  it("keeps each category's color when rows are reordered or missing", () => {
    const first = colorsOf(day1);
    expect(new Set(Object.values(first)).size).toBe(day1.length);
    const reordered = colorsOf([day1[2]!, day1[0]!, day1[1]!]);
    const missing = colorsOf([day1[0]!, day1[2]!]);
    expect(reordered).toEqual(first);
    expect(missing.Entregado).toBe(first.Entregado);
    expect(missing.Fallido).toBe(first.Fallido);
  });

  it("applies fixed category colors, with value rules winning", () => {
    const colors = colorsOf(
      day1,
      { categoryColors: { Entregado: "#16a34a", Fallido: "#dc2626" } },
      (v) => (v >= 10 ? "#000000" : undefined),
    );
    expect(colors.Fallido).toBe("#dc2626");
    expect(colors.Entregado).toBe("#000000");
  });
});
