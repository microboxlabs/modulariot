package com.microboxlabs.miot.integrations.alerce;

import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.ORDER_OK;
import static com.microboxlabs.miot.integrations.alerce.AlerceFixtures.ORDER_REJECTED;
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
            .reply("fn_status_alerce", 200, STATUS_CLEAR);
    private final LaneJobs jobs = new LaneJobs();
    private final ModulithJobWorker worker = TestWorkers.worker(jobs, Map.<String, ModulithJobHandler>of(
            AlerceTms.JOB_DELIVERY,
            new AlerceDeliveryHandler(new AlerceFixtures.FakeConnections(), AlerceFixtures.client(transport), jobs)));

    @Test
    void anAcceptedDeliveryIsReportedSucceededWithItsExchanges() {
        transport.reply("enviaOrden", 200, ORDER_OK);

        ReportJobRequest report = run(AlerceFixtures.deliveryPayload());

        assertEquals("SUCCEEDED", report.outcome());
        assertEquals(3, report.exchanges().size());
    }

    @Test
    void aRejectedDeliveryIsReportedFailedRetryableWithTheRejection() {
        transport.reply("enviaOrden", 200, ORDER_REJECTED);

        ReportJobRequest report = run(AlerceFixtures.deliveryPayload());

        assertEquals("FAILED", report.outcome());
        assertTrue(report.retryable());
        assertTrue(report.detail().contains("Expedicion no existe"), report.detail());
        Map<String, Object> last = report.exchanges().get(report.exchanges().size() - 1);
        assertEquals(ORDER_REJECTED, last.get("responseBody"));
    }

    @Test
    void anInvalidPayloadIsReportedFailedNotRetryable() {
        Map<String, Object> payload = AlerceFixtures.deliveryPayload();
        payload.remove(AlerceTms.PAYLOAD_EXPEDITIONS);

        ReportJobRequest report = run(payload);

        assertEquals("FAILED", report.outcome());
        assertFalse(report.retryable());
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void anAutomaticDuplicateIsSkippedBeforeHttp() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SUCCEEDED"));

        assertEquals("SKIPPED", run(AlerceFixtures.deliveryPayload()).outcome());
        assertTrue(transport.calls.isEmpty());
    }

    @Test
    void aManualResendUsesHttpEvenAfterASuccessfulSend() {
        jobs.succeeded.add(AlerceFixtures.finishedDelivery("job-0", "SUCCEEDED"));
        transport.reply("enviaOrden", 200, ORDER_OK);

        assertEquals("SUCCEEDED", run(AlerceFixtures.deliveryPayload(), "manual").outcome());
        assertEquals(2, transport.callsTo("enviaOrden").size());
    }

    private ReportJobRequest run(Map<String, Object> payload) {
        return run(payload, "listener");
    }

    private ReportJobRequest run(Map<String, Object> payload, String enqueuedBy) {
        jobs.claims.add(List.of(AlerceFixtures.job("job-1", AlerceTms.JOB_DELIVERY, payload, enqueuedBy)));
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
