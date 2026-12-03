import Handlebars from "handlebars";

// ============================================================================
// Handlebars validation helpers
// ============================================================================

export type HandlebarsStatus = "valid" | "invalid" | "none";

/** Allowed characters inside a Handlebars expression. */
const ALLOWED_INNER_CHARS = new Set(
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_ \t.#/^>@!-\"'()=,"
);

/** Extract `{{…}}` expressions from text without regex. */
export function findHandlebarsExpressions(text: string): string[] {
  const results: string[] = [];
  let start = text.indexOf("{{");
  while (start !== -1) {
    const end = text.indexOf("}}", start + 2);
    if (end === -1) break;
    results.push(text.substring(start, end + 2));
    start = text.indexOf("{{", end + 2);
  }
  return results;
}

/**
 * Outside quotes, only the allowed characters; inside a quoted argument
 * (`{{pickRow rows "estado" "Envío" "total"}}`) any text, accents included.
 */
function isValidInner(inner: string): boolean {
  let quote: string | null = null;
  for (let index = 0; index < inner.length; index++) {
    const ch = inner[index];
    if (quote) {
      if (ch === quote && inner[index - 1] !== "\\") quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (
      !ALLOWED_INNER_CHARS.has(ch) ||
      (ch === "." && inner[index + 1] === ".")
    ) {
      return false;
    }
  }
  return true;
}

export function getHandlebarsStatus(text: string): HandlebarsStatus {
  const matches = findHandlebarsExpressions(text);
  if (matches.length === 0) return "none";

  for (const match of matches) {
    const inner = match.slice(2, -2).trim();
    if (
      !inner ||
      inner.endsWith(".") ||
      inner.startsWith(".") ||
      !isValidInner(inner)
    ) {
      return "invalid";
    }
  }

  try {
    Handlebars.compile(text);
    return "valid";
  } catch {
    return "invalid";
  }
}

export function getFlowbiteColor(
  status: HandlebarsStatus
): "gray" | "success" | "failure" {
  switch (status) {
    case "valid":
      return "success";
    case "invalid":
      return "failure";
    default:
      return "gray";
  }
}

/**
 * Props for a field that holds a `{{template}}`: Flowbite's plain gray look,
 * and `data-validation`, which colors its text and border green when the
 * template is valid and red when not (globals.css).
 */
export function hbValidationProps(text: string) {
  const status = getHandlebarsStatus(text);
  return {
    color: "gray" as const,
    "data-validation": status,
    "aria-invalid": status === "invalid" || undefined,
  };
}

/**
 * Extract the data property name from a column key.
 * - `{{row.origin}}`  → `"origin"`
 * - `{{origin}}`      → `"origin"`
 * - `{{ origin }}`    → `"origin"`
 * - `origin`          → `"origin"` (plain text — used for sort/filter lookup)
 * Returns `null` for complex templates like `{{a}} - {{b}}`.
 */
export { resolveDataProperty } from "@microboxlabs/miot-dashboard-ui/core";
