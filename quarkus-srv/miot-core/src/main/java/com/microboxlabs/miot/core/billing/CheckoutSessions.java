package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.iam.FixedWindowLimiter;
import com.microboxlabs.miot.core.model.Organization;
import com.microboxlabs.miot.core.product.ProductOffer;
import com.microboxlabs.miot.core.product.ProductOffers;
import com.microboxlabs.miot.core.product.ProductRefused;
import com.microboxlabs.miot.core.product.ProductSubscription;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import io.quarkus.hibernate.reactive.panache.Panache;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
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
    private static final SecureRandom RANDOM = new SecureRandom();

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

    public record SessionView(CheckoutSession.Status status, OrganizationRef organization, OfferRef offer,
            Period period, String currency, long listAmount, long firstAmount, Intro intro, String promoCode,
            String payerEmail, String publicKey, String locale) {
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
        return Panache.withTransaction(() -> subscriptions.context(() -> ProductOffers.organization(slug), order)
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
                    .map(offer -> view(s, org, offer)));
        }));
    }

    /**
     * Pays the session: creates the subscription authorized on the card, with access at once. A refused card leaves
     * the session open; at most {@value #MAX_ATTEMPTS} attempts per session. Every attempt uses the session's
     * subscription id as the provider's reference, and the same idempotency key until a card is refused; after an
     * attempt without an answer, the next one adopts the subscription the provider already has.
     */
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
        Instant now = clock.instant();
        return Panache.withTransaction(() -> CheckoutSession.lockByHash(hash).map(s -> {
            if (s == null || !s.product.equals(product) || !visible(s, now)) {
                throw notFound();
            }
            if (s.status == CheckoutSession.Status.PAID) {
                throw used();
            }
            if (s.attempts >= MAX_ATTEMPTS) {
                throw tooMany();
            }
            s.attempts++;
            return s;
        })).flatMap(s -> {
            Subscriptions.Order order = subscriptions.order(product, s.offer, s.period.name(), s.promoCode,
                    body.payerEmail(), s.createdBy);
            return Panache.withTransaction(() -> subscriptions.context(() -> Organization.byId(s.organizationId),
                            order)
                    .flatMap(ctx -> CheckoutSession.lockByHash(hash).flatMap(locked -> {
                        if (locked.status != CheckoutSession.Status.OPEN) {
                            throw used();
                        }
                        if (!locked.currency.equals(ctx.price().currency) || locked.listAmount != ctx.price().amount
                                || locked.firstAmount != ctx.firstAmount()) {
                            throw ProductRefused.conflict("session_outdated",
                                    "The price changed; open a new checkout");
                        }
                        return subscriptions.subscribe(order, ctx, locked.subscriptionId, locked.idempotencyKey(),
                                body.cardToken(), locked.outcomeUnknown).map(sub -> {
                                    locked.status = CheckoutSession.Status.PAID;
                                    locked.paidAt = clock.instant();
                                    return sub;
                                });
                    })))
                    .onFailure(CheckoutSessions::outcomeUnknown)
                    .call(e -> Panache.withTransaction(() -> CheckoutSession.markOutcomeUnknown(hash)))
                    .onFailure(e -> e instanceof BillingProviderException p && p.rejected())
                    .call(e -> Panache.withTransaction(() -> CheckoutSession.countRejection(hash)));
        })
                .onFailure(BillingProviderException.class).transform(CheckoutSessions::refused)
                .map(sub -> new PayResult(sub.status == ProductSubscription.Status.ACTIVE ? "ACTIVE" : "PENDING"));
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

    private SessionView view(CheckoutSession s, Organization org, ProductOffer offer) {
        Intro intro = s.introMonths == null ? null : new Intro(s.firstAmount, s.introMonths);
        return new SessionView(s.status, new OrganizationRef(org.name),
                new OfferRef(s.offer, offer == null ? s.offer : offer.name, offer == null ? null : offer.description),
                s.period, s.currency, s.listAmount, s.firstAmount, intro, s.promoCode, s.payerEmail, publicKey,
                LOCALE);
    }

    /** A failure after which the provider may hold the subscription: anything but a refusal or a rejection. */
    private static boolean outcomeUnknown(Throwable e) {
        return !(e instanceof ProductRefused) && !(e instanceof BillingProviderException p && p.rejected());
    }

    private static ProductRefused refused(Throwable e) {
        BillingProviderException p = (BillingProviderException) e;
        return p.rejected()
                ? new ProductRefused(422, "card_rejected", p.getMessage())
                : new ProductRefused(502, "billing_provider_error", p.getMessage());
    }

    private static ProductRefused notFound() {
        return ProductRefused.notFound("session_not_found", "No such checkout");
    }

    private static ProductRefused used() {
        return ProductRefused.conflict("session_used", "This checkout was already paid");
    }

    private static ProductRefused tooMany() {
        return new ProductRefused(429, "too_many_attempts", "Too many attempts; try again later");
    }

    private static String newId() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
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
