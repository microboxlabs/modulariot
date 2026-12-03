import Handlebars from "handlebars";
import { registerTemplateHelpers } from "./helpers";

export interface TemplateField {
  id: string;
  template: string;
}
export interface TemplateEngineOptions {
  helpers?: Record<string, Handlebars.HelperDelegate>;
}
export type CompiledTemplate = (context: Record<string, unknown>) => string;

const URL_COMPONENT_HELPER = "encodeDashboardUrlComponent";
type MustacheStatement = Parameters<Handlebars.Visitor["MustacheStatement"]>[0];

function encodeUrlComponent(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => encodeUrlComponent(item)).join("%2C");
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return encodeURIComponent(String(value));
  }
  return "";
}

class UrlTemplateVisitor extends Handlebars.Visitor {
  override MustacheStatement(statement: MustacheStatement): void {
    const { path, params, hash, loc } = statement;
    const value =
      params.length || hash
        ? { type: "SubExpression" as const, path, params, hash, loc }
        : path;
    statement.path = {
      type: "PathExpression",
      original: URL_COMPONENT_HELPER,
      parts: [URL_COMPONENT_HELPER],
      data: false,
      depth: 0,
      loc,
    };
    statement.params = [value];
    statement.hash = { type: "Hash", pairs: [], loc };
  }
}

/** A host-owned helper registry. Does not modify the shared Handlebars instance. */
export function createTemplateEngine(options: TemplateEngineOptions = {}) {
  const runtime = Handlebars.create();
  registerTemplateHelpers(runtime);
  if (options.helpers) runtime.registerHelper(options.helpers);
  const compile = (
    template: string,
    mode: "html" | "text" | "url" = "html",
  ): CompiledTemplate => {
    // compile is lazy; parse validates once and reuses the parsed syntax tree.
    const program = runtime.parse(template);
    if (mode === "url") new UrlTemplateVisitor().accept(program);
    const compiled = runtime.compile(program, { noEscape: mode !== "html" });
    return (context) =>
      compiled(context, {
        allowProtoMethodsByDefault: false,
        allowProtoPropertiesByDefault: false,
        helpers:
          mode === "url"
            ? { [URL_COMPONENT_HELPER]: encodeUrlComponent }
            : undefined,
      });
  };
  const compileTemplates = (fields: readonly TemplateField[]) => {
    const compiled = new Map<string, CompiledTemplate>();
    for (const { id, template } of fields) {
      if (!template.includes("{{")) continue;
      try {
        compiled.set(id, compile(template));
      } catch {
        /* Host fallback handles invalid syntax. */
      }
    }
    return compiled;
  };
  const resolveTemplate = (
    compiled: ReadonlyMap<string, CompiledTemplate>,
    id: string,
    context: Record<string, unknown>,
    fallback: string,
  ): string => {
    const template = compiled.get(id);
    if (!template) return fallback;
    try {
      return template(context);
    } catch {
      return fallback;
    }
  };
  const resolveField = (
    template: string,
    context: Record<string, unknown>,
  ): string => {
    try {
      return compile(template)(context);
    } catch {
      return template;
    }
  };
  return {
    compileTemplates,
    resolveTemplate,
    resolveField,
    resolveUrl(template: string, context: Record<string, unknown>): string {
      try {
        return compile(template, "url")(context);
      } catch {
        return "";
      }
    },
    compileTextTemplate: (template: string) => compile(template, "text"),
  };
}

export function buildDataProviderContext(
  entries: readonly { key: string; value: string }[],
) {
  return {
    data_provider: Object.fromEntries(
      entries
        .filter((entry) => entry.key)
        .map((entry) => [entry.key, entry.value]),
    ),
  };
}
