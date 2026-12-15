package com.microboxlabs.miot.integrations.service;

import com.microboxlabs.miot.integrations.domain.AsyncJob;
import com.microboxlabs.miot.integrations.domain.JobLedgerFacets;
import com.microboxlabs.miot.integrations.domain.JobQuery;
import com.microboxlabs.miot.integrations.domain.JobState;
import com.microboxlabs.miot.integrations.dto.AsyncJobSpec;
import com.microboxlabs.miot.integrations.dto.ClaimJobsRequest;
import com.microboxlabs.miot.integrations.dto.EnqueueJobsRequest;
import com.microboxlabs.miot.integrations.dto.EnqueueJobsResponse;
import com.microboxlabs.miot.integrations.dto.ReportJobRequest;
import com.microboxlabs.miot.integrations.events.JobEventEmitter;
import com.microboxlabs.miot.integrations.events.JobParkedEvent;
import com.microboxlabs.miot.integrations.jobs.JobHttpTrace;
import com.microboxlabs.miot.integrations.persistence.AsyncJobRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

@ApplicationScoped
public class AsyncJobService {

    private static final Logger LOG = Logger.getLogger(AsyncJobService.class);

    private static final String OUTCOME_FAILED = "FAILED";
    private static final Set<String> VALID_ENQUEUED_BY = Set.of("listener", "reconciler", "manual", "webhook");
    private static final Set<String> VALID_OUTCOMES = Set.of("SUCCEEDED", "SKIPPED", OUTCOME_FAILED);

    private static final int DEFAULT_MAX_ATTEMPTS = 5;
    private static final int DEFAULT_CLAIM_LIMIT = 10;
    private static final int DEFAULT_LEASE_SECONDS = 300;
    private static final int MAX_CLAIM_LIMIT = 50;

    private final AsyncJobRepository repository;
    private final JobEventEmitter eventEmitter;
    private final Event<JobParkedEvent> parkedEvent;
    private final int retryBaseSeconds;
    private final int retryMaxSeconds;

    @Inject
    public AsyncJobService(
            AsyncJobRepository repository,
            JobEventEmitter eventEmitter,
            Event<JobParkedEvent> parkedEvent,
            @ConfigProperty(name = "miot.integrations.jobs.retry-base-seconds", defaultValue = "60") int retryBaseSeconds,
            @ConfigProperty(name = "miot.integrations.jobs.retry-max-seconds", defaultValue = "3600") int retryMaxSeconds) {
        this.repository = repository;
        this.eventEmitter = eventEmitter;
        this.parkedEvent = parkedEvent;
        this.retryBaseSeconds = retryBaseSeconds;
        this.retryMaxSeconds = retryMaxSeconds;
    }

    /**
     * Idempotently enqueues a batch of jobs. Rows whose dedupe key already exists
     * are counted as duplicates and not re-created (the existing row, whatever its
     * state, wins — re-running a SUCCEEDED job requires an explicit manual retry).
     */
    public EnqueueJobsResponse enqueue(String tenantCode, EnqueueJobsRequest request) {
        requireBody(request);
        String enqueuedBy = validateEnqueueRequest(request);

        List<AsyncJob> created = new ArrayList<>();
        int duplicates = 0;
        for (AsyncJobSpec spec : request.jobs()) {
            if (spec.jobType() == null || spec.jobType().isBlank()) {
                throw new IllegalArgumentException("jobType is required for every job spec");
            }
            AsyncJob row = repository.insert(toJob(tenantCode, request.sourceInstance(), enqueuedBy, spec));
            if (row == null) {
                duplicates++;
            } else {
                created.add(row);
                eventEmitter.emit(row, "enqueued");
            }
        }
        logEnqueueOutcome(tenantCode, enqueuedBy, created, duplicates);
        return new EnqueueJobsResponse(created, duplicates);
    }

    /** @return the validated enqueuing actor (defaults to "listener") */
    private String validateEnqueueRequest(EnqueueJobsRequest request) {
        if (request.sourceInstance() == null || request.sourceInstance().isBlank()) {
            throw new IllegalArgumentException("sourceInstance is required");
        }
        if (request.jobs() == null || request.jobs().isEmpty()) {
            throw new IllegalArgumentException("jobs must not be empty");
        }
        String enqueuedBy = request.enqueuedBy() == null ? "listener" : request.enqueuedBy();
        if (!VALID_ENQUEUED_BY.contains(enqueuedBy)) {
            throw new IllegalArgumentException("enqueuedBy must be one of " + VALID_ENQUEUED_BY);
        }
        return enqueuedBy;
    }

    private void logEnqueueOutcome(String tenantCode, String enqueuedBy, List<AsyncJob> created, int duplicates) {
        if (duplicates > 0) {
            LOG.infof("Enqueue for tenant %s: %d created, %d duplicates (by=%s)",
                    tenantCode, created.size(), duplicates, enqueuedBy);
        }
        // Reconciler-created rows mean the fast path missed an enqueue — keep this
        // loud so a backfill spike is visible in logs/metrics.
        if ("reconciler".equals(enqueuedBy) && !created.isEmpty()) {
            LOG.warnf("Reconciler backfilled %d job(s) for tenant %s — fast-path enqueue missed them",
                    created.size(), tenantCode);
        }
    }

    public List<AsyncJob> claim(String tenantCode, ClaimJobsRequest request) {
        requireBody(request);
        if (request.executor() == null || request.executor().isBlank()) {
            throw new IllegalArgumentException("executor is required");
        }
        if (request.workerId() == null || request.workerId().isBlank()) {
            throw new IllegalArgumentException("workerId is required");
        }
        if (request.limit() != null && request.limit() < 1) {
            throw new IllegalArgumentException("limit must be >= 1");
        }
        if (request.leaseSeconds() != null && request.leaseSeconds() < 1) {
            throw new IllegalArgumentException("leaseSeconds must be >= 1");
        }
        int limit = request.limit() == null ? DEFAULT_CLAIM_LIMIT : Math.min(request.limit(), MAX_CLAIM_LIMIT);
        int lease = request.leaseSeconds() == null ? DEFAULT_LEASE_SECONDS : request.leaseSeconds();
        List<AsyncJob> claimed = repository.claim(tenantCode, request.executor(), request.workerId(), limit, lease,
                request.chainKey());
        claimed.forEach(job -> eventEmitter.emit(job, "claimed"));
        return claimed;
    }

    /**
     * Tenant-agnostic lane claim for an in-process worker (no request/tenant
     * scope) — e.g. the modulith job worker draining the
     * {@code "modulith"} executor across all tenants. Same lease/backoff/CAS
     * ledger semantics as {@link #claim}; only the tenant filter is dropped. Only
     * jobs of {@code jobTypes}, the types the worker has handlers for, are claimed.
     */
    public List<AsyncJob> claimForExecutor(String executor, Collection<String> jobTypes, String workerId,
            int limit, int leaseSeconds) {
        if (executor == null || executor.isBlank()) {
            throw new IllegalArgumentException("executor is required");
        }
        if (jobTypes == null || jobTypes.isEmpty()) {
            return List.of();
        }
        if (workerId == null || workerId.isBlank()) {
            throw new IllegalArgumentException("workerId is required");
        }
        int lim = Math.min(Math.max(limit, 1), MAX_CLAIM_LIMIT);
        int lease = leaseSeconds < 1 ? DEFAULT_LEASE_SECONDS : leaseSeconds;
        List<AsyncJob> claimed = repository.claimForExecutor(executor, jobTypes, workerId, lim, lease);
        claimed.forEach(job -> eventEmitter.emit(job, "claimed"));
        return claimed;
    }

    /**
     * Records a worker's outcome for a claimed job and computes the next state:
     * SUCCEEDED/SKIPPED close the job; FAILED schedules a backoff retry (job back
     * to PENDING) until attempts are exhausted or the failure is non-retryable,
     * which parks it as FAILED for the babysitter.
     */
    public AsyncJob report(String tenantCode, String jobId, ReportJobRequest request) {
        validateReportRequest(request);
        AsyncJob job = repository.findByTenantAndId(tenantCode, jobId);
        if (job == null) {
            return null;
        }
        if (job.state() != JobState.RUNNING) {
            throw new IllegalStateException(
                    "Job " + jobId + " is " + job.state() + ", only RUNNING jobs accept reports");
        }

        JobState newState = resolveReportState(job, request);
        OffsetDateTime nextRetryAt = newState == JobState.PENDING
                ? OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(backoffSeconds(job.attempts()))
                : null;
        String lastError = OUTCOME_FAILED.equals(request.outcome()) ? request.detail() : null;

        // CAS on the lease: workers echo the attempt number they claimed so a
        // stale report (lease expired, job reclaimed — possibly by the same
        // workerId via fast path + poller overlap) cannot overwrite the newer
        // attempt's state.
        int expectedAttempts = request.attempts() != null ? request.attempts() : job.attempts();
        Map<String, Object> entry = attemptEntry(request.outcome(), request.detail(), request.workerId(),
                request.exchanges());
        AsyncJob updated = repository.report(jobId, request.workerId(), expectedAttempts, newState, nextRetryAt,
                lastError, entry, request.result());
        if (updated == null) {
            throw new IllegalStateException(
                    "Stale report for job " + jobId + ": lease no longer held by " + request.workerId()
                            + " on attempt " + expectedAttempts);
        }
        if (newState == JobState.FAILED) {
            LOG.errorf("Job %s (%s, correlation=%s) parked as FAILED after %d attempt(s): %s",
                    jobId, job.jobType(), job.correlationKey(), job.attempts(), request.detail());
            fireParked(updated);
        }
        eventEmitter.emit(updated, switch (newState) {
            case SUCCEEDED -> "succeeded";
            case PENDING -> "retry_scheduled";
            default -> "failed";
        });
        return updated;
    }

    /**
     * Manual babysitter action: resets a job so workers pick it up again with a
     * fresh attempt budget. Deliberately also accepts PENDING jobs — a job
     * sitting in backoff (nextRetryAt in the future) is forced to run now
     * instead of waiting out the delay. Only RUNNING (lease held) and SUCCEEDED
     * jobs are rejected.
     */
    public AsyncJob retry(String tenantCode, String jobId, String actor) {
        AsyncJob job = repository.findByTenantAndId(tenantCode, jobId);
        if (job == null) {
            return null;
        }
        if (job.state() == JobState.RUNNING || job.state() == JobState.SUCCEEDED) {
            throw new IllegalStateException(
                    "Job " + jobId + " is " + job.state() + " and cannot be manually retried");
        }
        AsyncJob updated = repository.retry(jobId, attemptEntry("RETRY_REQUESTED", "Manual retry", actor));
        eventEmitter.emit(updated, "retried");
        return updated;
    }

    public AsyncJob get(String tenantCode, String jobId) {
        return repository.findByTenantAndId(tenantCode, jobId);
    }

    public String findSuccessfulSend(String tenantCode, String jobType, String correlationKey, String excludedId) {
        return repository.findSuccessfulSend(tenantCode, jobType, correlationKey, excludedId);
    }

    public List<AsyncJob> list(String tenantCode, String state, String correlationKey, String jobType,
            String chainKey, int limit) {
        return list(tenantCode, new JobQuery(state, correlationKey, jobType, chainKey, null, null, limit, 0));
    }

    /** One page of the tenant's jobs, newest first. */
    public List<AsyncJob> list(String tenantCode, JobQuery query) {
        return repository.list(tenantCode, validated(query));
    }

    /** Rows matching {@code query}'s filters, ignoring its window — the page's "of N". */
    public int count(String tenantCode, JobQuery query) {
        return repository.count(tenantCode, validated(query));
    }

    /**
     * Whole-ledger per-state counts for the console's summary tiles
     * (zero-filled), plus the distinct job types and lanes for its filters.
     */
    public JobLedgerFacets facets(String tenantCode) {
        JobLedgerFacets facets = repository.facets(tenantCode);
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (JobState state : JobState.values()) {
            counts.put(state.name(), 0);
        }
        counts.putAll(facets.counts());
        return new JobLedgerFacets(counts, facets.jobTypes(), facets.executors());
    }

    /**
     * Rejects an unusable window, validates the state filter and neutralizes
     * LIKE wildcards in the needle so a pasted {@code %} searches for a percent
     * sign rather than matching the whole ledger.
     */
    private static JobQuery validated(JobQuery query) {
        if (query.limit() < 1) {
            throw new IllegalArgumentException("limit must be >= 1");
        }
        if (query.offset() < 0) {
            throw new IllegalArgumentException("offset must be >= 0");
        }
        if (query.state() != null) {
            try {
                JobState.valueOf(query.state());
            } catch (IllegalArgumentException cause) {
                throw new IllegalArgumentException("Invalid state filter: " + query.state(), cause);
            }
        }
        return new JobQuery(
                query.state(),
                query.correlationKey(),
                query.jobType(),
                query.chainKey(),
                query.executor(),
                escapeLikeWildcards(query.search()),
                query.limit(),
                query.offset());
    }

    private static String escapeLikeWildcards(String search) {
        if (search == null) {
            return null;
        }
        String trimmed = search.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /**
     * Notifies park observers (REJECTED stamp, failure notifications). Fired
     * after the ledger write is durable; a misbehaving observer must never fail
     * the worker's report, so everything thrown is swallowed here.
     */
    private void fireParked(AsyncJob job) {
        try {
            parkedEvent.fire(new JobParkedEvent(job));
        } catch (Exception e) {
            LOG.errorf(e, "JobParkedEvent observer failed for job %s (%s) — park already recorded",
                    job.id(), job.jobType());
        }
    }

    private static void requireBody(Object request) {
        if (request == null) {
            throw new IllegalArgumentException("request body is required");
        }
    }

    private void validateReportRequest(ReportJobRequest request) {
        requireBody(request);
        if (request.workerId() == null || request.workerId().isBlank()) {
            throw new IllegalArgumentException("workerId is required");
        }
        if (request.outcome() == null || !VALID_OUTCOMES.contains(request.outcome())) {
            throw new IllegalArgumentException("outcome must be one of " + VALID_OUTCOMES);
        }
    }

    /**
     * Target state for a reported outcome: SUCCEEDED/SKIPPED close the job;
     * FAILED retries (PENDING) while attempts remain and the failure is
     * retryable, otherwise parks the job as FAILED.
     */
    private static JobState resolveReportState(AsyncJob job, ReportJobRequest request) {
        if (!OUTCOME_FAILED.equals(request.outcome())) {
            return JobState.SUCCEEDED;
        }
        boolean retryable = !Boolean.FALSE.equals(request.retryable());
        return retryable && job.attempts() < job.maxAttempts() ? JobState.PENDING : JobState.FAILED;
    }

    /** Exponential backoff: base * 2^(attempts-1), capped. */
    private long backoffSeconds(int attempts) {
        long delay = (long) (retryBaseSeconds * Math.pow(2, Math.max(0, attempts - 1)));
        return Math.min(delay, retryMaxSeconds);
    }

    private AsyncJob toJob(String tenantCode, String sourceInstance, String enqueuedBy, AsyncJobSpec spec) {
        return new AsyncJob(
                null,
                tenantCode,
                sourceInstance,
                spec.executor() == null ? "ecm" : spec.executor(),
                spec.jobType(),
                spec.correlationKey(),
                spec.chainKey(),
                spec.chainSequence() == null ? 0 : spec.chainSequence(),
                spec.dedupeKey(),
                spec.payload() == null ? Map.of() : spec.payload(),
                JobState.PENDING,
                0,
                spec.maxAttempts() == null ? DEFAULT_MAX_ATTEMPTS : spec.maxAttempts(),
                null, null, null, null,
                List.of(),
                enqueuedBy,
                null,
                null, null);
    }

    private Map<String, Object> attemptEntry(String outcome, String detail, String by) {
        return attemptEntry(outcome, detail, by, null);
    }

    /**
     * One {@code attempt_history} entry. {@code http} carries the attempt's HTTP
     * timeline when the worker recorded one — the downstream's status and
     * response body, which is what turns "failed" into a diagnosable failure.
     * Re-sanitized here because a report can arrive over REST from another
     * process, so the size caps are ours to enforce rather than the reporter's.
     */
    private Map<String, Object> attemptEntry(String outcome, String detail, String by,
            List<Map<String, Object>> exchanges) {
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("at", OffsetDateTime.now(ZoneOffset.UTC).toString());
        entry.put("outcome", outcome);
        if (detail != null) {
            entry.put("detail", detail);
        }
        if (by != null) {
            entry.put("by", by);
        }
        List<Map<String, Object>> http = JobHttpTrace.sanitize(exchanges);
        if (!http.isEmpty()) {
            entry.put("http", http);
        }
        return entry;
    }
}
