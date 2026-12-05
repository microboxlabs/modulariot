package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.billing.BillingProvider.CreatedSubscription;
import com.microboxlabs.miot.core.billing.BillingProvider.NewSubscription;
import com.microboxlabs.miot.core.billing.BillingProvider.RemoteSubscription;
import com.microboxlabs.miot.core.billing.BillingProvider.SubscriptionState;
import com.microboxlabs.miot.core.iam.FixedWindowLimiter;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductPlans;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import com.microboxlabs.miot.core.product.ProductSubscription.Status;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * Card checkout: an owner opens a session; the product's web page reads it without a token and pays it with a card
 * token from the provider's card form. Paying creates the subscription. The session id is the only credential of
 * the public calls, so only its hash is stored.
 */
@ApplicationScoped
public class CheckoutSessions {

    static final Duration TTL = Duration.ofMinutes(15);
    static final Duration PAID_VISIBLE = Duration.ofDays(1);
    static final int MAX_ATTEMPTS = 5;
    static final String LOCALE = "es-CL";

    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern CARD_TOKEN = Pattern.compile("[A-Za-z0-9_-]{8,128}");

    public record CreateRequest(String offer, String period, String promoCode) {
    }

    public record Created(String id, Instant expiresAt) {
    }

    public record OrganizationRef(String name) {
    }

    public record OfferRef(String code, String name, String description) {
    }

    public record Intro(long amount, int months) {
    }

    /** An upgrade: the offer it replaces and the credit taken off the first amount. */
    public record Change(ProductPlans.OfferRef from, long credit) {
    }

    public record SessionView(CheckoutSession.Status status, OrganizationRef organization, OfferRef offer,
            Period period, String currency, long listAmount, long firstAmount, Intro intro, String promoCode,
            String payerEmail, String publicKey, String locale, Change change) {
    }

    public record Identification(String type, String number) {
    }

    /** {@code paymentMethodId}, {@code issuerId} and {@code identification} are carried by the card token. */
    public record PayRequest(String cardToken, String payerEmail, String paymentMethodId, String issuerId,
            Identification identification) {
    }

    public record PayResult(String status) {
    }

    private final Subscriptions subscriptions;
    private final BillingProvider provider;
    private final SecureRandom random = new SecureRandom();
    private final String publicKey;
    private final FixedWindowLimiter perAddress;
    private final FixedWindowLimiter perSession;
    private final Clock clock;

    @Inject
    public CheckoutSessions(Subscriptions subscriptions, BillingProvider provider,
            @ConfigProperty(name = "miot.billing.mercadopago.public-key") Optional<String> publicKey,
            @ConfigProperty(name = "miot.billing.checkout.address-rate-limit", defaultValue = "60") int addressLimit,
            @ConfigProperty(name = "miot.billing.checkout.address-rate-window", defaultValue = "PT1M")
            Duration addressWindow,
            @ConfigProperty(name = "miot.billing.checkout.session-rate-limit", defaultValue = "30") int sessionLimit,
            @ConfigProperty(name = "miot.billing.checkout.session-rate-window", defaultValue = "PT10M")
            Duration sessionWindow) {
        this.subscriptions = subscriptions;
        this.provider = provider;
        this.publicKey = publicKey.map(String::trim).orElse("");
        this.clock = Clock.systemUTC();
        this.perAddress = new FixedWindowLimiter(addressLimit, addressWindow, clock);
        this.perSession = new FixedWindowLimiter(sessionLimit, sessionWindow, clock);
    }

    /**
     * Opens a session for the caller's organization, replacing an open one. Refuses what checkout refuses: an
     * offer not sold online or archived, a code the organization may not use, a live subscription, a sub-account.
     */
    public Uni<Created> create(String slug, String product, CreateRequest body, String actor) {
        Subscriptions.Order order;
        try {
            requireAvailable();
            order = body == null ? subscriptions.order(product, null, null, null, actor, actor)
                    : subscriptions.order(product, body.offer(), body.period(), body.promoCode(), actor, actor);
        } catch (ProductRefused e) {
            return Uni.createFrom().failure(e);
        }
        String id = newId();
        Instant now = clock.instant();
        return Panache.withTransaction(() -> subscriptions.context(() -> ProductOffers.organization(slug), order, null)
                .flatMap(ctx -> CheckoutSession.deleteOpen(ctx.org().id, product).flatMap(n -> {
                    CheckoutSession s = new CheckoutSession();
                    s.id = UUID.randomUUID();
                    s.tokenHash = hash(id);
                    s.organizationId = ctx.org().id;
                    s.product = product;
                    s.offer = ctx.offer().code();
                    s.period = order.period();
                    s.promoCode = order.code();
                    s.currency = ctx.price().currency;
                    s.listAmount = ctx.price().amount;
                    s.firstAmount = ctx.firstAmount();
                    s.introMonths = ctx.usable() == null ? null : ctx.usable().coupon().months;
                    s.replacesSubscriptionId = ctx.replaced() == null ? null : ctx.replaced().id;
                    s.credit = ctx.replaced() == null ? null : ctx.credit();
                    s.payerEmail = order.payer();
                    s.status = CheckoutSession.Status.OPEN;
                    s.subscriptionId = UUID.randomUUID();
                    s.createdBy = actor;
                    s.createdAt = now;
                    s.expiresAt = now.plus(TTL);
                    return s.<CheckoutSession>persist();
                })))
                .map(s -> new Created(id, s.expiresAt));
    }

    /** What the payment page shows. 404 {@code session_not_found} for an unknown or expired session. */
    public Uni<SessionView> read(String product, String id, String address) {
        String hash;
        try {
            hash = admit(id, address);
            requireAvailable();
        } catch (ProductRefused e) {
            return Uni.createFrom().failure(e);
        }
        Instant now = clock.instant();
        return Panache.withSession(() -> CheckoutSession.findByHash(hash).flatMap(s -> {
            if (s == null || !s.product.equals(product) || !visible(s, now)) {
                throw notFound();
            }
            return Organization.byId(s.organizationId).flatMap(org -> ProductOffer.byCode(s.product, s.offer)
                    .flatMap(offer -> change(s).map(change -> view(s, org, offer, change))));
        }));
    }

    public Uni<PayResult> pay(String product, String id, PayRequest body, String address) {
        String hash;
        try {
            hash = admit(id, address);
            requireAvailable();
            if (body == null || body.cardToken() == null || !CARD_TOKEN.matcher(body.cardToken()).matches()) {
                throw ProductRefused.badRequest("cardToken is required");
            }
            if (body.payerEmail() == null || !Subscriptions.looksLikeEmail(body.payerEmail().trim())) {
                throw ProductRefused.badRequest("payerEmail must be an email address");
            }
        } catch (ProductRefused e) {
            return Uni.createFrom().failure(e);
        }
        return Panache.withTransaction(() -> CheckoutSession.lockByHash(hash).map(s -> {
            requireOpen(s, product);
            if (s.attempts >= MAX_ATTEMPTS) {
                throw tooMany();
            }
            s.attempts++;
            return s;
        })).flatMap(s -> s.outcomeUnknown ? recover(s.subscriptionId) : authorize(hash, s, body))
                .onFailure(BillingProviderException.class).transform(CheckoutSessions::refused)
                .map(sub -> {
                    if (sub.status != Status.ACTIVE) {
                        throw used();
                    }
                    return new PayResult(Status.ACTIVE.name());
                });
    }

    private Uni<ProductSubscription> authorize(String hash, CheckoutSession s, PayRequest body) {
        Subscriptions.Order order = subscriptions.order(s.product, s.offer, s.period.name(), s.promoCode,
                body.payerEmail(), s.createdBy);
        // Commit the subscription and its redemption before sending the one-use card token.
        Uni<NewSubscription> reservation = Panache.withTransaction(() ->
                subscriptions.context(() -> Organization.byId(s.organizationId), order, s)
                        .flatMap(ctx -> CheckoutSession.lockByHash(hash)
                                .flatMap(locked -> reserve(locked, order, ctx, body.cardToken()))));
        return reservation.flatMap(request -> provider.create(request)
                .onFailure(e -> e instanceof BillingProviderException p && p.authorizationAbsent())
                .call(e -> releaseReservation(s.subscriptionId))
                .flatMap(remote -> Panache.withTransaction(() -> settle(s.subscriptionId, remote, null))))
                .call(sub -> s.replacesSubscriptionId == null ? Uni.createFrom().voidItem()
                        : subscriptions.cancelReplacedNow(s.replacesSubscriptionId));
    }

    private Uni<NewSubscription> reserve(CheckoutSession s, Subscriptions.Order order, Subscriptions.Context ctx,
            String cardToken) {
        requireOpen(s, order.product());
        if (s.outcomeUnknown) {
            throw pending();
        }
        Integer introMonths = ctx.usable() == null ? null : ctx.usable().coupon().months;
        if (!s.currency.equals(ctx.price().currency) || s.listAmount != ctx.price().amount
                || s.firstAmount != ctx.firstAmount() || !Objects.equals(s.introMonths, introMonths)) {
            throw outdated();
        }
        s.outcomeUnknown = true;
        return subscriptions.reserve(order, ctx, s.subscriptionId)
                .call(sub -> BillingNotice.queue(provider.name(), BillingNotice.CHECKOUT, sub.id.toString()))
                .map(sub -> new NewSubscription(sub.id.toString(), Subscriptions.reason(ctx.offer(), order.period()),
                        sub.payerEmail, sub.currentAmount, sub.currency, sub.period.months, cardToken,
                        s.idempotencyKey()));
    }

    private Uni<Void> releaseReservation(UUID subscriptionId) {
        return Panache.withTransaction(() -> CheckoutSession.lockBySubscriptionId(subscriptionId)
                .flatMap(session -> ProductSubscription.lockById(subscriptionId).flatMap(sub -> {
                    if (session == null || sub == null || sub.status != Status.PENDING) {
                        throw new IllegalStateException("Checkout no longer awaiting authorization");
                    }
                    session.outcomeUnknown = false;
                    session.rejections++;
                    return PromotionCodes.release(sub).chain(sub::delete).call(v -> restore(session));
                })));
    }

    private static Uni<Void> restore(CheckoutSession session) {
        if (session.replacesSubscriptionId == null) {
            return Uni.createFrom().voidItem();
        }
        return ProductSubscription.lockById(session.replacesSubscriptionId).invoke(old -> {
            if (old != null && session.subscriptionId.equals(old.replacedBy)) {
                old.replacedBy = null;
            }
        }).replaceWithVoid();
    }

    private Uni<ProductSubscription> recover(UUID subscriptionId) {
        return Panache.withSession(() -> ProductSubscription.byId(subscriptionId))
                .flatMap(sub -> {
                    if (sub == null) {
                        throw pending();
                    }
                    return sub.externalId == null ? findAuthorization(sub) : Uni.createFrom().item(sub);
                });
    }

    private Uni<ProductSubscription> findAuthorization(ProductSubscription sub) {
        return provider.findByReference(sub.id.toString(), sub.payerEmail)
                .onFailure(BillingProviderException.class)
                .transform(e -> new BillingProviderException(false, "Mercado Pago could not confirm the payment"))
                .flatMap(remote -> {
                    if (remote == null || remote.state() != SubscriptionState.AUTHORIZED) {
                        throw pending();
                    }
                    return Panache.withTransaction(() -> reconcile(remote));
                });
    }

    Uni<Void> reconcilePending(UUID id) {
        return Panache.withSession(() -> CheckoutSession.findBySubscriptionId(id))
                .flatMap(s -> s != null && s.outcomeUnknown ? recover(id).replaceWithVoid()
                        : Uni.createFrom().voidItem());
    }

    Uni<ProductSubscription> reconcile(RemoteSubscription remote) {
        UUID id;
        try {
            id = UUID.fromString(remote.reference());
        } catch (IllegalArgumentException | NullPointerException e) {
            return Uni.createFrom().failure(new IllegalStateException("Unknown subscription reference"));
        }
        if (remote.state() != SubscriptionState.AUTHORIZED && remote.state() != SubscriptionState.PAUSED
                && remote.state() != SubscriptionState.CANCELED) {
            return Uni.createFrom().failure(new IllegalStateException("Subscription authorization is pending"));
        }
        return settle(id, new CreatedSubscription(remote.externalId(), remote.rawStatus()), remote);
    }

    private Uni<ProductSubscription> settle(UUID id, CreatedSubscription created, RemoteSubscription recovered) {
        return CheckoutSession.lockBySubscriptionId(id).flatMap(session -> ProductSubscription.lockById(id)
                .flatMap(sub -> {
                    if (session == null || sub == null || created.externalId() == null) {
                        throw new IllegalStateException("Unknown checkout subscription");
                    }
                    if (created.externalId().equals(sub.externalId)) {
                        return Uni.createFrom().item(sub);
                    }
                    if (!session.outcomeUnknown || sub.status != Status.PENDING || !matches(sub, recovered)) {
                        throw new BillingProviderException(false, "Provider subscription does not match this checkout");
                    }
                    session.status = CheckoutSession.Status.PAID;
                    session.paidAt = clock.instant();
                    session.outcomeUnknown = false;
                    return subscriptions.activate(sub, created)
                            .call(v -> session.replacesSubscriptionId == null ? Uni.createFrom().voidItem()
                                    : subscriptions.replace(session.replacesSubscriptionId, sub))
                            .replaceWith(sub);
                }));
    }

    private static boolean matches(ProductSubscription sub, RemoteSubscription remote) {
        return remote == null || (sub.currency.equals(remote.currency())
                && remote.amount() != null && remote.amount().compareTo(BigDecimal.valueOf(sub.currentAmount)) == 0);
    }

    private void requireOpen(CheckoutSession session, String product) {
        if (session == null || !session.product.equals(product) || !visible(session, clock.instant())) {
            throw notFound();
        }
        if (session.status != CheckoutSession.Status.OPEN) {
            throw used();
        }
    }

    private void requireAvailable() {
        if (publicKey.isEmpty() || !provider.configured()) {
            throw Subscriptions.unavailable();
        }
    }

    /** Counts the call against the caller's address and the session; answers the session's hash. */
    private String admit(String id, String address) {
        if (!perAddress.tryAcquire(String.valueOf(address))) {
            throw tooMany();
        }
        if (id == null || !ID.matcher(id).matches()) {
            throw notFound();
        }
        String hash = hash(id);
        if (!perSession.tryAcquire(hash)) {
            throw tooMany();
        }
        return hash;
    }

    private static boolean visible(CheckoutSession s, Instant now) {
        return s.status == CheckoutSession.Status.OPEN ? now.isBefore(s.expiresAt)
                : s.paidAt != null && now.isBefore(s.paidAt.plus(PAID_VISIBLE));
    }

    private SessionView view(CheckoutSession s, Organization org, ProductOffer offer, Change change) {
        Intro intro = s.introMonths == null ? null : new Intro(s.firstAmount, s.introMonths);
        return new SessionView(s.status, new OrganizationRef(org.name),
                new OfferRef(s.offer, offer == null ? s.offer : offer.name, offer == null ? null : offer.description),
                s.period, s.currency, s.listAmount, s.firstAmount, intro, s.promoCode, s.payerEmail, publicKey,
                LOCALE, change);
    }

    private static Uni<Change> change(CheckoutSession s) {
        if (s.replacesSubscriptionId == null) {
            return Uni.createFrom().nullItem();
        }
        long credit = s.credit == null ? 0 : s.credit;
        return ProductSubscription.byId(s.replacesSubscriptionId).flatMap(old -> old == null
                ? Uni.createFrom().<Change>nullItem()
                : ProductOffer.byCode(old.product, old.offer).map(offer -> new Change(
                        Subscriptions.offerRef(old.offer, offer), credit)));
    }

    private static ProductRefused refused(Throwable e) {
        BillingProviderException p = (BillingProviderException) e;
        if (p.cardDeclined()) {
            return new ProductRefused(422, "card_rejected", "The card was not authorized");
        }
        return p.rejected()
                ? new ProductRefused(422, "charge_rejected", "The charge was not accepted")
                : new ProductRefused(502, "billing_provider_error", "Mercado Pago could not confirm the payment");
    }

    private static ProductRefused notFound() {
        return ProductRefused.notFound("session_not_found", "No such checkout");
    }

    private static ProductRefused used() {
        return ProductRefused.conflict("session_used", "This checkout was already paid");
    }

    static ProductRefused outdated() {
        return ProductRefused.conflict("session_outdated", "The price or the subscription changed; open a new checkout");
    }

    static ProductRefused pending() {
        return ProductRefused.conflict("checkout_pending", "Mercado Pago has not confirmed the payment yet");
    }

    private static ProductRefused tooMany() {
        return new ProductRefused(429, "too_many_attempts", "Too many attempts; try again later");
    }

    private String newId() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String hash(String id) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(id.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
