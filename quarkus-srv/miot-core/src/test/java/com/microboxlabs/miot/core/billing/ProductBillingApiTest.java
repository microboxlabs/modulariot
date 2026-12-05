package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.put;
import static com.github.tomakehurst.wiremock.client.WireMock.putRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.vertx.VertxContextSupport;
import io.restassured.http.ContentType;
import io.smallrye.mutiny.Uni;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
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

/** Checkout, discount codes, trials, provider notices and the end of the introductory price, against a mock provider. */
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
    private static final String CHARGE_TOPIC = "subscription_authorized_payment";
    private static final String SUBSCRIPTION_TOPIC = "subscription_preapproval";

    @Inject
    AgroalDataSource ds;

    @Inject
    BillingNotices notices;

    @Inject
    IntroPriceEnd introEnd;

    @Inject
    Subscriptions subscriptions;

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
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(201)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"{{jsonPath request.body '$.external_reference'}}\","
                        + "\"init_point\":\"https://mp.test/pay/{{jsonPath request.body '$.external_reference'}}\","
                        + "\"status\":\"pending\"}")
                .withTransformers("response-template")));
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
    void checkoutCreatesOnePendingSubscriptionAndARetryReusesIt() throws SQLException {
        String url = checkout(OWNER, ORG, Map.of("offer", "pro", "payerEmail", "Payer@Bill.Test"))
                .then().log().ifValidationFails().statusCode(200).extract().path("url");
        String id = idOf(url);
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval"))
                .withHeader("Authorization", equalTo("Bearer TEST-token"))
                .withHeader("X-Idempotency-Key", equalTo(id))
                .withRequestBody(matchingJsonPath("$.external_reference", equalTo(id)))
                .withRequestBody(matchingJsonPath("$.payer_email", equalTo("payer@bill.test")))
                .withRequestBody(matchingJsonPath("$.status", equalTo("pending")))
                .withRequestBody(matchingJsonPath("$.back_url", equalTo("https://app.example.test/billing")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("19990")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.currency_id", equalTo("CLP")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.frequency", equalTo("1")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.frequency_type", equalTo("months"))));

        checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", "payer@bill.test")).then().statusCode(200)
                .body("url", is(url));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
        assertEquals("1", live(ORG));
        subscription(OWNER).then().statusCode(200).body("status", is("PENDING")).body("checkoutUrl", is(url))
                .body("amount", is(19990)).body("offer.code", is("PRO"));

        String annual = checkout(OWNER, ORG, Map.of("offer", "PRO", "period", "ANNUAL", "payerEmail", OWNER))
                .then().statusCode(200).extract().path("url");
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("199900")))
                .withRequestBody(matchingJsonPath("$.auto_recurring.frequency", equalTo("12"))));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
        assertEquals("1", live(ORG));
        assertEquals("CANCELED", query("SELECT status FROM miot_core.product_subscription WHERE id = '" + id + "'"));
        assertNotEquals(url, annual);
        plan(MEMBER, ORG).then().body("status", is("NONE"));
    }

    @Test
    void aFailedReplacementLeavesTheOldCheckoutCanceledAndANewOneWorks() throws SQLException {
        createPromo("BILL-ONE", 3, Map.of("maxRedemptions", 1));
        String first = idOf(checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-ONE", "payerEmail",
                OWNER)).then().statusCode(200).extract().path("url"));
        String second = idOf(checkout(OWNER, ORG, Map.of("offer", "STARTER", "promoCode", "BILL-ONE", "payerEmail",
                OWNER)).then().log().ifValidationFails().statusCode(200).extract().path("url"));
        assertEquals("CANCELED", status(first));
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-ONE'"));

        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(500)));
        checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", OWNER)).then().statusCode(502)
                .body("code", is("billing_provider_error"));
        assertEquals("CANCELED", status(second));
        assertEquals("0", live(ORG));
    }

    @Test
    void anActiveSubscriptionIsNotReplacedByACheckout() {
        paidSubscription(19990);
        checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", OWNER)).then().statusCode(409)
                .body("code", is("subscription_exists"));
    }

    @Test
    void twoSimultaneousCheckoutsLeaveOneLiveSubscription() throws Exception {
        List<String> urls = parallel(2, i -> checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", OWNER))
                .then().statusCode(200).extract().<String>path("url"));
        assertEquals(urls.get(0), urls.get(1));
        idOf(urls.get(0));
        assertEquals("1", live(ORG));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void onlyTheOwnerPays() throws SQLException {
        checkout(ADMIN, ORG, Map.of("offer", "PRO", "payerEmail", ADMIN)).then().statusCode(403);
        checkout(MEMBER, ORG, Map.of("offer", "PRO", "payerEmail", MEMBER)).then().statusCode(403);
        checkout(OWNER2, ORG, Map.of("offer", "PRO", "payerEmail", OWNER2)).then().statusCode(403);
        given().header("Authorization", bearer(ADMIN)).when().post(base(ORG) + "/trial").then().statusCode(403);
        given().header("Authorization", bearer(MEMBER)).when().post(base(ORG) + "/subscription/cancel")
                .then().statusCode(403);
        assertEquals("0", live(ORG));
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void offersThatAreNotSoldOnlineAndBadBodiesAreRefused() {
        checkout(OWNER, ORG, Map.of("offer", "ENTERPRISE", "payerEmail", OWNER)).then().statusCode(422)
                .body("code", is("offer_not_purchasable"));
        checkout(OWNER, ORG, Map.of("offer", "GOLD", "payerEmail", OWNER)).then().statusCode(404)
                .body("code", is("offer_not_found"));
        checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", "not-an-email")).then().statusCode(400);
        checkout(OWNER, ORG, Map.of("offer", "PRO", "period", "WEEKLY")).then().statusCode(400);
    }

    @Test
    void aProviderRefusalIsReadableAndLeavesNothing() throws SQLException {
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"message\":\"Invalid amount for payer someone@example.com\",\"status\":400}")));
        checkout(OWNER, ORG, Map.of("offer", "STARTER", "payerEmail", OWNER)).then().statusCode(422)
                .body("code", is("billing_provider_rejected"))
                .body("error", is("Invalid amount for payer <email>"));
        assertEquals("0", query("SELECT count(*) FROM miot_core.product_subscription s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + ORG + "'"));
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
        checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-OLD", "payerEmail", OWNER))
                .then().statusCode(422).body("code", is("promo_code_invalid"));

        checkPromo("bill-beta").then().statusCode(200).body("code", is("BILL-BETA")).body("introPrice", is(450))
                .body("introMonths", is(3));
        String url = checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "bill-beta", "payerEmail", OWNER))
                .then().statusCode(200).extract().path("url");
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("450"))));
        subscription(OWNER).then().body("amount", is(450)).body("listAmount", is(19990))
                .body("introChargesLeft", is(3));
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-BETA'"));
        assertTrue(url.startsWith("https://mp.test/pay/"));

        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get("/api/v1/platform/products/trama/promo-codes").then().statusCode(200);
        given().header("Authorization", bearer(OWNER))
                .when().get("/api/v1/platform/products/trama/promo-codes").then().statusCode(403);
    }

    @Test
    void twoOrganizationsRaceForTheLastRedemption() throws Exception {
        createPromo("BILL-LAST", 3, Map.of("maxRedemptions", 1));
        List<Integer> statuses = parallel(2, i -> checkout(i == 0 ? OWNER : OWNER2, i == 0 ? ORG : ORG2,
                Map.of("offer", "PRO", "promoCode", "BILL-LAST", "payerEmail", i == 0 ? OWNER : OWNER2))
                .statusCode());
        assertEquals(List.of(200, 422), statuses.stream().sorted().toList());
        assertEquals("1", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-LAST'"));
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
        String id = idOf(checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", OWNER)).then().statusCode(200)
                .extract().path("url"));
        stubCharge("ch-low", id, "processed", "approved", 100, "CLP", Instant.now());
        stubCharge("ch-usd", id, "processed", "approved", 19990, "USD", Instant.now());
        notice(CHARGE_TOPIC, "ch-low");
        notice(CHARGE_TOPIC, "ch-usd");
        process();
        assertEquals("PENDING", status(id));
        assertEquals("MISMATCHED,MISMATCHED", query("SELECT string_agg(status, ',') FROM miot_core.billing_charge"
                + " WHERE subscription_id = '" + id + "'"));
        plan(MEMBER, ORG).then().body("status", is("NONE"));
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
        String id = idOf(checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-INTRO", "payerEmail", OWNER))
                .then().statusCode(200).extract().path("url"));
        Instant start = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        for (int i = 1; i <= 2; i++) {
            stubCharge("ch-i" + i, id, "processed", "approved", 450, "CLP", start.plusSeconds(i));
            notice(CHARGE_TOPIC, "ch-i" + i);
        }
        process();
        plan(MEMBER, ORG).then().body("status", is("ACTIVE")).body("introPrice", is(450))
                .body("introUntil", notNullValue());
        assertEquals(0, (int) await(() -> introEnd.run()));

        stubCharge("ch-i3", id, "processed", "approved", 450, "CLP", start.plusSeconds(3));
        notice(CHARGE_TOPIC, "ch-i3");
        process();
        assertEquals("0|450", query("SELECT intro_charges_left || '|' || current_amount "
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

        stubCharge("ch-late", id, "processed", "approved", 450, "CLP", start.plusSeconds(2));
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
    void anAbandonedCheckoutExpiresAndGivesBackItsCode() throws SQLException {
        createPromo("BILL-STALE", 3, Map.of("maxRedemptions", 1));
        String id = idOf(checkout(OWNER, ORG, Map.of("offer", "PRO", "promoCode", "BILL-STALE", "payerEmail", OWNER))
                .then().statusCode(200).extract().path("url"));
        assertEquals(0, (int) await(() -> subscriptions.expireStale()));
        exec("UPDATE miot_core.product_subscription SET created_at = now() - interval '3 days' WHERE id = '"
                + id + "'");
        assertEquals(1, (int) await(() -> subscriptions.expireStale()));
        assertEquals("CANCELED", status(id));
        assertEquals("0", query("SELECT redemptions FROM miot_core.promotion_code WHERE code = 'BILL-STALE'"));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/" + id))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
    }

    @Test
    void aCancelRefusedForAnAlreadyCanceledSubscriptionStillCancels() throws SQLException {
        String id = paidSubscription(19990);
        mp().stubFor(put(urlEqualTo("/preapproval/" + id)).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json").withBody("{\"message\":\"already cancelled\"}")));
        stubPreapproval(id, "cancelled");
        given().header("Authorization", bearer(OWNER)).when().post(base(ORG) + "/subscription/cancel")
                .then().log().ifValidationFails().statusCode(200).body("status", is("CANCELED"));

        String other = idOf(checkout(OWNER2, ORG2, Map.of("offer", "PRO", "payerEmail", OWNER2)).then()
                .statusCode(200).extract().path("url"));
        mp().stubFor(put(urlEqualTo("/preapproval/" + other)).willReturn(aResponse().withStatus(400)
                .withHeader("Content-Type", "application/json").withBody("{\"message\":\"cannot cancel\"}")));
        stubPreapproval(other, "pending");
        given().header("Authorization", bearer(OWNER2)).when().post(base(ORG2) + "/subscription/cancel")
                .then().statusCode(422).body("code", is("billing_provider_rejected"));
        assertEquals("PENDING", status(other));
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

    private String paidSubscription(long amount) {
        String id = idOf(checkout(OWNER, ORG, Map.of("offer", "PRO", "payerEmail", OWNER)).then().statusCode(200)
                .extract().path("url"));
        stubCharge("ch-" + id + "-1", id, "processed", "approved", amount, "CLP", Instant.now());
        notice(CHARGE_TOPIC, "ch-" + id + "-1").then().statusCode(200);
        process();
        try {
            assertEquals("ACTIVE", status(id));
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

    private static void stubPreapproval(String id, String status) {
        mp().stubFor(get(urlEqualTo("/preapproval/" + id)).willReturn(okJson("{\"id\":\"" + id + "\",\"status\":\""
                + status + "\",\"external_reference\":\"" + id
                + "\",\"auto_recurring\":{\"transaction_amount\":19990,\"currency_id\":\"CLP\"}}")));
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
        body.put("introPrice", 450);
        body.put("introMonths", months);
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL)).contentType(ContentType.JSON)
                .body(body).when().post("/api/v1/platform/products/trama/promo-codes")
                .then().log().ifValidationFails().statusCode(201).body("code", is(code));
    }

    private static Response checkPromo(String code) {
        return given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON)
                .body(Map.of("code", code, "offer", "PRO"))
                .when().post(base(ORG) + "/promo-codes/check");
    }

    private static Response checkout(String email, String slug, Map<String, String> body) {
        return given().header("Authorization", bearer(email)).contentType(ContentType.JSON).body(body)
                .when().post(base(slug) + "/checkout");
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

    private static String idOf(String url) {
        assertTrue(url != null && url.startsWith("https://mp.test/pay/"), String.valueOf(url));
        return url.substring("https://mp.test/pay/".length());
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
