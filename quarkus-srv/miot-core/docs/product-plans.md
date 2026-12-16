# Product plans

What an organization may use of a product, and how it pays for it. Code: `com.microboxlabs.miot.core.product` and `com.microboxlabs.miot.core.billing`. This service does not enforce limits. The product reads the plan and applies it.

Products are rows of `miot_core.product`. The seeded product is `trama`. An `ARCHIVED` product is not sold: its public offers, checkout, trial and code redemption answer 404 `product_not_found`. Its plans and subscriptions stay.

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

Table `miot_core.product_offer` holds limits and features. Prices are rows of `miot_core.product_price`: one active price per offer, currency and period (`MONTHLY`, `ANNUAL`), with the providers that sell it (`["MERCADOPAGO"]`). Amounts are whole units with VAT. A changed price is a new row; the old row stays, inactive. Checkout charges the active price in the offer's currency.

The public offers endpoint takes `currency`, `monthlyPrice` and `annualPrice` from the active prices in the offer's currency. Writes copy those two prices to `product_offer.monthly_price` and `annual_price`, which the previous application version reads.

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
| `PUT /api/v1/platform/products/{product}/offers/{code}` | platform owner | Create or replace an offer and its prices in its currency |

The platform endpoints for products, prices, coupons and customers are in [Platform endpoints](#platform-endpoints).

**PUT body**

```json
{"name":"Pro","monthlyPrice":19990,"annualPrice":199900,
 "limits":{"members":1,"sharedBoards":20,"invitedReaders":50,"minRefreshSeconds":10},
 "features":{"platformConnection":true,"teams":false,"earlyAccess":false,"saml":false,
             "emailSupport":true,"prioritySupport":false,"invoice":false},
 "sortOrder":20,"visible":true,"purchasable":true}
```

Every limit and feature key is required. Unknown keys are refused. A limit is a non-negative integer or null. A purchasable offer needs `monthlyPrice`. A null price deactivates that period. A subscription keeps the price it was bought at.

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
| `POST /checkout-sessions` | `{offer, period, promoCode}` | 201 `{id, expiresAt}`: give `id` to the payment page |
| `GET /subscription` | | The live subscription, else the latest |
| `POST /subscription/cancel` | | The subscription, `CANCELED` |
| `POST /subscription/change` | `{offer, period}` | Schedules a downgrade. The subscription |
| `POST /subscription/change/cancel` | | Removes the scheduled downgrade. The subscription |
| `POST /trial` | | 201, the plan in force |
| `POST /promo-codes/check` | `{code, offer}` | 200 `{code, offers, introPrice, introMonths}` |

`period` is `MONTHLY` (default) or `ANNUAL`. A discount code applies only to `MONTHLY`.

At most one subscription per organization and product is `PENDING`, `ACTIVE` or `PAST_DUE`. While one exists, a checkout session is an upgrade; see [Change of plan](#change-of-plan).

### Change of plan

The charge amount of an offer is its list price for a period. A change is an upgrade when the target's charge amount is greater than the subscription's list amount, or when the period goes from `MONTHLY` to `ANNUAL`. Otherwise it is a downgrade.

| Case | Answer |
|---|---|
| Same offer and period | 409 `subscription_exists` |
| Subscription `PENDING` (checkout not confirmed) | 409 `subscription_exists` |
| Subscription `PAST_DUE` | 409 `subscription_not_active` |
| `ANNUAL` to `MONTHLY` | 422 `period_change_unsupported` |
| Checkout session for a downgrade | 409 `change_not_upgrade` |
| Checkout session for an upgrade with `promoCode` | 422 `promo_code_invalid` |
| `subscription/change` for an upgrade | 409 `change_requires_payment` |

**Upgrade.** Open a checkout session with `{offer, period}`. The session stores a credit: the last approved charge × time left until `validUntil` ÷ the period's length, rounded down, between 0 and that charge. A subscription with no approved charge has no credit. The first amount is the list amount less the credit, raised to the minimum charge. Paying creates a new subscription for the first amount, cancels the old one at Mercado Pago and gives the new offer at once. The new subscription records the first amount as an introductory price for one charge; after that charge the amount at Mercado Pago becomes the list amount. The old subscription becomes `CANCELED` with `validUntil` set to the payment time, and any scheduled downgrade is removed. If Mercado Pago does not cancel the old subscription, the request still answers `ACTIVE`; the worker retries the cancellation with the notice backoff (kind `REPLACED` in `miot_core.billing_notice`) and logs each failure at `ERROR`. When the subscription was canceled or replaced after the session opened, paying answers 409 `session_outdated`.

**Downgrade.** `POST /subscription/change` `{offer}` changes the amount at Mercado Pago now; it applies from the next charge. `period` is optional and defaults to the subscription's. The offer, limits and features stay until a charge at the new amount, billed after the change, is approved. Then the subscription takes the new offer. Scheduling again replaces the change. `POST /subscription/change/cancel` sets the amount back to the list amount. Canceling the subscription removes the change. A scheduled change ends an introductory price: the next charge is the new offer's list price, and removing the change does not restore the introductory price.

A smaller plan deletes and blocks nothing. The product applies the new limits.

### Card checkout

The product's web page collects the card with the provider's card form and pays the session. A session lives 15 minutes; a new one for the same organization and product replaces the open one. Only the SHA-256 of `id` is stored (`miot_core.checkout_session`).

These paths start with `/api/v1/products/{product}/checkout-sessions/{id}` and need no token. CORS is allowed only for `MIOT_BILLING_CHECKOUT_ORIGINS`, without credentials; the same applies to `GET /api/v1/products/{product}/offers`. The account page calls these with a bearer token and the same CORS rule, with `Authorization` allowed: `GET /api/v1/me/scopes`, `POST /api/v1/me/organizations`, and under `/api/v1/orgs/{org}/products/{product}`: `GET plan`, `GET subscription`, `POST subscription/cancel`, `POST subscription/change`, `POST subscription/change/cancel`, `POST checkout-sessions`, `POST promo-codes/check`, `POST trial`. Preflights need no token; 401 and 403 answers carry the CORS headers. `intro` is the amount of the first `months` monthly charges; a session with a code and `ANNUAL` is refused with 422 `promo_code_invalid`.

| Method and path | Body | Answer |
|---|---|---|
| `GET` | | `{status, organization:{name}, offer:{code,name,description}, period, currency, listAmount, firstAmount, intro:{amount,months}\|null, promoCode, payerEmail, publicKey, locale, change:{from:{code,name}, credit}\|null}` |
| `POST /pay` | `{cardToken, payerEmail, paymentMethodId, issuerId, identification}` | `{status}`: `ACTIVE` |

The platform saves a `PENDING` subscription before sending the card token to Mercado Pago. Authorization makes it `ACTIVE` for three days (`miot.billing.first-charge-grace`). The first approved charge sets `validUntil` for the paid period. When Mercado Pago does not authorize the card, the request returns 422 `card_rejected`. When Mercado Pago refuses the request (400 or 422), it returns 422 `charge_rejected`. Both leave the session open.

If the request fails before authorization, the platform releases the reservation and the buyer can retry. When the authorization result is unknown, the request returns 502 `billing_provider_error`. The worker and provider notices can finish the payment even after the session expires. A retry checks for the original authorization. While it remains unconfirmed, retrying or canceling returns 409 `checkout_pending`. The platform blocks new authorizations for that organization and product until the attempt is resolved.

`firstAmount` is charged today and `listAmount` from then on. `change` is set for an upgrade.

Other errors are 404 `session_not_found` (unknown or expired), 409 `session_used` (already paid), 409 `session_outdated` (the price or the subscription changed), and 429 `too_many_attempts` (five attempts per session). `miot.billing.checkout.address-rate-limit` sets the per-address limit per minute. `miot.billing.checkout.session-rate-limit` sets the per-session limit per 10 minutes. A paid session remains readable for one day.

| Status | Meaning |
|---|---|
| `PENDING` | Authorization is pending. Redirect checkouts expire after `miot.billing.pending-ttl` (two days by default) |
| `ACTIVE` | Authorized on the card. Before the first approved charge, access until `validUntil`; after it, until 3 days after `validUntil` when no renewal is reported |
| `PAST_DUE` | A charge was rejected or the provider paused it. Access until `validUntil`; none when no charge was ever approved |
| `CANCELED` | Canceled by the owner or the provider. Access until `validUntil` |

**GET /subscription**

```json
{"id":"…","product":"trama","status":"ACTIVE","offer":{"code":"PRO","name":"Pro"},"period":"MONTHLY",
 "currency":"CLP","amount":450,"listAmount":19990,"payerEmail":"…","validUntil":"…",
 "introPrice":450,"introChargesLeft":2,"introUntil":"…",
 "createdAt":"…","activatedAt":"…","canceledAt":null,
 "scheduledChange":{"offer":{"code":"STARTER","name":"Starter"},"amount":9990,"effectiveAt":"…"}}
```

`amount` is what the provider charges at the next charge. `scheduledChange` is null without a scheduled downgrade; `effectiveAt` is the end of the paid period.

### Errors

Body `{"error": "<message>", "code": "<code>"}`.

| Status | `code` |
|---|---|
| 400 | `invalid_request` |
| 403 | `user_token_required` (not a person's token); other 403s have no body code |
| 404 | `organization_not_found`, `product_not_found`, `offer_not_found`, `subscription_not_found`, `promo_code_not_found`, `coupon_not_found` |
| 409 | `not_top_level`, `subscription_exists`, `subscription_not_active`, `change_not_upgrade`, `change_requires_payment`, `session_outdated`, `plan_exists`, `trial_disabled`, `trial_used`, `trial_not_eligible`, `promo_code_exists`, `product_exists` |
| 422 | `offer_not_purchasable`, `period_change_unsupported`, `promo_code_invalid`, `amount_below_minimum`, `card_rejected`, `charge_rejected`, `billing_provider_rejected` (the message is the provider's reason) |
| 429 | `too_many_attempts` |
| 502 | `billing_provider_error` |
| 503 | `billing_unavailable` (provider not configured) |

## Trial

One per organization and product, for 14 days, with the limits of `PRO`. Refused with `trial_not_eligible` when the organization already paid a subscription or has a live one. Off unless `MIOT_BILLING_TRIAL_ENABLED=true`.

## Coupons and promotion codes

A coupon is the discount. A promotion code is the text a customer types; one coupon has many codes. An organization redeems a coupon once, whatever code it uses. Codes are stored in upper case and compared without case.

| Coupon `type` | `value` | Effect on the first `months` monthly charges |
|---|---|---|
| `INTRO_PRICE` | amount, in `currency` | The charge is `value` |
| `PERCENT_OFF` | 1 to 99 | The charge is the price minus `value` percent, rounded |
| `AMOUNT_OFF` | amount, in `currency` | The charge is the price minus `value` |
| `COURTESY` | none | A `PROMO` plan of the offer for `months` months, with no subscription and no charge |

After the last discounted charge the service changes the amount at the provider to the list price. Discounts apply only to `MONTHLY`. A coupon whose result is zero or less, or whose currency differs from the price, is refused at checkout.

Mercado Pago does not charge less than a minimum per currency. `miot.billing.minimum-charge.<currency>` sets it; the default is `CLP` 950 (`MIOT_BILLING_MINIMUM_CHARGE_CLP`). A currency not listed has no minimum. Below the minimum the request answers 422 `amount_below_minimum`:

| Request | Refused when |
|---|---|
| Create an `INTRO_PRICE` coupon or a discount code | `value` or `introPrice` is below the minimum |
| Open a checkout session | The first amount or the list amount is below the minimum |
| `POST /promo-codes/check` | The discounted amount is known (`INTRO_PRICE`, or an `offer` given) and below the minimum |

A code can restrict the coupon further: its own `maxRedemptions`, `expiresAt`, one organization or one e-mail. A checkout takes one redemption from the code and from the coupon. Cancellation returns the redemption when Mercado Pago confirms that the subscription has no approved or unsettled charges.

A `COURTESY` code is redeemed with `POST /api/v1/orgs/{org}/products/{product}/promo-codes/redeem` `{code, offer}`. It answers 201 with the plan in force. A `PROMO` plan of the same offer is extended. With a live subscription it answers 409 `subscription_exists`; with a `MANUAL` plan in force, 409 `plan_exists`. At checkout a `COURTESY` code answers 422 `promo_code_invalid`.

`POST /promo-codes/check` answers `{code, offers, introPrice, introMonths}` and adds `type` for every type except `INTRO_PRICE`. For `PERCENT_OFF` and `AMOUNT_OFF`, `introPrice` is the charge for the requested offer. For `COURTESY` it is 0.

An unknown, expired, used-up, inactive or restricted code answers the same 422 `promo_code_invalid`. Each organization gets 10 code checks per hour, counted by each instance on its own (`miot.billing.promo.rate-limit`, `miot.billing.promo.rate-window`). Checkouts and redemptions with a code count too.

The `promo-codes` platform endpoints create and list `INTRO_PRICE` coupons with one code of the same text.

### Migration V0.1.26

V0.1.26 copies prices and redemption counts to the new tables and adds triggers for the writes of the previous version, which keeps running during a rolling update. It first locks `product_offer`, `product_subscription` and `promo_code`, so writes of the previous version wait until the copies and the triggers commit.

| Previous version writes | Effect |
| --- | --- |
| A new `promo_code` | Creates an `INTRO_PRICE` coupon and links its promotion code to the legacy row. |
| `promo_code.redemptions` | Takes or gives back the redemption on the linked promotion code and on its coupon. When either has none left, is inactive or out of its window, the update changes 0 rows and the checkout is refused. |
| `promo_code.active = false` | Deactivates the linked promotion code. |
| `product_offer.monthly_price`, `annual_price` | Become the offer's active `MONTHLY` and `ANNUAL` prices in its currency. A null deactivates that price. |
| A checkout with `promo_code_id` | Sets `promotion_code_id` and records the redemption for the organization. |
| A `PENDING` checkout set to `CANCELED` | Deletes its redemption. For a checkout of the new version it also gives back the redemption on the promotion code and the coupon. |

A checkout of the new version sets `promo_code_id` when it is first paid and uses a coupon linked to a legacy code. This lets the previous version see that the organization already used the coupon.

During the update:

- A checkout through the previous version does not check the coupon's `offers`.
- When the new version cancels an unpaid checkout of the previous version, `promo_code.redemptions` keeps the redemption, and the previous version can refuse the code's last redemptions.

After the new version accepts writes, rolling back the application also requires reconciling the billing data created or changed since the migration.

## Platform endpoints

All paths start with `/api/v1/platform/products` and need a platform owner. Lists take `page` (from 0) and `size` (default 50, at most 200) and answer `{items, total, page, size}`.

| Method and path | Body or query | Answer |
|---|---|---|
| `GET /` | | Products `[{code, name, description, status}]` |
| `POST /` | `{code, name, description}` | 201, the product. 409 `product_exists` |
| `PUT /{product}` | `{name, description, status}` | The product. `status` is `ACTIVE` or `ARCHIVED` |
| `GET /{product}/offers` | | Every offer with its active prices |
| `GET /{product}/offers/{code}/prices` | | `[{id, currency, period, amount, providers, active}]` |
| `PUT /{product}/offers/{code}/prices` | `{prices: [{currency, period, amount, providers}]}` | The active prices. Prices left out are deactivated |
| `GET /{product}/coupons` | | Coupons with redemption counts |
| `POST /{product}/coupons` | `{name, type, value, currency, months, offers, validFrom, validUntil, maxRedemptions}` | 201, the coupon |
| `PUT /{product}/coupons/{id}` | `{name, offers, validFrom, validUntil, maxRedemptions}` | The coupon. Type, value and months do not change |
| `POST /{product}/coupons/{id}/deactivate` | | The coupon, inactive |
| `GET /{product}/promotion-codes` | `coupon`, `active`, `text` | Page of codes |
| `POST /{product}/promotion-codes` | `{coupon, code, maxRedemptions, expiresAt, organization, email}` | 201, the code. `code` null generates one. 409 `promo_code_exists` |
| `POST /{product}/promotion-codes/batch` | `{coupon, prefix, count, expiresAt}` | 201 `{coupon, codes}`: `count` (1 to 500) single-use codes |
| `POST /{product}/promotion-codes/{code}/deactivate` | | The code, inactive |
| `GET /{product}/redemptions` | `coupon`, `organization`, `text` | Page of `{id, code, coupon, organization, offer, subscriptionId, planValidUntil, redeemedBy, redeemedAt}` |
| `GET /{product}/subscribers` | `status`, `offer`, `source`, `text` | Page of `{organization, members, plan, subscription}` |
| `GET /{product}/summary` | | Counts by offer and source, active subscriptions, monthly recurring amount per currency, redemptions per coupon |
| `GET /{product}/orgs/{slug}/usage` | `from`, `to` | `{product, slug, name, from, to, reports}`: latest usage report per user |
| `POST /{product}/subscriptions/{id}/cancel` | `{reason}` (1 to 500 characters) | The subscription, `CANCELED` at the provider. Stores who canceled and the reason |

`subscribers` `status` matches the plan status or the subscription status. `organization` on a code is a top-level organization slug; a code restricts to an organization or an e-mail, not both.

## Provider notices

`POST /webhooks/billing/{provider}`, public; Mercado Pago is `mercadopago`. The service checks the signature with the webhook secret, queues the resource the notice names, and answers 200. An unknown provider answers 404. A bad signature answers 401 and logs one WARN line with the provider, the reason and the provider's request id. Without full configuration it answers 503. A worker reads each queued resource from the provider's API and applies it. The notice body is never used to decide.

| Topic | Effect |
|---|---|
| `subscription_authorized_payment` | Approved charge with the expected amount and currency: `ACTIVE`, paid period extended. Other amount or currency: no access. Rejected charge: `PAST_DUE` |
| `subscription_preapproval` | Canceled at the provider: `CANCELED`. Paused: `PAST_DUE` |
| `payment` | Queues the subscription it belongs to |

Before the first approved charge, a rejected charge, a pause or a cancel at the provider ends the access at once. Approved charges and `CANCELED` are final. A rejected charge older than the last approved one changes nothing. After the introductory charges, a charge at the offer's price is accepted even before the amount change is recorded. A failed read is retried up to 20 times, at most 6 hours apart. Queued notices are in `miot_core.billing_notice`.

Every `miot.billing.reconcile.every` (4h) the service queues a `RECONCILE` read for each subscription that is not `CANCELED` and is `PENDING`, `PAST_DUE`, before its first approved charge, or paid until less than one day ahead. The read applies the subscription and all its charges as the notices above would, so a missed notice is applied late.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `MIOT_MERCADOPAGO_ACCESS_TOKEN` | empty | Provider access token |
| `MIOT_MERCADOPAGO_WEBHOOK_SECRET` | empty | Secret that signs notices |
| `MIOT_BILLING_BACK_URL` | empty | Required by the provider on every subscription |
| `MIOT_MERCADOPAGO_PUBLIC_KEY` | empty | Public key the card form uses |
| `MIOT_BILLING_CHECKOUT_ORIGINS` | `https://trama.modulariot.com` | Web origins of the product's checkout and account pages (CORS) |
| `MIOT_MERCADOPAGO_BASE_URL` | `https://api.mercadopago.com` | Provider API |
| `MIOT_BILLING_TRIAL_ENABLED` | `false` | Offer the trial |

Without the token, the secret, the back URL or the public key, checkout sessions answer 503 `billing_unavailable`. Without the first three the webhook answers 503 and the workers do nothing. Other settings: `miot.billing.trial.days` (14, at least 1), `miot.billing.trial.offer` (`PRO`), `miot.billing.notices.every` (10s), `miot.billing.intro-end.every` (5m).

The per-address limit counts the address the service sees. If your gateway overwrites `X-Forwarded-For`, set `quarkus.http.proxy.trusted-proxies` to its addresses and enable `quarkus.http.proxy.proxy-address-forwarding` and `quarkus.http.proxy.allow-x-forwarded` for that deployment. Otherwise the limit counts the connection peer.

In the provider's panel, set the webhook URL to `https://<public host>/webhooks/billing/mercadopago` and select the topics `subscription_preapproval`, `subscription_authorized_payment` and `payment`.

## Audit events

| Action | When |
|---|---|
| `product-plan.updated` | Platform plan set |
| `product-offer.updated` | Offer created or replaced |
| `product.created`, `product.updated` | Product changes |
| `product-price.updated` | Prices replaced |
| `coupon.created`, `coupon.updated`, `coupon.deactivated` | Coupon changes |
| `promotion-code.created`, `promotion-code.generated`, `promotion-code.deactivated` | Code changes |
| `promo-code.created`, `promo-code.deactivated` | Code changes through the `promo-codes` endpoints |
| `promotion-code.redeemed` | A `COURTESY` code granted a plan |
| `product-trial.started` | Trial started |
| `subscription.checkout`, `subscription.canceled` | Owner actions |
| `subscription.replaced` | An upgrade was paid; the old subscription ended |
| `subscription.change-scheduled`, `subscription.change-canceled` | Downgrade scheduled or removed |
| `subscription.changed` | A scheduled downgrade took effect at a charge |
| `subscription.canceled-by-platform` | Platform cancellation, with `reason` |
| `subscription.activated`, `subscription.past-due`, `subscription.canceled-by-provider`, `subscription.amount-changed` | Provider events and the end of the introductory price |
