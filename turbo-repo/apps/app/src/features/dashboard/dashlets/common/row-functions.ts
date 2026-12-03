import type { HbSnippet } from "./use-hb-autocomplete";

/** The template functions over every row (miot-dashboard-ui's row helpers). */
export const ROW_FUNCTIONS = [
  "sumRows",
  "avgRows",
  "minRows",
  "maxRows",
  "countRows",
  "pickRow",
] as const;

/**
 * The expression a row function inserts, with `column` (the first one known)
 * selected to type over: `{{sumRows rows "total"}}`,
 * `{{pickRow rows "total" "value" "total"}}`.
 */
export function rowFunctionSnippet(fn: string, column: string): HbSnippet {
  const col = (column || "column").replaceAll('"', String.raw`\"`);
  const head = `{{${fn} rows "`;
  const select: [number, number] = [head.length, head.length + col.length];
  if (fn === "countRows") return { text: "{{countRows rows}}" };
  if (fn === "pickRow") {
    return { text: `${head}${col}" "value" "${col}"}}`, select };
  }
  return { text: `${head}${col}"}}`, select };
}
