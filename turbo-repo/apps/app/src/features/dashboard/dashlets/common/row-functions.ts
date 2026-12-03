import {
  templateFunctionsOf,
  type TemplateFunctionArg,
} from "@microboxlabs/miot-dashboard-ui/templates";
import type { HbSnippet } from "./use-hb-autocomplete";

const ROW_SPECS = templateFunctionsOf("rows");

/** The template functions over every row, from the package's catalog. */
export const ROW_FUNCTIONS = ROW_SPECS.map((fn) => fn.name);

function argText(arg: TemplateFunctionArg, column: string): string {
  if (arg.kind === "rows") return "rows";
  if (arg.kind === "column") return `"${column}"`;
  return `"value"`;
}

/**
 * The expression a row function inserts, written from its catalog arguments
 * (optional ones left out), with the first column selected to type over:
 * `{{sumRows rows "total"}}`, `{{pickRow rows "total" "value" "total"}}`.
 */
export function rowFunctionSnippet(fn: string, column: string): HbSnippet {
  const spec = ROW_SPECS.find((s) => s.name === fn);
  const col = (column || "column").replaceAll('"', String.raw`\"`);
  if (!spec) return { text: `{{${fn}}}` };
  const args = spec.args.filter((arg) => !arg.optional);
  const head = `{{${fn} `;
  const text = `${head}${args.map((arg) => argText(arg, col)).join(" ")}}}`;
  const firstColumn = args.findIndex((arg) => arg.kind === "column");
  if (firstColumn === -1) return { text };
  const before = args
    .slice(0, firstColumn)
    .map((arg) => `${argText(arg, col)} `)
    .join("");
  const start = head.length + before.length + 1;
  return { text, select: [start, start + col.length] };
}
