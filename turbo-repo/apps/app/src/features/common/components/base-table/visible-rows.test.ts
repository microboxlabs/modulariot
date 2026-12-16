import { describe, expect, it } from "vitest";
import { columnOptions, NO_TABLE_FILTERS, visibleRows } from "./visible-rows";

const local = (day: number, hour: number) =>
  new Date(2026, 9, day, hour).toISOString();

const at = {
  key: "at",
  value: (row: { at: string | null }) => row.at,
  filter: "date" as const,
};

describe("visibleRows", () => {
  it("takes whole days in the viewer's time zone, and no row without a date", () => {
    const rows = [
      { at: local(24, 22) },
      { at: local(25, 1) },
      { at: new Date(2026, 9, 25, 23, 59, 59, 999).toISOString() },
      { at: local(26, 0) },
      { at: null },
    ];
    const range = { from: "2026-10-25 00:00:00", to: "2026-10-25 23:59:59" };
    const shown = visibleRows(
      rows,
      [at],
      { ...NO_TABLE_FILTERS, dates: { at: range } },
      null
    );
    expect(shown).toEqual([rows[1], rows[2]]);
  });

  it("orders without touching the rows it was given", () => {
    const rows = [{ at: local(26, 1) }, { at: null }, { at: local(24, 1) }];
    const before = [...rows];
    const shown = visibleRows(rows, [at], NO_TABLE_FILTERS, {
      key: "at",
      direction: "desc",
    });
    expect(shown).toEqual([rows[0], rows[2], rows[1]]);
    expect(rows).toEqual(before);
  });
});

describe("columnOptions", () => {
  it("lists each value once, in order, without the empty ones", () => {
    const column = { key: "v", value: (v: string | null) => v };
    expect(columnOptions(["b10", "b2", null, "", "b2"], column)).toEqual([
      "b2",
      "b10",
    ]);
  });
});

describe("a column with several values", () => {
  type Rule = { name: string; channels: string[] };
  const rules: Rule[] = [
    { name: "A", channels: ["WhatsApp", "Correo"] },
    { name: "B", channels: ["Teams"] },
    { name: "C", channels: [] },
  ];
  const channels = {
    key: "channels",
    value: (r: Rule) => r.channels.join(", "),
    values: (r: Rule) => r.channels,
    filter: "options" as const,
  };

  it("offers each value once, not their combinations", () => {
    expect(columnOptions(rules, channels)).toEqual([
      "Correo",
      "Teams",
      "WhatsApp",
    ]);
  });

  it("lets a row through when any of its values is chosen", () => {
    const shown = visibleRows(
      rules,
      [channels],
      { ...NO_TABLE_FILTERS, options: { channels: ["Correo", "Teams"] } },
      null
    );
    expect(shown.map((r) => r.name)).toEqual(["A", "B"]);
  });
});
