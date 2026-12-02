# Product plans

What an organization may use of a product, and how it pays for it. Code: `com.microboxlabs.miot.core.product` and `com.microboxlabs.miot.core.billing`. This service does not enforce limits. The product reads the plan and applies it.

The only product is `trama`.

## Plan in force

`GET /api/v1/orgs/{org}/products/{product}/plan`, any member (`org:read`). A sub-account answers its parent's plan.

The first match wins:

| Order | Source | `status` | `validUntil` |
|---|---|---|---|
| 1 | A platform owner's plan, with no end or an end in the future | `ACTIVE` | The plan's end |
| 2 | A subscription that is `ACTIVE` up to 3 days after its paid period, or `PAST_DUE` or `CANCELED` with its paid period not over | The subscription's status | End of the paid period |
| 3 | A trial not yet over | `TRIAL` | End of the trial |
| 4 | Nothing | `NONE` | null |

```json
{"product":"trama","status":"ACTIVE","offer":{"code":"PRO","name":"Pro"},
 "limits":{"members":1,"sharedBoards":20,"invitedReaders":50,"minRefreshSeconds":10},
 "features":{"platformConnection":true,"teams":false,"earlyAccess":false,"saml":false,
             "emailSupport":true,"prioritySupport":false,"invoice":false},
 "validUntil":"2027-01-01T12:00:00Z","trialEndsAt":null,
 "introUntil":"2027-03-01T12:00:00Z","introPrice":450,"source":"SUBSCRIPTION"}
```

| Field | Value |
|---|---|
| `status` | `NONE`, `TRIAL`, `ACTIVE`, `PAST_DUE`, `CANCELED` |
| `source` | `MANUAL`, `PROMO` (platform plan), `SUBSCRIPTION`, `TRIAL`; null with `NONE` |
| `offer`, `limits`, `features` | null with `NONE` |
| A limit of null | Unlimited |
| `trialEndsAt` | Set with `TRIAL` |
| `introUntil`, `introPrice` | Set while a discount code's introductory price applies |

## Offers

Table `miot_core.product_offer`. Prices are whole CLP with VAT. The annual price is a separate field.

| Code | Name | Monthly | Annual | `members` | `sharedBoards` | `invitedReaders` | `minRefreshSeconds` | Sold online |
|---|---|---|---|---|---|---|---|---|
| `STARTER` | Starter | 9990 | 99900 | 1 | 3 | 10 | 60 | yes |
| `PRO` | Pro | 19990 | 199900 | 1 | 20 | 50 | 10 | yes |
| `TEAM` | Equipo | 59990 | 599900 | 5 | null | null | 10 | yes |
| `ENTERPRISE` | Enterprise | null | null | null | null | null | null | no |

| Feature | STARTER | PRO | TEAM | ENTERPRISE |
|---|---|---|---|---|
| `platformConnection` | no | yes | yes | yes |
| `teams` | no | no | yes | yes |
| `earlyAccess` | no | no | yes | yes |
| `saml` | no | no | no | yes |
| `emailSupport` | no | yes | yes | yes |
| `prioritySupport` | no | no | yes | yes |
| `invoice` | no | no | no | yes |

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/v1/products/{product}/offers` | anyone, no token | Visible offers in display order. `Cache-Control: public, max-age=300` |
| `PUT /api/v1/platform/products/{product}/offers/{code}` | platform owner | Create or replace an offer |

**PUT body**

```json
{"name":"Pro","monthlyPrice":19990,"annualPrice":199900,
 "limits":{"members":1,"sharedBoards":20,"invitedReaders":50,"minRefreshSeconds":10},
 "features":{"platformConnection":true,"teams":false,"earlyAccess":false,"saml":false,
             "emailSupport":true,"prioritySupport":false,"invoice":false},
 "sortOrder":20,"visible":true,"purchasable":true}
```

Every limit and feature key is required. Unknown keys are refused. A limit is a non-negative integer or null. A purchasable offer needs `monthlyPrice`. A subscription keeps the price it was bought at.

## Platform plan

`PUT /api/v1/platform/orgs/{slug}/products/{product}/plan`, platform owner.

```json
{"offer":"TEAM","source":"PROMO","validUntil":"2027-01-31T00:00:00Z"}
```

`offer` is required. `source` is `MANUAL` (default) or `PROMO`. `validUntil` is optional and must be in the future. The response is the plan in force. Each PUT writes the audit event `product-plan.updated`.

## Subscriptions

Only holders of `billing:manage` use these endpoints: the organization's owners. Paths start with `/api/v1/orgs/{org}/products/{product}`. A sub-account answers 409 `not_top_level`.

| Method and path | Body | Answer |
|---|---|---|
| `POST /checkout` | `{offer, period, promoCode, payerEmail}` | 200 `{url}`: open it for the buyer |
| `GET /subscription` | | The live subscription, else the latest |
| `POST /subscription/cancel` | | The subscription, `CANCELED` |
| `POST /trial` | | 201, the plan in force |
| `POST /promo-codes/check` | `{code, offer}` | 200 `{code, offers, introPrice, introMonths}` |

`period` is `MONTHLY` (default) or `ANNUAL`. `payerEmail` defaults to the caller's email; the provider refuses the payment when the buyer's account has another email. A discount code applies only to `MONTHLY`.

At most one subscription per organization and product is `PENDING`, `ACTIVE` or `PAST_DUE`. A repeated checkout with the same offer, period, payer and code answers the same URL. A checkout with other values replaces a `PENDING` subscription. A `PENDING` subscription is canceled after 2 days (`miot.billing.pending-ttl`). With an `ACTIVE` or `PAST_DUE` one, checkout answers 409 `subscription_exists`: cancel first.

| Status | Meaning |
|---|---|
| `PENDING` | Created, not paid yet. No access |
| `ACTIVE` | First charge approved. Access until 3 days after `validUntil` when no renewal is reported |
| `PAST_DUE` | A renewal was rejected or the provider paused it. Access until `validUntil` |
| `CANCELED` | Canceled by the owner or the provider. Access until `validUntil` |

**GET /subscription**

```json
{"id":"…","product":"trama","status":"ACTIVE","offer":{"code":"PRO","name":"Pro"},"period":"MONTHLY",
 "currency":"CLP","amount":450,"listAmount":19990,"payerEmail":"…","validUntil":"…",
 "introPrice":450,"introChargesLeft":2,"introUntil":"…","checkoutUrl":null,
 "createdAt":"…","activatedAt":"…","canceledAt":null}
```

`amount` is what the provider charges now. `checkoutUrl` is set only while `PENDING`.

### Errors

Body `{"error": "<message>", "code": "<code>"}`.

| Status | `code` |
|---|---|
| 400 | `invalid_request` |
| 403 | `user_token_required` (not a person's token); other 403s have no body code |
| 404 | `organization_not_found`, `product_not_found`, `offer_not_found`, `subscription_not_found`, `promo_code_not_found` |
| 409 | `not_top_level`, `subscription_exists`, `trial_disabled`, `trial_used`, `trial_not_eligible`, `promo_code_exists` |
| 422 | `offer_not_purchasable`, `promo_code_invalid`, `billing_provider_rejected` (the message is the provider's reason) |
| 429 | `too_many_attempts` |
| 502 | `billing_provider_error` |
| 503 | `billing_unavailable` (provider not configured) |

## Trial

One per organization and product, for 14 days, with the limits of `PRO`. Refused with `trial_not_eligible` when the organization already paid a subscription. Off unless `MIOT_BILLING_TRIAL_ENABLED=true`.

## Discount codes

A code charges `introPrice` for `introMonths` monthly charges, then the offer's price. The service changes the amount at the provider after the last introductory charge. Codes are stored in upper case and compared without case.

| Method and path | Who |
|---|---|
| `POST /api/v1/platform/products/{product}/promo-codes` | platform owner |
| `GET /api/v1/platform/products/{product}/promo-codes` | platform owner |
| `POST /api/v1/platform/products/{product}/promo-codes/{code}/deactivate` | platform owner |

**Create the beta code**

```json
{"code":"BETA","offers":["STARTER","PRO","TEAM"],"introPrice":450,"introMonths":3,
 "maxRedemptions":100,"validFrom":null,"validUntil":"2027-03-31T00:00:00Z"}
```

`offers` must be sold online. `maxRedemptions` null means no cap. A checkout takes one redemption. Replacing or canceling a `PENDING` checkout gives it back. An organization uses a code once.

An unknown, expired, used-up or inactive code answers the same 422 `promo_code_invalid`. Each organization gets 10 code checks per hour, counted by each instance on its own (`miot.billing.promo.rate-limit`, `miot.billing.promo.rate-window`). Checkouts with a code count too.

## Provider notices

`POST /webhooks/billing/mercadopago`, public. The service checks the `x-signature` header with the webhook secret, queues the resource the notice names, and answers 200. A bad signature answers 401. Without full configuration it answers 503. A worker reads each queued resource from the provider's API and applies it. The notice body is never used to decide.

| Topic | Effect |
|---|---|
| `subscription_authorized_payment` | Approved charge with the expected amount and currency: `ACTIVE`, paid period extended. Other amount or currency: no access. Rejected charge: `PAST_DUE` |
| `subscription_preapproval` | Canceled at the provider: `CANCELED`. Paused: `PAST_DUE` |
| `payment` | Queues the subscription it belongs to |

Approved charges and `CANCELED` are final. A rejected charge older than the last approved one changes nothing. After the introductory charges, a charge at the offer's price is accepted even before the amount change is recorded. A failed read is retried up to 20 times, at most 6 hours apart. Queued notices are in `miot_core.billing_notice`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `MIOT_MERCADOPAGO_ACCESS_TOKEN` | empty | Provider access token |
| `MIOT_MERCADOPAGO_WEBHOOK_SECRET` | empty | Secret that signs notices |
| `MIOT_BILLING_BACK_URL` | empty | Where the provider sends the buyer after paying |
| `MIOT_MERCADOPAGO_BASE_URL` | `https://api.mercadopago.com` | Provider API |
| `MIOT_BILLING_TRIAL_ENABLED` | `false` | Offer the trial |

Without the token, the secret or the back URL, checkout answers 503 `billing_unavailable`, the webhook answers 503 and the workers do nothing. Other settings: `miot.billing.trial.days` (14, at least 1), `miot.billing.trial.offer` (`PRO`), `miot.billing.pending-ttl` (`P2D`), `miot.billing.notices.every` (10s), `miot.billing.intro-end.every` (5m), `miot.billing.pending-expiry.every` (1h).

In the provider's panel, set the webhook URL to `https://<public host>/webhooks/billing/mercadopago` and select the topics `subscription_preapproval`, `subscription_authorized_payment` and `payment`.

## Audit events

| Action | When |
|---|---|
| `product-plan.updated` | Platform plan set |
| `product-offer.updated` | Offer created or replaced |
| `promo-code.created`, `promo-code.deactivated` | Code changes |
| `product-trial.started` | Trial started |
| `subscription.checkout`, `subscription.canceled` | Owner actions |
| `subscription.activated`, `subscription.past-due`, `subscription.canceled-by-provider`, `subscription.amount-changed` | Provider events and the end of the introductory price |
