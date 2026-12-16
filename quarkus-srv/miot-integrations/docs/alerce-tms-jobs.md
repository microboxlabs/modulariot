# Alerce TMS arrival and delivery jobs

The modulith runs two async-job types on the `modulith` executor lane:

| Job type | Alerce call | Handler |
| --- | --- | --- |
| `alerce_arrival` | 4.7 trip arrival (login, then arrival) | `AlerceArrivalHandler` |
| `alerce_delivery` | 5.11 Diana Pocket `enviaOrden`, one POST per expedition | `AlerceDeliveryHandler` |

The producer enqueues them with `executor=modulith` and `correlationKey` = the service code. Chain
order applies across lanes: a later `executor=ecm` leg of the same chain is not claimable until these
legs are SUCCEEDED or CANCELLED.

## Payload

`alerce_arrival`:

| Field | Type | Required | Sent as |
| --- | --- | --- | --- |
| `serviceCode` | string | yes | `numero_servicio`, `numero_precinto` |
| `delegateCode` | string | yes | `delegacion` |
| `arrivalAt` | ISO-8601 date-time with offset | yes | `fecha_llegada` (`dd/MM/yyyy HH:mm` in the connection time zone) |
| `comment` | string | no | `Observaciones` |

`alerce_delivery`:

| Field | Type | Required | Sent as |
| --- | --- | --- | --- |
| `serviceCode` | string | yes | `datos.expedicion.hoja` |
| `truckLicensePlate` | string | yes | `repartidor`, and in the token |
| `deliveredAt` | ISO-8601 date-time with offset | yes | `fecha_inicio`, `fecha_fin` (`dd-MM-yyyy HH:mm:ss` in the connection time zone) |
| `expeditions` | list of `{code, number}` | yes, non-empty | `expedicion` = `code`, `envio` = `number` |

`code` and `number` may be strings or numbers. A missing or malformed field fails the job with
`retryable=false`.

Example:

```json
{
  "serviceCode": "1575536",
  "truckLicensePlate": "ABCD12",
  "deliveredAt": "2026-12-10T12:04:05-03:00",
  "expeditions": [{"code": 3527418, "number": "E-1"}, {"code": 3527419, "number": "E-2"}]
}
```

## Outcomes

| Case | `alerce_arrival` | `alerce_delivery` |
| --- | --- | --- |
| `fn_status_alerce.liquidated_alerce = 1` | SKIPPED | SKIPPED |
| `fn_status_alerce.arrival_alerce = 1` | SKIPPED | sent |
| Another `alerce_delivery` of the service completed a send, and this job is not a manual retry | — | SKIPPED |
| Accepted | SUCCEEDED: `code = OK`, or `involvedObject.respuesta = PARADA LLEGADA EFECTUADA` | SUCCEEDED: every expedition answered 2xx with `resultados.correcto = true` |
| Rejected, no acknowledgement, non-2xx, transport error, `fn_status_alerce` unreadable | FAILED, retryable | FAILED, retryable |
| Ledger unavailable during the duplicate check | — | FAILED, retryable |
| Invalid payload | FAILED, not retryable | FAILED, not retryable |

`fn_status_alerce.delivered_alerce` is not read. A retry of `alerce_delivery` resends every
expedition, including ones Alerce accepted on an earlier attempt.

Every HTTP call is in the job's HTTP trace (`attempt_history[].http`). Basic auth headers, `token`,
`auth_token`, `service_key` and the seed are replaced with `<redacted>`. The login response is masked in full.

## Connections

Each job uses one connection per tenant. Other connections of the same type are ignored. A handler is
not ready until some tenant has its connection.

| Job | Provider type | Marked by | Credential |
| --- | --- | --- | --- |
| `alerce_arrival` | `ALERCE_TMS` | `arrivalPath` metadata | `BASIC_AUTH` |
| `alerce_delivery` | `ALERCE_DIANA` | `orderPath` metadata | `ALERCE_DIANA_TOKEN` |

Metadata of both connections:

| Key | Required | Meaning |
| --- | --- | --- |
| `timeZone` | yes | IANA zone for the dates, for example `America/Santiago` |
| `statusConnectionId` | yes | `POSTGREST` connection that serves `fn_status_alerce` |
| `statusPath` | no | Default `rpc/fn_status_alerce` |

### `ALERCE_TMS`

Base URL: the Alerce adapter host.

| Key | Meaning |
| --- | --- |
| `tmsOrganization` | `organizacion` sent to the login |
| `loginPath` | Login path |
| `arrivalPath` | Arrival (4.7) path |

Credential: a **Basic** credential. `username` and `password` are the basic auth of login and arrival.

### `ALERCE_DIANA`

Base URL: the Diana Pocket host.

| Key | Meaning |
| --- | --- |
| `orderPath` | `enviaOrden` path |
| `delegation` | `delegacion` of `enviaOrden` and the token |
| `signerName` | `nombre_firmante` |
| `signerDocument` | `doc_firmante` |

Credential: an **Alerce Diana Token** credential (`ALERCE_DIANA_TOKEN`), created in Settings ›
Credentials. Editing it changes only the secrets you fill in.

| Field | Where | Meaning |
| --- | --- | --- |
| `username` | public config | Basic auth of Diana Pocket |
| `organization` | public config | `organizacion` of the request and the token |
| `password` | secret | Basic auth of Diana Pocket |
| `seed` | secret | Seed of the token |

The token is the MD5 hex of `<delegation>@<organization>#<service>|<truckLicensePlate>|<seed>`, where
the service is `enviaOrden` for this job.

## Production rollout

Before setting `integrationOutbox.alerce.executor=modulith` in production, enqueue a delivery in dev.
Confirm the `enviaOrden` acknowledgement and the HTTP trace in the jobs console.
