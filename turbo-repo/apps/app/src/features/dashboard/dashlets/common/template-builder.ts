import Handlebars from "handlebars";
import {
  ROW_COMPARE_OPS,
  rowLiteralHelper,
  type RowCompareOp,
} from "@microboxlabs/miot-dashboard-ui/templates";

export { ROW_COMPARE_OPS, type RowCompareOp };

/**
 * What the ƒ picker of a template field builds, and reads back from a field:
 * a value as one `{{…}}` expression.
 *
 * - `column`: a column of the first row, `{{row.total}}`
 * - `calc`: a function over every row, `{{sumRows rows "total"}}`, over only
 *   the rows passing its conditions when it has any
 * - `lookup`: a column of the first row passing its conditions,
 *   `{{pickRow rows "estado" "Fallido" "total"}}`
 *
 * One condition is written in its short form (`where="estado" op="eq"
 * value="x"`, or pickRow's match arguments); several are combined, `allOf`
 * for "and" and `anyOf` for "or": `where=(allOf (cond …) (cond …))`.
 * Optionally wrapped in a format: `{{formatNumber (sumRows rows "total")}}`.
 */
export type TemplateMode = "column" | "calc" | "lookup";
export type CalcFunction =
  | "sumRows"
  | "avgRows"
  | "minRows"
  | "maxRows"
  | "countRows";
export type TemplateFormat =
  | "none"
  | "number"
  | "decimals1"
  | "decimals2"
  | "date";
/** How several conditions combine: all must pass, or any one. */
export type ConditionMatch = "all" | "any";

export const CALC_FUNCTIONS: readonly CalcFunction[] = [
  "sumRows",
  "avgRows",
  "minRows",
  "maxRows",
  "countRows",
];
export const TEMPLATE_FORMATS: readonly TemplateFormat[] = [
  "none",
  "number",
  "decimals1",
  "decimals2",
  "date",
];

export interface TemplateCondition {
  column: string;
  op: RowCompareOp;
  value: string;
}

export interface TemplateChoice {
  mode: TemplateMode;
  /** `column`: the column; `calc`: the column it runs over. */
  column: string;
  fn: CalcFunction;
  /** `lookup`: the column shown. */
  valueColumn: string;
  /** `calc`: optional; `lookup`: at least one. */
  conditions: TemplateCondition[];
  match: ConditionMatch;
  format: TemplateFormat;
}

export const EMPTY_CHOICE: TemplateChoice = {
  mode: "column",
  column: "",
  fn: "sumRows",
  valueColumn: "",
  conditions: [],
  match: "all",
  format: "none",
};

const SIMPLE_NAME = /^[A-Za-z_]\w*$/;

function quote(text: string): string {
  // Handlebars can read the closing quote after a backslash as part of the literal.
  if (text.endsWith("\\")) return `(rowLiteral ${quote(JSON.stringify(text))})`;
  if (text.includes('"') && !text.includes("'")) return `'${text}'`;
  const escaped = text.replaceAll('"', String.raw`\"`);
  return `"${escaped}"`;
}

function condText(c: TemplateCondition): string {
  return `(cond ${quote(c.column)} "${c.op}" ${quote(c.value)})`;
}

/** Several conditions as one `where=` value. */
function combinedWhere(choice: TemplateChoice): string {
  const fn = choice.match === "any" ? "anyOf" : "allOf";
  return ` where=(${fn} ${choice.conditions.map(condText).join(" ")})`;
}

function calcText(choice: TemplateChoice): string {
  const head =
    choice.fn === "countRows"
      ? "countRows rows"
      : `${choice.fn} rows ${quote(choice.column)}`;
  const [only] = choice.conditions;
  if (choice.conditions.length > 1) return head + combinedWhere(choice);
  if (!only) return head;
  return `${head} where=${quote(only.column)} op="${only.op}" value=${quote(only.value)}`;
}

function lookupText(choice: TemplateChoice): string {
  const [only] = choice.conditions;
  if (choice.conditions.length === 1 && only) {
    return `pickRow rows ${quote(only.column)} ${quote(only.value)} ${quote(choice.valueColumn)} op="${only.op}"`;
  }
  return `pickRow rows ${quote(choice.valueColumn)}${combinedWhere(choice)}`;
}

/** The choice's value without braces, and whether it is a function call. */
function innerOf(choice: TemplateChoice): { text: string; call: boolean } {
  switch (choice.mode) {
    case "column": {
      if (/[\]\\\r\n\u2028\u2029]/.test(choice.column)) {
        return { text: `lookup row ${quote(choice.column)}`, call: true };
      }
      const name = SIMPLE_NAME.test(choice.column)
        ? choice.column
        : `[${choice.column}]`;
      return { text: `row.${name}`, call: false };
    }
    case "calc":
      return { text: calcText(choice), call: true };
    case "lookup":
      return { text: lookupText(choice), call: true };
  }
}

function isCompleteCondition(c: TemplateCondition): boolean {
  return c.column !== "" && c.value !== "";
}

/** Whether the choice has everything its mode needs. */
export function isCompleteChoice(choice: TemplateChoice): boolean {
  const conditionsOk = choice.conditions.every(isCompleteCondition);
  switch (choice.mode) {
    case "column":
      return choice.column !== "";
    case "calc":
      return (
        (choice.fn === "countRows" || choice.column !== "") && conditionsOk
      );
    case "lookup":
      return (
        choice.valueColumn !== "" &&
        choice.conditions.length > 0 &&
        conditionsOk
      );
  }
}

/** The `{{…}}` expression of a choice. */
export function buildTemplate(choice: TemplateChoice): string {
  const inner = innerOf(choice);
  const arg = inner.call ? `(${inner.text})` : inner.text;
  switch (choice.format) {
    case "number":
      return `{{formatNumber ${arg}}}`;
    case "decimals1":
      return `{{toFixed ${arg} 1}}`;
    case "decimals2":
      return `{{toFixed ${arg} 2}}`;
    case "date":
      return `{{formatDate ${arg} format="date"}}`;
    default:
      return `{{${inner.text}}}`;
  }
}

// ---------------------------------------------------------------------------
// Reading a field back
// ---------------------------------------------------------------------------

type Node = hbs.AST.Expression;

interface Call {
  name: string;
  parts: string[];
  params: Node[];
  hash: hbs.AST.Hash | undefined;
}

function stringOf(node: Node | undefined): string | undefined {
  if (node?.type === "StringLiteral") {
    return (node as hbs.AST.StringLiteral).value;
  }
  const call = subCallOf(node);
  const parameter = call?.params[0];
  if (call?.name === "rowLiteral" && parameter?.type === "StringLiteral") {
    return rowLiteralHelper((parameter as hbs.AST.StringLiteral).value);
  }
  return undefined;
}

function isPath(node: Node | undefined, name: string): boolean {
  return (
    node?.type === "PathExpression" &&
    (node as hbs.AST.PathExpression).original === name
  );
}

/** A call's name and arguments (a mustache or a subexpression). */
function callOf(
  node: hbs.AST.MustacheStatement | hbs.AST.SubExpression
): Call | null {
  if (node.path.type !== "PathExpression") return null;
  const path = node.path as hbs.AST.PathExpression;
  return {
    name: path.original,
    parts: path.parts,
    params: node.params,
    hash: node.hash,
  };
}

function subCallOf(node: Node | undefined): Call | null {
  return node?.type === "SubExpression"
    ? callOf(node as hbs.AST.SubExpression)
    : null;
}

function hashValue(call: Call, key: string): Node | undefined {
  return call.hash?.pairs.find((pair) => pair.key === key)?.value;
}

function asOp(value: string | undefined): RowCompareOp | null {
  if (value === undefined) return "eq";
  return (ROW_COMPARE_OPS as readonly string[]).includes(value)
    ? (value as RowCompareOp)
    : null;
}

/** `(cond "col" "op" "value")` */
function readCond(node: Node): TemplateCondition | null {
  const call = subCallOf(node);
  if (call?.name !== "cond" || call.params.length !== 3) return null;
  const [column, opText, value] = call.params.map(stringOf);
  const op = asOp(opText);
  if (column === undefined || value === undefined || !op) return null;
  return { column, op, value };
}

/** `where=(allOf …)` / `(anyOf …)` / `(cond …)` as conditions. */
function readCombined(
  node: Node | undefined
): Pick<TemplateChoice, "conditions" | "match"> | null {
  const call = subCallOf(node);
  if (!call || !node) return null;
  if (call.name === "cond") {
    const one = readCond(node);
    return one ? { conditions: [one], match: "all" } : null;
  }
  if (call.name !== "allOf" && call.name !== "anyOf") return null;
  const conditions = call.params.map(readCond);
  if (conditions.includes(null)) return null;
  return {
    conditions: conditions as TemplateCondition[],
    match: call.name === "anyOf" ? "any" : "all",
  };
}

/** A calculation's conditions: none, the short form, or combined. */
function readCalcWhere(
  call: Call
): Pick<TemplateChoice, "conditions" | "match"> | null {
  const where = hashValue(call, "where");
  if (where === undefined) return { conditions: [], match: "all" };
  const column = stringOf(where);
  if (column === undefined) return readCombined(where);
  const op = asOp(stringOf(hashValue(call, "op")));
  const value = stringOf(hashValue(call, "value"));
  if (!op || value === undefined) return null;
  return { conditions: [{ column, op, value }], match: "all" };
}

function readCalc(call: Call): Partial<TemplateChoice> | null {
  const column = stringOf(call.params[1]);
  if (call.name !== "countRows" && column === undefined) return null;
  const where = readCalcWhere(call);
  if (!where) return null;
  return {
    mode: "calc",
    fn: call.name as CalcFunction,
    column: column ?? "",
    ...where,
  };
}

function readLookup(call: Call): Partial<TemplateChoice> | null {
  const [, ...args] = call.params.map(stringOf);
  // {{pickRow rows "total" where=(allOf …)}}
  if (call.params.length === 2) {
    const where = readCombined(hashValue(call, "where"));
    if (!where || args[0] === undefined) return null;
    return { mode: "lookup", valueColumn: args[0], ...where };
  }
  // {{pickRow rows "estado" "Fallido" "total" op="…"}}
  const [column, value, valueColumn] = args;
  const op = asOp(stringOf(hashValue(call, "op")));
  if (
    call.params.length !== 4 ||
    column === undefined ||
    value === undefined ||
    valueColumn === undefined ||
    !op
  ) {
    return null;
  }
  return {
    mode: "lookup",
    valueColumn,
    conditions: [{ column, op, value }],
    match: "all",
  };
}

/** The value part of a choice, from an expression's head and arguments. */
function readInner(call: Call): Partial<TemplateChoice> | null {
  if (
    call.params.length === 0 &&
    call.parts.length === 2 &&
    call.parts[0] === "row"
  ) {
    return { mode: "column", column: call.parts[1] };
  }
  if (call.name === "lookup" && call.params.length === 2) {
    const [row, key] = call.params;
    const column = stringOf(key);
    if (isPath(row, "row") && column !== undefined) {
      return { mode: "column", column };
    }
  }
  if (!isPath(call.params[0], "rows")) return null;
  if ((CALC_FUNCTIONS as readonly string[]).includes(call.name)) {
    return readCalc(call);
  }
  return call.name === "pickRow" ? readLookup(call) : null;
}

/** A format's call and its value argument. */
function readFormat(
  call: Call
): { format: TemplateFormat; value: Node } | null {
  const [value, extra] = call.params;
  if (!value) return null;
  if (call.name === "formatNumber" && call.params.length === 1) {
    return { format: "number", value };
  }
  if (call.name === "toFixed" && extra?.type === "NumberLiteral") {
    const decimals = (extra as hbs.AST.NumberLiteral).value;
    if (decimals === 1) return { format: "decimals1", value };
    if (decimals === 2) return { format: "decimals2", value };
  }
  if (
    call.name === "formatDate" &&
    stringOf(hashValue(call, "format")) === "date"
  ) {
    return { format: "date", value };
  }
  return null;
}

function readValue(node: Node): Partial<TemplateChoice> | null {
  if (node.type === "PathExpression") {
    const { original: name, parts } = node as hbs.AST.PathExpression;
    return readInner({ name, parts, params: [], hash: undefined });
  }
  const call = subCallOf(node);
  return call ? readInner(call) : null;
}

/**
 * The choice a field's value was built from, when it is one expression the
 * picker writes; null for anything else (text around it, other functions).
 */
export function parseTemplate(value: string): TemplateChoice | null {
  const text = value.trim();
  let program: hbs.AST.Program;
  try {
    program = Handlebars.parse(text);
  } catch {
    return null;
  }
  const [statement] = program.body;
  if (program.body.length !== 1 || statement?.type !== "MustacheStatement") {
    return null;
  }
  const call = callOf(statement as hbs.AST.MustacheStatement);
  if (!call) return null;
  const formatted = readFormat(call);
  const inner = formatted ? readValue(formatted.value) : readInner(call);
  if (!inner) return null;
  const choice = {
    ...EMPTY_CHOICE,
    ...inner,
    format: formatted?.format ?? "none",
  };
  return isCompleteChoice(choice) && buildTemplate(choice) === text
    ? choice
    : null;
}
