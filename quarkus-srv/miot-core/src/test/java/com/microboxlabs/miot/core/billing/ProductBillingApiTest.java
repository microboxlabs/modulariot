package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.equalToJson;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.put;
import static com.github.tomakehurst.wiremock.client.WireMock.putRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import com.microboxlabs.miot.core.product.ProductSubscription.Period;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.vertx.VertxContextSupport;
import io.restassured.http.ContentType;
import io.smallrye.mutiny.Uni;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Supplier;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Card checkout, discount codes, trials, provider notices and the end of the intro price, against a mock provider. */
@QuarkusTest
@TestProfile(BillingTestProfile.class)
class ProductBillingApiTest {

    private static final String ORG = "bill-acme";
    private static final String ORG2 = "bill-beta";
    private static final String DOMAIN = "@bill.test";
    private static final String OWNER = "owner" + DOMAIN;
    private static final String OWNER2 = "owner2" + DOMAIN;
    private static final String ADMIN = "admin" + DOMAIN;
    private static final String MEMBER = "member" + DOMAIN;
    private static final String WEBHOOK = "/webhooks/billing/mercadopago";
    private static final String OFFERS = "/api/v1/products/trama/offers";
    private static final String CHARGE_TOPIC = "subscription_authorized_payment";
    private static final String SUBSCRIPTION_TOPIC = "subscription_preapproval";
    private static final String PLATFORM = "/api/v1/platform/products/trama";

    @Inject
    AgroalDataSource ds;

    @Inject
    BillingNotices notices;

    @Inject
    Subscriptions subscriptions;

    @Inject
    IntroPriceEnd introEnd;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) VALUES "
                + "('" + ORG + "', 'Acme', 'bill-acme-client', true, 'NATIVE'), "
                + "('" + ORG2 + "', 'Beta', 'bill-beta-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG, OWNER, "OWNER");
            TestMembers.addMember(c, ORG, ADMIN, "ADMIN");
            TestMembers.addMember(c, ORG, MEMBER, "MEMBER");
            TestMembers.addMember(c, ORG2, OWNER2, "OWNER");
        }
        mp().resetAll();
        CardCheckout.stubAuthorized(mp());
        mp().stubFor(put(urlPathMatching("/preapproval/.*")).willReturn(okJson("{}")));
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'bill-%' OR target LIKE 'BILL%' "
                + "OR actor = 'billing'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'bill-%'");
        exec("DELETE FROM miot_core.promotion_code WHERE code LIKE 'BILL%'");
        exec("DELETE FROM miot_core.coupon WHERE name LIKE 'BILL%'");
        exec("DELETE FROM miot_core.billing_notice");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void payingASessionCreatesASubscriptionAuthorizedOnTheCard() throws SQLException {
        Response opened = open(OWNER, ORG, Map.of("offer", "pro"));
        opened.then().log().ifValidationFails().statusCode(201).body("size()", is(2))
                .body("expiresAt", notNullValue());
        String session = opened.path("id");
        assertTrue(session.matches("[A-Za-z0-9_-]{43}"), session);
        assertEquals("0|1", query("SELECT count(*) FILTER (WHERE token_hash = '" + session + "') || '|' || count(*)"
                + " FILTER (WHERE token_hash = '" + CheckoutSessions.hash(session) + "')"
                + " FROM miot_core.checkout_session"));

        String body = CardCheckout.read(session).then().statusCode(200)
                .header("Cache-Control", "no-store").extract().asString();
        assertEquals("{\"status\":\"OPEN\",\"organization\":{\"name\":\"Acme\"},\"offer\":{\"code\":\"PRO\","
                + "\"name\":\"Pro\",\"description\":null},\"period\":\"MONTHLY\",\"currency\":\"CLP\","
                + "\"listAmount\":19990,\"firstAmount\":19990,\"intro\":null,\"promoCode\":null,\"payerEmail\":\"" + OWNER + "\","
                + "\"publicKey\":\"" + BillingTestProfile.PUBLIC_KEY + "\",\"locale\":\"es-CL\",\"change\":null}", body);

        CardCheckout.pay(session, Map.of("cardToken", "card0123456789abcdef", "payerEmail", "Payer@Bill.Test",
                        "paymentMethodId", "visa", "issuerId", "1", "identification",
                        Map.of("type", "RUT", "number", "11111111-1")))
                .then().log().ifValidationFails().statusCode(200).body("status", is("ACTIVE"));
        String id = subscriptionOf(ORG);
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval"))
                .withHeader("Authorization", equalTo("Bearer TEST-token"))
                .withHeader("X-Idempotency-Key", equalTo(id))
                .withRequestBody(equalToJson("{\"reason\":\"Pro (mensual)\",\"external_reference\":\"" + id
                        + "\",\"payer_email\":\"payer@bill.test\",\"back_url\":\"https://app.example.test/billing\","
                        + "\"status\":\"authorized\",\"card_token_id\":\"card0123456789abcdef\",\"auto_recurring\":"
                        + "{\"frequency\":1,\"frequency_type\":\"months\",\"transaction_amount\":19990,"
                        + "\"currency_id\":\"CLP\"}}")));
        subscription(OWNER).then().statusCode(200).body("status", is("ACTIVE")).body("amount", is(19990))
                .body("offer.code", is("PRO")).body("payerEmail", is("payer@bill.test"))
                .body("checkoutUrl", nullValue());
        assertEquals("authorized|null", query("SELECT provider_status || '|' || coalesce(checkout_url, 'null')"
                + " FROM miot_core.product_subscription WHERE id = '" + id + "'"));
        assertEquals("1", query("SELECT count(*) FROM miot_iam.iam_audit_event WHERE target = '" + ORG
                + "' AND action = 'subscription.checkout'"));
        plan(MEMBER, ORG).then().body("status", is("ACTIVE")).body("offer.code", is("PRO"));

        CardCheckout.read(session).then().statusCode(200).body("status", is("PAID"));
        CardCheckout.pay(session, OWNER).then().statusCode(409).body("code", is("session_used"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
        open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
    }

    @Test
    void anAnnualSessionChargesTheAnnualPrice() {
        checkout(OWNER2, ORG2, Map.of("offer", "PRO", "period", "ANNUAL")).then().statusCode(200);
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("199900")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.frequency", equalTo("12"))));
    }

    @Test
    void aNewSessionReplacesTheOpenOne() {
        String first = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        String second = open(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(201).extract().path("id");
        CardCheckout.read(first).then().statusCode(404).body("code", is("session_not_found"));
        CardCheckout.pay(first, OWNER).then().statusCode(404).body("code", is("session_not_found"));
        CardCheckout.read(second).then().statusCode(200).body("offer.code", is("STARTER"))
                .body("listAmount", is(9990));
    }

    @Test
    void anExpiredSessionAnswersLikeAnUnknownOne() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        String unknown = CardCheckout.read("x".repeat(43)).then().statusCode(404).extract().asString();
        assertEquals(unknown, CardCheckout.read("short").then().statusCode(404).extract().asString());
        exec("UPDATE miot_core.checkout_session SET expires_at = now() - interval '1 second' WHERE token_hash = '"
                + CheckoutSessions.hash(session) + "'");
        assertEquals(unknown, CardCheckout.read(session).then().statusCode(404).extract().asString());
        assertEquals(unknown, CardCheckout.pay(session, OWNER).then().statusCode(404).extract().asString());
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void aSessionIsReadOnlyThroughItsOwnProduct() {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        given().when().get("/api/v1/products/other/checkout-sessions/" + session).then().statusCode(404)
                .body("code", is("session_not_found"));
    }

    @Test
    void anActiveOrPendingSubscriptionRefusesASession() {
        checkout(OWNER2, ORG2, Map.of("offer", "PRO")).then().statusCode(200);
        open(OWNER2, ORG2, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
        paidSubscription(19990);
        open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
    }

    @Test
    void aSubscriptionCreatedAfterTheSessionRefusesItsPayment() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        exec("INSERT INTO miot_core.product_subscription (id, organization_id, product, offer, period, status, provider,"
                + " currency, list_amount, current_amount, payer_email) SELECT gen_random_uuid(), id, 'trama', 'PRO',"
                + " 'MONTHLY', 'ACTIVE', 'mercadopago', 'CLP', 19990, 19990, '" + OWNER + "' FROM miot_core.organizations"
                + " WHERE slug = '" + ORG + "'");
        CardCheckout.pay(session, OWNER).then().statusCode(409).body("code", is("subscription_exists"));
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
        assertEquals("1", live(ORG));
    }

    @Test
    void twoSimultaneousPaymentsOfOneSessionChargeOnce() throws Exception {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        List<Integer> statuses = parallel(2, i -> CardCheckout.pay(session, OWNER).statusCode());
        assertEquals(List.of(200, 409), statuses.stream().sorted().toList());
        assertEquals("1", live(ORG));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void onlyTheOwnerOpensASession() throws SQLException {
        open(ADMIN, ORG, Map.of("offer", "PRO")).then().statusCode(403);
        open(MEMBER, ORG, Map.of("offer", "PRO")).then().statusCode(403);
        open(OWNER2, ORG, Map.of("offer", "PRO")).then().statusCode(403);
        given().contentType(ContentType.JSON).body(Map.of("offer", "PRO"))
                .when().post(base(ORG) + "/checkout-sessions").then().statusCode(401);
        given().header("Authorization", bearer(ADMIN)).when().post(base(ORG) + "/trial").then().statusCode(403);
        given().header("Authorization", bearer(MEMBER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(403);
        assertEquals("0", query("SELECT count(*) FROM miot_core.checkout_session s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + ORG + "'"));
    }

    @Test
    void offersThatAreNotSoldOnlineAndBadBodiesAreRefused() {
        open(OWNER, ORG, Map.of("offer", "ENTERPRISE")).then().statusCode(422)
                .body("code", is("offer_not_purchasable"));
        open(OWNER, ORG, Map.of("offer", "GOLD")).then().statusCode(404).body("code", is("offer_not_found"));
        open(OWNER, ORG, Map.of("offer", "PRO", "period", "WEEKLY")).then().statusCode(400);
        open(OWNER, ORG, Map.of()).then().statusCode(400);
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        CardCheckout.pay(session, "not-an-email").then().statusCode(400).body("code", is("invalid_request"));
        CardCheckout.pay(session, Map.of("payerEmail", OWNER)).then().statusCode(400);
        CardCheckout.pay(session, Map.of("cardToken", "bad token!", "payerEmail", OWNER)).then().statusCode(400);
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void aRefusedChargeOrADeclinedCardLeavesTheSessionOpenForAnotherCard() throws SQLException {
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"message\":\"Card cardREJECTED123 refused for document 11111111-1\",\"status\":400}")));
        String session = open(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(201).extract().path("id");
        CardCheckout.pay(session, Map.of("cardToken", "cardREJECTED123", "payerEmail", OWNER))
                .then().statusCode(422).body("code", is("charge_rejected"))
                .body("error", is("The charge was not accepted"));
        assertEquals("0", query("SELECT count(*) FROM miot_core.product_subscription s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + ORG + "'"));
        CardCheckout.read(session).then().statusCode(200).body("status", is("OPEN"));

        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(201)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"mp-pending\",\"status\":\"pending\"}")));
        CardCheckout.pay(session, OWNER).then().statusCode(422).body("code", is("card_rejected"))
                .body("error", is("The card was not authorized"));

        assertEquals("0", live(ORG));

        CardCheckout.stubAuthorized(mp());
        CardCheckout.pay(session, OWNER).then().statusCode(200).body("status", is("ACTIVE"));
        assertEquals("1", live(ORG));
        String id = subscriptionOf(ORG);
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")).withHeader("X-Idempotency-Key", equalTo(id)));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval"))
                .withHeader("X-Idempotency-Key", equalTo(id + "-1")));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval"))
                .withHeader("X-Idempotency-Key", equalTo(id + "-2")));
    }

    @Test
    void aSessionTakesAtMostFivePaymentAttempts() {
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json").withBody("{\"message\":\"rejected\"}")));
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        for (int i = 0; i < 5; i++) {
            CardCheckout.pay(session, OWNER).then().statusCode(422);
        }
        CardCheckout.stubAuthorized(mp());
        CardCheckout.pay(session, OWNER).then().statusCode(429).body("code", is("too_many_attempts"));
        mp().verify(5, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void corsIsAllowedOnlyForTheConfiguredOrigins() {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        for (String path : List.of(CardCheckout.path(session), CardCheckout.path(session) + "/pay")) {
            given().header("Origin", BillingTestProfile.ORIGIN).header("Access-Control-Request-Method", "POST")
                    .header("Access-Control-Request-Headers", "content-type")
                    .when().options(path).then().statusCode(204)
                    .header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN)
                    .header("Access-Control-Allow-Methods", "GET, POST")
                    .header("Access-Control-Allow-Headers", "Content-Type")
                    .header("Access-Control-Allow-Credentials", nullValue());
            given().header("Origin", "https://evil.example.test").header("Access-Control-Request-Method", "POST")
                    .when().options(path).then().statusCode(403)
                    .header("Access-Control-Allow-Origin", nullValue());
        }
        given().header("Origin", BillingTestProfile.ORIGIN).when().get(CardCheckout.path(session)).then()
                .statusCode(200).header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN)
                .header("Access-Control-Allow-Credentials", nullValue());
        given().header("Origin", "https://evil.example.test").when().get(CardCheckout.path(session)).then()
                .statusCode(200).header("Access-Control-Allow-Origin", nullValue());
        given().header("Origin", BillingTestProfile.ORIGIN).contentType(ContentType.JSON)
                .body(Map.of("cardToken", "card0123456789", "payerEmail", OWNER))
                .when().post(CardCheckout.path(session) + "/pay").then().statusCode(200)
                .header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN);
        given().header("Origin", BillingTestProfile.ORIGIN).when().get(CardCheckout.path("y".repeat(43))).then()
                .statusCode(404).header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN);
    }

    @Test
    void thePublicOffersAnswerCorsForTheCheckoutOrigins() {
        String plain = given().when().get(OFFERS).then().statusCode(200).extract().asString();
        String withOrigin = given().header("Origin", BillingTestProfile.ORIGIN).when().get(OFFERS).then()
                .statusCode(200).header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN)
                .header("Access-Control-Allow-Credentials", nullValue())
                .header("Cache-Control", "public, max-age=300").extract().asString();
        assertEquals(plain, withOrigin);
        given().header("Origin", "https://evil.example.test").when().get(OFFERS).then().statusCode(200)
                .header("Access-Control-Allow-Origin", nullValue());
        given().header("Origin", BillingTestProfile.ORIGIN).header("Access-Control-Request-Method", "GET")
                .when().options(OFFERS).then().statusCode(204)
                .header("Access-Control-Allow-Origin", BillingTestProfile.ORIGIN)
                .header("Access-Control-Allow-Methods", "GET")
                .header("Access-Control-Allow-Credentials", nullValue());
        given().header("Origin", "https://evil.example.test").header("Access-Control-Request-Method", "GET")
                .when().options(OFFERS).then().statusCode(403).header("Access-Control-Allow-Origin", nullValue());
    }

    @Test
    void theAccountEndpointsAnswerCorsWithAuthorizationForTheCheckoutOrigins() {
        String origin = BillingTestProfile.ORIGIN;
        List<String> paths = List.of("/api/v1/me/scopes", "/api/v1/me/organizations", base(ORG) + "/plan",
                base(ORG) + "/subscription", base(ORG) + "/subscription/cancel", base(ORG) + "/subscription/change",
                base(ORG) + "/subscription/change/cancel", base(ORG) + "/checkout-sessions",
                base(ORG) + "/promo-codes/check", base(ORG) + "/trial");
        for (String path : paths) {
            given().header("Origin", origin).header("Access-Control-Request-Method", "POST")
                    .header("Access-Control-Request-Headers", "authorization, content-type")
                    .when().options(path).then().log().ifValidationFails().statusCode(204)
                    .header("Access-Control-Allow-Origin", origin)
                    .header("Access-Control-Allow-Methods", "GET, POST")
                    .header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                    .header("Access-Control-Allow-Credentials", nullValue())
                    .header("Vary", "Origin");
            given().header("Origin", "https://evil.example.test").header("Access-Control-Request-Method", "GET")
                    .when().options(path).then().statusCode(403).header("Access-Control-Allow-Origin", nullValue());
        }

        given().header("Origin", origin).when().get(base(ORG) + "/plan").then().statusCode(401)
                .header("Access-Control-Allow-Origin", origin).header("Vary", "Origin")
                .header("Access-Control-Allow-Credentials", nullValue());
        given().header("Origin", "https://evil.example.test").when().get(base(ORG) + "/plan").then()
                .statusCode(401).header("Access-Control-Allow-Origin", nullValue());
        given().header("Origin", origin).header("Authorization", bearer(OWNER2)).when().get(base(ORG) + "/plan")
                .then().statusCode(403).header("Access-Control-Allow-Origin", origin);
        given().header("Origin", origin).header("Authorization", bearer(OWNER)).when().get(base(ORG) + "/plan")
                .then().statusCode(200).header("Access-Control-Allow-Origin", origin).header("Vary", "Origin");
        given().header("Origin", origin).header("Authorization", bearer(OWNER)).when().get("/api/v1/me/scopes")
                .then().statusCode(200).header("Access-Control-Allow-Origin", origin);

        given().header("Origin", origin).header("Access-Control-Request-Method", "POST")
                .when().options(base(ORG) + "/promo-codes/redeem").then().statusCode(401)
                .header("Access-Control-Allow-Origin", nullValue());
        given().header("Origin", origin).when().get("/api/v1/orgs/" + ORG + "/members").then().statusCode(401)
                .header("Access-Control-Allow-Origin", nullValue());
    }

    @Test
    void theTramaIslandsEndpointsAnswerCorsWithAuthorizationForTheCheckoutOrigins() {
        String origin = BillingTestProfile.ORIGIN;
        String islands = "/api/v1/orgs/" + ORG + "/trama/islands";
        String island = islands + "/01940000-0000-7000-8000-000000000001";
        for (String path : List.of(islands, island, island + "/plan", island + "/connections/erp",
                island + "/board-server", island + "/runs", island + "/restart")) {
            given().header("Origin", origin).header("Access-Control-Request-Method", "PUT")
                    .header("Access-Control-Request-Headers", "authorization, content-type")
                    .when().options(path).then().log().ifValidationFails().statusCode(204)
                    .header("Access-Control-Allow-Origin", origin)
                    .header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
                    .header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                    .header("Access-Control-Allow-Credentials", nullValue());
            given().header("Origin", "https://evil.example.test").header("Access-Control-Request-Method", "DELETE")
                    .when().options(path).then().statusCode(403).header("Access-Control-Allow-Origin", nullValue());
        }
        given().header("Origin", origin).when().options(islands).then().statusCode(401)
                .header("Access-Control-Allow-Origin", nullValue());
        given().header("Origin", origin).when().delete(island).then().statusCode(401)
                .header("Access-Control-Allow-Origin", origin).header("Vary", "Origin");
        given().header("Origin", origin).header("Access-Control-Request-Method", "GET")
                .when().options("/api/v1/orgs/" + ORG + "/trama/islandsx").then().statusCode(401)
                .header("Access-Control-Allow-Origin", nullValue());
    }

    @Test
    void accountCorsAcceptsAPathWithATrailingSlash() {
        String origin = BillingTestProfile.ORIGIN;
        String path = "/api/v1/me/scopes/";
        given().header("Origin", origin).header("Access-Control-Request-Method", "GET")
                .header("Access-Control-Request-Headers", "authorization")
                .when().options(path).then().statusCode(204).header("Access-Control-Allow-Origin", origin);
        given().header("Origin", origin).header("Authorization", bearer(OWNER))
                .when().get(path).then().statusCode(200).header("Access-Control-Allow-Origin", origin);
    }

    @Test
    void accountOptionsWithoutPreflightHeadersStillRequireAuthentication() {
        String path = "/api/v1/me/scopes";
        given().when().options(path).then().statusCode(401);
        given().header("Authorization", bearer(OWNER)).when().options(path).then().statusCode(200)
                .header("Allow", containsString("GET"));
        given().header("Origin", BillingTestProfile.ORIGIN).when().options(path).then().statusCode(401)
                .header("Access-Control-Allow-Origin", nullValue());
    }

    @Test
    void invalidCodesAllAnswerTheSameAndAValidOneSetsTheIntroPrice() throws SQLException {
        createPromo("BILL-BETA", 3, Map.of());
        createPromo("BILL-OLD", 3, Map.of("validUntil", Instant.now().minus(1, ChronoUnit.DAYS).toString()));
        createPromo("BILL-FULL", 3, Map.of("maxRedemptions", 1));
        exec("UPDATE miot_core.promotion_code SET redemptions = 1 WHERE code = 'BILL-FULL'");
        createPromo("BILL-OFF", 3, Map.of());
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().post("/api/v1/platform/products/trama/promo-codes/bill-off/deactivate")
                .then().statusCode(200).body("active", is(false));

        String unknown = checkPromo("BILL-NOPE").then().statusCode(422).extract().asString();
        for (String code : List.of("BILL-OLD", "BILL-FULL", "BILL-OFF")) {
            assertEquals(unknown, checkPromo(code).then().statusCode(422).extract().asString());
        }
        assertTrue(unknown.contains("promo_code_invalid"));
        open(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-OLD"))
                .then().statusCode(422).body("code", is("promo_code_invalid"));
        open(OWNER, ORG, Map.of("offer", "PRO", "period", "ANNUAL", "promoCode", "BILL-BETA"))
                .then().statusCode(422).body("code", is("promo_code_invalid"));

        checkPromo("bill-beta").then().statusCode(200).body("code", is("BILL-BETA")).body("introPrice", is(4500))
                .body("introMonths", is(3));
        String session = open(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "bill-beta")).then().statusCode(201)
                .extract().path("id");
        CardCheckout.read(session).then().statusCode(200).body("listAmount", is(19990))
                .body("firstAmount", is(4500)).body("intro.amount", is(4500)).body("intro.months", is(3))
                .body("promoCode", is("BILL-BETA"));
        assertEquals("0", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-BETA'"));
        CardCheckout.pay(session, OWNER).then().statusCode(200);
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("4500")))
                .withRequestBody(matchingJsonPath("$.status", equalTo("authorized"))));
        subscription(OWNER).then().body("amount", is(4500)).body("listAmount", is(19990))
                .body("introChargesLeft", is(3));
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-BETA'"));

        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get("/api/v1/platform/products/trama/promo-codes").then().statusCode(200);
        given().header("Authorization", bearer(OWNER))
                .when().get("/api/v1/platform/products/trama/promo-codes").then().statusCode(403);
    }

    @Test
    void anIntroPriceBelowTheMinimumChargeIsRefusedAtCreation() {
        Map<String, Object> coupon = new HashMap<>(Map.of("name", "BILL-MIN", "type", "INTRO_PRICE", "value", 949,
                "currency", "CLP", "months", 3, "offers", List.of("PRO")));
        platform().body(coupon).when().post(PLATFORM + "/coupons").then().statusCode(422)
                .body("code", is("amount_below_minimum"))
                .body("error", is("The amount is below the minimum charge of CLP 950"));
        coupon.put("value", 950);
        platform().body(coupon).when().post(PLATFORM + "/coupons").then().statusCode(201);
        coupon.putAll(Map.of("name", "BILL-MIN-USD", "value", 1, "currency", "USD"));
        platform().body(coupon).when().post(PLATFORM + "/coupons").then().statusCode(201);

        platform().body(Map.of("code", "BILL-LOW", "offers", List.of("PRO"), "introPrice", 450, "introMonths", 3))
                .when().post(PLATFORM + "/promo-codes").then().statusCode(422)
                .body("code", is("amount_below_minimum"));
        platform().when().get(PLATFORM + "/promo-codes").then().statusCode(200)
                .body("findAll { it.code == 'BILL-LOW' }.size()", is(0));
    }

    @Test
    void aDiscountBelowTheMinimumChargeIsRefusedWhereTheAmountIsKnown() throws SQLException {
        long coupon = ((Number) platform().body(Map.of("name", "BILL-DEEP", "type", "AMOUNT_OFF", "value", 19500,
                        "currency", "CLP", "months", 1, "offers", List.of("PRO")))
                .when().post(PLATFORM + "/coupons").then().statusCode(201).extract().path("id")).longValue();
        platform().body(Map.of("coupon", coupon, "code", "BILL-DEEP"))
                .when().post(PLATFORM + "/promotion-codes").then().statusCode(201);

        checkPromo("BILL-DEEP").then().statusCode(422).body("code", is("amount_below_minimum"));
        given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON)
                .body(Map.of("code", "BILL-DEEP")).when().post(base(ORG) + "/promo-codes/check")
                .then().statusCode(200).body("introPrice", nullValue());
        open(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-DEEP")).then().statusCode(422)
                .body("code", is("amount_below_minimum"));

        createPromo("BILL-LEGACY", 3, Map.of());
        exec("UPDATE miot_core.coupon SET value = 450 WHERE name = 'BILL-LEGACY'");
        checkPromo("BILL-LEGACY").then().statusCode(422).body("code", is("amount_below_minimum"));
        open(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-LEGACY")).then().statusCode(422)
                .body("code", is("amount_below_minimum"));

        String starter = " WHERE product = 'trama' AND offer = 'STARTER' AND currency = 'CLP'"
                + " AND period = 'MONTHLY' AND active";
        String list = query("SELECT amount FROM miot_core.product_price" + starter);
        try {
            exec("UPDATE miot_core.product_price SET amount = 900" + starter);
            open(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(422)
                    .body("code", is("amount_below_minimum"));
        } finally {
            exec("UPDATE miot_core.product_price SET amount = " + list + starter);
        }
        assertEquals("0", query("SELECT count(*) FROM miot_core.checkout_session s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + ORG + "'"));
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void aPriceChangedAfterTheSessionRefusesThePayment() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        exec("UPDATE miot_core.checkout_session SET list_amount = 1 WHERE token_hash = '"
                + CheckoutSessions.hash(session) + "'");
        CardCheckout.pay(session, OWNER).then().statusCode(409).body("code", is("session_outdated"));
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void twoOrganizationsRaceForTheLastRedemption() throws Exception {
        createPromo("BILL-LAST", 3, Map.of("maxRedemptions", 1));
        List<Integer> statuses = parallel(2, i -> checkout(i == 0 ? OWNER : OWNER2, i == 0 ? ORG : ORG2,
                Map.of("offer", "PRO", "promoCode", "BILL-LAST")).statusCode());
        assertEquals(List.of(200, 422), statuses.stream().sorted().toList());
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-LAST'"));
    }

    @Test
    void aPaidSessionGivesAccessAtOnceAndTheFirstChargeSetsThePaidPeriod() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200).body("status", is("ACTIVE"));
        String id = subscriptionOf(ORG);
        plan(MEMBER, ORG).then().body("status", is("ACTIVE")).body("source", is("SUBSCRIPTION"))
                .body("offer.code", is("PRO"));
        assertEquals("ACTIVE|authorized|true|true", query("SELECT status || '|' || provider_status || '|'"
                + " || (activated_at IS NULL) || '|' || (paid_until BETWEEN now() + interval '71 hours'"
                + " AND now() + interval '73 hours') FROM miot_core.product_subscription WHERE id = '" + id + "'"));

        stubPreapproval(id, "authorized");
        notice(SUBSCRIPTION_TOPIC, id).then().statusCode(200).body("status", is("QUEUED"));
        process();
        assertEquals("ACTIVE", status(id));

        Instant charged = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        stubCharge("ch-first", id, "processed", "approved", 19990, "CLP", charged);
        notice(CHARGE_TOPIC, "ch-first");
        process();
        assertEquals(charged.atOffset(ZoneOffset.UTC).plusMonths(1).toInstant().getEpochSecond(),
                Long.parseLong(query("SELECT extract(epoch FROM paid_until)::bigint"
                        + " FROM miot_core.product_subscription WHERE id = '" + id + "'")));
        subscription(OWNER).then().body("status", is("ACTIVE")).body("activatedAt", notNullValue());
    }

    @Test
    void aRejectedFirstChargeEndsTheAccess() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubCharge("ch-no", id, "recycling", "rejected", 19990, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-no");
        process();
        assertEquals("PAST_DUE", status(id));
        plan(MEMBER, ORG).then().body("status", is("NONE"));

        stubCharge("ch-retry", id, "processed", "approved", 19990, "CLP", Instant.now().plusSeconds(5));
        notice(CHARGE_TOPIC, "ch-retry");
        process();
        assertEquals("ACTIVE", status(id));
        plan(MEMBER, ORG).then().body("status", is("ACTIVE"));
    }

    @Test
    void withoutANoticeTheAccessEndsAtTheFirstChargeGrace() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        exec("UPDATE miot_core.product_subscription SET paid_until = now() - interval '1 second' WHERE id = '"
                + id + "'");
        assertEquals("ACTIVE", status(id));
        plan(MEMBER, ORG).then().body("status", is("NONE"));
    }

    @Test
    void aSubscriptionCanceledBeforeItsFirstChargeEndsTheAccessAndGivesBackItsCode() throws SQLException {
        createPromo("BILL-BACK", 3, Map.of("maxRedemptions", 1));
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-BACK")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-BACK'"));
        stubPreapproval(id, "cancelled");
        notice(SUBSCRIPTION_TOPIC, id);
        process();
        assertEquals("CANCELED", status(id));
        plan(MEMBER, ORG).then().body("status", is("NONE"));
        assertEquals("0", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-BACK'"));

        checkout(OWNER2, ORG2, Map.of("offer", "PRO")).then().statusCode(200);
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/trial")
                .then().statusCode(409).body("code", is("trial_not_eligible"));
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/subscription/cancel")
                .then().statusCode(200).body("status", is("CANCELED"));
        plan(OWNER2, ORG2).then().body("status", is("NONE"));
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/trial")
                .then().statusCode(201).body("status", is("TRIAL"));
    }

    @Test
    void cancellationKeepsTheRedemptionWhenTheApprovedChargeNoticeIsLate() throws SQLException {
        createPromo("BILL-LATE", 1, Map.of("maxRedemptions", 1));
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-LATE")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        mp().stubFor(get(urlPathEqualTo("/authorized_payments/search")).withQueryParam("preapproval_id", equalTo(id))
                .willReturn(okJson("{\"paging\":{\"total\":1},\"results\":[{\"preapproval_id\":\"" + id
                        + "\",\"status\":\"processed\",\"payment\":{\"status\":\"approved\"}}]}")));

        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(200).body("status", is("CANCELED"));
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-LATE'"));

        stubCharge("ch-late", id, "processed", "approved", 4500, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-late").then().statusCode(200);
        process();
        subscription(OWNER).then().statusCode(200).body("status", is("CANCELED"))
                .body("activatedAt", notNullValue());
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-LATE'"));
    }

    @Test
    void aRetryAfterAProviderTimeoutAdoptsTheSubscriptionItCreated() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        String id = query("SELECT subscription_id FROM miot_core.checkout_session WHERE token_hash = '"
                + CheckoutSessions.hash(session) + "'");
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(201)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"mp-" + id + "\",\"status\":\"authorized\"}")
                .withFixedDelay(BillingTestProfile.READ_TIMEOUT_MS * 2)));
        CardCheckout.pay(session, OWNER).then().statusCode(502).body("code", is("billing_provider_error"));
        assertEquals("1", live(ORG));
        assertEquals("true", query("SELECT outcome_unknown::text FROM miot_core.checkout_session WHERE token_hash = '"
                + CheckoutSessions.hash(session) + "'"));

        stubSearchResult(id);
        CardCheckout.pay(session, "different@bill.test").then().log().ifValidationFails().statusCode(200)
                .body("status", is("ACTIVE"));
        assertEquals(id + "|mp-" + id, query("SELECT id || '|' || external_id FROM miot_core.product_subscription"
                + " WHERE status <> 'CANCELED' AND organization_id = (SELECT id FROM miot_core.organizations"
                + " WHERE slug = '" + ORG + "')"));
        subscription(OWNER).then().statusCode(200).body("payerEmail", is(OWNER));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")).withHeader("X-Idempotency-Key", equalTo(id)));
        mp().verify(2, getRequestedFor(urlPathEqualTo("/preapproval/search")));
    }

    @Test
    void aProviderAuthenticationFailureReleasesTheCheckoutReservation() throws SQLException {
        createPromo("BILL-AUTH", 1, Map.of("maxRedemptions", 1));
        String session = open(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-AUTH"))
                .then().statusCode(201).extract().path("id");
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(401)));
        CardCheckout.pay(session, OWNER).then().statusCode(502).body("code", is("billing_provider_error"));
        assertEquals("0", live(ORG));
        assertEquals("0", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-AUTH'"));

        CardCheckout.stubAuthorized(mp());
        CardCheckout.pay(session, OWNER).then().statusCode(200).body("status", is("ACTIVE"));
        mp().verify(0, getRequestedFor(urlPathEqualTo("/preapproval/search")));
    }

    @Test
    void anUnconfirmedAttemptDoesNotSendAnotherAuthorization() {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(503)));
        CardCheckout.pay(session, OWNER).then().statusCode(502).body("code", is("billing_provider_error"));
        CardCheckout.stubAuthorized(mp());
        CardCheckout.pay(session, OWNER).then().statusCode(409).body("code", is("checkout_pending"));
        open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(409).body("code", is("checkout_pending"));
        subscription(OWNER).then().statusCode(200).body("status", is("PENDING"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
        mp().verify(1, getRequestedFor(urlPathEqualTo("/preapproval/search")));
    }

    @Test
    void theWorkerRecoversAnAuthorizationAfterTheSessionExpires() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(503)));
        CardCheckout.pay(session, OWNER).then().statusCode(502);
        String id = query("SELECT subscription_id FROM miot_core.checkout_session");
        exec("UPDATE miot_core.checkout_session SET expires_at = now() - interval '1 minute'");
        CardCheckout.read(session).then().statusCode(404);

        stubSearchResult(id);
        process();

        subscription(OWNER).then().statusCode(200).body("status", is("ACTIVE")).body("payerEmail", is(OWNER));
        CardCheckout.read(session).then().statusCode(200).body("status", is("PAID"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void aProviderNoticeRecoversAnAuthorizationMissingFromSearch() throws SQLException {
        String session = open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(201).extract().path("id");
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(503)));
        CardCheckout.pay(session, OWNER).then().statusCode(502);
        String id = query("SELECT subscription_id FROM miot_core.checkout_session");
        mp().stubFor(get(urlEqualTo("/preapproval/mp-" + id))
                .willReturn(okJson(remoteSubscription("mp-" + id, id, "authorized"))));

        notice(SUBSCRIPTION_TOPIC, "mp-" + id).then().statusCode(200);
        process();

        subscription(OWNER).then().statusCode(200).body("status", is("ACTIVE"));
        assertEquals("mp-" + id, query("SELECT external_id FROM miot_core.product_subscription WHERE id = '"
                + id + "'"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void anExpiredRedirectCheckoutGivesBackItsRedemption() throws SQLException {
        createPromo("BILLLEGACY", 1, Map.of("maxRedemptions", 1));
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILLLEGACY")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        exec("UPDATE miot_core.product_subscription SET status = 'PENDING', paid_until = NULL,"
                + " checkout_url = 'https://example.test/previous-checkout', created_at = now() - interval '3 days'"
                + " WHERE external_id = '" + id + "'");
        assertEquals("1", query("SELECT count(*) FROM miot_core.promotion_redemption"));

        assertEquals(1, await(subscriptions::expireStale));

        assertEquals("CANCELED", status(id));
        assertEquals("0", query("SELECT count(*) FROM miot_core.promotion_redemption"));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id)));
    }

    @Test
    void aNoticeWithABadSignatureIsRefused() throws SQLException {
        given().header("x-signature", "ts=1700000000,v1=" + "0".repeat(64)).header("x-request-id", "r-1")
                .queryParam("data.id", "123").queryParam("type", CHARGE_TOPIC)
                .contentType(ContentType.JSON).body("{}")
                .when().post(WEBHOOK).then().statusCode(401);
        given().queryParam("data.id", "123").queryParam("type", CHARGE_TOPIC)
                .contentType(ContentType.JSON).body("{}")
                .when().post(WEBHOOK).then().statusCode(401);
        assertEquals("0", query("SELECT count(*) FROM miot_core.billing_notice"));
        notice("merchant_order", "55").then().statusCode(200).body("status", is("IGNORED"));
        given().queryParam("data.id", "123").queryParam("type", CHARGE_TOPIC)
                .contentType(ContentType.JSON).body("{}")
                .when().post("/webhooks/billing/other").then().statusCode(404);
    }

    @Test
    void theReconcileTaskQueuesSubscriptionsWithoutAPaidPeriodAhead() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        checkout(OWNER2, ORG2, Map.of("offer", "PRO")).then().statusCode(200);
        String paid = subscriptionOf(ORG);
        String provisional = subscriptionOf(ORG2);
        exec("UPDATE miot_core.product_subscription SET activated_at = now(), paid_until = now() + interval '20 days'"
                + " WHERE id = '" + paid + "'");
        await(notices::queueReconcile);
        assertEquals(provisional, reconcileQueued(paid, provisional));

        String generation = query("SELECT generation FROM miot_core.billing_notice WHERE resource_id = '"
                + provisional + "'");
        await(notices::queueReconcile);
        assertEquals(generation, query("SELECT generation FROM miot_core.billing_notice WHERE resource_id = '"
                + provisional + "'"));

        exec("DELETE FROM miot_core.billing_notice");
        exec("UPDATE miot_core.product_subscription SET paid_until = now() + interval '12 hours' WHERE id = '"
                + paid + "'");
        exec("UPDATE miot_core.product_subscription SET status = 'CANCELED', canceled_at = now() WHERE id = '"
                + provisional + "'");
        await(notices::queueReconcile);
        assertEquals(paid, reconcileQueued(paid, provisional));

        exec("DELETE FROM miot_core.billing_notice");
        exec("UPDATE miot_core.product_subscription SET status = 'PAST_DUE', paid_until = now() + interval '20 days'"
                + " WHERE id = '" + paid + "'");
        await(notices::queueReconcile);
        assertEquals(paid, reconcileQueued(paid, provisional));
    }

    @Test
    void aReconcileAppliesAMissedApprovedChargeOnce() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubPreapproval(id, "authorized");
        Instant charged = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        mp().stubFor(get(urlPathEqualTo("/authorized_payments/search")).withQueryParam("preapproval_id", equalTo(id))
                .withQueryParam("offset", equalTo("0")).withQueryParam("limit", equalTo("15"))
                .willReturn(okJson("{\"paging\":{\"offset\":0,\"limit\":15,\"total\":3},\"results\":["
                        + invoice("ch-missed", id, "processed", "approved", charged) + ","
                        + invoice("ch-other", "another", "processed", "approved", charged) + "]}")));
        mp().stubFor(get(urlPathEqualTo("/authorized_payments/search")).withQueryParam("preapproval_id", equalTo(id))
                .withQueryParam("offset", equalTo("2"))
                .willReturn(okJson("{\"paging\":{\"offset\":2,\"limit\":15,\"total\":3},\"results\":["
                        + invoice("ch-declined", id, "recycling", "rejected", charged.minus(1, ChronoUnit.DAYS))
                        + "]}")));

        await(notices::queueReconcile);
        process();
        assertEquals("ACTIVE|false", query("SELECT status || '|' || (activated_at IS NULL)"
                + " FROM miot_core.product_subscription WHERE id = '" + id + "'"));
        assertEquals(charged.atOffset(ZoneOffset.UTC).plusMonths(1).toInstant().getEpochSecond(),
                Long.parseLong(query("SELECT extract(epoch FROM paid_until)::bigint"
                        + " FROM miot_core.product_subscription WHERE id = '" + id + "'")));
        String charges = "SELECT string_agg(external_id || '=' || status, ',' ORDER BY external_id)"
                + " FROM miot_core.billing_charge WHERE subscription_id = '" + id + "'";
        assertEquals("ch-declined=REJECTED,ch-missed=APPROVED", query(charges));
        String paidUntil = paidUntil(id);
        String audits = "SELECT string_agg(action, ',' ORDER BY action) FROM miot_iam.iam_audit_event"
                + " WHERE actor = 'billing' AND target = '" + id + "'";
        String audited = query(audits);

        exec("UPDATE miot_core.billing_notice SET status = 'PENDING', next_attempt_at = now()"
                + " WHERE kind = 'RECONCILE' AND resource_id = '" + id + "'");
        process();
        assertEquals("DONE", query("SELECT status FROM miot_core.billing_notice WHERE kind = 'RECONCILE'"
                + " AND resource_id = '" + id + "'"));
        assertEquals(paidUntil, paidUntil(id));
        assertEquals("ACTIVE", status(id));
        assertEquals("ch-declined=REJECTED,ch-missed=APPROVED", query(charges));
        assertEquals(audited, query(audits));
    }

    @Test
    void anApprovedChargeActivatesOnceAndOldOrRepeatedNoticesChangeNothing() throws SQLException {
        String id = paidSubscription(19990);
        plan(MEMBER, ORG).then().log().ifValidationFails().statusCode(200)
                .body("status", is("ACTIVE"))
                .body("source", is("SUBSCRIPTION"))
                .body("offer.code", is("PRO"))
                .body("limits.sharedBoards", is(20))
                .body("validUntil", notNullValue())
                .body("introPrice", nullValue());
        String paidUntil = paidUntil(id);

        notice(CHARGE_TOPIC, "ch-" + id + "-1").then().statusCode(200).body("status", is("QUEUED"));
        process();
        assertEquals(paidUntil, paidUntil(id));

        stubCharge("ch-" + id + "-0", id, "recycling", "rejected", 19990, "CLP", Instant.now().minus(40,
                ChronoUnit.DAYS));
        notice(CHARGE_TOPIC, "ch-" + id + "-0");
        process();
        assertEquals("ACTIVE", status(id));
        assertEquals(paidUntil, paidUntil(id));
    }

    @Test
    void aChargeOfAnotherAmountOrCurrencyGivesNoAccess() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubCharge("ch-low", id, "processed", "approved", 100, "CLP", Instant.now());
        stubCharge("ch-usd", id, "processed", "approved", 19990, "USD", Instant.now());
        notice(CHARGE_TOPIC, "ch-low");
        notice(CHARGE_TOPIC, "ch-usd");
        String provisional = paidUntil(id);
        process();
        assertEquals("MISMATCHED,MISMATCHED", query("SELECT string_agg(status, ',') FROM miot_core.billing_charge"
                + " WHERE subscription_id = '" + id + "'"));
        assertEquals("true", query("SELECT (activated_at IS NULL)::text FROM miot_core.product_subscription WHERE id = '"
                + id + "'"));
        assertEquals(provisional, paidUntil(id));
    }

    @Test
    void aRejectedRenewalIsPastDueWithAccessUntilThePaidEnd() throws SQLException {
        String id = paidSubscription(19990);
        stubCharge("ch-" + id + "-2", id, "recycling", "rejected", 19990, "CLP", Instant.now().plusSeconds(60));
        notice(CHARGE_TOPIC, "ch-" + id + "-2");
        process();
        assertEquals("PAST_DUE", status(id));
        plan(MEMBER, ORG).then().body("status", is("PAST_DUE")).body("offer.code", is("PRO"))
                .body("validUntil", notNullValue());

        exec("UPDATE miot_core.product_subscription SET paid_until = now() - interval '1 minute' WHERE id = '"
                + id + "'");
        plan(MEMBER, ORG).then().body("status", is("NONE"));
    }

    @Test
    void theIntroductoryPriceEndsOnceAfterItsLastCharge() throws SQLException {
        createPromo("BILL-INTRO", 3, Map.of());
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-INTRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        Instant start = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        for (int i = 1; i <= 2; i++) {
            stubCharge("ch-i" + i, id, "processed", "approved", 4500, "CLP", start.plusSeconds(i));
            notice(CHARGE_TOPIC, "ch-i" + i);
        }
        process();
        plan(MEMBER, ORG).then().body("status", is("ACTIVE")).body("introPrice", is(4500))
                .body("introUntil", notNullValue());
        assertEquals(0, (int) await(() -> introEnd.run()));

        stubCharge("ch-i3", id, "processed", "approved", 4500, "CLP", start.plusSeconds(3));
        notice(CHARGE_TOPIC, "ch-i3");
        process();
        assertEquals("0|4500", query("SELECT intro_charges_left || '|' || current_amount "
                + "FROM miot_core.product_subscription WHERE id = '" + id + "'"));

        stubCharge("ch-early", id, "processed", "approved", 19990, "CLP", start.plusSeconds(3));
        notice(CHARGE_TOPIC, "ch-early");
        process();
        assertEquals("APPROVED", query("SELECT status FROM miot_core.billing_charge WHERE external_id = 'ch-early'"));

        assertEquals(1, (int) await(() -> introEnd.run()));
        assertEquals(0, (int) await(() -> introEnd.run()));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("19990")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.currency_id", equalTo("CLP"))));
        assertEquals("19990", query("SELECT current_amount FROM miot_core.product_subscription WHERE id = '"
                + id + "'"));

        stubCharge("ch-late", id, "processed", "approved", 4500, "CLP", start.plusSeconds(2));
        notice(CHARGE_TOPIC, "ch-late");
        process();
        assertEquals("APPROVED", query("SELECT status FROM miot_core.billing_charge WHERE external_id = 'ch-late'"));

        stubCharge("ch-i4", id, "processed", "approved", 19990, "CLP", start.plusSeconds(4));
        notice(CHARGE_TOPIC, "ch-i4");
        process();
        assertEquals("APPROVED", query("SELECT status FROM miot_core.billing_charge WHERE external_id = 'ch-i4'"));
    }

    @Test
    void cancelingKeepsAccessUntilThePaidEndAndALateNoticeDoesNotReopen() throws SQLException {
        String id = paidSubscription(19990);
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().log().ifValidationFails().statusCode(200).body("status", is("CANCELED"));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
        plan(MEMBER, ORG).then().body("status", is("CANCELED")).body("offer.code", is("PRO"));

        stubPreapproval(id, "authorized");
        notice(SUBSCRIPTION_TOPIC, id);
        process();
        assertEquals("CANCELED", status(id));
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(404).body("code", is("subscription_not_found"));
    }

    @Test
    void anActiveSubscriptionWithoutARenewalStopsAfterTheGrace() throws SQLException {
        String id = paidSubscription(19990);
        exec("UPDATE miot_core.product_subscription SET paid_until = now() - interval '2 days' WHERE id = '" + id + "'");
        plan(MEMBER, ORG).then().body("status", is("ACTIVE"));
        exec("UPDATE miot_core.product_subscription SET paid_until = now() - interval '4 days' WHERE id = '" + id + "'");
        plan(MEMBER, ORG).then().body("status", is("NONE"));
    }

    @Test
    void aCancelRefusedForAnAlreadyCanceledSubscriptionStillCancels() throws SQLException {
        String id = paidSubscription(19990);
        mp().stubFor(put(urlEqualTo("/preapproval/" + id)).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json").withBody("{\"message\":\"already cancelled\"}")));
        stubPreapproval(id, "cancelled");
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().log().ifValidationFails().statusCode(200).body("status", is("CANCELED"));

        checkout(OWNER2, ORG2, Map.of("offer", "PRO")).then().statusCode(200);
        String other = subscriptionOf(ORG2);
        mp().stubFor(put(urlEqualTo("/preapproval/" + other)).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json").withBody("{\"message\":\"cannot cancel\"}")));
        stubPreapproval(other, "pending");
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/subscription/cancel")
                .then().statusCode(422).body("code", is("billing_provider_rejected"));
        assertEquals("ACTIVE", status(other));
    }

    @Test
    void theProviderCancelingIsApplied() throws SQLException {
        String id = paidSubscription(19990);
        stubPreapproval(id, "cancelled");
        notice(SUBSCRIPTION_TOPIC, id);
        process();
        assertEquals("CANCELED", status(id));
    }

    @Test
    void aTrialIsGivenOnceAndNotAfterASubscription() {
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/trial")
                .then().log().ifValidationFails().statusCode(201)
                .body("status", is("TRIAL"))
                .body("offer.code", is("PRO"))
                .body("source", is("TRIAL"))
                .body("limits.sharedBoards", is(20))
                .body("trialEndsAt", notNullValue());
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/trial")
                .then().statusCode(409).body("code", is("trial_used"));

        paidSubscription(19990);
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/trial")
                .then().statusCode(409).body("code", is("trial_not_eligible"));
    }

    @Test
    void aPlatformPlanWinsOverTheSubscription() {
        paidSubscription(19990);
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL)).contentType(ContentType.JSON)
                .body(Map.of("offer", "ENTERPRISE"))
                .when().put("/api/v1/platform/orgs/" + ORG + "/products/trama/plan").then().statusCode(200);
        plan(MEMBER, ORG).then().body("offer.code", is("ENTERPRISE")).body("source", is("MANUAL"))
                .body("limits.members", nullValue());
    }

    @Test
    void theCreditIsTheUnusedPartOfTheLastCharge() {
        Instant paidUntil = Instant.parse("2027-02-01T00:00:00Z");
        BigDecimal charged = BigDecimal.valueOf(19990);
        assertEquals(19990, PlanChanges.credit(charged, paidUntil, Period.MONTHLY,
                Instant.parse("2027-01-01T00:00:00Z")));
        assertEquals(9995, PlanChanges.credit(charged, paidUntil, Period.MONTHLY,
                Instant.parse("2027-01-16T12:00:00Z")));
        assertEquals(0, PlanChanges.credit(charged, paidUntil, Period.MONTHLY, paidUntil));
        assertEquals(0, PlanChanges.credit(charged, paidUntil, Period.MONTHLY, paidUntil.plusSeconds(60)));
        assertEquals(19990, PlanChanges.credit(charged, paidUntil, Period.MONTHLY,
                Instant.parse("2026-12-01T00:00:00Z")));
        assertEquals(19990, PlanChanges.credit(new BigDecimal("19990.50"), paidUntil, Period.MONTHLY,
                Instant.parse("2027-01-01T00:00:00Z")));
        assertEquals(99950, PlanChanges.credit(BigDecimal.valueOf(199900), Instant.parse("2028-01-01T00:00:00Z"),
                Period.ANNUAL, Instant.parse("2027-07-02T12:00:00Z")));
        assertEquals(0, PlanChanges.credit(null, paidUntil, Period.MONTHLY, Instant.parse("2027-01-10T00:00:00Z")));
    }

    @Test
    void anUpgradeChargesTheNewPriceLessTheCreditAndReplacesTheSubscription() throws SQLException {
        String old = paidSubscription(19990);
        Instant now = Instant.now();
        Instant paidUntil = now.plus(15, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        exec("UPDATE miot_core.product_subscription SET paid_until = '" + paidUntil + "' WHERE id = '" + old + "'");
        long expected = PlanChanges.credit(BigDecimal.valueOf(19990), paidUntil, Period.MONTHLY, now);
        given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON).body(Map.of("offer", "STARTER"))
                .when().post(base(ORG) + "/subscription/change").then().statusCode(200);

        String session = open(OWNER, ORG, Map.of("offer", "team")).then().log().ifValidationFails().statusCode(201)
                .extract().path("id");
        Response view = CardCheckout.read(session).then().statusCode(200).body("offer.code", is("TEAM"))
                .body("listAmount", is(59990)).body("intro", nullValue())
                .body("change.from.code", is("PRO")).body("change.from.name", is("Pro")).extract().response();
        int credit = view.path("change.credit");
        assertTrue(credit <= expected && credit >= expected - 1, credit + " vs " + expected);
        assertEquals(59990 - credit, (int) view.path("firstAmount"));

        CardCheckout.pay(session, OWNER).then().log().ifValidationFails().statusCode(200).body("status", is("ACTIVE"));
        String id = subscriptionOf(ORG);
        mp().verify(postRequestedFor(urlEqualTo("/preapproval")).withHeader("X-Idempotency-Key", equalTo(id))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount",
                        equalTo(String.valueOf(59990 - credit)))));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + old))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
        assertEquals("CANCELED|" + id + "|true|null", query("SELECT status || '|' || replaced_by || '|'"
                + " || (paid_until <= now()) || '|' || coalesce(scheduled_offer, 'null')"
                + " FROM miot_core.product_subscription WHERE id = '" + old + "'"));
        assertEquals("DONE", query("SELECT status FROM miot_core.billing_notice WHERE kind = 'REPLACED'"));
        plan(MEMBER, ORG).then().body("status", is("ACTIVE")).body("offer.code", is("TEAM"))
                .body("limits.members", is(5));
        subscription(OWNER).then().body("offer.code", is("TEAM")).body("amount", is(59990 - credit))
                .body("listAmount", is(59990)).body("introChargesLeft", is(1)).body("scheduledChange", nullValue());

        stubCharge("ch-up", id, "processed", "approved", 59990 - credit, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-up");
        process();
        assertEquals(1, (int) await(() -> introEnd.run()));
        mp().verify(putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("59990"))));
        subscription(OWNER).then().body("amount", is(59990)).body("status", is("ACTIVE"));
    }

    @Test
    void anUpgradeChargesAtLeastTheMinimum() throws SQLException {
        String old = paidSubscription(19990);
        exec("UPDATE miot_core.billing_charge SET amount = 59500 WHERE subscription_id = '" + old + "'");
        exec("UPDATE miot_core.product_subscription SET paid_until = now() + interval '1 month' WHERE id = '"
                + old + "'");
        String session = open(OWNER, ORG, Map.of("offer", "TEAM")).then().statusCode(201).extract().path("id");
        CardCheckout.read(session).then().statusCode(200).body("firstAmount", is(950)).body("listAmount", is(59990));
    }

    @Test
    void aChangeThatIsNotAnUpgradeOrNotAllowedIsRefused() throws SQLException {
        String id = paidSubscription(19990);
        open(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(409).body("code", is("change_not_upgrade"));
        open(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
        createPromo("BILL-UP", 3, Map.of());
        open(OWNER, ORG, Map.of("offer", "TEAM", "promoCode", "BILL-UP")).then().statusCode(422)
                .body("code", is("promo_code_invalid"));
        change(OWNER, ORG, Map.of("offer", "TEAM")).then().statusCode(409).body("code", is("change_requires_payment"));
        change(OWNER, ORG, Map.of("offer", "PRO", "period", "ANNUAL")).then().statusCode(409)
                .body("code", is("change_requires_payment"));
        change(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(409).body("code", is("subscription_exists"));
        change(ADMIN, ORG, Map.of("offer", "STARTER")).then().statusCode(403);
        change(OWNER2, ORG2, Map.of("offer", "STARTER")).then().statusCode(404)
                .body("code", is("subscription_not_found"));

        exec("UPDATE miot_core.product_subscription SET period = 'ANNUAL', list_amount = 199900,"
                + " current_amount = 199900 WHERE id = '" + id + "'");
        open(OWNER, ORG, Map.of("offer", "TEAM")).then().statusCode(422).body("code", is("period_change_unsupported"));
        change(OWNER, ORG, Map.of("offer", "STARTER", "period", "MONTHLY")).then().statusCode(422)
                .body("code", is("period_change_unsupported"));

        exec("UPDATE miot_core.product_subscription SET status = 'PAST_DUE' WHERE id = '" + id + "'");
        open(OWNER, ORG, Map.of("offer", "TEAM", "period", "ANNUAL")).then().statusCode(409)
                .body("code", is("subscription_not_active"));
        change(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(409)
                .body("code", is("subscription_not_active"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
        mp().verify(0, putRequestedFor(urlPathMatching("/preapproval/.*")));
    }

    @Test
    void anUpgradeSessionIsOutdatedWhenTheSubscriptionChanged() {
        paidSubscription(19990);
        String session = open(OWNER, ORG, Map.of("offer", "TEAM")).then().statusCode(201).extract().path("id");
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(200);
        CardCheckout.pay(session, OWNER).then().statusCode(409).body("code", is("session_outdated"));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void aFailedCancelOfTheReplacedSubscriptionIsRetriedByTheWorker() throws SQLException {
        String old = paidSubscription(19990);
        mp().stubFor(put(urlEqualTo("/preapproval/" + old)).willReturn(aResponse().withStatus(500)));
        String session = open(OWNER, ORG, Map.of("offer", "TEAM")).then().statusCode(201).extract().path("id");
        CardCheckout.pay(session, OWNER).then().statusCode(200).body("status", is("ACTIVE"));
        assertEquals("CANCELED", status(old));
        assertEquals("PENDING", query("SELECT status FROM miot_core.billing_notice WHERE kind = 'REPLACED'"
                + " AND resource_id = '" + old + "'"));
        plan(MEMBER, ORG).then().body("offer.code", is("TEAM"));

        mp().stubFor(put(urlEqualTo("/preapproval/" + old)).willReturn(okJson("{}")));
        exec("UPDATE miot_core.billing_notice SET next_attempt_at = now() WHERE kind = 'REPLACED'");
        process();
        assertEquals("DONE", query("SELECT status FROM miot_core.billing_notice WHERE kind = 'REPLACED'"));
        mp().verify(2, putRequestedFor(urlEqualTo("/preapproval/" + old))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
    }

    @Test
    void aDowngradeIsScheduledAndAppliedAtTheNextCharge() throws SQLException {
        String id = paidSubscription(19990);
        String validUntil = subscription(OWNER).then().extract().path("validUntil");
        change(OWNER, ORG, Map.of("offer", "starter")).then().log().ifValidationFails().statusCode(200)
                .body("offer.code", is("PRO")).body("amount", is(9990)).body("listAmount", is(19990))
                .body("scheduledChange.offer.code", is("STARTER")).body("scheduledChange.offer.name", is("Starter"))
                .body("scheduledChange.amount", is(9990)).body("scheduledChange.effectiveAt", is(validUntil));
        mp().verify(putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("9990"))));
        plan(MEMBER, ORG).then().body("offer.code", is("PRO"));
        assertEquals(0, (int) await(() -> introEnd.run()));

        stubCharge("ch-down", id, "processed", "approved", 9990, "CLP", Instant.now().plusSeconds(60));
        notice(CHARGE_TOPIC, "ch-down");
        process();
        plan(MEMBER, ORG).then().body("offer.code", is("STARTER")).body("limits.sharedBoards", is(3));
        subscription(OWNER).then().body("offer.code", is("STARTER")).body("amount", is(9990))
                .body("listAmount", is(9990)).body("scheduledChange", nullValue());
        assertEquals("1", query("SELECT count(*) FROM miot_iam.iam_audit_event WHERE action = 'subscription.changed'"
                + " AND target = '" + id + "'"));
    }

    @Test
    void aScheduledChangeIsCanceledByTheOwnerOrWithTheSubscription() throws SQLException {
        String id = paidSubscription(19990);
        change(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(200);
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/change/cancel")
                .then().log().ifValidationFails().statusCode(200).body("scheduledChange", nullValue())
                .body("amount", is(19990)).body("offer.code", is("PRO"));
        mp().verify(putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("19990"))));

        change(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(200);
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(200).body("status", is("CANCELED")).body("scheduledChange", nullValue());
        assertEquals("null", query("SELECT coalesce(scheduled_offer, 'null') FROM miot_core.product_subscription"
                + " WHERE id = '" + id + "'"));
    }

    @Test
    void aScheduledChangeEndsTheIntroductoryPrice() {
        createPromo("BILL-DOWN", 3, Map.of());
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-DOWN")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubCharge("ch-d1", id, "processed", "approved", 4500, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-d1");
        process();
        change(OWNER, ORG, Map.of("offer", "STARTER")).then().statusCode(200).body("amount", is(9990))
                .body("introChargesLeft", is(0));
        assertEquals(0, (int) await(() -> introEnd.run()));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id)));
    }

    private static Response change(String email, String slug, Map<String, String> body) {
        return given().header("Authorization", bearer(email)).contentType(ContentType.JSON).body(body)
                .when().post(base(slug) + "/subscription/change");
    }

    private String paidSubscription(long amount) {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubCharge("ch-" + id + "-1", id, "processed", "approved", amount, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-" + id + "-1").then().statusCode(200);
        process();
        try {
            assertEquals("ACTIVE", status(id));
            assertEquals("true", query("SELECT (activated_at IS NOT NULL)::text"
                    + " FROM miot_core.product_subscription WHERE id = '" + id + "'"));
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
        return id;
    }

    private void process() {
        await(() -> notices.processDue());
    }

    private static <T> T await(Supplier<Uni<T>> call) {
        try {
            return VertxContextSupport.subscribeAndAwait(call);
        } catch (Throwable e) {
            throw new IllegalStateException(e);
        }
    }

    private static void stubCharge(String chargeId, String preapprovalId, String status, String paymentStatus,
            long amount, String currency, Instant at) {
        mp().stubFor(get(urlEqualTo("/authorized_payments/" + chargeId)).willReturn(okJson("{\"id\":\"" + chargeId
                + "\",\"preapproval_id\":\"" + preapprovalId + "\",\"status\":\"" + status
                + "\",\"transaction_amount\":" + amount + ",\"currency_id\":\"" + currency
                + "\",\"debit_date\":\"" + at + "\",\"payment\":{\"id\":\"p-" + chargeId + "\",\"status\":\""
                + paymentStatus + "\"}}")));
    }

    @Test
    void aReconcileOfAPausedSubscriptionRecordsTheMissedChargeAndStaysPastDue() throws SQLException {
        checkout(OWNER, ORG, Map.of("offer", "PRO")).then().statusCode(200);
        String id = subscriptionOf(ORG);
        stubPreapproval(id, "paused");
        mp().stubFor(get(urlPathEqualTo("/authorized_payments/search")).withQueryParam("preapproval_id", equalTo(id))
                .willReturn(okJson("{\"paging\":{\"offset\":0,\"limit\":15,\"total\":1},\"results\":["
                        + invoice("ch-before-pause", id, "processed", "approved",
                                Instant.now().minus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS)) + "]}")));

        await(notices::queueReconcile);
        process();
        assertEquals("ch-before-pause=APPROVED", query("SELECT string_agg(external_id || '=' || status, ',')"
                + " FROM miot_core.billing_charge WHERE subscription_id = '" + id + "'"));
        assertEquals("PAST_DUE", status(id));
    }

    private static String invoice(String chargeId, String preapprovalId, String status, String paymentStatus,
            Instant at) {
        return "{\"id\":\"" + chargeId + "\",\"preapproval_id\":\"" + preapprovalId + "\",\"status\":\"" + status
                + "\",\"transaction_amount\":19990,\"currency_id\":\"CLP\",\"debit_date\":\"" + at
                + "\",\"payment\":{\"id\":\"p-" + chargeId + "\",\"status\":\"" + paymentStatus + "\"}}";
    }

    private String reconcileQueued(String... ids) throws SQLException {
        return query("SELECT string_agg(resource_id, ',' ORDER BY resource_id) FROM miot_core.billing_notice"
                + " WHERE kind = 'RECONCILE' AND status = 'PENDING' AND resource_id IN ('" + String.join("','", ids)
                + "')");
    }

    private static void stubPreapproval(String id, String status) {
        mp().stubFor(get(urlEqualTo("/preapproval/" + id)).willReturn(okJson(remoteSubscription(id, id, status))));
    }

    private static void stubSearchResult(String id) {
        mp().stubFor(get(urlPathEqualTo("/preapproval/search")).withQueryParam("payer_email", equalTo(OWNER))
                .withQueryParam("offset", equalTo("0"))
                .willReturn(okJson("{\"paging\":{\"offset\":0,\"limit\":2,\"total\":3},\"results\":["
                        + remoteSubscription("mp-other", "another-checkout", "authorized") + ","
                        + remoteSubscription("mp-pending", id, "pending") + "]}")));
        mp().stubFor(get(urlPathEqualTo("/preapproval/search")).withQueryParam("payer_email", equalTo(OWNER))
                .withQueryParam("offset", equalTo("2"))
                .willReturn(okJson("{\"paging\":{\"offset\":2,\"limit\":2,\"total\":3},\"results\":["
                        + remoteSubscription("mp-" + id, id, "authorized") + "]}")));
    }

    private static String remoteSubscription(String externalId, String reference, String status) {
        return "{\"id\":\"" + externalId + "\",\"status\":\"" + status + "\",\"external_reference\":\""
                + reference + "\",\"auto_recurring\":{\"transaction_amount\":19990,\"currency_id\":\"CLP\"}}";
    }

    private static Response notice(String type, String dataId) {
        String ts = String.valueOf(Instant.now().getEpochSecond());
        String requestId = UUID.randomUUID().toString();
        String signature = hmac("id:" + dataId + ";request-id:" + requestId + ";ts:" + ts + ";");
        return given().header("x-signature", "ts=" + ts + ",v1=" + signature).header("x-request-id", requestId)
                .queryParam("data.id", dataId).queryParam("type", type)
                .contentType(ContentType.JSON)
                .body("{\"type\":\"" + type + "\",\"data\":{\"id\":\"" + dataId + "\"}}")
                .when().post(WEBHOOK);
    }

    private static String hmac(String manifest) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(BillingTestProfile.WEBHOOK_SECRET.getBytes(StandardCharsets.UTF_8),
                    "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(manifest.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static void createPromo(String code, int months, Map<String, Object> extra) {
        Map<String, Object> body = new HashMap<>(extra);
        body.put("code", code);
        body.put("offers", List.of("STARTER", "PRO"));
        body.put("introPrice", 4500);
        body.put("introMonths", months);
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL)).contentType(ContentType.JSON)
                .body(body).when().post("/api/v1/platform/products/trama/promo-codes")
                .then().log().ifValidationFails().statusCode(201).body("code", is(code));
    }

    private static RequestSpecification platform() {
        return given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL)).contentType(ContentType.JSON);
    }

    private static Response checkPromo(String code) {
        return given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON)
                .body(Map.of("code", code, "offer", "PRO"))
                .when().post(base(ORG) + "/promo-codes/check");
    }

    private static Response checkout(String email, String slug, Map<String, String> body) {
        return CardCheckout.checkout(email, slug, body);
    }

    private static Response open(String email, String slug, Map<String, String> body) {
        return CardCheckout.open(email, slug, body);
    }

    private static Response subscription(String email) {
        return given().header("Authorization", bearer(email)).when().get(base(ORG) + "/subscription");
    }

    private static Response plan(String email, String slug) {
        return given().header("Authorization", bearer(email)).when().get(base(slug) + "/plan");
    }

    private static String base(String slug) {
        return "/api/v1/orgs/" + slug + "/products/trama";
    }

    private String subscriptionOf(String slug) {
        try {
            return query("SELECT s.id FROM miot_core.product_subscription s JOIN miot_core.organizations o"
                    + " ON o.id = s.organization_id WHERE o.slug = '" + slug + "' AND s.status <> 'CANCELED'");
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
    }

    private static WireMockServer mp() {
        return BillingTestProfile.MercadoPagoMock.server();
    }

    private static <T> List<T> parallel(int n, IntCall<T> call) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            List<Future<T>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                int index = i;
                futures.add(pool.submit((Callable<T>) () -> call.apply(index)));
            }
            List<T> out = new ArrayList<>();
            for (Future<T> f : futures) {
                out.add(f.get());
            }
            return out;
        } finally {
            pool.shutdown();
        }
    }

    private interface IntCall<T> {
        T apply(int i);
    }

    private String live(String slug) throws SQLException {
        return query("SELECT count(*) FROM miot_core.product_subscription s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + slug + "' AND s.status <> 'CANCELED'");
    }

    private String status(String id) throws SQLException {
        return query("SELECT status FROM miot_core.product_subscription WHERE id = '" + id + "'");
    }

    private String paidUntil(String id) throws SQLException {
        return query("SELECT paid_until::text FROM miot_core.product_subscription WHERE id = '" + id + "'");
    }

    private String query(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement(); var rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private void exec(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
