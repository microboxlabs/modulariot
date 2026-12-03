/**
 * The catalog of the template functions: what each one is called in a
 * template, its group and its arguments. Hosts build their pickers,
 * autocomplete and docs from it (with their own labels, keyed by `name`), so
 * a new helper is described once, here, next to where it is registered.
 */

export type TemplateFunctionGroup = "rows" | "condition" | "number" | "date";

/**
 * - `rows`: the query's rows (always `rows`)
 * - `column`: a column name, quoted
 * - `text` / `number`: a literal
 * - `value`: any value or expression (a column, another function)
 * - `condition`: a `cond`, `allOf` or `anyOf` (for `where=`)
 */
export type TemplateArgKind =
  | "rows"
  | "column"
  | "text"
  | "number"
  | "value"
  | "condition";

export interface TemplateFunctionArg {
  name: string;
  kind: TemplateArgKind;
  optional?: boolean;
}

export interface TemplateFunctionSpec {
  /** As written in a template: `{{sumRows rows "total"}}`. */
  name: string;
  group: TemplateFunctionGroup;
  args: readonly TemplateFunctionArg[];
  /** Named options (`decimals=2`). */
  options?: readonly string[];
}

const ROWS: TemplateFunctionArg = { name: "rows", kind: "rows" };
const COLUMN: TemplateFunctionArg = { name: "column", kind: "column" };
const VALUE: TemplateFunctionArg = { name: "value", kind: "value" };
/** A row condition: `where="estado" op="eq" value="Entregado"`. */
const WHERE = ["where", "op", "value"] as const;

export const TEMPLATE_FUNCTIONS: readonly TemplateFunctionSpec[] = [
  // Over every row
  { name: "sumRows", group: "rows", args: [ROWS, COLUMN], options: WHERE },
  { name: "avgRows", group: "rows", args: [ROWS, COLUMN], options: WHERE },
  { name: "minRows", group: "rows", args: [ROWS, COLUMN], options: WHERE },
  { name: "maxRows", group: "rows", args: [ROWS, COLUMN], options: WHERE },
  {
    name: "countRows",
    group: "rows",
    args: [ROWS, { ...COLUMN, optional: true }],
    options: WHERE,
  },
  {
    name: "pickRow",
    group: "rows",
    args: [
      ROWS,
      { name: "matchColumn", kind: "column" },
      { name: "matchValue", kind: "text" },
      { name: "valueColumn", kind: "column" },
    ],
    options: ["op"],
  },
  // Conditions, for the row functions' `where=`
  {
    name: "cond",
    group: "condition",
    args: [
      COLUMN,
      { name: "op", kind: "text" },
      { name: "value", kind: "text" },
    ],
  },
  {
    name: "allOf",
    group: "condition",
    args: [{ name: "conditions", kind: "condition" }],
  },
  {
    name: "anyOf",
    group: "condition",
    args: [{ name: "conditions", kind: "condition" }],
  },
  {
    name: "rowLiteral",
    group: "condition",
    args: [{ name: "jsonString", kind: "text" }],
  },
  // Numbers
  {
    name: "formatNumber",
    group: "number",
    args: [VALUE],
    options: ["decimals", "prefix", "suffix", "locale"],
  },
  {
    name: "toFixed",
    group: "number",
    args: [VALUE, { name: "decimals", kind: "number" }],
  },
  { name: "round", group: "number", args: [VALUE] },
  {
    name: "multiply",
    group: "number",
    args: [VALUE, { name: "factor", kind: "number" }],
  },
  {
    name: "divide",
    group: "number",
    args: [VALUE, { name: "divisor", kind: "number" }],
  },
  { name: "extractNumber", group: "number", args: [VALUE] },
  // Dates
  {
    name: "formatDate",
    group: "date",
    args: [VALUE],
    options: ["format", "locale", "timezone"],
  },
  {
    name: "datePart",
    group: "date",
    args: [VALUE, { name: "part", kind: "text" }],
  },
  { name: "timeAgo", group: "date", args: [VALUE] },
];

/** The catalog's functions of a group, in catalog order. */
export function templateFunctionsOf(
  group: TemplateFunctionGroup,
): TemplateFunctionSpec[] {
  return TEMPLATE_FUNCTIONS.filter((fn) => fn.group === group);
}
