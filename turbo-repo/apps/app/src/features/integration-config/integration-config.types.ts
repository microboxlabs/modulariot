import { z } from "zod/v3";

/**
 * Integration configuration — the operator-facing layer over miot-integrations.
 *
 * An **integration template** is a reusable *type* (like an n8n node type): it owns the
 * payload contract — method, path and the request schema the review process maps against.
 * A **connection** is an *instance* of a template: its own base URL and credential. Creating
 * a connection from a template copies the template's contract onto it, so several instances
 * of one template all speak the same payload with different endpoints and credentials.
 */

/** `IntegrationTemplate` as miot-integrations serializes it. */
export interface IntegrationTemplate {
  readonly id: string;
  readonly name: string;
  readonly providerType: string;
  readonly operationName: string;
  readonly method: string;
  readonly path: string;
  readonly requestSchema: Record<string, unknown>;
  readonly responseSchema: Record<string, unknown>;
}

/** `IntegrationConnection` as miot-integrations serializes it — an instance of a template. */
export interface IntegrationConnection {
  readonly id: string;
  readonly name: string;
  readonly providerType: string;
  readonly baseUrl: string;
  readonly credentialProfileId: string | null;
  readonly status: string;
  readonly lastTestedAt: string | null;
  readonly lastTestResult: boolean | null;
  readonly templateId: string | null;
  readonly metadata: Record<string, unknown>;
}

export interface CreateTemplateRequest {
  readonly name: string;
  readonly providerType: string;
  readonly operationName: string;
  readonly method: string;
  readonly path: string;
  readonly requestSchema: Record<string, unknown>;
  readonly responseSchema: Record<string, unknown>;
}

export type UpdateTemplateRequest = Partial<
  Omit<CreateTemplateRequest, "providerType">
>;

export type CreateConnectionRequest = {
  readonly name: string;
  readonly baseUrl: string;
  readonly credentialProfileId: string | null;
  /** Non-secret provider values, e.g. a telephony connection's caller number. */
  readonly metadata?: Record<string, unknown>;
} & (
  | {
      /** An instance of a template; its operation is provisioned from it. */
      readonly templateId: string;
    }
  | {
      /** A built-in provider, created without a template. */
      readonly providerType: string;
    }
);

/**
 * Providers the app supports directly, without an operator-defined template. BIGQUERY is
 * stored as a CUSTOM_HTTP connection to the BigQuery API (see `bigquery-query.ts`).
 */
export const NATIVE_PROVIDERS = [
  "POSTGREST",
  "BIGQUERY",
  "TELNYX",
  "TEAMS_PHONE",
] as const;
export type NativeProvider = (typeof NATIVE_PROVIDERS)[number];

export function isNativeProvider(value: string): value is NativeProvider {
  return (NATIVE_PROVIDERS as readonly string[]).includes(value);
}

/** One argument of a PostgREST function, from its OpenAPI description. */
export interface PostgrestParameter {
  readonly name: string;
  readonly type: string | null;
  readonly format: string | null;
  readonly required: boolean;
}

/** An RPC function a PostgREST connection exposes; `operationId` is set once imported. */
export interface PostgrestFunction {
  readonly name: string;
  readonly path: string;
  readonly description: string | null;
  readonly parameters: readonly PostgrestParameter[];
  readonly operationId: string | null;
}

export interface PostgrestImportRequest {
  readonly functions: readonly {
    readonly name: string;
    readonly pinned?: Readonly<Record<string, string>>;
  }[];
}

export interface PostgrestImportResult {
  readonly created: readonly { readonly id: string; readonly name: string }[];
  readonly existing: readonly { readonly id: string; readonly name: string }[];
}

/**
 * Pinned values for each selected function: a pin applies only to functions that take
 * that parameter, so one "client id" pin can cover a whole selection. `select` (PostgREST's
 * column list) applies to every selected function.
 */
export function buildPostgrestImport(
  functions: readonly PostgrestFunction[],
  selected: ReadonlySet<string>,
  pins: readonly { readonly name: string; readonly value: string }[]
): PostgrestImportRequest {
  return {
    functions: functions
      .filter((fn) => selected.has(fn.name))
      .map((fn) => {
        const names = new Set(fn.parameters.map((parameter) => parameter.name));
        const pinned = Object.fromEntries(
          pins
            .filter((pin) => pin.name.trim() && pin.value.trim())
            .filter(
              (pin) =>
                pin.name.trim() === "select" || names.has(pin.name.trim())
            )
            .map((pin) => [pin.name.trim(), pin.value.trim()])
        );
        return Object.keys(pinned).length
          ? { name: fn.name, pinned }
          : { name: fn.name };
      }),
  };
}

export interface UpdateConnectionRequest {
  readonly name?: string;
  readonly baseUrl?: string;
  /** Swaps the linked credential; omit to leave it unchanged. */
  readonly credentialProfileId?: string | null;
  /** Replaces the stored metadata wholesale; omit to keep it. */
  readonly metadata?: Record<string, unknown>;
}

export interface ConnectionTestResult {
  readonly success: boolean;
  readonly testedAt: string;
  readonly message: string | null;
}

/** Provider kinds a template can take, matching the backend enum. CUSTOM_HTTP leads. */
export const PROVIDER_TYPES: readonly string[] = [
  "CUSTOM_HTTP",
  "N8N",
  "POSTGREST",
  "ALERCE_TMS",
  "ALERCE_DIANA",
  "AUTH0",
  "ECM",
];

export const HTTP_METHODS: readonly string[] = [
  "POST",
  "PUT",
  "PATCH",
  "GET",
  "DELETE",
];

/**
 * Parses a JSON string into an object, or returns an error message. Used by the schema
 * editors: the field holds text, the request wants an object.
 */
export function parseJsonObject(
  text: string
): { value: Record<string, unknown> } | { error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { value: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : "Invalid JSON" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { error: "notObject" };
  }
  return { value: parsed as Record<string, unknown> };
}

/**
 * The dotted leaf paths a JSON-Schema subset declares, for the "fields this template maps"
 * preview. Mirrors the server's leaf flattening: an object recurses into `properties`, an
 * array recurses into `items`, and everything else is a leaf.
 */
export function schemaLeafPaths(schema: Record<string, unknown>): string[] {
  const out: string[] = [];
  walk(schema, "", out);
  return out;
}

function walk(node: unknown, prefix: string, out: string[]): void {
  if (typeof node !== "object" || node === null) return;
  const schema = node as Record<string, unknown>;
  const type = schema.type;
  if (type === "object" && isRecord(schema.properties)) {
    for (const [key, child] of Object.entries(schema.properties)) {
      walk(child, prefix ? `${prefix}.${key}` : key, out);
    }
    return;
  }
  if (type === "array" && isRecord(schema.items)) {
    walk(schema.items, prefix, out);
    return;
  }
  if (prefix) out.push(prefix);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* -------------------------------------------------------------------------- */
/* Form schemas — messages are dictionary keys, resolved by the modals.        */
/* -------------------------------------------------------------------------- */

/**
 * A connection's own fields. The template is not among them: it is chosen in the
 * picker before the form opens and fixed for the instance's life, since changing
 * it would change the payload contract under the bindings already mapping it.
 */
export const ConnectionFormSchema = z.object({
  name: z.string().min(1, "validation.nameRequired").max(100),
  baseUrl: z
    .string()
    .min(1, "validation.baseUrlRequired")
    .url("validation.baseUrlInvalid"),
  /** Empty string means "no credential" — the field is a select, not a secret. */
  credentialProfileId: z.string(),
  /** Telephony connections only; checked by `telephonyProblem`. */
  sipConnectionId: z.string(),
  callerNumber: z.string(),
  defaultCallerId: z.string(),
  channelLimit: z.string(),
  webhookPublicKey: z.string(),
});

export type ConnectionFormData = z.infer<typeof ConnectionFormSchema>;

/** The payload contract a template owns. Held as text so invalid JSON is a field error. */
export const TemplateFormSchema = z.object({
  name: z.string().min(1, "validation.nameRequired").max(100),
  providerType: z.string().min(1),
  operationName: z.string(),
  method: z.string().min(1),
  path: z.string().min(1, "validation.pathRequired"),
  requestSchemaText: z
    .string()
    .refine(
      (text) => !("error" in parseJsonObject(text)),
      "validation.schemaInvalid"
    ),
  responseSchemaText: z
    .string()
    .refine(
      (text) => !("error" in parseJsonObject(text)),
      "validation.schemaInvalid"
    ),
});

export type TemplateFormData = z.infer<typeof TemplateFormSchema>;
