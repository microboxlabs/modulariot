# Alerce TMS arrival job and Diana Pocket delivery

| Alerce call | How it runs |
| --- | --- |
| 4.7 trip arrival (login, then arrival) | `alerce_arrival` job, `AlerceArrivalHandler` |
| 5.11 Diana Pocket `enviaOrden` | `integration_event_dispatch` job through an event binding, one per expedition. See [Delivery](#delivery-511) |

The producer enqueues `alerce_arrival` with `executor=modulith` and `correlationKey` = the service code.
Chain order applies across lanes: a later `executor=ecm` leg of the same chain is not claimable until this
leg is SUCCEEDED or CANCELLED.

## Payload

`alerce_arrival`:

| Field | Type | Required | Sent as |
| --- | --- | --- | --- |
| `serviceCode` | string | yes | `numero_servicio`, `numero_precinto` |
| `delegateCode` | string | yes | `delegacion` |
| `arrivalAt` | ISO-8601 date-time with offset | yes | `fecha_llegada` (`dd/MM/yyyy HH:mm` in the connection time zone) |
| `comment` | string | no | `Observaciones` |

Example:

```json
{
  "serviceCode": "1575536",
  "delegateCode": "SCL",
  "arrivalAt": "2026-12-10T12:30:00-03:00",
  "comment": "sin novedad"
}
```

A missing or malformed field fails the job with `retryable=false`.

## Outcomes

| Case | Outcome |
| --- | --- |
| `fn_status_alerce.liquidated_alerce = 1` or `arrival_alerce = 1` | SKIPPED |
| `code = OK`, or `involvedObject.respuesta = PARADA LLEGADA EFECTUADA` | SUCCEEDED |
| Rejected, non-2xx, transport error, `fn_status_alerce` unreadable | FAILED, retryable |
| Invalid payload | FAILED, not retryable |

Every HTTP call is in the job's HTTP trace (`attempt_history[].http`). Basic auth headers, `auth_token` and
`service_key` are replaced with `<redacted>`. The login response is masked in full.

## Connection

One active `ALERCE_TMS` connection per tenant whose metadata has `arrivalPath`. Other `ALERCE_TMS`
connections are ignored. The handler is not ready until some tenant has one.

Base URL: the Alerce adapter host. Credential: a **Basic** credential for login and arrival.

| Key | Required | Meaning |
| --- | --- | --- |
| `tmsOrganization` | yes | `organizacion` sent to the login |
| `loginPath` | yes | Login path |
| `arrivalPath` | yes | Arrival (4.7) path |
| `timeZone` | yes | IANA zone for `fecha_llegada`, for example `America/Santiago` |
| `statusConnectionId` | yes | `POSTGREST` connection that serves `fn_status_alerce` |
| `statusPath` | no | Default `rpc/fn_status_alerce` |

## Delivery (5.11)

The producer enqueues one `integration_event_dispatch` job per expedition. A binding on that event maps the
context to the `enviaOrden` payload of a `CUSTOM_HTTP` connection made from a template.

Templates have no helpers, so the producer sends the context ready to copy: the delivery time already in
`dd-MM-yyyy HH:mm:ss` and Chile time, and expedition codes as text. The producer also skips liquidated
services and gives each expedition its own dedupe key; the dispatch job sends what it is given.

| Piece | Setting |
| --- | --- |
| Binding `eventType` | `delivery.expedition_delivered`, no scope |
| Operation | `POST` to the `enviaOrden` path |
| Credential | **Alerce Diana Token** (`ALERCE_DIANA_TOKEN`) |
| Binding fields | `delegacion`, `repartidor`, `datos.expedicion.*`; signer and delegation as literals |
| Blank fields | `latitud`, `longitud`, `incidencia`, `incidencia_texto`, `temperatura`, `num_documentos_entrega`: map to an unset path with default `""`; the ECM sends them blank |
| Binding `responseConditions` | `{"success": {"response.resultados.correcto": true}}` |

The Alerce Diana Token credential holds `username` and `organization` (public config) and `password` and
`seed` (secret). On every request it sends basic auth and adds two body fields:

| Field | Value |
| --- | --- |
| `organizacion` | The credential's organization |
| `token` | MD5 hex of `<delegacion>@<organizacion>#<service>\|<repartidor>\|<seed>`; the service is the last segment of the request URL path |

The body must be a JSON object with `delegacion` and `repartidor`; they are sent trimmed, as signed. The HTTP
trace masks the token in the request, and the token, seed and password anywhere in the response.

## Production rollout

Before setting `integrationOutbox.alerce.executor=modulith` in production, run an arrival and a delivery in
dev. Confirm the acknowledgements and the HTTP traces in the jobs console.
