"use client";

import { ApiError } from "@/features/settings-admin/data/json-client";
import {
  ALERCE_TMS_PROVIDER,
  AUTH0_M2M_PROVIDER,
  GOOGLE_MAPS_PROVIDER,
  MAPBOX_PROVIDER,
  TELNYX_PROVIDER,
  RESEND_PROVIDER,
  WHATSAPP_PROVIDER,
  buildAuth0TokenUrl,
  type AlerceTmsFormData,
  type Auth0M2MFormData,
  type AzureEntraFormData,
  type BasicAuthFormData,
  type BearerTokenFormData,
  type CredentialFormData,
  type CredentialListItem,
  type CredentialTestResult,
  type CredentialTypeId,
  type CredentialUsage,
  type GoogleServiceAccountFormData,
} from "./credential.types";

/**
 * Client-side wrappers around the Next.js admin proxy routes for credentials, which
 * forward to miot-integrations. Throw {@link ApiError} on non-2xx so SWR surfaces it.
 *
 * The secret half only ever travels outbound: no response carries it, and the edit form
 * submits an empty secret to mean "keep the stored one".
 */

/** `CredentialProfileResponse` as miot-integrations serializes it. */
interface CredentialProfileResponse {
  readonly id: string;
  readonly displayName: string;
  readonly credentialType: CredentialTypeId;
  readonly environment: string;
  readonly publicConfig: Record<string, unknown>;
  readonly summary: string | null;
  readonly secretPreview: string | null;
  readonly secretVersion: number;
  readonly lastTestedAt: string | null;
  readonly lastTestResult: boolean | null;
  readonly usedBy: readonly CredentialUsage[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string | null;
  readonly updatedBy: string | null;
}

interface CredentialTestResponse {
  readonly success: boolean;
  readonly message: string | null;
  readonly expiresInSeconds: number | null;
}

const base = (orgSlug: string) =>
  `/app/api/admin/orgs/${encodeURIComponent(orgSlug)}/integrations/credential-profiles`;

async function readError(res: Response, url: string): Promise<ApiError> {
  let message: string | undefined;
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    message = body.error ?? body.message;
  } catch {
    // non-JSON error body — fall back to the status message
  }
  return new ApiError({ status: res.status, url, message });
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw await readError(res, url);
  return (await res.json()) as T;
}

async function sendJson<T>(
  method: string,
  url: string,
  body?: unknown
): Promise<T> {
  const res = await fetch(url, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!res.ok) throw await readError(res, url);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/**
 * The API's shape into the one the screen renders. Field for field, except that the
 * backend calls a credential's name its display name, and null means absent here.
 */
/**
 * Auth0 M2M has no auth type of its own upstream — it is stored as the generic
 * client-credentials grant, tagged in `publicConfig`. Both directions of that
 * translation live here so nothing above this layer has to know.
 */
function toApiCredentialType(typeId: CredentialTypeId): CredentialTypeId {
  if (typeId === "AUTH0_M2M") return "OAUTH2_CLIENT_CREDENTIALS";
  if (TAGGED_BEARER_TYPES.has(typeId)) return "BEARER_TOKEN";
  if (typeId === "ALERCE_TMS") return "BASIC_AUTH";
  return typeId;
}

/** Bearer tokens told apart only by `publicConfig.provider`. */
const TAGGED_BEARER_TYPES = new Map<CredentialTypeId, string>([
  ["RESEND", RESEND_PROVIDER],
  ["WHATSAPP", WHATSAPP_PROVIDER],
  ["MAPBOX", MAPBOX_PROVIDER],
  ["GOOGLE_MAPS", GOOGLE_MAPS_PROVIDER],
  ["TELNYX", TELNYX_PROVIDER],
]);

function fromApiCredentialType(
  response: CredentialProfileResponse
): CredentialTypeId {
  if (
    response.credentialType === "OAUTH2_CLIENT_CREDENTIALS" &&
    response.publicConfig?.provider === AUTH0_M2M_PROVIDER
  ) {
    return "AUTH0_M2M";
  }
  if (
    response.credentialType === "BASIC_AUTH" &&
    response.publicConfig?.provider === ALERCE_TMS_PROVIDER
  ) {
    return "ALERCE_TMS";
  }
  if (response.credentialType === "BEARER_TOKEN") {
    for (const [typeId, provider] of TAGGED_BEARER_TYPES) {
      if (response.publicConfig?.provider === provider) return typeId;
    }
  }
  return response.credentialType;
}

function toListItem(response: CredentialProfileResponse): CredentialListItem {
  return {
    id: response.id,
    name: response.displayName,
    typeId: fromApiCredentialType(response),
    environment: response.environment,
    summary: summaryOf(response),
    ...(response.lastTestedAt ? { lastTestedAt: response.lastTestedAt } : {}),
    ...(response.lastTestResult === null
      ? {}
      : { lastTestResult: response.lastTestResult }),
    usedBy: response.usedBy ?? [],
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
    updatedBy: response.updatedBy ?? response.createdBy ?? "",
    config: toStringConfig(response.publicConfig),
  };
}

/**
 * The upstream summary is the client id of an OAuth2 credential and the secret
 * preview otherwise; a basic credential is told apart by its username instead,
 * as the provider intends.
 */
function summaryOf(response: CredentialProfileResponse): string {
  const username = response.publicConfig?.username;
  if (
    response.credentialType === "BASIC_AUTH" &&
    typeof username === "string"
  ) {
    return username;
  }
  return response.summary ?? response.secretPreview ?? "";
}

/** publicConfig is free-form JSON upstream; the forms only ever put strings in it. */
function toStringConfig(
  config: Record<string, unknown>
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(config ?? {})
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => [key, String(value)])
  );
}

/**
 * Discriminated on the form's own shape rather than a passed type id, because
 * the update path only ever has the form to hand — `tenantId` exists on Entra
 * alone, `domain` on Auth0 alone and `tokenUrl` on the generic grant alone, so
 * the narrowing is total.
 */
function isEntraForm(form: CredentialFormData): form is AzureEntraFormData {
  return "tenantId" in form;
}

function isAuth0Form(form: CredentialFormData): form is Auth0M2MFormData {
  return "domain" in form;
}

function isGoogleForm(
  form: CredentialFormData
): form is GoogleServiceAccountFormData {
  return "clientEmail" in form;
}

function isAlerceTmsForm(form: CredentialFormData): form is AlerceTmsFormData {
  return "orderUsername" in form;
}

function isBasicForm(form: CredentialFormData): form is BasicAuthFormData {
  return "username" in form;
}

function isBearerForm(form: CredentialFormData): form is BearerTokenFormData {
  return "token" in form;
}

/** The token and, on a WhatsApp credential, the webhook keys that were filled in. */
function bearerSecret(
  form: BearerTokenFormData
): Record<string, string> | undefined {
  const entries: [string, string | undefined][] = [["token", form.token]];
  if (form.provider === WHATSAPP_PROVIDER) {
    entries.push(
      ["app_secret", form.appSecret],
      ["verify_token", form.verifyToken]
    );
  }
  const secret: Record<string, string> = {};
  for (const [key, value] of entries) {
    const trimmed = value?.trim();
    if (trimmed) secret[key] = trimmed;
  }
  return Object.keys(secret).length > 0 ? secret : undefined;
}

/** The secret half. A service account uses its private key; OAuth2 uses a client secret. */
function toSecretConfig(
  form: CredentialFormData
): Record<string, string> | undefined {
  if (isBearerForm(form)) {
    return bearerSecret(form);
  }
  if (isAlerceTmsForm(form)) {
    // Only the secrets that were filled in: the API keeps the others.
    const secret: Record<string, string> = {};
    if (form.password) secret.password = form.password;
    if (form.orderPassword) secret.orderPassword = form.orderPassword;
    if (form.orderSeed) secret.orderSeed = form.orderSeed;
    return Object.keys(secret).length > 0 ? secret : undefined;
  }
  if (isBasicForm(form)) {
    // Sent as typed: spaces can be part of a password.
    return form.password ? { password: form.password } : undefined;
  }
  const secret = (
    isGoogleForm(form) ? form.privateKey : form.clientSecret
  )?.trim();
  if (!secret) return undefined;
  return isGoogleForm(form) ? { privateKey: secret } : { clientSecret: secret };
}

/**
 * Auth0 stores the *resolved* endpoint like every other OAuth2 credential, so
 * the backend needs no notion of an Auth0 domain to mint a token. `domain` and
 * `provider` ride along only so the form can reopen as itself — see
 * `Auth0M2MConfig`.
 */
function auth0PublicConfig(form: Auth0M2MFormData): Record<string, string> {
  const override = form.tokenUrlOverride?.trim();
  return {
    provider: AUTH0_M2M_PROVIDER,
    domain: form.domain.trim(),
    clientId: form.clientId.trim(),
    tokenUrl: override || buildAuth0TokenUrl(form.domain),
    audience: form.audience.trim(),
    tokenRequestFormat: form.tokenRequestFormat,
    // Optional and meaningful when blank: an empty scope reads to the provider
    // as "grant none" rather than as "unset".
    ...(form.scope?.trim() ? { scope: form.scope.trim() } : {}),
  };
}

function googlePublicConfig(
  form: GoogleServiceAccountFormData
): Record<string, string> {
  return {
    clientEmail: form.clientEmail.trim(),
    ...(form.projectId?.trim() ? { projectId: form.projectId.trim() } : {}),
    ...(form.scope?.trim() ? { scope: form.scope.trim() } : {}),
  };
}

function toPublicConfig(form: CredentialFormData): Record<string, string> {
  // A bearer credential is all secret; a Resend key keeps only its tag.
  if (isBearerForm(form)) {
    return form.provider ? { provider: form.provider } : {};
  }
  if (isAlerceTmsForm(form)) {
    return {
      provider: ALERCE_TMS_PROVIDER,
      username: form.username.trim(),
      orderUsername: form.orderUsername.trim(),
    };
  }
  if (isBasicForm(form)) {
    return { username: form.username.trim() };
  }
  if (isAuth0Form(form)) {
    return auth0PublicConfig(form);
  }
  if (isGoogleForm(form)) {
    return googlePublicConfig(form);
  }
  if (!isEntraForm(form)) {
    return {
      clientId: form.clientId,
      tokenUrl: form.tokenUrl.trim(),
      tokenRequestFormat: form.tokenRequestFormat,
      // Both optional upstream, and both meaningful when blank: sending an
      // empty scope/audience would have the provider treat it as a request for
      // none rather than as "unset".
      ...(form.scope?.trim() ? { scope: form.scope.trim() } : {}),
      ...(form.audience?.trim() ? { audience: form.audience.trim() } : {}),
    };
  }
  return {
    tenantId: form.tenantId,
    clientId: form.clientId,
    scope: form.scope,
    tokenRequestFormat: form.tokenRequestFormat,
    // Only sent when set: a blank override would otherwise replace the derived endpoint.
    ...(form.tokenUrlOverride?.trim()
      ? { tokenUrlOverride: form.tokenUrlOverride.trim() }
      : {}),
  };
}

function toTestResult(response: CredentialTestResponse): CredentialTestResult {
  return {
    success: response.success,
    message: response.message ?? "",
    ...(response.expiresInSeconds
      ? { expiresInSeconds: response.expiresInSeconds }
      : {}),
  };
}

export function fetchCredentials(
  orgSlug: string
): Promise<readonly CredentialListItem[]> {
  return getJson<CredentialProfileResponse[]>(base(orgSlug)).then((rows) =>
    rows.map(toListItem)
  );
}

export function createCredential(
  orgSlug: string,
  typeId: CredentialTypeId,
  form: CredentialFormData
): Promise<CredentialListItem> {
  return sendJson<CredentialProfileResponse>("POST", base(orgSlug), {
    displayName: form.name,
    credentialType: toApiCredentialType(typeId),
    ...(typeId === "BASIC_AUTH" || typeId === "ALERCE_TMS"
      ? { authType: "BASIC" }
      : {}),
    environment: form.environment,
    publicConfig: toPublicConfig(form),
    secretConfig: toSecretConfig(form) ?? {},
  }).then(toListItem);
}

/**
 * A blank secret leaves the stored one alone — the form cannot show it, so it has
 * nothing to resubmit.
 */
export function updateCredential(
  orgSlug: string,
  id: string,
  form: CredentialFormData
): Promise<CredentialListItem> {
  const secretConfig = toSecretConfig(form);
  return sendJson<CredentialProfileResponse>(
    "PATCH",
    `${base(orgSlug)}/${encodeURIComponent(id)}`,
    {
      displayName: form.name,
      environment: form.environment,
      publicConfig: toPublicConfig(form),
      ...(secretConfig ? { secretConfig } : {}),
    }
  ).then(toListItem);
}

/**
 * @param force delete even though consumers reference it. Set once the operator has
 *              been shown those consumers and confirmed anyway; without it the API
 *              answers 409 and names them, which is what should happen when the list
 *              the operator saw was already stale.
 */
export function deleteCredential(
  orgSlug: string,
  id: string,
  force: boolean
): Promise<void> {
  return sendJson<void>(
    "DELETE",
    `${base(orgSlug)}/${encodeURIComponent(id)}${force ? "?force=true" : ""}`
  );
}

/** Exercises a stored credential; the outcome is recorded on it upstream. */
export function testCredential(
  orgSlug: string,
  id: string
): Promise<CredentialTestResult> {
  return sendJson<CredentialTestResponse>(
    "POST",
    `${base(orgSlug)}/${encodeURIComponent(id)}/test`
  ).then(toTestResult);
}

/** Exercises a credential that has not been saved yet. Nothing is persisted. */
export function testCredentialConfig(
  orgSlug: string,
  typeId: CredentialTypeId,
  form: CredentialFormData
): Promise<CredentialTestResult> {
  return sendJson<CredentialTestResponse>("POST", `${base(orgSlug)}/test`, {
    credentialType: toApiCredentialType(typeId),
    publicConfig: toPublicConfig(form),
    secretConfig: toSecretConfig(form) ?? {},
  }).then(toTestResult);
}
