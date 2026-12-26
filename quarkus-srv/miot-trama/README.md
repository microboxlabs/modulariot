# Trama islands

An island is an agent that runs Trama recipes in an organization's network or on platform servers. This module enrolls islands, stores their plans and sealed connection values, sends both over OpAMP and stores the runs they report.

## App endpoints

Paths are under `/api/v1/orgs/{organizationId}/trama/islands`. `GET` needs `trama:islands.view`; every other method needs `trama:islands.manage`.

| Request | Answer | Notes |
|---|---|---|
| `GET /` | `200 {items}` | |
| `POST /` `{name, placement}` | `201 {island, enrollment}` | `enrollment` is null for `MICROBOXLABS_CLOUD` |
| `GET /{id}` | `200` island | |
| `DELETE /{id}` | `204` | Revokes the keys, disables the service account, closes the connection |
| `POST /{id}/enrollment` | `201 {token, expiresAt}` | `CUSTOMER_NETWORK` only. Revokes earlier open tokens. Valid 7 days |
| `GET /{id}/plan` | `200 {number, hash, document, createdAt, createdBy}` | |
| `PUT /{id}/plan` `{document}` | `200 {number, hash}` | Pending run requests of recipes still in `document` carry over. Numbers are stored with the digits sent |
| `POST /{id}/run-requests` `{recipe}` | `202 {requestId, number}` | Adds the request to a new plan version. A request is removed once its run is reported or after 24 hours |
| `PUT /{id}/connections/{name}` `{type, sealed, encryptionKeyId}` | `204` | |
| `DELETE /{id}/connections/{name}` | `204` | |
| `PUT /{id}/board-server` `{runnerId, sealed, encryptionKeyId}` | `204` | |
| `DELETE /{id}/board-server` | `204` | |
| `GET /{id}/runs?limit=&before=&beforeId=` | `200 {items}` | Newest first, by `startedAt`, then `id`. `limit` 1–200, default 50. For the next page, pass the last item's `startedAt` as `before` and its `id` as `beforeId`. `before` alone returns the runs that started earlier |
| `POST /{id}/restart` | `202` | `409 offline` when the island was not seen in the last 90 s |

`hash` is the hash of the remote config the island should hold. Compare it with `plan.appliedHash` in the island. `online` is true when an OpAMP message arrived in the last 90 s, over either transport. `transport` is `websocket` or `http`: how the island last connected, null before it did.

The routes answer CORS for the origins in `miot.billing.checkout.origins` (`CheckoutCors` in miot-core).

## Island and staff endpoints

| Request | Caller | Answer |
|---|---|---|
| `POST /api/v1/trama/islands/enroll` `{token, signingKey, encryptionKey, agent}` | anyone with a token | `200 {island, organization, serviceAccountId, keyId}` |
| `POST /api/v1/trama/islands/runs` `{runs}` | island | `204`. A run id already stored is skipped |
| WebSocket `/api/v1/trama/opamp` | island | OpAMP |
| `POST /api/v1/trama/opamp` | island | OpAMP over plain HTTP, see below |
| `GET /api/v1/platform/trama/islands?placement=&status=` | staff | `200 {items: [{organization, island}]}` |
| `POST /api/v1/platform/orgs/{slug}/trama/islands/{id}/enrollment` | staff | `201 {token, expiresAt}`, `MICROBOXLABS_CLOUD` only |

An island signs its requests with an EdDSA JWT; see "Signing keys" in `miot-core/docs/organization-access.md`. Staff are platform owners: users whose email is in `miot.platform.owner-emails` or who hold the platform `OWNER` role, and whose account is active. Islands post findings to `POST /api/v1/orgs/{organizationId}/integrations/events` (miot-integrations).

## Errors

The body is `{"error": "<message>", "code": "<code>"}`. A 401 or 403 from the HTTP policy or a missing permission has no `code`.

| Status | Codes |
|---|---|
| 400 | `invalid_request`, `invalid_plan`, `invalid_key`, `invalid_runs`, `unknown_recipe` |
| 401 | `enrollment_invalid` |
| 403 | `island_required`, `platform_owner_required` |
| 404 | `not_found`, `no_plan` |
| 409 | `name_taken`, `stale_key`, `offline`, `too_many_requests`, `managed_install`, `customer_install`, `conflict` |

## OpAMP

| Item | Value |
|---|---|
| Upgrade | Needs an island's EdDSA JWT. An API key of its service account gets `401` |
| Frame | Binary message: byte `0x00`, then a protobuf `AgentToServer` or `ServerToAgent` |
| Server capabilities | `AcceptsStatus`, `OffersRemoteConfig`, `AcceptsEffectiveConfig` |
| Remote config | `plan.json` and `connections.json`. Hash: SHA-256 of the plan bytes, `0x00`, the connections bytes |
| Full state | `ReportFullState` when the first message, or the message after a skipped sequence number, lacks the agent description or another part of the state the island reports: health, effective config, remote config status |
| Stored | `last_seen_at`, description, health, `effective.json`, remote config status. NUL characters are removed |
| Not stored | A `service.version` that is not 1–100 printable ASCII characters, a config hash that is not 32 bytes, an `effective.json` over 256 KiB, not an object or with NUL |
| Restart | `Restart` command, only to islands that report `AcceptsRestartCommand`. A request sets `restart_requested_at`. The first reply built after it carries the command and clears it: the one the pod holding the WebSocket sends on the notice, or the reply to the island's next message on either transport. Only the island's current connection, signed with its current key, clears it. A restart waiting over 2 minutes is cleared and not sent |
| Close `1000 replaced` | The island opened a newer connection, on any pod |
| Close `1008 revoked` | The island was deleted or enrolled again, its organization was deactivated, its service account was disabled or deleted, or the connection's signing key was revoked |

`connections.json` holds only values sealed for the island's current encryption key. A `PUT` with another `encryptionKeyId` answers `409 stale_key`.

The island row stores the id of the island's current connection: the last one opened with a signing key the island accepts, or the island's HTTP poll connection. The platform closes any other connection of the island at its next message or push.

Changes send a `pg_notify` on `miot_trama_islands` with `{"island", "event"}`. Events: `config`, `restart`, `revoked`, `connected`. A `revoked` notice with `keys` closes only the connections signed with those keys. A `connected` notice carries the new `connection` id. Each pod listens on one connection and acts on the islands connected to it.

### OpAMP over plain HTTP

For networks that block WebSocket. Each POST is one message of the island.

| Item | Value |
|---|---|
| Request | `POST /api/v1/trama/opamp`, the island's EdDSA JWT, `Content-Type: application/x-protobuf`, body: one `AgentToServer` without the header byte |
| `200` | `application/x-protobuf`, one `ServerToAgent` without the header byte |
| `400` | A `ServerToAgent` with `error_response` `BadRequest`: the body is not an `AgentToServer`, or `instance_uid` does not have 16 bytes |
| `401` | Empty body. Same cases that refuse the WebSocket upgrade or close it with `1008` |
| `413`, `415` | Body over 1 MiB, read up to the first byte past the limit; another content type |
| Claim | A poll makes the island's poll connection current. An open WebSocket of the island closes with `1000 replaced`. The poll connection id is one per island, so polls on any pod continue one session |
| Session | The row's `poll_*` columns hold what a WebSocket session keeps in memory, except the sent config hash. A claim by either transport clears them. A message with another `instance_uid` clears the reported config hash |
| Config | Every reply carries it while the island's last reported config hash is not the current one. Never pushed |
| Restart | A waiting restart makes the reply the `Restart` command alone, if the island accepts it |
| `agent_disconnect` | Reply with the instance uid only. Nothing is claimed, recorded or cleared, as when a WebSocket closes |

## Configuration

| Property | Default | Effect |
|---|---|---|
| `miot.component.trama.enabled` | `miot.component.all.enabled` | At build, includes the beans. At run, adds `db/migration/trama` and starts the notice listener |
| `miot.iam.key-assertion.audiences` (`MIOT_IAM_KEY_ASSERTION_AUDIENCES`) | unset | Accepted `aud` values of island JWTs, comma-separated. Unset refuses every island JWT |
| `quarkus.http.auth.permission.trama-enroll.*` | permit | Lets `/api/v1/trama/islands/enroll` through without identity |
| `quarkus.websockets-next.server.max-frame-size`, `.max-message-size` | `1048576` in miot-cli | Largest OpAMP frame and message an island sends. Vert.x defaults are 64 KiB and 256 KiB |

## Tables

Schema `miot_trama`, migrations `V0.15.x`.

| Table | Rows |
|---|---|
| `island` | One per island: placement, status, service account, encryption key, last OpAMP report, OpAMP connection and transport, HTTP poll session, waiting restart, soft delete |
| `island_enrollment_token` | SHA-256 of each one-time token, with expiry, use and revocation |
| `island_plan_version` | Every plan version. The highest number is current |
| `island_connection` | Sealed connection values by name, with the key id they were sealed for |
| `island_board_server` | The sealed board-server value |
| `island_run` | Reported runs, by run id |

Signing keys are in `miot_iam.iam_service_account_key` (core `V0.1.36`). Changes write `miot_iam.iam_audit_event` rows with actions `trama.island.*`.

## Tests

| Test | Needs |
|---|---|
| `PlanDocumentTest`, `RemoteConfigTest`, `IslandKeysTest`, `RunReportsTest`, `OpampSessionTest` | Nothing |
| `IslandsApiTest` | PostgreSQL: devservices, or `-Dquarkus.devservices.enabled=false` with `quarkus.datasource.*` set to a scratch database |

```bash
./mvnw -pl miot-core,miot-trama -am test -Dtest='IslandsApiTest' -Dsurefire.failIfNoSpecifiedTests=false
```

Never point `IslandsApiTest` at a shared database.
