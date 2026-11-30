import { describe, expect, it } from "vitest";
import { createTemplateEngine } from "./engine";
import { createTemplateContext, parseTemplateRows } from "./data-context";

const rows = [
  { estado: "Entregado", total: "10" },
  { estado: "En ruta", total: 5 },
  { estado: "Fallido", total: "2" },
  { estado: "Sin dato", total: "" },
  { estado: "Texto", total: "n/a" },
];

const { resolveField } = createTemplateEngine();
const render = (template: string, data: readonly object[] = rows) =>
  resolveField(
    template,
    createTemplateContext({
      row: data[0] as Record<string, unknown>,
      rows: data as Record<string, unknown>[],
      filters: {},
    }),
  );

describe("row helpers", () => {
  it("aggregate a column over every row, skipping blank and non-numbers", () => {
    expect(render('{{sumRows rows "total"}}')).toBe("17");
    expect(render('{{avgRows rows "total"}}')).toBe("5.66666666667");
    expect(render('{{minRows rows "total"}}')).toBe("2");
    expect(render('{{maxRows rows "total"}}')).toBe("10");
  });

  it("count rows, or the rows where a column has a value", () => {
    expect(render("{{countRows rows}}")).toBe("5");
    expect(render('{{countRows rows "total"}}')).toBe("4");
  });

  it("pick one row's value by another column, whatever the row order", () => {
    expect(render('{{pickRow rows "estado" "Fallido" "total"}}')).toBe("2");
    expect(
      render(
        '{{pickRow rows "estado" "Fallido" "total"}}',
        [...rows].reverse(),
      ),
    ).toBe("2");
    expect(render('{{pickRow rows "estado" "Nada" "total"}}')).toBe("-");
  });

  it("compose with the other helpers and keep row as the first row", () => {
    expect(render('{{toFixed (sumRows rows "total") 1}}')).toBe("17.0");
    expect(render("{{row.estado}}")).toBe("Entregado");
  });

  it("are safe without rows or with a missing column", () => {
    expect(render('{{sumRows rows "total"}}', [])).toBe("0");
    expect(render('{{avgRows rows "total"}}', [])).toBe("-");
    expect(render('{{maxRows rows "nope"}}')).toBe("-");
    expect(resolveField('{{sumRows rows "total"}}', { filter: {} })).toBe("0");
  });

  it("leave columns named like common words readable", () => {
    const data = [{ count: 40, max: 50, sum: "x", pick: 0 }];
    expect(render("{{count}} {{max}} {{sum}} {{pick}}", data)).toBe(
      "40 50 x 0",
    );
  });

  it("avoid float noise", () => {
    expect(render('{{sumRows rows "v"}}', [{ v: 0.1 }, { v: 0.2 }])).toBe(
      "0.3",
    );
  });
});

describe("parseTemplateRows", () => {
  it("reads every row of an array, or the one object", () => {
    expect(parseTemplateRows('[{"a":1},{"a":2}]')).toEqual([
      { a: 1 },
      { a: 2 },
    ]);
    expect(parseTemplateRows('{"a":1}')).toEqual([{ a: 1 }]);
  });

  it.each([undefined, "", "{bad", "null", "[]", "[1]", '[1,{"a":2}]'])(
    "has no rows for non-row data: %s",
    (json) => {
      expect(parseTemplateRows(json)).toEqual([]);
    },
  );
});
