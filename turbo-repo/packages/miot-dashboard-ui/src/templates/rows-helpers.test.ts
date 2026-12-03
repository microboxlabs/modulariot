import { describe, expect, it } from "vitest";
import { createTemplateEngine } from "./engine";
import {
  createTemplateContext,
  parseTemplateData,
  parseTemplateRows,
} from "./data-context";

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
    expect(render('{{avgRows rows "total"}}')).toBe(String(17 / 3));
    expect(render('{{minRows rows "total"}}')).toBe("2");
    expect(render('{{maxRows rows "total"}}')).toBe("10");
  });

  it("count rows, or the rows where a column has a value", () => {
    expect(render("{{countRows rows}}")).toBe("5");
    expect(render('{{countRows rows "total"}}')).toBe("4");
    expect(render("{{countRows rows filter.column}}")).toBe("0");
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
    expect(render("{{row.rows}} / {{countRows rows}}", [{ rows: 40 }])).toBe("40 / 1");
  });

  it("matches an empty string without matching missing or non-scalar cells", () => {
    const data = [
      { total: 20 },
      { estado: null, total: 30 },
      { estado: {}, total: 40 },
      { estado: "", total: 5 },
    ];
    expect(render('{{pickRow rows "estado" "" "total"}}', data)).toBe("5");
    expect(render('{{pickRow rows "estado" filter.state "total"}}', data)).toBe(
      "-",
    );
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

  it("allows explicit rounding for display", () => {
    expect(
      render('{{toFixed (sumRows rows "v") 1}}', [{ v: 0.1 }, { v: 0.2 }]),
    ).toBe("0.3");
  });

  it("keeps the precision of large and fractional values", () => {
    const data = [{ v: 1234567890123 }, { v: 0.1234567890123456 }];
    expect(render('{{maxRows rows "v"}}', data)).toBe("1234567890123");
    expect(render('{{minRows rows "v"}}', data)).toBe("0.1234567890123456");
    expect(render('{{sumRows rows "v"}}', data.slice(0, 1))).toBe("1234567890123");
  });

  it("skips whitespace and booleans in numeric columns", () => {
    expect(
      render('{{avgRows rows "v"}}', [{ v: " 10 " }, { v: " " }, { v: true }]),
    ).toBe("10");
  });

  it("finds the extrema in a large result", () => {
    const data = Array.from({ length: 150_000 }, (_, v) => ({ v }));
    expect(render('{{minRows rows "v"}}', data)).toBe("0");
    expect(render('{{maxRows rows "v"}}', data)).toBe("149999");
  });

  it("finds the maximum when every value is negative", () => {
    expect(render('{{maxRows rows "v"}}', [{ v: -5 }, { v: -2 }])).toBe("-2");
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

  it("keeps valid rows after an invalid first entry without changing row", () => {
    const json = '[null,{"a":2},[]]';
    expect(parseTemplateRows(json)).toEqual([{ a: 2 }]);
    expect(parseTemplateData(json)).toEqual({ row: undefined, rows: [{ a: 2 }] });
  });

  it.each([undefined, "", "{bad", "null", "[]", "[1]"])(
    "has no rows for non-row data: %s",
    (json) => {
      expect(parseTemplateRows(json)).toEqual([]);
    },
  );
});
