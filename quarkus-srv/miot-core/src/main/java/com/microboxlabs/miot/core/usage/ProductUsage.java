package com.microboxlabs.miot.core.usage;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.microboxlabs.miot.core.iam.Caller;
import com.microboxlabs.miot.core.iam.FixedWindowLimiter;
import com.microboxlabs.miot.core.iam.model.IamUser;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.Product;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/** Stores the usage counters a product reports for an organization, and reads them back for platform owners. */
@ApplicationScoped
public class ProductUsage {

    public static final String TRAMA = "trama";
    public static final Set<String> TRAMA_COUNTERS = Set.of("boards", "boardsWithQueries",
            "maxConnectionNodesPerBoard", "connectionNodes", "viewNodes", "noteNodes", "sharedBoards",
            "minRefreshSeconds", "sessionsWithAgent", "prepSources", "prepSteps", "prepTables",
            "boardsReadingProject", "prepRuns", "prepRunSeconds", "prepRowsRead", "prepReadMb", "prepStoredMb");
    public static final String VIEWS_PREFIX = "views.";
    static final int MAX_VIEW_KINDS = 32;
    static final long MAX_COUNTER = 1_000_000_000L;
    static final int MAX_RANGE_DAYS = 366;
    static final int DEFAULT_RANGE_DAYS = 30;

    public static final String USER_TOKEN_REQUIRED = "user_token_required";
    public static final String RATE_LIMITED = "rate_limited";
    public static final String PAYLOAD_TOO_LARGE = "payload_too_large";
    public static final String BODY_INVALID = "body_invalid";
    public static final String FIELD_UNKNOWN = "field_unknown";
    public static final String FIELD_INVALID = "field_invalid";
    public static final String COUNTER_INVALID = "counter_invalid";
    public static final String RANGE_INVALID = "range_invalid";

    private static final Pattern VIEW_KIND = Pattern.compile("[A-Za-z][A-Za-z0-9_-]{0,31}");
    private static final Map<String, Pattern> FIELDS = Map.of(
            "installation", Pattern.compile("[A-Za-z0-9-]{8,64}"),
            "appVersion", Pattern.compile("[A-Za-z0-9.+-]{1,32}"),
            "platform", Pattern.compile("[A-Za-z0-9._-]{1,32}"),
            "at", Pattern.compile("[0-9T:.+Z-]{10,40}"));
    private static final String COUNTERS = "counters";

    /** Why the request was refused: an HTTP status and a stable code. */
    public static final class Refused extends RuntimeException {
        private final int status;
        private final String code;

        public Refused(int status, String code, String message) {
            super(message);
            this.status = status;
            this.code = code;
        }

        public int status() {
            return status;
        }

        public String code() {
            return code;
        }
    }

    public record Report(String installation, String appVersion, String platform, Instant at,
            Map<String, Long> counters) {
    }

    public record ReportView(String userId, String installation, String appVersion, String platform,
            Instant reportedAt, LocalDate reportDay, JsonNode counters) {
    }

    public record OrganizationUsage(String slug, String name, List<ReportView> reports) {
    }

    public record UsageView(String product, LocalDate from, LocalDate to, List<OrganizationUsage> organizations) {
    }

    private final ObjectMapper json;
    private final FixedWindowLimiter limiter;
    private final int maxBodyBytes;
    private final Clock clock;

    @Inject
    public ProductUsage(ObjectMapper json,
            @ConfigProperty(name = "miot.products.usage.rate-limit", defaultValue = "30") int limit,
            @ConfigProperty(name = "miot.products.usage.rate-window", defaultValue = "PT1H") Duration window,
            @ConfigProperty(name = "miot.products.usage.max-body-bytes", defaultValue = "8192") int maxBodyBytes) {
        this.json = json;
        this.clock = Clock.systemUTC();
        this.limiter = new FixedWindowLimiter(limit, window, clock);
        this.maxBodyBytes = maxBodyBytes;
    }

    /** Validates and stores a report from a member of the organization {@code slug}. */
    public Uni<Void> store(String slug, Caller caller, String body) {
        if (caller == null || !caller.isUser()) {
            return Uni.createFrom().failure(new Refused(403, USER_TOKEN_REQUIRED,
                    "A person's sign-in token is required"));
        }
        if (!limiter.tryAcquire(caller.email())) {
            return Uni.createFrom().failure(new Refused(429, RATE_LIMITED, "Too many requests; try again later"));
        }
        Report report;
        try {
            report = parse(body);
        } catch (RuntimeException e) {
            return Uni.createFrom().failure(e);
        }
        LocalDate day = LocalDate.now(clock.withZone(ZoneOffset.UTC));
        return Panache.withTransaction(() -> Organization.findBySlug(slug)
                .flatMap(org -> org == null
                        ? Uni.createFrom().<Integer>failure(new Refused(404, "organization_not_found",
                                "Organization not found: " + slug))
                        : IamUser.findOrCreate(caller.email()).flatMap(user -> row(org, user, report, day).upsert())))
                .replaceWithVoid();
    }

    private ProductUsageReport row(Organization org, IamUser user, Report report, LocalDate day) {
        ProductUsageReport row = new ProductUsageReport();
        row.organizationId = org.id;
        row.userId = user.id;
        row.product = TRAMA;
        row.installation = report.installation();
        row.appVersion = report.appVersion();
        row.platform = report.platform();
        row.reportedAt = report.at();
        row.reportDay = day;
        row.counters = write(report.counters());
        return row;
    }

    /** The fixed fields, and the integer counters under known keys. Other counter keys are dropped. */
    Report parse(String body) {
        if (body == null || body.getBytes(StandardCharsets.UTF_8).length > maxBodyBytes) {
            throw new Refused(400, body == null ? BODY_INVALID : PAYLOAD_TOO_LARGE,
                    "The body is required, " + maxBodyBytes + " bytes at most");
        }
        JsonNode root;
        try {
            root = json.readTree(body);
        } catch (JsonProcessingException e) {
            throw new Refused(400, BODY_INVALID, "The body is not JSON");
        }
        if (!(root instanceof ObjectNode object)) {
            throw new Refused(400, BODY_INVALID, "The body must be a JSON object");
        }
        for (String name : (Iterable<String>) object::fieldNames) {
            if (!FIELDS.containsKey(name) && !COUNTERS.equals(name)) {
                throw new Refused(400, FIELD_UNKNOWN, "Unknown field: " + name);
            }
        }
        return new Report(field(object, "installation"), field(object, "appVersion"), field(object, "platform"),
                instant(field(object, "at")), counters(object.get(COUNTERS)));
    }

    private static String field(ObjectNode body, String name) {
        JsonNode value = body.get(name);
        if (value == null || !value.isTextual() || !FIELDS.get(name).matcher(value.asText()).matches()) {
            throw new Refused(400, FIELD_INVALID, name + " is missing or does not match its format");
        }
        return value.asText();
    }

    private static Instant instant(String at) {
        try {
            return OffsetDateTime.parse(at).toInstant();
        } catch (DateTimeParseException e) {
            throw new Refused(400, FIELD_INVALID, "at must be an ISO-8601 date-time with an offset");
        }
    }

    static Map<String, Long> counters(JsonNode node) {
        if (node == null || !node.isObject()) {
            throw new Refused(400, COUNTER_INVALID, "counters must be a JSON object");
        }
        Map<String, Long> kept = new TreeMap<>();
        int views = 0;
        for (Map.Entry<String, JsonNode> e : (Iterable<Map.Entry<String, JsonNode>>) node::fields) {
            JsonNode value = e.getValue();
            if (!value.isIntegralNumber() || !value.canConvertToLong() || value.asLong() < 0
                    || value.asLong() > MAX_COUNTER) {
                throw new Refused(400, COUNTER_INVALID,
                        "Counter values must be integers from 0 to " + MAX_COUNTER + ": " + e.getKey());
            }
            String key = e.getKey();
            if (TRAMA_COUNTERS.contains(key)) {
                kept.put(key, value.asLong());
            } else if (key.startsWith(VIEWS_PREFIX) && views < MAX_VIEW_KINDS
                    && VIEW_KIND.matcher(key.substring(VIEWS_PREFIX.length())).matches()) {
                kept.put(key, value.asLong());
                views++;
            }
        }
        return kept;
    }

    private String write(Map<String, Long> counters) {
        try {
            return json.writeValueAsString(counters);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private record Range(LocalDate from, LocalDate to) {
    }

    private Range range(String fromParam, String toParam) {
        LocalDate to;
        LocalDate from;
        try {
            to = toParam == null || toParam.isBlank() ? LocalDate.now(clock.withZone(ZoneOffset.UTC))
                    : LocalDate.parse(toParam);
            from = fromParam == null || fromParam.isBlank() ? to.minusDays(DEFAULT_RANGE_DAYS)
                    : LocalDate.parse(fromParam);
        } catch (DateTimeParseException e) {
            throw new Refused(400, RANGE_INVALID, "from and to must be dates (YYYY-MM-DD)");
        }
        if (from.isAfter(to) || ChronoUnit.DAYS.between(from, to) > MAX_RANGE_DAYS) {
            throw new Refused(400, RANGE_INVALID,
                    "from must not be after to, and the range is " + MAX_RANGE_DAYS + " days at most");
        }
        return new Range(from, to);
    }

    /** One organization's usage of a product: the latest report of each user and installation in the range. */
    public record OrganizationUsageView(String product, String slug, String name, LocalDate from, LocalDate to,
            List<ReportView> reports) {
    }

    /** {@code slug} may be a sub-account; its own reports are read. 404 {@code organization_not_found}. */
    public Uni<OrganizationUsageView> readOrganization(String product, String slug, String fromParam,
            String toParam) {
        Range r;
        try {
            r = range(fromParam, toParam);
        } catch (Refused e) {
            return Uni.createFrom().failure(e);
        }
        return Panache.withSession(() -> Product.byCode(product).flatMap(p -> {
            if (p == null) {
                throw new Refused(404, "product_not_found", "Unknown product: " + product);
            }
            return Organization.findBySlug(slug);
        }).flatMap(org -> {
            if (org == null) {
                throw new Refused(404, "organization_not_found", "Organization not found: " + slug);
            }
            return ProductUsageReport.latestOf(product, org.id, r.from(), r.to())
                    .map(rows -> new OrganizationUsageView(product, org.slug, org.name, r.from(), r.to(),
                            rows.stream().map(this::view).toList()));
        }));
    }

    /** Per organization, the latest report of each user and installation with a report day in the range. */
    public Uni<UsageView> read(String fromParam, String toParam) {
        Range r;
        try {
            r = range(fromParam, toParam);
        } catch (Refused e) {
            return Uni.createFrom().failure(e);
        }
        LocalDate from = r.from();
        LocalDate to = r.to();
        return Panache.withSession(() -> ProductUsageReport.latest(TRAMA, from, to)
                .flatMap(rows -> organizations(rows).map(orgs -> new UsageView(TRAMA, from, to,
                        group(rows, orgs)))));
    }

    private static Uni<Map<Long, Organization>> organizations(List<ProductUsageReport> rows) {
        List<Long> ids = rows.stream().map(r -> r.organizationId).distinct().toList();
        if (ids.isEmpty()) {
            return Uni.createFrom().item(Map.of());
        }
        return Organization.findByIds(ids)
                .map(orgs -> orgs.stream().collect(Collectors.toMap(o -> o.id, Function.identity())));
    }

    private List<OrganizationUsage> group(List<ProductUsageReport> rows, Map<Long, Organization> orgs) {
        Map<Long, List<ReportView>> byOrg = new LinkedHashMap<>();
        for (ProductUsageReport r : rows) {
            byOrg.computeIfAbsent(r.organizationId, id -> new ArrayList<>()).add(view(r));
        }
        return byOrg.entrySet().stream()
                .map(e -> {
                    Organization org = orgs.get(e.getKey());
                    return new OrganizationUsage(org == null ? null : org.slug, org == null ? null : org.name,
                            e.getValue());
                })
                .sorted(Comparator.comparing(OrganizationUsage::slug, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    private ReportView view(ProductUsageReport r) {
        JsonNode counters;
        try {
            counters = json.readTree(r.counters);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        return new ReportView(r.userId.toString(), r.installation, r.appVersion, r.platform, r.reportedAt,
                r.reportDay, counters);
    }
}
