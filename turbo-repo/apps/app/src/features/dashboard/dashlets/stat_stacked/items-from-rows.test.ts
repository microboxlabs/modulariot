import { describe, expect, it } from "vitest";
import { itemsFromRows } from "./items-from-rows";

const rows = [
  { estado: "Entregado", total: "10" },
  { estado: "En ruta", total: 5 },
  { estado: "Fallido", total: "2" },
];

describe("itemsFromRows", () => {
  it("makes one category per row of a GROUP BY result", () => {
    const items = itemsFromRows(rows, "estado", "total");
    expect(items.map(({ label, value }) => [label, value])).toEqual([
      ["Entregado", 10],
      ["En ruta", 5],
      ["Fallido", 2],
    ]);
    expect(items.every((item) => /^[0-9a-f]{6}$/i.test(item.color))).toBe(true);
  });

  it("adds up rows with the same category and skips blank ones", () => {
    const items = itemsFromRows(
      [...rows, { estado: "Fallido", total: "3" }, { estado: "", total: 9 }],
      "estado",
      "total"
    );
    expect(items.find((item) => item.label === "Fallido")?.value).toBe(5);
    expect(items).toHaveLength(3);
  });

  it("skips JSON labels and ignores JSON values", () => {
    const data = [
      { estado: { toString: null }, total: 10 },
      { estado: "Entregado", total: { toString: null } },
      { estado: "Entregado", total: "5" },
    ];
    expect(itemsFromRows(data, "estado", "total")).toMatchObject([
      { label: "Entregado", value: 5 },
    ]);
  });

  it("keeps each category's color whatever the row order", () => {
    const colorOf = (data: typeof rows) =>
      Object.fromEntries(
        itemsFromRows(data, "estado", "total").map((i) => [i.label, i.color])
      );
    expect(colorOf([...rows].reverse())).toEqual(colorOf(rows));
  });

  it("uses the fixed colors by name, without the #", () => {
    const items = itemsFromRows(rows, "estado", "total", {
      Fallido: "#dc2626",
    });
    expect(items.find((item) => item.label === "Fallido")?.color).toBe(
      "dc2626"
    );
  });

  it("has no categories until both columns are chosen", () => {
    expect(itemsFromRows(rows, "", "total")).toEqual([]);
    expect(itemsFromRows(rows, "estado", "")).toEqual([]);
  });
});
