# Product plans

An organization's tier of a product, and what that tier allows. Code: `com.microboxlabs.miot.core.product`. Table: `miot_core.organization_product_plan`, one row per organization and product.

The only product is `trama`. This service does not enforce limits. The product reads the plan and applies it.

## Model

| Field | Values |
|---|---|
| `tier` | `FREE`, `STANDARD`, `MAX`, `ENTERPRISE` |
| `source` | `DEFAULT`, `PROMO`, `MANUAL`, `PAYMENT` |
| `validUntil` | An instant, or null for no end |

| Case | Answer |
|---|---|
| No row | `FREE`, source `DEFAULT` |
| `validUntil` in the past | `FREE`, source `DEFAULT`, `validUntil` null |
| Sub-account | Its parent's plan |

## Trama tiers

A null limit is unlimited.

| Limit | FREE | STANDARD | MAX | ENTERPRISE |
|---|---|---|---|---|
| `members` | 1 | 1 | 5 | null |
| `boards` | 3 | 30 | null | null |
| `nodesPerBoard` | 5 | 25 | 100 | null |
| `minRefreshSeconds` | 60 | 10 | 10 | null |
| `sharedBoards` | 1 | 10 | null | null |
| `invitedReaders` | 3 | 25 | null | null |

| Feature | FREE | STANDARD | MAX | ENTERPRISE |
|---|---|---|---|---|
| `platformConnection` | no | yes | yes | yes |
| `teams` | no | no | yes | yes |
| `earlyAccess` | no | no | yes | yes |
| `saml` | no | no | no | yes |

Override any value with `miot.products.trama.<tier>.<name>`, where the name is the kebab-case form of the field. A limit also takes `unlimited`. The application does not start with a negative or non-numeric limit.

| Example | Effect |
|---|---|
| `miot.products.trama.free.boards=5` | FREE allows 5 boards |
| `miot.products.trama.standard.shared-boards=unlimited` | STANDARD shares without limit |
| `miot.products.trama.max.saml=true` | MAX gets SAML |

## API

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/v1/orgs/{org}/products/trama/plan` | member (`org:read`) | The plan in force, its limits and features |
| `PUT /api/v1/platform/orgs/{slug}/products/trama/plan` | platform owner | Set a top-level organization's plan |

**GET response**

```json
{"product":"trama","tier":"FREE","source":"DEFAULT","validUntil":null,
 "limits":{"members":1,"boards":3,"nodesPerBoard":5,"minRefreshSeconds":60,"sharedBoards":1,"invitedReaders":3},
 "features":{"platformConnection":false,"teams":false,"earlyAccess":false,"saml":false}}
```

**PUT body**

```json
{"tier": "MAX", "source": "PROMO", "validUntil": "2027-01-31T00:00:00Z"}
```

`tier` is required. `source` defaults to `MANUAL`. `validUntil` is optional and must be in the future. The response is the same as the GET. Each PUT writes the audit event `product-plan.updated` with the product, previous tier, tier, source and `validUntil`.

| Status | When |
|---|---|
| 400 | Missing or unknown `tier`, unknown `source`, `validUntil` not ISO-8601 or not in the future |
| 403 | GET: not a member. PUT: not a platform owner, including the organization's owner and admins |
| 404 | Unknown organization or product |
| 409 | PUT on a sub-account |
