package com.microboxlabs.miot.integrations.alerce;

import com.microboxlabs.miot.integrations.auth.CredentialAuthRegistry;
import com.microboxlabs.miot.integrations.auth.diana.DianaTokenCredential;
import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.domain.AuthType;
import com.microboxlabs.miot.integrations.domain.CredentialType;
import com.microboxlabs.miot.integrations.domain.JobState;
import com.microboxlabs.miot.integrations.events.JobEventEmitter;
import com.microboxlabs.miot.integrations.persistence.AsyncJobRepository;
import com.microboxlabs.miot.integrations.service.AsyncJobService;
import com.microboxlabs.miot.integrations.service.ResolvedConnection;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

final class AlerceFixtures {

    static final String TENANT = "tenant-a";
    static final String ORDER_OK = "{\"resultados\":{\"correcto\":true,\"id\":16904710}}";
    static final String ORDER_REJECTED = "{\"resultados\":{\"correcto\":false,\"mensaje\":\"Expedicion no existe\"}}";
    static final String LOGIN_OK = "{\"code\":\"OK\",\"auth_token\":\"tok-123\",\"service_key\":\"key-456\"}";
    static final String STATUS_CLEAR = "{\"arrival_alerce\": 0, \"delivered_alerce\": 0, \"liquidated_alerce\": null}";

    private AlerceFixtures() {
    }

    static ResolvedConnection tmsConnection() {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(AlerceTms.META_TMS_ORGANIZATION, "tms-org");
        metadata.put(AlerceTms.META_LOGIN_PATH, "/adapter/Login");
        metadata.put(AlerceTms.META_ARRIVAL_PATH, "/adapter/LlegadaViajes");
        metadata.put(AlerceTms.META_TIME_ZONE, "America/Santiago");
        metadata.put(AlerceTms.META_STATUS_CONNECTION_ID, "pg-1");
        return new ResolvedConnection("tms-1", URI.create("https://alerce.example.com/"), metadata,
                Map.of(AlerceTms.SECRET_PASSWORD, "tms-pass"), AuthType.BASIC, CredentialType.BASIC_AUTH,
                Map.of(AlerceTms.PUBLIC_USERNAME, "tms-user"));
    }

    static ResolvedConnection dianaConnection() {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(AlerceTms.META_ORDER_PATH, "/diana/enviaOrden");
        metadata.put(AlerceTms.META_DELEGATION, "000");
        metadata.put(AlerceTms.META_SIGNER_NAME, "1-9");
        metadata.put(AlerceTms.META_SIGNER_DOCUMENT, "CV");
        metadata.put(AlerceTms.META_TIME_ZONE, "America/Santiago");
        metadata.put(AlerceTms.META_STATUS_CONNECTION_ID, "pg-1");
        return new ResolvedConnection("diana-1", URI.create("https://diana.example.com/"), metadata,
                Map.of(DianaTokenCredential.SECRET_PASSWORD, "order-pass", DianaTokenCredential.SECRET_SEED, "s33d"),
                AuthType.BASIC, CredentialType.ALERCE_DIANA_TOKEN,
                Map.of(DianaTokenCredential.PUBLIC_USERNAME, "order-user",
                        DianaTokenCredential.PUBLIC_ORGANIZATION, "SITRANS"));
    }

    static AlerceTmsSettings settings() {
        return AlerceTmsSettings.from(tmsConnection());
    }

    static DianaSettings dianaSettings() {
        return DianaSettings.from(dianaConnection());
    }

    static ResolvedConnection statusConnection() {
        return new ResolvedConnection("pg-1", URI.create("https://pgrest.example.com/api"), Map.of(), Map.of());
    }

    static AlerceTmsClient client(FakeTransport transport) {
        return new AlerceTmsClient(transport, new CredentialAuthRegistry(List.of()));
    }

    static AsyncJob job(String id, String jobType, Map<String, Object> payload, String enqueuedBy) {
        return new AsyncJob(id, TENANT, "ecm-1", "modulith", jobType, "S-100", "chain-1", 1, id + ":dedupe",
                payload, JobState.RUNNING, 1, 5, null, "w", null, null, List.of(), enqueuedBy, null, null, null);
    }

    /** A finished delivery of service S-100 whose last report was {@code outcome}. */
    static AsyncJob finishedDelivery(String id, String outcome) {
        return new AsyncJob(id, TENANT, "ecm-1", "modulith", AlerceTms.JOB_DELIVERY, "S-100", "chain-0", 1,
                id + ":dedupe", Map.of(), JobState.SUCCEEDED, 1, 5, null, null, null, null,
                List.of(Map.of("outcome", "FAILED"), Map.of("outcome", outcome)), "listener", null, null, null);
    }

    static Map<String, Object> deliveryPayload() {
        Map<String, Object> payload = new HashMap<>();
        payload.put(AlerceTms.PAYLOAD_SERVICE_CODE, "S-100");
        payload.put(AlerceTms.PAYLOAD_TRUCK_LICENSE_PLATE, "ABCD12");
        payload.put(AlerceTms.PAYLOAD_DELIVERED_AT, "2026-12-10T15:04:05Z");
        payload.put(AlerceTms.PAYLOAD_EXPEDITIONS, List.of(
                Map.of(AlerceTms.EXPEDITION_CODE, 3527418, AlerceTms.EXPEDITION_NUMBER, "E-1"),
                Map.of(AlerceTms.EXPEDITION_CODE, "3527419", AlerceTms.EXPEDITION_NUMBER, "E-2")));
        return payload;
    }

    static Map<String, Object> arrivalPayload() {
        Map<String, Object> payload = new HashMap<>();
        payload.put(AlerceTms.PAYLOAD_SERVICE_CODE, "S-100");
        payload.put(AlerceTms.PAYLOAD_DELEGATE_CODE, "SCL");
        payload.put(AlerceTms.PAYLOAD_ARRIVAL_AT, "2026-12-10T12:30:00-03:00");
        payload.put(AlerceTms.PAYLOAD_COMMENT, "sin novedad");
        return payload;
    }

    record Call(URI url, Map<String, String> headers, String body) {
    }

    /** Answers each POST by the last path segment of its URL; records every call. */
    static final class FakeTransport implements AlerceTmsClient.Transport {
        final List<Call> calls = new ArrayList<>();
        final Map<String, Deque<Object>> replies = new HashMap<>();

        FakeTransport reply(String lastSegment, int status, String body) {
            replies.computeIfAbsent(lastSegment, k -> new ArrayDeque<>()).add(new AlerceTmsClient.Reply(status, body));
            return this;
        }

        FakeTransport fail(String lastSegment, IOException error) {
            replies.computeIfAbsent(lastSegment, k -> new ArrayDeque<>()).add(error);
            return this;
        }

        List<Call> callsTo(String lastSegment) {
            return calls.stream().filter(c -> c.url().getPath().endsWith("/" + lastSegment)).toList();
        }

        @Override
        public AlerceTmsClient.Reply post(URI url, Map<String, String> headers, String body) throws IOException {
            calls.add(new Call(url, Map.copyOf(headers), body));
            String path = url.getPath();
            String segment = path.substring(path.lastIndexOf('/') + 1);
            Deque<Object> queue = replies.get(segment);
            if (queue == null || queue.isEmpty()) {
                throw new AssertionError("Unexpected call to " + url);
            }
            Object next = queue.size() > 1 ? queue.poll() : queue.peek();
            if (next instanceof IOException error) {
                throw error;
            }
            return (AlerceTmsClient.Reply) next;
        }
    }

    static final class FakeConnections extends AlerceTmsConnections {
        boolean configured = true;
        RuntimeException settingsError;

        FakeConnections() {
            super(null, null);
        }

        @Override
        public boolean anyTmsConfigured() {
            return configured;
        }

        @Override
        public boolean anyDianaConfigured() {
            return configured;
        }

        @Override
        public AlerceTmsSettings tmsSettings(String tenantCode) {
            if (settingsError != null) {
                throw settingsError;
            }
            return AlerceFixtures.settings();
        }

        @Override
        public DianaSettings dianaSettings(String tenantCode) {
            if (settingsError != null) {
                throw settingsError;
            }
            return AlerceFixtures.dianaSettings();
        }

        @Override
        public ResolvedConnection statusConnection(String tenantCode, String statusConnectionId) {
            return AlerceFixtures.statusConnection();
        }
    }

    static class FakeJobs extends AsyncJobService {
        final List<AsyncJob> succeeded = new ArrayList<>();
        final List<List<String>> queries = new ArrayList<>();
        RuntimeException error;

        FakeJobs() {
            super(new AsyncJobRepository(null) { }, new JobEventEmitter(Optional.empty()), null, 60, 3600);
        }

        @Override
        public String findSuccessfulSend(String tenantCode, String jobType, String correlationKey, String excludedId) {
            queries.add(List.of(tenantCode, jobType, correlationKey, excludedId));
            if (error != null) {
                throw error;
            }
            return succeeded.stream()
                    .filter(j -> j.tenantCode().equals(tenantCode) && j.correlationKey().equals(correlationKey)
                            && j.jobType().equals(jobType) && !j.id().equals(excludedId))
                    .filter(j -> j.attemptHistory().contains(Map.of("outcome", "SUCCEEDED")))
                    .map(AsyncJob::id)
                    .findFirst()
                    .orElse(null);
        }
    }
}
