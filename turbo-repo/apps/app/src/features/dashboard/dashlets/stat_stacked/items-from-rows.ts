import { categoryColorMap } from "@microboxlabs/miot-dashboard-ui/charts";
import { COLOR_PALETTES } from "../chart/chart-palettes";

export interface StackedItem {
  label: string;
  value: number;
  /** Hex without `#`, as StackedStat takes it. */
  color: string;
}

/**
 * Stacked Stat's categories from its query's rows: one per distinct label,
 * its value the sum of the value column over that label's rows (so a
 * `GROUP BY` result maps one row to one category). The color is the one fixed
 * for the label, or a palette color chosen by the label, never by its row's
 * position.
 */
export function itemsFromRows(
  rows: readonly Record<string, unknown>[],
  labelColumn: string,
  valueColumn: string,
  categoryColors: Readonly<Record<string, string>> = {}
): StackedItem[] {
  if (!labelColumn || !valueColumn) return [];
  const totals = new Map<string, number>();
  for (const row of rows) {
    const label = row[labelColumn];
    if (
      label === "" ||
      (typeof label !== "string" &&
        typeof label !== "number" &&
        typeof label !== "boolean")
    ) continue;
    const name = String(label);
    const cell = row[valueColumn];
    const value = typeof cell === "string" || typeof cell === "number"
      ? Number(cell)
      : 0;
    totals.set(
      name,
      (totals.get(name) ?? 0) + (Number.isFinite(value) ? value : 0)
    );
  }
  const colors = categoryColorMap(
    [...totals.keys()],
    COLOR_PALETTES.default,
    categoryColors
  );
  return [...totals].map(([label, value]) => ({
    label,
    value,
    color: (colors.get(label) ?? "").replace(/^#/, ""),
  }));
}
