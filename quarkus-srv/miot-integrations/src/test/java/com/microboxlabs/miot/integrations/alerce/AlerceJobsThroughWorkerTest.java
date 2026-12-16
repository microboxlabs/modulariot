package com.microboxlabs.miot.integrations.alerce;

import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.LOGIN_OK;
import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.STATUS_CLEAR;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.dto.ReportJobRequest;
import com.microboxlabs.miot.integrations.jobs.ModulithJobHandler;
import com.microboxlabs.miot.integrations.jobs.ModulithJobWorker;
import com.microboxlabs.miot.integrations.jobs.TestWorkers;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** What the ledger receives when the worker runs an Alerce job: outcome, retryability and the HTTP trace. */
class AlerceJobsThroughWorkerTest {

    private final AlerceFixtures.FakeTransport transport = new AlerceFixtures.FakeTransport()
            .reply("fn_status_alerce", 200, STATUS_CLEAR)
            .reply("Login", 200, LOGIN_OK);
    private final LaneJobs jobs = new LaneJobs();
    private final ModulithJobWorker worker = TestWorkers.worker(jobs, Map.<String, ModulithJobHandler>of(
            AlerceTms.JOB_ARRIVAL,
            new AlerceArrivalHandler(new AlerceFixtures.FakeConnections(), AlerceFixtures.client(transport))));

    @Test
    void anAcceptedArrivalIsReportedSucceededWithItsExchanges() {
        transport.reply("LlegadaViajes", 200, "{\"code\":\"OK\"}");

        ReportJobRequest report = run(AlerceFixtures.arrivalPayload());

        assertEquals("SUCCEEDED", report.outcome());
        assertEquals(3, report.exchanges().size());
    }

    @Test
    void aRejectedArrivalIsReportedFailedRetryableWithTheRejection() {
        String rejected = "{\"code\":\"ERROR\",\"involvedObject\":{\"respuesta\":\"SERVICIO NO EXISTE\"}}";
        transport.reply("LlegadaViajes", 200, rejected);

        ReportJobRequest report = run(AlerceFixtures.arrivalPayload());

        assertEquals("FAILED", report.outcome());
        assertTrue(report.retryable());
        assertTrue(report.detail().contains("SERVICIO NO EXISTE"), report.detail());
    }

    @Test
    void anInvalidPayloadIsReportedFailedNotRetryable() {
        Map<String, Object> payload = AlerceFixtures.arrivalPayload();
        payload.remove(AlerceTms.PAYLOAD_SERVICE_CODE);

        ReportJobRequest report = run(payload);

        assertEquals("FAILED", report.outcome());
        assertFalse(report.retryable());
        assertTrue(transport.calls.isEmpty());
    }

    private ReportJobRequest run(Map<String, Object> payload) {
        jobs.claims.add(List.of(AlerceFixtures.job("job-1", AlerceTms.JOB_ARRIVAL, payload, "listener")));
        TestWorkers.drain(worker);
        assertEquals(1, jobs.reports.size());
        return jobs.reports.get(0);
    }

    private static final class LaneJobs extends AlerceFixtures.FakeJobs {
        final Deque<List<AsyncJob>> claims = new ArrayDeque<>();
        final List<ReportJobRequest> reports = new ArrayList<>();

        @Override
        public List<AsyncJob> claimForExecutor(String executor, Collection<String> jobTypes, String workerId,
                                               int limit, int leaseSeconds) {
            return claims.isEmpty() ? List.of() : claims.poll();
        }

        @Override
        public AsyncJob report(String tenantCode, String jobId, ReportJobRequest request) {
            reports.add(request);
            return null;
        }
    }
}
