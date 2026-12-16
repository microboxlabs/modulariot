package com.microboxlabs.miot.integrations.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.integrations.domain.AuthType;
import com.microboxlabs.miot.integrations.domain.ConnectionStatus;
import com.microboxlabs.miot.integrations.domain.CredentialProfile;
import com.microboxlabs.miot.integrations.domain.CredentialType;
import com.microboxlabs.miot.integrations.domain.CredentialUsageKind;
import com.microboxlabs.miot.integrations.domain.IntegrationConnection;
import com.microboxlabs.miot.integrations.domain.ProviderType;
import com.microboxlabs.miot.integrations.dto.CreateCredentialProfileRequest;
import com.microboxlabs.miot.integrations.dto.CredentialProfileResponse;
import com.microboxlabs.miot.integrations.dto.CredentialTestRequest;
import com.microboxlabs.miot.integrations.dto.CredentialUsageResponse;
import com.microboxlabs.miot.integrations.dto.CredentialTestResponse;
import com.microboxlabs.miot.integrations.dto.UpdateCredentialProfileRequest;
import com.microboxlabs.miot.integrations.persistence.CredentialProfileRepository;
import com.microboxlabs.miot.integrations.persistence.IntegrationConnectionRepository;
import com.microboxlabs.miot.integrations.persistence.UpdateCredentialProfileParams;
import com.microboxlabs.miot.integrations.secret.IntegrationSecretCipher;
import com.microboxlabs.miot.integrations.tester.CredentialTesterRegistry;
import java.net.URI;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class CredentialProfileServiceTest {

    private static final String TENANT = "tenant-1";
    private static final String ACTOR = "operator@microboxlabs.com";
    private static final Map<String, Object> ENTRA_CONFIG = Map.of(
            "tenantId", "11111111-2222-3333-4444-555555555555",
            "clientId", "66666666-7777-8888-9999-000000000000",
            "scope", "api://partner-api/.default");

    private final FakeCredentials credentials = new FakeCredentials();
    private final FakeConnections connections = new FakeConnections();

    @Test
    void managedSecretsCannotBeMutatedThroughConnectionHelpers() {
        CredentialProfileService service = service();
        CredentialProfile profile = service.createManaged(TENANT, ACTOR, "Synthetic geocoding", AuthType.BEARER_TOKEN, Map.of());
        Map<String, Object> secret = Map.of("token", "synthetic-token");
        String id = profile.id();
        assertThrows(IllegalArgumentException.class, () -> service.mergeSecret(TENANT, id, secret));
        assertThrows(IllegalArgumentException.class, () -> service.rotateSecret(TENANT, id, secret));
        assertEquals(profile.encryptedSecretJson(), credentials.findByTenantAndId(TENANT, profile.id()).encryptedSecretJson());
    }

    @Test
    void everySecretMutationInvalidatesLinkedPhoneLinesForTheSameTenantAndCredential() {
        var service = service();
        var created = service.create(TENANT, ACTOR, entraRequest("Telephony", "QA"));
        var patch = new UpdateCredentialProfileRequest(null, null, null, Map.of("clientSecret", "new-secret"));
        service.update(TENANT, ACTOR, created.id(), patch);
        service.rotateSecret(TENANT, created.id(), Map.of("clientSecret", "rotated-secret"));
        service.mergeSecret(TENANT, created.id(), Map.of("clientSecret", "merged-secret"));
        assertEquals(3, connections.invalidations);
        assertEquals(TENANT, connections.invalidatedTenant);
        assertEquals(created.id(), connections.invalidatedCredential);
    }

    @Test
    void onlyAChangedPublicConfigurationInvalidatesAnOtherwiseUnchangedCredential() {
        var service = service();
        var created = service.create(TENANT, ACTOR, entraRequest("Telephony", "QA"));
        service.update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest("Renamed", null, ENTRA_CONFIG, null));
        assertEquals(0, connections.invalidations);
        var changed = new java.util.LinkedHashMap<>(ENTRA_CONFIG);
        changed.put("clientId", "99999999-7777-8888-9999-000000000000");
        service.update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(null, null, changed, null));
        assertEquals(1, connections.invalidations);
    }

    @Test
    void createsAnEntraCredentialWithTheActorAndTheDerivedAuthType() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        assertEquals(CredentialType.AZURE_ENTRA_CLIENT_CREDENTIALS, created.credentialType());
        assertEquals(AuthType.OAUTH2_CLIENT_CREDENTIALS, created.authType());
        assertEquals("QA", created.environment());
        assertEquals(ACTOR, created.createdBy());
        assertEquals(ACTOR, created.updatedBy());
    }

    /** The list identifies a credential by its client id — never by anything secret. */
    @Test
    void summarisesAnOAuthCredentialByItsClientId() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        assertEquals("66666666-7777-8888-9999-000000000000", created.summary());
        assertEquals("****", created.secretPreview());
    }

    @Test
    void neverReturnsTheStoredSecret() {
        service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        CredentialProfile stored = credentials.rows.get(0);
        assertFalse(stored.encryptedSecretJson().contains("s3cret"));
        // The response record has no field that could carry it.
        assertTrue(service().list(TENANT).stream().noneMatch(c -> String.valueOf(c).contains("s3cret")));
    }

    /**
     * Providers issue one pair per environment, so the same name in QA and PRODUCTION is
     * the normal case, not a mistake.
     */
    @Test
    void allowsTheSameNameInADifferentEnvironment() {
        service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        assertNotNull(service().create(TENANT, ACTOR, entraRequest("Partner API", "PRODUCTION")));
    }

    @Test
    void rejectsTheSameNameTwiceInOneEnvironment() {
        service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service().create(TENANT, ACTOR, entraRequest("partner api", "QA")));

        assertTrue(error.getMessage().contains("already exists"), error.getMessage());
    }

    /** Typing "qa" must join the existing "QA", not create a twin the index would reject. */
    @Test
    void reusesAnExistingEnvironmentsCasing() {
        service().create(TENANT, ACTOR, entraRequest("First", "QA"));

        CredentialProfileResponse second = service().create(TENANT, ACTOR, entraRequest("Second", " qa "));

        assertEquals("QA", second.environment());
    }

    /** The WhatsApp channel predates the screen and sends only an auth type. */
    @Test
    void acceptsALegacyRequestThatStatesOnlyAnAuthType() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp token", null, AuthType.BEARER_TOKEN, null, Map.of(), Map.of("token", "abc")));

        assertEquals(CredentialType.BEARER_TOKEN, created.credentialType());
        assertEquals(AuthType.BEARER_TOKEN, created.authType());
        assertEquals("PRODUCTION", created.environment());
    }

    /** An explicit auth type wins, because API_KEY cannot say "in the query string". */
    @Test
    void keepsAnExplicitAuthTypeTheCredentialTypeCannotExpress() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "Legacy key", CredentialType.API_KEY, AuthType.API_KEY_QUERY, "QA",
                Map.of(), Map.of("apiKey", "abc")));

        assertEquals(CredentialType.API_KEY, created.credentialType());
        assertEquals(AuthType.API_KEY_QUERY, created.authType());
    }

    /** Only the platform creates a managed credential; through this API it could name any account. */
    @Test
    void refusesAManagedGoogleCredential() {
        CredentialProfileService service = service();
        CreateCredentialProfileRequest request = new CreateCredentialProfileRequest(
                "Forged", CredentialType.GOOGLE_SERVICE_ACCOUNT, null, null,
                Map.of("managed", true, "clientEmail", "t-other@tenants.iam.gserviceaccount.com"),
                Map.of("privateKey", "x"));
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.create(TENANT, ACTOR, request));
        assertEquals("Managed credentials are created by the platform", error.getMessage());
    }

    /** Geocoding is a platform service; an organization reaches it through its managed connection. */
    @Test
    void refusesAGeocodingProviderCredentialOutsideThePlatformScope() {
        CredentialProfileService service = service();
        for (String provider : List.of("mapbox", "google_maps")) {
            CreateCredentialProfileRequest request = bearer("Maps " + provider, provider);
            assertThrows(PlatformOnlyCredentialException.class, () -> service.create(TENANT, ACTOR, request));
        }
        assertTrue(credentials.rows.isEmpty());
    }

    @Test
    void thePlatformScopeCreatesGeocodingProviderCredentials() {
        CredentialProfileService service = service();
        for (String provider : List.of("mapbox", "google_maps")) {
            assertNotNull(service.create("_platform", ACTOR, bearer("Maps " + provider, provider)));
        }
    }

    /** Retagging a plain bearer token would be creation by another route. */
    @ParameterizedTest
    @CsvSource({"mapbox", "google_maps"})
    void refusesToRetagAnOrganizationCredentialAsAGeocodingProvider(String provider) {
        CredentialProfileService service = service();
        String id = service.create(TENANT, ACTOR, bearer("Plain token", null)).id();
        UpdateCredentialProfileRequest retag = new UpdateCredentialProfileRequest(
                null, null, Map.of("provider", provider), null);
        assertThrows(PlatformOnlyCredentialException.class, () -> service.update(TENANT, ACTOR, id, retag));
    }

    /** One an organization already has keeps working and stays editable. */
    @ParameterizedTest
    @CsvSource({"mapbox,false", "mapbox,true", "google_maps,false", "google_maps,true"})
    void anExistingOrganizationGeocodingCredentialStaysUsableAndEditable(String provider, boolean rotating) {
        CredentialProfileService service = service();
        String id = legacyGeocodingCredential(provider);
        assertNotNull(service.get(TENANT, id));
        assertEquals(id, service.list(TENANT).getFirst().id());
        assertTrue(service.test(TENANT, id).success());
        UpdateCredentialProfileRequest rename = new UpdateCredentialProfileRequest(
                "Legacy maps renamed", null, Map.of("provider", provider), rotating ? Map.of("token", "pk.rotated") : null);
        CredentialProfileResponse updated = service.update(TENANT, ACTOR, id, rename);
        assertNotNull(updated);
        assertEquals("Legacy maps renamed", credentials.lastUpdate.displayName());
        assertEquals(rotating ? 2 : 1, updated.secretVersion());
    }

    @ParameterizedTest
    @CsvSource({"mapbox,false", "mapbox,true", "google_maps,false", "google_maps,true"})
    void aConcurrentProviderChangeCannotBeOverwrittenByALegacyEdit(String provider, boolean rotating) {
        String id = legacyGeocodingCredential(provider);
        credentials.concurrentPublicConfig = Map.of("provider", "other");
        UpdateCredentialProfileRequest staleEdit = new UpdateCredentialProfileRequest(
                null, null, Map.of("provider", provider), rotating ? Map.of("token", "pk.rotated") : null);

        CredentialProfileService service = service();
        assertThrows(PlatformOnlyCredentialException.class, () -> service.update(TENANT, ACTOR, id, staleEdit));
        CredentialProfile stored = credentials.findByTenantAndId(TENANT, id);
        assertEquals("other", stored.publicConfig().get("provider"));
        assertEquals(1, stored.secretVersion());
    }

    private String legacyGeocodingCredential(String provider) {
        CredentialProfileResponse created = service().create("_platform", ACTOR, bearer("Legacy maps", provider));
        CredentialProfile legacy = credentials.rows.get(0);
        credentials.rows.set(0, new CredentialProfile(legacy.id(), TENANT, legacy.displayName(), legacy.credentialType(),
                legacy.authType(), legacy.environment(), legacy.publicConfig(), legacy.encryptedSecretJson(),
                legacy.secretPreview(), legacy.secretVersion(), legacy.lastTestedAt(), legacy.lastTestResult(),
                legacy.createdAt(), legacy.updatedAt(), legacy.createdBy(), legacy.updatedBy()));
        return created.id();
    }

    private static CreateCredentialProfileRequest bearer(String name, String provider) {
        Map<String, Object> publicConfig = provider == null ? Map.of() : Map.of("provider", provider);
        return new CreateCredentialProfileRequest(
                name, CredentialType.BEARER_TOKEN, null, "PRODUCTION", publicConfig, Map.of("token", "pk.synthetic"));
    }

    @Test
    void aManagedCredentialHasNoSecretAndCannotBeEditedOrTested() {
        CredentialProfileService service = service();
        CredentialProfile managed = service.createManaged(TENANT, ACTOR, "Geocoding", AuthType.BEARER_TOKEN, Map.of());
        String id = managed.id();
        assertEquals(Map.of("managed", true), managed.publicConfig());
        assertEquals("none", managed.secretPreview());
        UpdateCredentialProfileRequest update = new UpdateCredentialProfileRequest(null, null, null, Map.of("token", "mine"));
        IllegalArgumentException edit = assertThrows(IllegalArgumentException.class, () -> service.update(TENANT, ACTOR, id, update));
        assertEquals("This credential is managed by the platform", edit.getMessage());
        CredentialTestResponse result = service.test(TENANT, id);
        assertFalse(result.success());
        assertEquals("This credential is managed by the platform", result.message());
        assertNull(credentials.recordedTestResult);
        CredentialTestRequest request = new CredentialTestRequest(CredentialType.BEARER_TOKEN, Map.of("managed", true), Map.of("token", "x"));
        assertThrows(IllegalArgumentException.class, () -> service.testConfig(request));
    }

    @Test
    void refusesToCreateACredentialWithNoSecret() {
        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                        "Empty", CredentialType.AZURE_ENTRA_CLIENT_CREDENTIALS, null, "QA",
                        ENTRA_CONFIG, Map.of())));

        assertEquals("secretConfig is required", error.getMessage());
    }

    @Test
    void refusesAnEntraCredentialWithNoDirectory() {
        assertThrows(
                IllegalArgumentException.class,
                () -> service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                        "Incomplete", CredentialType.AZURE_ENTRA_CLIENT_CREDENTIALS, null, "QA",
                        Map.of("clientId", "abc", "scope", "x/.default"), Map.of("clientSecret", "s3cret"))));
    }

    /**
     * The edit form cannot show a stored secret, so it submits nothing to mean "keep it".
     * Treating that as a rotation would wipe the credential.
     */
    @Test
    void leavesTheStoredSecretAloneWhenTheFormSendsNone() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                "Partner API renamed", null, null, Map.of()));

        assertNull(credentials.lastUpdate.encryptedSecretJson());
        assertNull(credentials.lastUpdate.secretPreview());
        assertEquals("Partner API renamed", credentials.lastUpdate.displayName());
    }

    @Test
    void rotatesTheSecretWhenTheFormSendsANewOne() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                null, null, null, Map.of("clientSecret", "rotated")));

        assertNotNull(credentials.lastUpdate.encryptedSecretJson());
        assertEquals("****", credentials.lastUpdate.secretPreview());
    }

    /**
     * A caller may send only the half it changed; the stored half still has to satisfy
     * the type, so validation runs against the merged result.
     */
    @Test
    void validatesAnUpdatedConfigAgainstTheStoredOne() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        assertThrows(
                IllegalArgumentException.class,
                () -> service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                        null, null, Map.of("clientId", "abc"), null)));
    }

    @Test
    void updatingSomethingThatIsNotThereIsNotFound() {
        assertNull(service().update(TENANT, ACTOR, UUID.randomUUID().toString(),
                new UpdateCredentialProfileRequest("x", null, null, null)));
    }

    @Test
    void reportsWhichConnectionsUseACredential() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));
        connections.rows.add(connection("WhatsApp Cloud", ProviderType.WHATSAPP, created.id(),
                Map.of("phone_number_id", "100000000000001")));
        connections.rows.add(connection("Correo", ProviderType.RESEND, created.id(),
                Map.of("from", "Avisos <avisos@example.test>")));
        connections.rows.add(connection("Partner API connection", ProviderType.CUSTOM_HTTP, created.id()));

        List<CredentialProfileResponse> listed = service().list(TENANT);

        List<CredentialUsageResponse> usedBy = listed.get(0).usedBy();
        assertEquals(3, usedBy.size());
        assertEquals(CredentialUsageKind.CHANNEL, usedBy.get(0).kind());
        assertEquals(ProviderType.WHATSAPP, usedBy.get(0).providerType());
        assertEquals("100000000000001", usedBy.get(0).detail());
        assertEquals(ProviderType.RESEND, usedBy.get(1).providerType());
        assertEquals("Avisos <avisos@example.test>", usedBy.get(1).detail());
        assertEquals(CredentialUsageKind.INTEGRATION, usedBy.get(2).kind());
        assertEquals(ProviderType.CUSTOM_HTTP, usedBy.get(2).providerType());
        assertEquals("https://example.test", usedBy.get(2).detail());
    }

    @Test
    void refusesToDeleteACredentialSomethingStillUses() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));
        connections.rows.add(connection("Partner API connection", ProviderType.CUSTOM_HTTP, created.id()));

        CredentialInUseException error = assertThrows(
                CredentialInUseException.class,
                () -> service().delete(TENANT, ACTOR, created.id(), false));

        assertEquals("Partner API connection", error.usages().get(0).label());
        assertFalse(credentials.deleted, "nothing may be deactivated when the delete is refused");
    }

    @Test
    void deletesAReferencedCredentialWhenForced() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));
        connections.rows.add(connection("Partner API connection", ProviderType.CUSTOM_HTTP, created.id()));

        assertTrue(service().delete(TENANT, ACTOR, created.id(), true));
        assertTrue(credentials.deleted);
    }

    @Test
    void deletingSomethingThatIsNotThereIsNotFound() {
        assertFalse(service().delete(TENANT, ACTOR, UUID.randomUUID().toString(), false));
    }

    @Test
    void recordsTheOutcomeOfTestingAStoredCredential() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, entraRequest("Partner API", "QA"));

        CredentialTestResponse response = service().test(TENANT, created.id());

        assertTrue(response.success());
        assertEquals(Boolean.TRUE, credentials.recordedTestResult);
        assertNotNull(credentials.recordedTestedAt);
    }

    @Test
    void testingSomethingThatIsNotThereIsNotFound() {
        assertNull(service().test(TENANT, UUID.randomUUID().toString()));
    }

    /**
     * The token endpoint is fetched by the server, so an operator must not be able to
     * aim it at the cluster's own network.
     */
    @Test
    void refusesToTestATokenEndpointOnTheInternalNetwork() {
        CredentialTestResponse response = service().testConfig(new com.microboxlabs.miot.integrations.dto
                .CredentialTestRequest(
                CredentialType.OAUTH2_CLIENT_CREDENTIALS,
                Map.of("clientId", "abc", "tokenUrl", "http://127.0.0.1:8080/token"),
                Map.of("clientSecret", "s3cret")));

        assertFalse(response.success());
        assertEquals("tokenUrl must not point to an internal address", response.message());
    }

    @Test
    void mergingASecretKeepsTheOtherKeys() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp", null, AuthType.BEARER_TOKEN, null, Map.of(), Map.of("token", "access")));

        service().mergeSecret(TENANT, created.id(), Map.of("app_secret", "signing"));

        Map<String, Object> secret = new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                .decrypt(credentials.storedSecret);
        assertEquals(Map.of("token", "access", "app_secret", "signing"), secret);
    }

    @Test
    void credentialsScreenRotationKeepsWhatsAppWebhookKeys() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp", null, AuthType.BEARER_TOKEN, null, Map.of(),
                Map.of("token", "old", "app_secret", "signing", "verify_token", "verify")));

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                null, null, null, Map.of("token", "new")));

        assertEquals(Map.of("token", "new", "app_secret", "signing", "verify_token", "verify"),
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                        .decrypt(credentials.storedSecret));
    }

    @Test
    void credentialsScreenCanChangeOnlyTheDianaSeed() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "Alerce Diana", CredentialType.ALERCE_DIANA_TOKEN, null, null,
                Map.of("username", "diana", "organization", "SITRANS"),
                Map.of("password", "diana-pass", "seed", "old")));

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                null, null, null, Map.of("seed", "new")));

        assertEquals(Map.of("password", "diana-pass", "seed", "new"),
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                        .decrypt(credentials.storedSecret));
    }

    @Test
    void refusesAnEditThatLeavesTheDianaSeedBlank() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "Alerce Diana", CredentialType.ALERCE_DIANA_TOKEN, null, null,
                Map.of("username", "diana", "organization", "SITRANS"),
                Map.of("password", "diana-pass", "seed", "old")));

        var service = service();
        String id = created.id();
        var blankSeed = new UpdateCredentialProfileRequest(null, null, null, Map.of("seed", "   "));

        assertThrows(IllegalArgumentException.class, () -> service.update(TENANT, ACTOR, id, blankSeed));
    }

    @Test
    void refusesADianaTokenCredentialWithNoOrganization() {
        var service = service();
        var noOrganization = new CreateCredentialProfileRequest("Alerce Diana", CredentialType.ALERCE_DIANA_TOKEN,
                null, null, Map.of("username", "diana"), Map.of("password", "p", "seed", "s"));

        assertThrows(IllegalArgumentException.class, () -> service.create(TENANT, ACTOR, noOrganization));
    }

    @Test
    void credentialsScreenCanChangeOnlyAWebhookKey() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp", null, AuthType.BEARER_TOKEN, null, Map.of(),
                Map.of("token", "access", "app_secret", "old", "verify_token", "verify")));

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                null, null, null, Map.of("app_secret", "new")));

        assertEquals(Map.of("token", "access", "app_secret", "new", "verify_token", "verify"),
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                        .decrypt(credentials.storedSecret));
    }

    @Test
    void mergingSecretsRetriesAfterAConcurrentRotation() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp", null, AuthType.BEARER_TOKEN, null, Map.of(),
                Map.of("token", "old", "app_secret", "old-signing")));
        credentials.concurrentSecret = Map.of("token", "new-access", "app_secret", "old-signing");

        service().mergeSecret(TENANT, created.id(), Map.of("app_secret", "new-signing"));

        assertEquals(Map.of("token", "new-access", "app_secret", "new-signing"),
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                        .decrypt(credentials.storedSecret));
    }

    @Test
    void credentialsScreenRotationRetriesAndPreservesAConcurrentWebhookKey() {
        CredentialProfileResponse created = service().create(TENANT, ACTOR, new CreateCredentialProfileRequest(
                "WhatsApp", null, AuthType.BEARER_TOKEN, null, Map.of(),
                Map.of("token", "old", "app_secret", "old-signing")));
        credentials.concurrentSecret = Map.of("token", "old", "app_secret", "new-signing");

        service().update(TENANT, ACTOR, created.id(), new UpdateCredentialProfileRequest(
                null, null, null, Map.of("token", "new-access")));

        assertEquals(Map.of("token", "new-access", "app_secret", "new-signing"),
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                        .decrypt(credentials.storedSecret));
    }

    private CredentialProfileService service() {
        return new CredentialProfileService(
                credentials,
                connections,
                new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key"),
                alwaysPassingTester());
    }

    private static CredentialTesterRegistry alwaysPassingTester() {
        return new CredentialTesterRegistry(null) {
            @Override
            public CredentialTestResponse test(
                    CredentialType type, Map<String, Object> publicConfig, Map<String, Object> secretConfig) {
                return new CredentialTestResponse(true, OffsetDateTime.now(), "Token issued", 3599L);
            }
        };
    }

    private static CreateCredentialProfileRequest entraRequest(String name, String environment) {
        return new CreateCredentialProfileRequest(
                name,
                CredentialType.AZURE_ENTRA_CLIENT_CREDENTIALS,
                null,
                environment,
                ENTRA_CONFIG,
                Map.of("clientSecret", "s3cret"));
    }

    private static IntegrationConnection connection(String name, ProviderType type, String credentialId) {
        return connection(name, type, credentialId, Map.of());
    }

    private static IntegrationConnection connection(String name, ProviderType type, String credentialId,
            Map<String, Object> metadata) {
        return new IntegrationConnection(
                UUID.randomUUID().toString(), TENANT, name, type,
                URI.create("https://example.test"), credentialId,
                ConnectionStatus.ACTIVE, null, null, metadata);
    }

    /** In-memory stand-in; the repository's own SQL is covered by the integrity test. */
    private static class FakeCredentials extends CredentialProfileRepository {

        final List<CredentialProfile> rows = new ArrayList<>();
        UpdateCredentialProfileParams lastUpdate;
        String storedSecret;
        Map<String, Object> concurrentSecret;
        Map<String, Object> concurrentPublicConfig;
        OffsetDateTime recordedTestedAt;
        Boolean recordedTestResult;
        boolean deleted;

        FakeCredentials() {
            super(null);
        }

        @Override
        public List<CredentialProfile> listByTenant(String tenantCode) {
            return List.copyOf(rows);
        }

        @Override
        public CredentialProfile findByTenantAndId(String tenantCode, String id) {
            return rows.stream().filter(row -> row.id().equals(id)).findFirst().orElse(null);
        }

        @Override
        public CredentialProfile create(CredentialProfile profile) {
            rows.add(profile);
            return profile;
        }

        @Override
        public CredentialProfile update(UpdateCredentialProfileParams params) {
            lastUpdate = params;
            return findByTenantAndId(params.tenantCode(), params.id());
        }

        @Override
        public CredentialProfile updateIfVersion(UpdateCredentialProfileParams params, int expectedVersion) {
            lastUpdate = params;
            if (simulateConcurrentWrite(params.tenantCode(), params.id())) {
                return null;
            }
            CredentialProfile current = findByTenantAndId(params.tenantCode(), params.id());
            if (current == null || current.secretVersion() != expectedVersion) {
                return null;
            }
            storedSecret = params.encryptedSecretJson();
            return replaceSecret(current, storedSecret, params.secretPreview());
        }

        @Override
        public CredentialProfile updateIfProvider(
                UpdateCredentialProfileParams params, String expectedProvider, int expectedVersion) {
            CredentialProfile current = findByTenantAndId(params.tenantCode(), params.id());
            if (concurrentPublicConfig != null) {
                rows.set(rows.indexOf(current), new CredentialProfile(current.id(), current.tenantCode(),
                        current.displayName(), current.credentialType(), current.authType(), current.environment(),
                        concurrentPublicConfig, current.encryptedSecretJson(), current.secretPreview(), current.secretVersion(),
                        current.lastTestedAt(), current.lastTestResult(), current.createdAt(), current.updatedAt(),
                        current.createdBy(), current.updatedBy()));
                concurrentPublicConfig = null;
                return null;
            }
            if (!expectedProvider.equals(current.publicConfig().get("provider")) || current.secretVersion() != expectedVersion) {
                return null;
            }
            return params.encryptedSecretJson() == null ? update(params) : updateIfVersion(params, expectedVersion);
        }

        @Override
        public CredentialProfile updateSecret(
                String tenantCode, String id, String encryptedSecretJson, String secretPreview) {
            storedSecret = encryptedSecretJson;
            return findByTenantAndId(tenantCode, id);
        }

        @Override
        public CredentialProfile updateSecretIfVersion(
                String tenantCode, String id, int expectedVersion,
                String encryptedSecretJson, String secretPreview) {
            if (simulateConcurrentWrite(tenantCode, id)) {
                return null;
            }
            CredentialProfile current = findByTenantAndId(tenantCode, id);
            if (current == null || current.secretVersion() != expectedVersion) {
                return null;
            }
            storedSecret = encryptedSecretJson;
            return replaceSecret(current, storedSecret, secretPreview);
        }

        private boolean simulateConcurrentWrite(String tenantCode, String id) {
            if (concurrentSecret == null) {
                return false;
            }
            CredentialProfile current = findByTenantAndId(tenantCode, id);
            Map<String, Object> replacement = concurrentSecret;
            concurrentSecret = null;
            replaceSecret(current, new IntegrationSecretCipher(new ObjectMapper(), "unit-test-key")
                    .encrypt(replacement), "****");
            return true;
        }

        private CredentialProfile replaceSecret(CredentialProfile current, String encrypted, String preview) {
            CredentialProfile updated = new CredentialProfile(current.id(), current.tenantCode(),
                    current.displayName(), current.credentialType(), current.authType(), current.environment(),
                    current.publicConfig(), encrypted, preview, current.secretVersion() + 1,
                    current.lastTestedAt(), current.lastTestResult(), current.createdAt(), current.updatedAt(),
                    current.createdBy(), current.updatedBy());
            rows.set(rows.indexOf(current), updated);
            return updated;
        }

        @Override
        public CredentialProfile updateTestResult(
                String tenantCode, String id, OffsetDateTime testedAt, Boolean testResult) {
            recordedTestedAt = testedAt;
            recordedTestResult = testResult;
            return findByTenantAndId(tenantCode, id);
        }

        @Override
        public boolean softDelete(String tenantCode, String id, String deletedBy) {
            deleted = true;
            return true;
        }
    }

    private static class FakeConnections extends IntegrationConnectionRepository {

        final List<IntegrationConnection> rows = new ArrayList<>();
        int invalidations;
        String invalidatedTenant;
        String invalidatedCredential;

        @Override
        public int invalidateTelephonyCredential(String tenantCode, String credentialProfileId) {
            invalidations++;
            invalidatedTenant = tenantCode;
            invalidatedCredential = credentialProfileId;
            return 0; // Production row filtering and readiness changes are exercised against PostgreSQL.
        }

        FakeConnections() {
            super(null);
        }

        @Override
        public List<IntegrationConnection> listByCredentialProfiles(
                String tenantCode, Collection<String> credentialProfileIds) {
            return rows.stream()
                    .filter(row -> tenantCode.equals(row.tenantCode()))
                    .filter(row -> credentialProfileIds.contains(row.credentialProfileId()))
                    .toList();
        }
    }
}
