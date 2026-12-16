# Product usage

Products report usage counters per organization. Platform owners read them to set offer limits. Code: `com.microboxlabs.miot.core.usage`. Table: `miot_core.product_usage_report`.

## Reporting

`POST /api/v1/orgs/{org}/products/trama/usage`

```json
{
  "installation": "0b6f2c1e-6a1d-4d6e-9b0e-2f7a3c1d9e11",
  "appVersion": "0.4.1",
  "platform": "macos",
  "at": "2026-12-01T10:00:00Z",
  "counters": {"boards": 3, "connectionNodes": 5, "views.table": 2}
}
```

Returns `204`.

| Field | Rule |
|---|---|
| `installation` | 8 to 64 letters, digits and hyphens. A random id the installation keeps. |
| `appVersion` | 1 to 32 letters, digits, `.`, `+`, `-` |
| `platform` | 1 to 32 letters, digits, `.`, `_`, `-` |
| `at` | ISO-8601 date-time with an offset |
| `counters` | A JSON object. Every value is an integer from 0 to 1,000,000,000. |

Any other top-level field is refused.

| Counter key | Meaning |
|---|---|
| `boards` | Boards |
| `boardsWithQueries` | Boards with at least one query |
| `maxConnectionNodesPerBoard` | Largest number of connection nodes on one board |
| `connectionNodes` | Connection nodes |
| `viewNodes` | View nodes |
| `noteNodes` | Note nodes |
| `sharedBoards` | Shared boards |
| `minRefreshSeconds` | Shortest refresh interval |
| `sessionsWithAgent` | Sessions that used the agent |
| `prepSources` | Source nodes of data preparation |
| `prepSteps` | Step nodes of data preparation |
| `prepTables` | Table nodes of data preparation |
| `boardsReadingProject` | Boards with a query on the project's tables |
| `prepRuns` | Data preparation runs of the day |
| `prepRunSeconds` | Seconds those runs took |
| `prepRowsRead` | Rows those runs read |
| `prepReadMb` | MB those runs read |
| `prepStoredMb` | MB those runs wrote |
| `views.<kind>` | View nodes of one kind. `<kind>` is a letter, then up to 31 letters, digits, `_`, `-`. 32 kinds at most. |

Other counter keys are dropped. A value that is not an integer in range refuses the whole report.

| Rule | Value |
|---|---|
| Caller | A member of the organization (`org:read`), signed in as a person. API keys and M2M tokens get 403. |
| Stored | One row per user, installation and UTC day of receipt. A later report that day replaces it. |
| Body size | 8192 bytes at most (`miot.products.usage.max-body-bytes`) |
| Rate limit | 30 calls per person per hour, counted by each instance on its own (`miot.products.usage.rate-limit`, `miot.products.usage.rate-window`) |

## Never collected

Board content, query text, connection names, hosts, row data, and any other string. The only strings stored are the four fixed fields, each limited to the formats above.

## Reading

`GET /api/v1/platform/products/trama/usage?from=YYYY-MM-DD&to=YYYY-MM-DD`, platform owners only.

`from` and `to` are UTC days of receipt, both included. Default: the 30 days before today, and today. 366 days at most.

```json
{
  "product": "trama",
  "from": "2026-11-01",
  "to": "2026-12-01",
  "organizations": [
    {
      "slug": "acme",
      "name": "Acme",
      "reports": [
        {"userId": "…", "installation": "…", "appVersion": "0.4.1", "platform": "macos",
         "reportedAt": "2026-12-01T10:00:00Z", "reportDay": "2026-12-01", "counters": {"boards": 3}}
      ]
    }
  ]
}
```

Each organization lists the latest report of each user and installation in the range. The organization's plan is not included.

## Errors

Errors carry `{"error": "...", "code": "..."}`.

| Status | `code` | When |
|---|---|---|
| 400 | `payload_too_large` | The body is over the size limit |
| 400 | `body_invalid` | The body is missing, not JSON, or not an object |
| 400 | `field_unknown` | A top-level field other than the five above |
| 400 | `field_invalid` | A fixed field is missing or does not match its format |
| 400 | `counter_invalid` | `counters` is not an object, or a value is not an integer in range |
| 400 | `range_invalid` | `from` or `to` is not a date, `from` is after `to`, or the range is too long |
| 403 | `user_token_required` | The caller is a member but not a person |
| 403 | | Not a member, or not a platform owner |
| 429 | `rate_limited` | Too many calls |
