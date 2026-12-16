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

## Connection

One `ALERCE_TMS` connection per tenant, marked by the `orderPath` metadata key. Other `ALERCE_TMS`
connections are ignored. The handlers are not ready until some tenant has one.

Base URL: the Alerce adapter host. Metadata:

| Key | Required | Meaning |
| --- | --- | --- |
| `tmsOrganization` | yes | `organizacion` sent to the login |
| `loginPath` | yes | Login path |
| `arrivalPath` | yes | Arrival (4.7) path |
| `orderPath` | yes | `enviaOrden` path |
| `orderOrganization` | yes | `organizacion` of `enviaOrden` and the token |
| `orderDelegation` | yes | `delegacion` of `enviaOrden` and the token |
| `signerName` | yes | `nombre_firmante` |
| `signerDocument` | yes | `doc_firmante` |
| `timeZone` | yes | IANA zone for the dates, for example `America/Santiago` |
| `statusConnectionId` | yes | `POSTGREST` connection that serves `fn_status_alerce` |
| `statusPath` | no | Default `rpc/fn_status_alerce` |

Credential profile: create it in Settings › Credentials with the **Alerce TMS** type. It is stored as
`BASIC_AUTH` with `provider = alerce_tms` in the public config. Editing it changes only the secrets you fill in.

| Field | Where | Meaning |
| --- | --- | --- |
| `username` | public config | Basic auth of login and arrival |
| `password` | secret | Basic auth of login and arrival |
| `orderUsername` | public config | Basic auth of `enviaOrden` |
| `orderPassword` | secret | Basic auth of `enviaOrden` |
| `orderSeed` | secret | Seed of the `enviaOrden` token |

The `enviaOrden` token is the MD5 hex of `<orderDelegation>@<orderOrganization>#enviaOrden|<truckLicensePlate>|<orderSeed>`.

## Production rollout

Before setting `integrationOutbox.alerce.executor=modulith` in production, enqueue a delivery in dev.
Confirm the `enviaOrden` acknowledgement and the HTTP trace in the jobs console.
