package com.microboxlabs.miot.trama.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.microboxlabs.miot.core.db.Transactions;
import com.microboxlabs.miot.core.iam.ServiceAccountKeys;
import com.microboxlabs.miot.trama.dto.IslandApi;
import com.microboxlabs.miot.trama.dto.IslandView;
import com.microboxlabs.miot.trama.dto.RunView;
import com.microboxlabs.miot.trama.opamp.AgentReport;
import com.microboxlabs.miot.trama.opamp.OpampSession;
import com.microboxlabs.miot.trama.store.PgIslandStore;
import com.microboxlabs.miot.trama.store.PgIslandStore.ConnectionState;
import com.microboxlabs.miot.trama.store.PgIslandStore.Island;
import com.microboxlabs.miot.trama.store.PgIslandStore.Organization;
import com.microboxlabs.miot.trama.store.PgIslandStore.PlanVersion;
import io.quarkus.arc.properties.IfBuildProperty;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import opamp.proto.v1.Opamp;
import org.jboss.logging.Logger;

/**
 * Trama islands: creation and enrollment, plans, sealed connections, runs and restarts. Every change writes
 * {@code miot_iam.iam_audit_event} and, when the island's remote config or connection changes, a
 * {@link PgIslandStore#CHANNEL} notice in the same transaction. Blocking.
 */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class IslandService {

    public static final String CUSTOMER_NETWORK = "CUSTOMER_NETWORK";
    public static final String MICROBOXLABS_CLOUD = "MICROBOXLABS_CLOUD";
    public static final Duration TOKEN_TTL = Duration.ofDays(7);
    /** A requested restart older than this is dropped instead of sent. */
    public static final Duration RESTART_WAIT = Duration.ofMinutes(2);
    public static final String WEBSOCKET = "websocket";
    public static final String HTTP = "http";
    public static final String CONFIG = "config";
    public static final String RESTART_EVENT = "restart";
    public static final String REVOKED = "revoked";
    public static final String CONNECTED = "connected";
    /** On {@link #REVOKED}: the signing keys whose connections close. Without it, every connection closes. */
    public static final String REVOKED_KEYS = "keys";
    /** On {@link #CONNECTED}: the island's new current connection. */
    public static final String CONNECTION = "connection";

    private static final Logger LOG = Logger.getLogger(IslandService.class);
    private static final Set<String> PLACEMENTS = Set.of(CUSTOMER_NETWORK, MICROBOXLABS_CLOUD);
    private static final Set<String> STATUSES = Set.of("PENDING", "ENROLLED");
    private static final String PLATFORM_ACTOR = "trama-platform";
    private static final String NUMBER = "number";
    private static final int MAX_ISLAND_NAME = 100;
    private static final int MAX_CONNECTION_NAME = 80;
    private static final int MAX_SEALED = 64 * 1024;
    private static final int MIN_SEALED_BYTES = 48;
    private static final int DEFAULT_RUNS = 50;
    private static final int MAX_RUNS = 200;
    private static final Pattern TYPE = Pattern.compile("[A-Za-z0-9_.-]{1,40}");
    private static final Pattern RUNNER_ID = Pattern.compile("[A-Za-z0-9_-]{22}");
    private static final Pattern BASE64 = Pattern.compile("[A-Za-z0-9+/]*={0,2}");

    private final PgIslandStore store;
    private final ServiceAccountKeys accounts;
    private final Transactions tx;
    private final SecureRandom random = new SecureRandom();

    @Inject
    public IslandService(PgIslandStore store, ServiceAccountKeys accounts, Transactions tx) {
        this.store = store;
        this.accounts = accounts;
        this.tx = tx;
    }

    public List<IslandView> list(String slug) {
        return tx.inTransaction(() -> views(store.islands(organization(slug).id())));
    }

    public IslandView get(String slug, UUID id) {
        return tx.inTransaction(() -> view(island(slug, id)));
    }

    public IslandApi.Created create(String slug, String name, String placement, String actor) {
        String clean = islandName(name);
        if (placement == null || !PLACEMENTS.contains(placement)) {
            throw IslandRefused.invalid("placement debe ser CUSTOMER_NETWORK o MICROBOXLABS_CLOUD.");
        }
        return tx.inTransaction(() -> {
            Organization org = organization(slug);
            Island island = store.insertIsland(org.id(), clean, placement, actor);
            audit(island, actor, "trama.island.created", Map.of("placement", placement));
            IslandApi.Enrollment enrollment = CUSTOMER_NETWORK.equals(placement) ? newToken(island, actor) : null;
            return new IslandApi.Created(view(island), enrollment);
        });
    }

    /** Revokes the island's key, disables its service account and closes its connection. */
    public void delete(String slug, UUID id, String actor) {
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            store.deleteIsland(island.id(), actor);
            store.revokeOpenTokens(island.id());
            if (island.serviceAccountId() != null) {
                accounts.account(island.serviceAccountId()).ifPresent(account -> {
                    accounts.revokeKeys(account, actor);
                    accounts.disable(account, actor);
                });
            }
            audit(island, actor, "trama.island.deleted", Map.of());
            store.notify(island.id(), REVOKED);
        });
    }

    /** A new enrollment token for an island the customer installs; earlier unused tokens stop working. */
    public IslandApi.Enrollment enrollment(String slug, UUID id, String actor) {
        return tx.inTransaction(() -> {
            Island island = island(slug, id);
            if (!CUSTOMER_NETWORK.equals(island.placement())) {
                throw IslandRefused.conflict("managed_install",
                        "Microboxlabs instala esta isla; su código de alta no se entrega en la app.");
            }
            return newToken(island, actor);
        });
    }

    /** A new enrollment token for an island Microboxlabs installs. */
    public IslandApi.Enrollment managedEnrollment(String slug, UUID id, String actor) {
        return tx.inTransaction(() -> {
            Island island = island(slug, id);
            if (!MICROBOXLABS_CLOUD.equals(island.placement())) {
                throw IslandRefused.conflict("customer_install",
                        "El cliente instala esta isla; su código de alta se pide en la app.");
            }
            return newToken(island, actor);
        });
    }

    public IslandApi.Plan plan(String slug, UUID id) {
        return tx.inTransaction(() -> {
            Island island = island(slug, id);
            PlanVersion plan = store.currentPlan(island.id()).orElseThrow(IslandService::noPlan);
            return new IslandApi.Plan(plan.number(), remoteConfig(island, plan).hashHex(), plan.document(),
                    plan.createdAt(), plan.createdBy());
        });
    }

    /** A new plan version with the app's recipes, limits and serve flag, and the pending requests of those recipes. */
    public IslandApi.PlanWritten putPlan(String slug, UUID id, JsonNode document, String actor) {
        PlanDocument.Plan edited = PlanDocument.fromApp(document);
        Set<String> recipes = edited.recipeNames();
        return tx.inTransaction(() -> {
            Island island = island(slug, id);
            Optional<PlanVersion> current = store.currentPlan(island.id());
            PlanDocument.Plan plan = edited.withRequests(current.map(p -> pending(island, p).requests())
                    .orElse(List.of()).stream().filter(r -> recipes.contains(r.recipe())).toList());
            int number = writePlan(island, current, plan, actor);
            audit(island, actor, "trama.island.plan.updated", Map.of(NUMBER, number));
            return new IslandApi.PlanWritten(number,
                    remoteConfig(island, store.currentPlan(island.id()).orElseThrow()).hashHex());
        });
    }

    /** Asks the island to run a recipe of its plan once: a new plan version with the request added. */
    public IslandApi.RunRequested requestRun(String slug, UUID id, String recipe, String actor) {
        if (recipe == null || !PlanDocument.RECIPE.matcher(recipe).matches()) {
            throw IslandRefused.invalid("recipe debe ser el id de una receta.");
        }
        return tx.inTransaction(() -> {
            Island island = island(slug, id);
            Optional<PlanVersion> current = store.currentPlan(island.id());
            PlanDocument.Plan plan = pending(island, current.orElseThrow(IslandService::noPlan));
            if (!plan.recipeNames().contains(recipe)) {
                throw IslandRefused.badRequest("unknown_recipe", "La receta no está en el plan de la isla.");
            }
            if (plan.requests().size() >= PlanDocument.MAX_REQUESTS) {
                throw IslandRefused.conflict("too_many_requests",
                        "La isla ya tiene 20 ejecuciones pedidas sin informar.");
            }
            PlanDocument.Request request = new PlanDocument.Request(UUID.randomUUID(), recipe,
                    Instant.now().truncatedTo(ChronoUnit.MILLIS));
            List<PlanDocument.Request> requests = new ArrayList<>(plan.requests());
            requests.add(request);
            int number = writePlan(island, current, plan.withRequests(requests), actor);
            audit(island, actor, "trama.island.run-requested",
                    Map.of("recipe", recipe, "requestId", request.id().toString(), NUMBER, number));
            return new IslandApi.RunRequested(request.id(), number);
        });
    }

    public void putConnection(String slug, UUID id, String name, IslandApi.SealedConnection body, String actor) {
        String clean = connectionName(name);
        if (body == null || body.type() == null || !TYPE.matcher(body.type()).matches()) {
            throw IslandRefused.invalid("type debe tener de 1 a 40 caracteres: letras, números, _ . -");
        }
        sealed(body.sealed());
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            currentKey(island, body.encryptionKeyId());
            store.putConnection(island.id(), new PgIslandStore.Connection(clean, body.type(), body.sealed(),
                    body.encryptionKeyId(), null), actor);
            changed(island, actor, "trama.island.connection.updated", Map.of("name", clean, "type", body.type()));
        });
    }

    public void deleteConnection(String slug, UUID id, String name, String actor) {
        String clean = connectionName(name);
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            if (store.deleteConnection(island.id(), clean)) {
                changed(island, actor, "trama.island.connection.deleted", Map.of("name", clean));
            }
        });
    }

    public void putBoardServer(String slug, UUID id, IslandApi.SealedBoardServer body, String actor) {
        if (body == null || body.runnerId() == null || !RUNNER_ID.matcher(body.runnerId()).matches()) {
            throw IslandRefused.invalid("runnerId debe tener 22 caracteres base64url.");
        }
        sealed(body.sealed());
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            currentKey(island, body.encryptionKeyId());
            store.putBoardServer(island.id(), new PgIslandStore.BoardServer(body.runnerId(), body.sealed(),
                    body.encryptionKeyId(), null), actor);
            changed(island, actor, "trama.island.board-server.updated", Map.of("runnerId", body.runnerId()));
        });
    }

    public void deleteBoardServer(String slug, UUID id, String actor) {
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            if (store.deleteBoardServer(island.id())) {
                changed(island, actor, "trama.island.board-server.deleted", Map.of());
            }
        });
    }

    /** Newest first; the next page starts after {@code before} and {@code beforeId}, the last run's start and id. */
    public List<RunView> runs(String slug, UUID id, Integer limit, Instant before, UUID beforeId) {
        int n = limit == null ? DEFAULT_RUNS : limit;
        if (n < 1 || n > MAX_RUNS) {
            throw IslandRefused.invalid("limit debe estar entre 1 y 200.");
        }
        if (beforeId != null && before == null) {
            throw IslandRefused.invalid("beforeId requiere before.");
        }
        return tx.inTransaction(() -> store.runs(island(slug, id).id(), n, before, beforeId).stream()
                .map(RunView::of).toList());
    }

    /**
     * Stores a restart until a reply on either transport carries it, for at most {@link #RESTART_WAIT}, and tells the
     * pod holding the island's WebSocket, which sends it now.
     */
    public void restart(String slug, UUID id, String actor) {
        tx.inTransaction(() -> {
            Island island = island(slug, id);
            if (!IslandView.online(island.lastSeenAt(), Instant.now())) {
                throw IslandRefused.conflict("offline", "La isla no está conectada.");
            }
            audit(island, actor, "trama.island.restart-requested", Map.of());
            store.requestRestart(island.id());
            store.notify(island.id(), RESTART_EVENT);
        });
    }

    /**
     * Clears the island's waiting restart if the connection is still the island's current one; true when the reply
     * being built on that connection carries it.
     */
    public boolean takeRestart(UUID islandId, UUID connectionId, UUID keyId) {
        return store.takeRestart(islandId, connectionId, keyId, RESTART_WAIT);
    }

    /** Islands of every organization, for platform staff; null filters match all. */
    public List<IslandApi.PlatformIsland> platformList(String placement, String status) {
        if (placement != null && !PLACEMENTS.contains(placement)) {
            throw IslandRefused.invalid("placement debe ser CUSTOMER_NETWORK o MICROBOXLABS_CLOUD.");
        }
        if (status != null && !STATUSES.contains(status)) {
            throw IslandRefused.invalid("status debe ser PENDING o ENROLLED.");
        }
        return tx.inTransaction(() -> {
            List<PgIslandStore.Listed> listed = store.allIslands(placement, status);
            List<IslandView> views = views(listed.stream().map(PgIslandStore.Listed::island).toList());
            List<IslandApi.PlatformIsland> out = new ArrayList<>();
            for (int i = 0; i < listed.size(); i++) {
                Organization org = listed.get(i).organization();
                out.add(new IslandApi.PlatformIsland(new IslandApi.OrganizationRef(org.slug(), org.name()),
                        views.get(i)));
            }
            return out;
        });
    }

    /**
     * Enrolls an island with a one-time token: on the first enrollment creates its service account, then replaces
     * its signing key and stores its encryption key. Sealed values for an earlier key stay stored but are no longer
     * sent, and the connections signed with the earlier key close.
     */
    public IslandApi.Enrolled enroll(IslandApi.Enroll body) {
        if (body == null) {
            throw invalidKey();
        }
        byte[] signingKey = IslandKeys.decodeKey(body.signingKey()).orElseThrow(IslandService::invalidKey);
        byte[] encryptionKey = IslandKeys.decodeKey(body.encryptionKey()).orElseThrow(IslandService::invalidKey);
        if (!IslandKeys.wellFormedToken(body.token())) {
            throw enrollmentInvalid();
        }
        IslandApi.Agent agent = body.agent() == null ? new IslandApi.Agent(null, null, null) : body.agent();
        String tokenHash = IslandKeys.tokenHash(body.token());
        return tx.inTransaction(() -> {
            Island island = store.tokenIsland(tokenHash).flatMap(store::island)
                    .orElseThrow(IslandService::enrollmentInvalid);
            PgIslandStore.Token token = store.openToken(tokenHash).orElseThrow(IslandService::enrollmentInvalid);
            store.useToken(token.id());
            Organization org = store.organization(island.organizationId()).orElseThrow();
            String actor = "trama-island:" + island.id();
            ServiceAccountKeys.Account account = island.serviceAccountId() == null
                    ? accounts.createAccount(org.id(), accountName(island), actor)
                    : accounts.account(island.serviceAccountId()).orElseThrow();
            List<String> revoked = accounts.revokeKeys(account, actor).stream().map(UUID::toString).toList();
            UUID keyId = accounts.addKey(account, signingKey, actor);
            String encryptionKeyId = IslandKeys.encryptionKeyId(encryptionKey);
            Map<String, Object> description = new LinkedHashMap<>();
            putAgent(description, "service.version", agent.version());
            putAgent(description, "os.type", agent.os());
            putAgent(description, "host.arch", agent.arch());
            store.enrolled(island.id(), account.id(), encryptionKey, encryptionKeyId,
                    (String) description.get("service.version"), description);
            Map<String, Object> detail = new HashMap<>(description);
            detail.put("keyId", keyId.toString());
            detail.put("encryptionKeyId", encryptionKeyId);
            audit(island, actor, "trama.island.enrolled", detail);
            if (!revoked.isEmpty()) {
                store.notify(island.id(), REVOKED, Map.of(REVOKED_KEYS, revoked));
            }
            return new IslandApi.Enrolled(new IslandApi.IslandRef(island.id(), island.name()),
                    new IslandApi.OrganizationRef(org.slug(), org.name()), account.id(), keyId);
        });
    }

    /** Stores an island's run reports; a run id already stored is skipped. */
    public void reportRuns(UUID serviceAccountId, JsonNode body) {
        Island island = enrolledIsland(serviceAccountId).orElseThrow(() -> new IslandRefused(403,
                "island_required", "Solo una isla informa ejecuciones."));
        List<PgIslandStore.Run> runs = RunReports.parse(body);
        tx.inTransaction(() -> store.insertRuns(island.id(), runs));
    }

    public Optional<Island> enrolledIsland(UUID serviceAccountId) {
        return serviceAccountId == null ? Optional.empty() : store.enrolledIsland(serviceAccountId);
    }

    /**
     * The remote config to send the island now; null when the island is gone. When run requests of the current plan
     * expired or have a reported run, first writes a plan version without them.
     */
    public RemoteConfig remoteConfig(UUID islandId) {
        return tx.inTransaction(() -> store.island(islandId)
                .map(island -> remoteConfig(island, sendablePlan(island).orElse(null)))
                .orElse(null));
    }

    /**
     * Makes the WebSocket connection the island's current one and tells the other pods; false if the island refuses
     * its key.
     */
    public boolean claim(UUID islandId, UUID connectionId, UUID keyId) {
        return tx.inTransaction(() -> claim(islandId, connectionId, keyId, WEBSOCKET));
    }

    private boolean claim(UUID islandId, UUID connectionId, UUID keyId, String transport) {
        if (!store.claim(islandId, connectionId, keyId, transport)) {
            return false;
        }
        store.notify(islandId, CONNECTED, Map.of(CONNECTION, connectionId.toString()));
        return true;
    }

    /** The connection id of an island's HTTP polls: one per island, so polls from any pod continue one session. */
    public static UUID pollConnection(UUID islandId) {
        return UUID.nameUUIDFromBytes(("trama-opamp-http:" + islandId).getBytes(StandardCharsets.UTF_8));
    }

    /**
     * One OpAMP message over plain HTTP. Claims the island for its poll connection unless that one is current, records
     * the message and answers it from the session state the previous poll stored; a waiting restart goes in the
     * answer and is cleared. Empty when the island refuses the key. A message with {@code agent_disconnect} changes
     * nothing, as a closed WebSocket, and gets a reply with the instance uid only.
     */
    public Optional<Opamp.ServerToAgent> poll(UUID islandId, UUID keyId, Opamp.AgentToServer message) {
        if (message.hasAgentDisconnect()) {
            return Optional.of(Opamp.ServerToAgent.newBuilder().setInstanceUid(message.getInstanceUid()).build());
        }
        UUID connection = pollConnection(islandId);
        return tx.inTransaction(() -> {
            PgIslandStore.Poll stored = store.poll(islandId, keyId).orElse(null);
            if (stored == null) {
                return Optional.empty();
            }
            boolean current = connection.equals(stored.connectionId());
            boolean claimed = current || claim(islandId, connection, keyId, HTTP);
            if (!claimed
                    || store.seen(islandId, connection, keyId, AgentReport.of(message)) != ConnectionState.CURRENT) {
                return Optional.empty();
            }
            OpampSession session = OpampSession.polled(current ? stored.state() : null);
            boolean restart = takeRestart(islandId, connection, keyId);
            Opamp.ServerToAgent reply = restart
                    ? session.replyWithRestart(message, () -> remoteConfig(islandId))
                    : session.reply(message, () -> remoteConfig(islandId));
            if (restart && !reply.hasCommand()) {
                LOG.infof("Island %s does not accept the restart command", islandId);
            }
            store.savePoll(islandId, session.state());
            return Optional.of(reply);
        });
    }

    /** Records an OpAMP message of the island's current connection; otherwise records nothing and says why. */
    public ConnectionState seen(UUID islandId, UUID connectionId, UUID keyId, AgentReport report) {
        return store.seen(islandId, connectionId, keyId, report);
    }

    public ConnectionState connectionState(UUID islandId, UUID connectionId, UUID keyId) {
        return store.connectionState(islandId, connectionId, keyId);
    }

    private RemoteConfig remoteConfig(Island island, PlanVersion plan) {
        List<UUID> ids = List.of(island.id());
        return config(island, plan, store.connections(ids).getOrDefault(island.id(), List.of()),
                store.boardServers(ids).get(island.id()));
    }

    private static RemoteConfig config(Island island, PlanVersion plan, List<PgIslandStore.Connection> connections,
            PgIslandStore.BoardServer boardServer) {
        return RemoteConfig.of(plan == null ? null : plan.document(),
                connections.stream().map(c -> new RemoteConfig.Sealed(c.name(), c.type(), c.sealed(),
                        c.encryptionKeyId())).toList(),
                boardServer == null ? null : new RemoteConfig.BoardServer(boardServer.runnerId(),
                        boardServer.sealed(), boardServer.encryptionKeyId()),
                island.encryptionKeyId());
    }

    private IslandView view(Island island) {
        return views(List.of(island)).get(0);
    }

    private List<IslandView> views(List<Island> islands) {
        if (islands.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = islands.stream().map(Island::id).toList();
        Map<UUID, PlanVersion> plans = store.currentPlans(ids);
        Map<UUID, List<PgIslandStore.Connection>> connections = store.connections(ids);
        Map<UUID, PgIslandStore.BoardServer> boards = store.boardServers(ids);
        Map<UUID, PgIslandStore.Run> lastRuns = store.lastRuns(ids);
        Instant now = Instant.now();
        return islands.stream().map(i -> {
            PlanVersion plan = plans.get(i.id());
            List<PgIslandStore.Connection> sealed = connections.getOrDefault(i.id(), List.of());
            PgIslandStore.BoardServer board = boards.get(i.id());
            String hash = plan == null ? null : config(i, plan, sealed, board).hashHex();
            return IslandView.of(i, plan, hash, sealed, board, lastRuns.get(i.id()), now);
        }).toList();
    }

    /** The stored plan with the requests that have no reported run and are less than a day old. */
    private PlanDocument.Plan pending(Island island, PlanVersion version) {
        return pending(island, PlanDocument.fromStored(version.document()));
    }

    private PlanDocument.Plan pending(Island island, PlanDocument.Plan plan) {
        Set<UUID> reported = store.reportedRequests(island.id(),
                plan.requests().stream().map(PlanDocument.Request::id).toList());
        return plan.pruned(reported::contains, Instant.now());
    }

    /** The current plan version, or a new one without the requests that are no longer pending. */
    private Optional<PlanVersion> sendablePlan(Island island) {
        Optional<PlanVersion> current = store.currentPlan(island.id());
        if (current.isEmpty()) {
            return current;
        }
        PlanDocument.Plan stored = PlanDocument.fromStored(current.get().document());
        PlanDocument.Plan plan = pending(island, stored);
        if (plan.requests().size() == stored.requests().size()) {
            return current;
        }
        int number = writePlan(island, current, plan, PLATFORM_ACTOR);
        audit(island, PLATFORM_ACTOR, "trama.island.plan.pruned",
                Map.of(NUMBER, number, "requests", stored.requests().size() - plan.requests().size()));
        return store.currentPlan(island.id());
    }

    private int writePlan(Island island, Optional<PlanVersion> current, PlanDocument.Plan plan, String actor) {
        int number = current.map(p -> p.number() + 1).orElse(1);
        store.insertPlan(island.id(), number, plan.render(number), actor);
        store.notify(island.id(), CONFIG);
        return number;
    }

    private IslandApi.Enrollment newToken(Island island, String actor) {
        store.revokeOpenTokens(island.id());
        String token = IslandKeys.newToken(random);
        Instant expiresAt = store.insertToken(island.id(), IslandKeys.tokenHash(token), TOKEN_TTL, actor);
        audit(island, actor, "trama.island.enrollment-token.created", Map.of("expiresAt", expiresAt.toString()));
        return new IslandApi.Enrollment(token, expiresAt);
    }

    private void changed(Island island, String actor, String action, Map<String, Object> detail) {
        audit(island, actor, action, detail);
        store.notify(island.id(), CONFIG);
    }

    private void audit(Island island, String actor, String action, Map<String, Object> detail) {
        Map<String, Object> all = new LinkedHashMap<>();
        all.put("islandId", island.id().toString());
        all.putAll(detail);
        accounts.audit(island.organizationId(), actor, action, island.name(), all);
    }

    private Organization organization(String slug) {
        return store.organization(slug).orElseThrow(() -> IslandRefused.notFound("not_found",
                "La organización no existe."));
    }

    private Island island(String slug, UUID id) {
        return store.island(organization(slug).id(), id).orElseThrow(() -> IslandRefused.notFound("not_found",
                "La isla no existe."));
    }

    /** {@code Isla <name>}; when a removed island's account holds that name, the island id's first 8 hex follow. */
    private String accountName(Island island) {
        String name = "Isla " + island.name();
        return accounts.nameTaken(island.organizationId(), name)
                ? name + " · " + island.id().toString().substring(0, 8)
                : name;
    }

    private static void currentKey(Island island, String encryptionKeyId) {
        if (encryptionKeyId == null || encryptionKeyId.isBlank()) {
            throw IslandRefused.invalid("encryptionKeyId es obligatorio.");
        }
        if (!encryptionKeyId.equals(island.encryptionKeyId())) {
            throw IslandRefused.conflict("stale_key",
                    "La isla cambió su clave de cifrado; hay que volver a cifrar el valor.");
        }
    }

    private static void sealed(String sealed) {
        boolean ok = sealed != null && sealed.length() <= MAX_SEALED && sealed.length() % 4 == 0
                && BASE64.matcher(sealed).matches();
        if (ok) {
            try {
                ok = Base64.getDecoder().decode(sealed).length >= MIN_SEALED_BYTES;
            } catch (IllegalArgumentException e) {
                ok = false;
            }
        }
        if (!ok) {
            throw IslandRefused.invalid("sealed debe ser una caja sellada en base64 estándar, de hasta 64 KiB.");
        }
    }

    private static String islandName(String name) {
        String clean = name == null ? "" : name.strip();
        if (clean.isEmpty() || clean.length() > MAX_ISLAND_NAME || clean.chars().anyMatch(Character::isISOControl)) {
            throw IslandRefused.invalid("El nombre debe tener entre 1 y 100 caracteres.");
        }
        return clean;
    }

    private static String connectionName(String name) {
        if (name == null || name.isEmpty() || name.length() > MAX_CONNECTION_NAME
                || name.chars().anyMatch(Character::isISOControl)) {
            throw IslandRefused.invalid("El nombre de la conexión debe tener entre 1 y 80 caracteres.");
        }
        return name;
    }

    private static void putAgent(Map<String, Object> description, String key, String value) {
        if (value != null && AgentReport.AGENT_TEXT.matcher(value).matches()) {
            description.put(key, value);
        }
    }

    private static IslandRefused noPlan() {
        return IslandRefused.notFound("no_plan", "La isla no tiene plan.");
    }

    private static IslandRefused invalidKey() {
        return IslandRefused.badRequest("invalid_key",
                "signingKey y encryptionKey deben ser claves de 32 bytes en base64url sin relleno.");
    }

    private static IslandRefused enrollmentInvalid() {
        return new IslandRefused(401, "enrollment_invalid", "El código de alta no es válido, ya se usó o venció.");
    }
}
