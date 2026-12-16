import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AlerceTmsFormData,
  Auth0M2MFormData,
  AzureEntraFormData,
  BasicAuthFormData,
} from "./credential.types";
import {
  createCredential,
  deleteCredential,
  fetchCredentials,
  testCredential,
  updateCredential,
} from "./credentials-data-service";

const ORG = "acme";

const FORM: AzureEntraFormData = {
  name: "Partner API",
  environment: "QA",
  tenantId: "11111111-2222-3333-4444-555555555555",
  clientId: "66666666-7777-8888-9999-000000000000",
  clientSecret: "s3cret",
  scope: "api://partner-api/.default",
  tokenRequestFormat: "FORM",
  tokenUrlOverride: "",
};

const AUTH0_FORM: Auth0M2MFormData = {
  name: "Auth0 API",
  environment: "QA",
  domain: "  tenant.auth0.com  ",
  clientId: "client-id",
  clientSecret: "s3cret",
  audience: "https://api.example.com",
  scope: "",
  tokenRequestFormat: "FORM",
  tokenUrlOverride: "",
};

function apiCredential(overrides: Record<string, unknown> = {}) {
  return {
    id: "cred-1",
    displayName: "Partner API",
    credentialType: "AZURE_ENTRA_CLIENT_CREDENTIALS",
    environment: "QA",
    publicConfig: {
      tenantId: "11111111-2222-3333-4444-555555555555",
      clientId: "66666666-7777-8888-9999-000000000000",
      scope: "api://partner-api/.default",
      tokenRequestFormat: "FORM",
    },
    summary: "66666666-7777-8888-9999-000000000000",
    secretPreview: "****",
    secretVersion: 1,
    lastTestedAt: null,
    lastTestResult: null,
    usedBy: [],
    createdAt: "2026-07-01T10:00:00Z",
    updatedAt: "2026-07-02T10:00:00Z",
    createdBy: "owner@microboxlabs.com",
    updatedBy: null,
    ...overrides,
  };
}

/** Captures the request so assertions can read the URL, verb and body. */
function stubFetch(response: { status?: number; body?: unknown }) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: (response.status ?? 200) < 400,
    status: response.status ?? 200,
    json: async () => response.body,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[0][1].body);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("credentials data service", () => {
  it("renames the backend's display name to the name the screen shows", async () => {
    stubFetch({ body: [apiCredential()] });

    const [credential] = await fetchCredentials(ORG);

    expect(credential.name).toBe("Partner API");
    expect(credential.typeId).toBe("AZURE_ENTRA_CLIENT_CREDENTIALS");
    expect(credential.config).toMatchObject({ clientId: FORM.clientId });
  });

  // An untested credential must read as untested, not as failed: `lastTestResult:
  // null` is "no answer yet", and `false` would paint a red badge.
  it("leaves the test result absent when nothing has been tested", async () => {
    stubFetch({ body: [apiCredential()] });

    const [credential] = await fetchCredentials(ORG);

    expect(credential.lastTestResult).toBeUndefined();
    expect(credential.lastTestedAt).toBeUndefined();
  });

  it("falls back to the creator when nobody has edited the credential yet", async () => {
    stubFetch({ body: [apiCredential()] });

    const [credential] = await fetchCredentials(ORG);

    expect(credential.updatedBy).toBe("owner@microboxlabs.com");
  });

  it("sends the client secret when creating", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await createCredential(ORG, "AZURE_ENTRA_CLIENT_CREDENTIALS", FORM);

    expect(bodyOf(fetchMock)).toMatchObject({
      displayName: "Partner API",
      credentialType: "AZURE_ENTRA_CLIENT_CREDENTIALS",
      environment: "QA",
      secretConfig: { clientSecret: "s3cret" },
    });
  });

  it("sends a service account's private key as the secret, never a client secret", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await createCredential(ORG, "GOOGLE_SERVICE_ACCOUNT", {
      name: "BigQuery reader",
      environment: "QA",
      projectId: " my-project ",
      clientEmail: "reader@my-project.iam.gserviceaccount.com",
      privateKey:
        "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
      scope: "",
    });

    expect(bodyOf(fetchMock)).toEqual({
      displayName: "BigQuery reader",
      credentialType: "GOOGLE_SERVICE_ACCOUNT",
      environment: "QA",
      publicConfig: {
        clientEmail: "reader@my-project.iam.gserviceaccount.com",
        projectId: "my-project",
      },
      secretConfig: {
        privateKey:
          "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
      },
    });
  });

  it("keeps the stored key when a service account is edited without one", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", {
      name: "BigQuery reader",
      environment: "QA",
      projectId: "",
      clientEmail: "reader@my-project.iam.gserviceaccount.com",
      privateKey: "",
      scope: "",
    });

    expect(bodyOf(fetchMock)).not.toHaveProperty("secretConfig");
  });

  it("sends a bearer token as the only secret, with no public config", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await createCredential(ORG, "BEARER_TOKEN", {
      name: "PostgREST token",
      environment: "QA",
      token: "  abc.def.ghi  ",
    });

    expect(bodyOf(fetchMock)).toEqual({
      displayName: "PostgREST token",
      credentialType: "BEARER_TOKEN",
      environment: "QA",
      publicConfig: {},
      secretConfig: { token: "abc.def.ghi" },
    });
  });

  it("keeps the stored token when a bearer credential is edited without one", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", {
      name: "PostgREST token",
      environment: "QA",
      token: "",
    });

    expect(bodyOf(fetchMock)).toEqual({
      displayName: "PostgREST token",
      environment: "QA",
      publicConfig: {},
    });
  });

  // A blank override would otherwise replace the endpoint derived from the directory id.
  it("omits an empty token URL override", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await createCredential(ORG, "AZURE_ENTRA_CLIENT_CREDENTIALS", FORM);

    const publicConfig = bodyOf(fetchMock).publicConfig as Record<
      string,
      string
    >;
    expect(publicConfig).not.toHaveProperty("tokenUrlOverride");
  });

  it("persists a normalized Auth0 domain and derived token URL", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await createCredential(ORG, "AUTH0_M2M", AUTH0_FORM);

    expect(bodyOf(fetchMock)).toMatchObject({
      credentialType: "OAUTH2_CLIENT_CREDENTIALS",
      publicConfig: {
        domain: "tenant.auth0.com",
        tokenUrl: "https://tenant.auth0.com/oauth/token",
      },
    });
  });

  it("stores a Resend key as a tagged bearer token and reads it back as Resend", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BEARER_TOKEN",
        publicConfig: { provider: "resend" },
      }),
    });

    const created = await createCredential(ORG, "RESEND", {
      name: "Resend",
      environment: "PRODUCTION",
      token: "re_123",
      provider: "resend",
    });

    expect(bodyOf(fetchMock)).toMatchObject({
      credentialType: "BEARER_TOKEN",
      publicConfig: { provider: "resend" },
      secretConfig: { token: "re_123" },
    });
    expect(created.typeId).toBe("RESEND");
  });

  it("sends only the WhatsApp keys that were filled in", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", {
      name: "WhatsApp",
      environment: "PRODUCTION",
      token: "",
      appSecret: " signing ",
      verifyToken: "",
      provider: "whatsapp",
    });

    expect(bodyOf(fetchMock)).toMatchObject({
      secretConfig: { app_secret: "signing" },
    });
  });

  it("ignores webhook keys on a credential that is not WhatsApp", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", {
      name: "Resend",
      environment: "PRODUCTION",
      token: "",
      appSecret: "signing",
      provider: "resend",
    });

    expect(bodyOf(fetchMock)).not.toHaveProperty("secretConfig");
  });

  /**
   * The edit form cannot show a stored secret, so it submits an empty one. Sending that
   * through would overwrite a working credential with nothing.
   */
  it("sends no secret on edit when the field was left blank", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", { ...FORM, clientSecret: "" });

    expect(bodyOf(fetchMock)).not.toHaveProperty("secretConfig");
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH");
  });

  it("sends the secret on edit once a new one is typed", async () => {
    const fetchMock = stubFetch({ body: apiCredential() });

    await updateCredential(ORG, "cred-1", { ...FORM, clientSecret: "rotated" });

    expect(bodyOf(fetchMock)).toMatchObject({
      secretConfig: { clientSecret: "rotated" },
    });
  });

  it("asks to delete a referenced credential only when told to force it", async () => {
    const forced = stubFetch({ status: 204 });
    await deleteCredential(ORG, "cred-1", true);
    expect(forced.mock.calls[0][0]).toContain("?force=true");

    vi.unstubAllGlobals();
    const plain = stubFetch({ status: 204 });
    await deleteCredential(ORG, "cred-1", false);
    expect(plain.mock.calls[0][0]).not.toContain("force");
  });

  it("repeats the API's own reason so a rejection names the field", async () => {
    stubFetch({ status: 400, body: { error: "tenantId is required" } });

    await expect(
      createCredential(ORG, "AZURE_ENTRA_CLIENT_CREDENTIALS", FORM)
    ).rejects.toThrow("tenantId is required");
  });

  it("carries the 403 status through so the page can explain it", async () => {
    stubFetch({
      status: 403,
      body: { error: "Organization owner access required" },
    });

    await expect(fetchCredentials(ORG)).rejects.toMatchObject({ status: 403 });
  });

  it("reports the token lifetime a successful test returned", async () => {
    stubFetch({
      body: { success: true, message: "Token issued", expiresInSeconds: 3599 },
    });

    await expect(testCredential(ORG, "cred-1")).resolves.toEqual({
      success: true,
      message: "Token issued",
      expiresInSeconds: 3599,
    });
  });
});

describe("basic auth credentials", () => {
  const BASIC_FORM: BasicAuthFormData = {
    name: "Document service",
    environment: "QA",
    username: "  service-user  ",
    password: " pass word ",
  };

  it("creates with the username public and the password secret", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BASIC_AUTH",
        publicConfig: { username: "service-user" },
        summary: "****",
      }),
    });

    const created = await createCredential(ORG, "BASIC_AUTH", BASIC_FORM);

    expect(bodyOf(fetchMock)).toEqual({
      displayName: "Document service",
      credentialType: "BASIC_AUTH",
      authType: "BASIC",
      environment: "QA",
      publicConfig: { username: "service-user" },
      secretConfig: { password: " pass word " },
    });
    expect(created.typeId).toBe("BASIC_AUTH");
    expect(created.summary).toBe("service-user");
  });

  it("keeps the stored password when the edit leaves it blank", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BASIC_AUTH",
        publicConfig: { username: "other-user" },
      }),
    });

    await updateCredential(ORG, "cred-1", {
      ...BASIC_FORM,
      username: "other-user",
      password: "",
    });

    const body = bodyOf(fetchMock);
    expect(body.publicConfig).toEqual({ username: "other-user" });
    expect(body).not.toHaveProperty("secretConfig");
  });
});

describe("Alerce TMS credentials", () => {
  const ALERCE_FORM: AlerceTmsFormData = {
    name: "Alerce TMS",
    environment: "DEVELOPMENT",
    username: " tms-user ",
    password: "tms-pass",
    orderUsername: " diana-user ",
    orderPassword: "diana-pass",
    orderSeed: "seed",
  };

  it("stores a tagged basic credential and reads it back as Alerce TMS", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BASIC_AUTH",
        publicConfig: {
          provider: "alerce_tms",
          username: "tms-user",
          orderUsername: "diana-user",
        },
      }),
    });

    const created = await createCredential(ORG, "ALERCE_TMS", ALERCE_FORM);

    expect(bodyOf(fetchMock)).toEqual({
      displayName: "Alerce TMS",
      credentialType: "BASIC_AUTH",
      authType: "BASIC",
      environment: "DEVELOPMENT",
      publicConfig: {
        provider: "alerce_tms",
        username: "tms-user",
        orderUsername: "diana-user",
      },
      secretConfig: {
        password: "tms-pass",
        orderPassword: "diana-pass",
        orderSeed: "seed",
      },
    });
    expect(created.typeId).toBe("ALERCE_TMS");
    expect(created.summary).toBe("tms-user");
  });

  it("sends only the secrets the edit filled in", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BASIC_AUTH",
        publicConfig: { provider: "alerce_tms" },
      }),
    });

    await updateCredential(ORG, "cred-1", {
      ...ALERCE_FORM,
      password: "",
      orderPassword: "",
      orderSeed: "new-seed",
    });

    expect(bodyOf(fetchMock).secretConfig).toEqual({ orderSeed: "new-seed" });
  });

  it("sends no secret when the edit leaves every one blank", async () => {
    const fetchMock = stubFetch({
      body: apiCredential({
        credentialType: "BASIC_AUTH",
        publicConfig: { provider: "alerce_tms" },
      }),
    });

    await updateCredential(ORG, "cred-1", {
      ...ALERCE_FORM,
      password: "",
      orderPassword: "",
      orderSeed: "",
    });

    expect(bodyOf(fetchMock)).not.toHaveProperty("secretConfig");
  });
});
