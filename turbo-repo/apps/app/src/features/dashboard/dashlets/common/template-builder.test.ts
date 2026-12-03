import { describe, expect, it } from "vitest";
import { createTemplateEngine } from "@microboxlabs/miot-dashboard-ui/templates";
import {
  EMPTY_CHOICE,
  buildTemplate,
  isCompleteChoice,
  parseTemplate,
  type TemplateChoice,
} from "./template-builder";

const choice = (patch: Partial<TemplateChoice>): TemplateChoice => ({
  ...EMPTY_CHOICE,
  ...patch,
});

const CASES: [Partial<TemplateChoice>, string][] = [
  [{ mode: "column", column: "total" }, "{{row.total}}"],
  [{ mode: "column", column: "mi total" }, "{{row.[mi total]}}"],
  [
    { mode: "calc", fn: "sumRows", column: "total" },
    '{{sumRows rows "total"}}',
  ],
  [{ mode: "calc", fn: "countRows" }, "{{countRows rows}}"],
  [
    {
      mode: "lookup",
      valueColumn: "total",
      conditions: [{ column: "estado", op: "eq", value: "Envío" }],
    },
    '{{pickRow rows "estado" "Envío" "total" op="eq"}}',
  ],
  [
    {
      mode: "lookup",
      valueColumn: "estado",
      conditions: [{ column: "total", op: "lt", value: "4" }],
    },
    '{{pickRow rows "total" "4" "estado" op="lt"}}',
  ],
  [
    {
      mode: "lookup",
      valueColumn: "estado",
      conditions: [
        { column: "total", op: "lt", value: "6" },
        { column: "estado", op: "contains", value: "ruta" },
      ],
    },
    '{{pickRow rows "estado" where=(allOf (cond "total" "lt" "6") (cond "estado" "contains" "ruta"))}}',
  ],
  [
    {
      mode: "calc",
      fn: "sumRows",
      column: "total",
      conditions: [{ column: "estado", op: "ne", value: "Entregado" }],
    },
    '{{sumRows rows "total" where="estado" op="ne" value="Entregado"}}',
  ],
  [
    {
      mode: "calc",
      fn: "countRows",
      conditions: [
        { column: "estado", op: "eq", value: "Fallido" },
        { column: "total", op: "gt", value: "8" },
      ],
      match: "any",
      format: "number",
    },
    '{{formatNumber (countRows rows where=(anyOf (cond "estado" "eq" "Fallido") (cond "total" "gt" "8")))}}',
  ],
  [
    { mode: "calc", fn: "avgRows", column: "total", format: "number" },
    '{{formatNumber (avgRows rows "total")}}',
  ],
  [
    { mode: "column", column: "total", format: "decimals2" },
    "{{toFixed row.total 2}}",
  ],
  [
    { mode: "column", column: "fecha", format: "date" },
    '{{formatDate row.fecha format="date"}}',
  ],
];

describe("template builder", () => {
  it.each(CASES)("builds %o as %s, and reads it back", (patch, template) => {
    expect(buildTemplate(choice(patch))).toBe(template);
    expect(parseTemplate(template)).toEqual(choice(patch));
  });

  it("builds templates the engine resolves", () => {
    const { resolveField } = createTemplateEngine();
    const rows = [
      { estado: "Entregado", total: "10" },
      { estado: "Fallido", total: "2" },
    ];
    const context = { row: rows[0], rows };
    expect(
      resolveField(
        buildTemplate(choice({ mode: "calc", fn: "sumRows", column: "total" })),
        context
      )
    ).toBe("12");
    expect(
      resolveField(
        buildTemplate(
          choice({
            mode: "lookup",
            valueColumn: "total",
            conditions: [{ column: "estado", op: "eq", value: "Fallido" }],
          })
        ),
        context
      )
    ).toBe("2");
  });

  it.each(['Pago "local" en O\'Higgins', 'Pago "local" en O\'Higgins\\'])(
    "reopens a property with brackets and the comparison value %s",
    (category) => {
      const { resolveField } = createTemplateEngine();
      const column = "precio [USD]";
      const row = { [column]: "250", estado: category };
      const context = { row, rows: [row] };
      const choices = [
        choice({ column, format: "number" }),
        choice({
          mode: "lookup",
          valueColumn: column,
          conditions: [{ column: "estado", op: "eq", value: category }],
        }),
      ];
      for (const selection of choices) {
        const template = buildTemplate(selection);
        expect(parseTemplate(template)).toEqual(selection);
        expect(resolveField(template, context)).toBe("250");
      }
    }
  );

  it("uses the same equality for a lookup with one or several conditions", () => {
    const { resolveField } = createTemplateEngine();
    const rows = [
      { clave: "01", resultado: "primero" },
      { clave: "1", resultado: "segundo" },
    ];
    const context = { row: rows[0], rows };
    const selection = choice({
      mode: "lookup",
      valueColumn: "resultado",
      conditions: [{ column: "clave", op: "eq", value: "1" }],
    });
    expect(resolveField(buildTemplate(selection), context)).toBe("primero");
    const combined = {
      ...selection,
      conditions: [...selection.conditions, ...selection.conditions],
    };
    expect(resolveField(buildTemplate(combined), context)).toBe("primero");
    expect(
      resolveField('{{pickRow rows "clave" "1" "resultado"}}', context)
    ).toBe("segundo");
  });

  it.each([
    "",
    "Total: {{row.total}}",
    "{{total}}",
    "{{divide row.a row.b}}",
    "{{sumRows rows}}",
    '{{countRows rows "total"}}',
    '{{formatNumber row.total prefix="$" decimals=2}}',
    '{{pickRow rows "estado" "Fallido" "total"}}',
    "{{row.nested.total}}",
    "{{42}}",
    "{{#if row.a}}x{{/if}}",
    "{{broken",
  ])("leaves %s as a custom template", (template) => {
    expect(parseTemplate(template)).toBeNull();
  });

  it("knows when a choice is complete", () => {
    expect(isCompleteChoice(choice({ mode: "column" }))).toBe(false);
    expect(isCompleteChoice(choice({ mode: "calc", fn: "countRows" }))).toBe(
      true
    );
    expect(isCompleteChoice(choice({ mode: "lookup", valueColumn: "b" }))).toBe(
      false
    );
    expect(
      isCompleteChoice(
        choice({
          mode: "calc",
          column: "total",
          conditions: [{ column: "estado", op: "eq", value: "" }],
        })
      )
    ).toBe(false);
  });
});
