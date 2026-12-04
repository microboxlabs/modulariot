package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Coupons and promotion codes: the four coupon types, limits, restrictions and courtesy plans. */
@QuarkusTest
@TestProfile(BillingTestProfile.class)
class PromotionCodesApiTest {

    private static final String A = "promo-a";
    private static final String B = "promo-b";
    private static final String C = "promo-c";
    private static final String D = "promo-d";
    private static final String DOMAIN = "@promo.test";
    private static final String PLATFORM = "/api/v1/platform/products/trama";

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) VALUES "
                + "('" + A + "', 'Promo A', 'promo-a-client', true, 'NATIVE'), "
                + "('" + B + "', 'Promo B', 'promo-b-client', true, 'NATIVE'), "
                + "('" + C + "', 'Promo C', 'promo-c-client', true, 'NATIVE'), "
                + "('" + D + "', 'Promo D', 'promo-d-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            for (String org : List.of(A, B, C, D)) {
                TestMembers.addMember(c, org, owner(org), "OWNER");
            }
        }
        mp().resetAll();
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(201)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"{{jsonPath request.body '$.external_reference'}}\","
                        + "\"init_point\":\"https://mp.test/pay/{{jsonPath request.body '$.external_reference'}}\"}")
                .withTransformers("response-template")));
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'promo-%' OR target LIKE 'PT-%'"
                + " OR target LIKE 'trama/coupon/%'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'promo-%'");
        exec("DELETE FROM miot_core.promotion_code WHERE coupon_id IN"
                + " (SELECT id FROM miot_core.coupon WHERE name LIKE 'pt %')");
        exec("DELETE FROM miot_core.coupon WHERE name LIKE 'pt %'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void eachDiscountTypeSetsTheAmountOfTheFirstCharges() throws SQLException {
        long intro = coupon("pt intro", "INTRO_PRICE", 450L, "CLP", 3);
        long percent = coupon("pt percent", "PERCENT_OFF", 50L, null, 2);
        long amount = coupon("pt amount", "AMOUNT_OFF", 5000L, "CLP", 1);
        code(intro, "PT-INTRO", Map.of());
        code(percent, "PT-PERCENT", Map.of());
        code(amount, "PT-AMOUNT", Map.of());

        check(A, "PT-PERCENT", "PRO").then().statusCode(200).body("introPrice", is(9995)).body("introMonths", is(2))
                .body("type", is("PERCENT_OFF"));
        check(A, "PT-AMOUNT", "PRO").then().statusCode(200).body("introPrice", is(14990))
                .body("type", is("AMOUNT_OFF"));
        check(A, "PT-INTRO", "PRO").then().statusCode(200).body("introPrice", is(450)).body("type", nullValue());

        checkout(A, "PT-INTRO").then().statusCode(200);
        checkout(B, "PT-PERCENT").then().statusCode(200);
        checkout(C, "PT-AMOUNT").then().statusCode(200);
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("450"))));
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("9995"))));
        mp().verify(postRequestedFor(urlEqualTo("/preapproval"))
                .withRequestBody(matchingJsonPath("$.auto_recurring.transaction_amount", equalTo("14990"))));
        assertEquals("9995|19990|2|2", sql("SELECT current_amount || '|' || list_amount || '|' || intro_months || '|'"
                + " || intro_charges_left FROM miot_core.product_subscription s JOIN miot_core.organizations o"
                + " ON o.id = s.organization_id WHERE o.slug = '" + B + "'"));

        platform().when().get(PLATFORM + "/redemptions?coupon=" + percent).then().statusCode(200)
                .body("total", is(1)).body("items[0].organization.slug", is(B))
                .body("items[0].code", is("PT-PERCENT")).body("items[0].subscriptionId", notNullValue());
    }

    @Test
    void aCourtesyCodeGrantsThePlanOnceWithoutCharging() throws SQLException {
        long courtesy = coupon("pt courtesy", "COURTESY", null, null, 2, List.of("TEAM"));
        code(courtesy, "PT-GIFT1", Map.of());
        code(courtesy, "PT-GIFT2", Map.of());

        check(A, "PT-GIFT1", null).then().statusCode(200).body("introPrice", is(0)).body("type", is("COURTESY"));
        checkout(A, "PT-GIFT1").then().statusCode(422).body("code", is("promo_code_invalid"));
        redeem(A, "pt-gift1", null).then().log().ifValidationFails().statusCode(201)
                .body("status", is("ACTIVE")).body("source", is("PROMO")).body("offer.code", is("TEAM"))
                .body("validUntil", notNullValue());
        Instant until = Instant.ofEpochSecond(Long.parseLong(sql("SELECT extract(epoch FROM valid_until)::bigint"
                + " FROM miot_core.organization_product_plan p"
                + " JOIN miot_core.organizations o ON o.id = p.organization_id WHERE o.slug = '" + A + "'")));
        assertTrue(until.isAfter(Instant.now().plus(55, ChronoUnit.DAYS))
                && until.isBefore(Instant.now().plus(63, ChronoUnit.DAYS)), until.toString());
        mp().verify(0, postRequestedFor(urlEqualTo("/preapproval")));

        String refused = redeem(A, "PT-GIFT1", null).then().statusCode(422).extract().asString();
        assertEquals(refused, redeem(A, "PT-GIFT2", null).then().statusCode(422).extract().asString());
        assertEquals("1", sql("SELECT redemptions FROM miot_core.coupon WHERE id = " + courtesy));
        assertEquals("TEAM", sql("SELECT r.offer FROM miot_core.promotion_redemption r JOIN miot_core.organizations o"
                + " ON o.id = r.organization_id WHERE o.slug = '" + A + "' AND r.subscription_id IS NULL"));

        long intro = coupon("pt intro2", "INTRO_PRICE", 450L, "CLP", 3);
        code(intro, "PT-NOTGIFT", Map.of());
        redeem(B, "PT-NOTGIFT", "PRO").then().statusCode(422).body("code", is("promo_code_invalid"));
    }

    @Test
    void aSingleUseCodeServesOneOrganization() {
        long intro = coupon("pt batch", "INTRO_PRICE", 450L, "CLP", 3);
        List<String> codes = platform().contentType(ContentType.JSON)
                .body(Map.of("coupon", intro, "count", 3, "prefix", "pt"))
                .when().post(PLATFORM + "/promotion-codes/batch").then().log().ifValidationFails().statusCode(201)
                .body("codes", hasSize(3)).body("codes.maxRedemptions", contains(1, 1, 1))
                .extract().path("codes.code");
        assertTrue(codes.stream().allMatch(c -> c.matches("PT-[A-Z2-9]{10}")), codes.toString());

        checkout(A, codes.get(0)).then().statusCode(200);
        checkout(B, codes.get(0)).then().statusCode(422).body("code", is("promo_code_invalid"));
        checkout(B, codes.get(1)).then().statusCode(200);

        platform().when().get(PLATFORM + "/promotion-codes?coupon=" + intro + "&active=true&size=2").then()
                .statusCode(200).body("total", is(3)).body("items", hasSize(2)).body("size", is(2));
        platform().when().get(PLATFORM + "/promotion-codes?text=" + codes.get(0).substring(3, 9).toLowerCase())
                .then().statusCode(200).body("total", is(1)).body("items[0].redemptions", is(1));
    }

    @Test
    void everyRefusalAnswersTheSame() {
        long intro = coupon("pt refusals", "INTRO_PRICE", 450L, "CLP", 3);
        code(intro, "PT-OK", Map.of());
        code(intro, "PT-FORB", Map.of("organization", B));
        code(intro, "PT-FORMAIL", Map.of("email", owner(B)));
        code(intro, "PT-EXPIRED", Map.of("expiresAt", Instant.now().minus(1, ChronoUnit.HOURS).toString()));
        code(intro, "PT-USED", Map.of("maxRedemptions", 1));
        code(intro, "PT-OFF", Map.of());
        platform().when().post(PLATFORM + "/promotion-codes/pt-off/deactivate").then().statusCode(200)
                .body("active", is(false));
        checkout(C, "PT-USED").then().statusCode(200);
        long courtesy = coupon("pt other", "COURTESY", null, null, 1, List.of("PRO"));
        code(courtesy, "PT-COURTESY", Map.of());

        String unknown = check(A, "PT-NOPE", "PRO").then().statusCode(422).extract().asString();
        assertTrue(unknown.contains("promo_code_invalid"));
        assertInvalidCodes(unknown, List.of("PT-FORB", "PT-FORMAIL", "PT-EXPIRED", "PT-USED", "PT-OFF"));
        assertEquals(unknown, check(A, "PT-OK", "TEAM").then().statusCode(422).extract().asString());
        assertEquals(unknown, checkout(A, "PT-COURTESY").then().statusCode(422).extract().asString());
        check(B, "PT-FORB", "PRO").then().statusCode(200);
        check(B, "PT-FORMAIL", "PRO").then().statusCode(200);
    }

    @Test
    void editingAndDeactivatingACouponPreservesItsRedemptions() {
        long intro = coupon("pt edit", "INTRO_PRICE", 450L, "CLP", 3);
        code(intro, "PT-OK", Map.of());
        code(intro, "PT-USED", Map.of());
        checkout(A, "PT-OK").then().statusCode(200);
        checkout(C, "PT-USED").then().statusCode(200);
        platform().contentType(ContentType.JSON).body(Map.of("name", "pt edited", "offers", List.of("PRO")))
                .when().put(PLATFORM + "/coupons/" + intro).then().statusCode(200).body("offers", contains("PRO"));
        platform().when().post(PLATFORM + "/coupons/" + intro + "/deactivate").then().statusCode(200)
                .body("active", is(false)).body("redemptions", is(2));
        check(B, "PT-OK", "PRO").then().statusCode(422).body("code", is("promo_code_invalid"));
    }

    private static void assertInvalidCodes(String expected, List<String> codes) {
        for (String code : codes) {
            assertEquals(expected, check(A, code, "PRO").then().statusCode(422).extract().asString(), code);
        }
    }

    @Test
    void onlyTheRestrictedEmailCanReuseThePendingCheckout() throws SQLException {
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, A, owner(B), "OWNER");
        }
        long intro = coupon("pt restricted checkout", "INTRO_PRICE", 450L, "CLP", 3);
        String code = "PT-CHECKOUT";
        code(intro, code, Map.of("email", owner(A), "maxRedemptions", 1));

        String url = checkout(A, code).then().statusCode(200).extract().path("url");
        checkout(A, code, owner(B)).then().statusCode(422).body("code", is("promo_code_invalid"));
        checkout(A, code).then().statusCode(200).body("url", is(url));
        mp().verify(1, postRequestedFor(urlEqualTo("/preapproval")));
    }

    @Test
    void theLegacyEndpointCannotDeactivateOtherCouponTypes() {
        long courtesy = coupon("pt legacy deactivate", "COURTESY", null, null, 1, List.of("PRO"));
        code(courtesy, "PT-COURTESY", Map.of());
        platform().when().post(PLATFORM + "/promo-codes/PT-COURTESY/deactivate").then().statusCode(404)
                .body("code", is("promo_code_not_found"));
        check(A, "PT-COURTESY", "PRO").then().statusCode(200).body("type", is("COURTESY"));
    }

    @Test
    void productsPricesAndCouponsAreThePlatformOwners() throws SQLException {
        String product = "pt-product";
        try {
            platform().contentType(ContentType.JSON).body(Map.of("code", product, "name", "Pt"))
                    .when().post("/api/v1/platform/products").then().statusCode(201).body("status", is("ACTIVE"));
            platform().contentType(ContentType.JSON).body(Map.of("code", product, "name", "Pt"))
                    .when().post("/api/v1/platform/products").then().statusCode(409).body("code", is("product_exists"));
            platform().contentType(ContentType.JSON).body(offer())
                    .when().put("/api/v1/platform/products/" + product + "/offers/BASIC").then().statusCode(200)
                    .body("monthlyPrice", is(1000)).body("annualPrice", nullValue());
            platform().contentType(ContentType.JSON).body(Map.of("prices", List.of(
                            Map.of("currency", "CLP", "period", "MONTHLY", "amount", 1200),
                            Map.of("currency", "CLP", "period", "ANNUAL", "amount", 12000),
                            Map.of("currency", "USD", "period", "MONTHLY", "amount", 2, "providers",
                                    List.of("MERCADOPAGO")))))
                    .when().put("/api/v1/platform/products/" + product + "/offers/BASIC/prices").then()
                    .log().ifValidationFails().statusCode(200).body("", hasSize(3));
            given().when().get("/api/v1/products/" + product + "/offers").then().statusCode(200)
                    .body("[0].currency", is("CLP")).body("[0].monthlyPrice", is(1200))
                    .body("[0].annualPrice", is(12000));
            assertEquals("1200|12000", sql("SELECT monthly_price || '|' || annual_price FROM miot_core.product_offer"
                    + " WHERE product = '" + product + "'"));
            platform().when().get("/api/v1/platform/products/" + product + "/offers/BASIC/prices").then()
                    .statusCode(200).body("", hasSize(4)).body("findAll { !it.active }.amount", contains(1000));
            platform().contentType(ContentType.JSON).body(Map.of("prices", List.of(
                            Map.of("currency", "USD", "period", "MONTHLY", "amount", 2))))
                    .when().put("/api/v1/platform/products/" + product + "/offers/BASIC/prices").then()
                    .statusCode(400);

            platform().contentType(ContentType.JSON).body(Map.of("name", "Pt", "status", "ARCHIVED"))
                    .when().put("/api/v1/platform/products/" + product).then().statusCode(200)
                    .body("status", is("ARCHIVED"));
            given().when().get("/api/v1/products/" + product + "/offers").then().statusCode(404);
            platform().when().get("/api/v1/platform/products").then().statusCode(200)
                    .body("find { it.code == 'trama' }.name", is("Trama"));

            String stranger = bearer(PlatformTestProfile.NON_OWNER_EMAIL);
            for (String path : List.of("", "/trama/coupons", "/trama/promotion-codes", "/trama/redemptions",
                    "/trama/offers", "/trama/offers/PRO/prices", "/trama/subscribers", "/trama/summary")) {
                given().header("Authorization", stranger).when().get("/api/v1/platform/products" + path)
                        .then().statusCode(403);
            }
            given().header("Authorization", stranger).contentType(ContentType.JSON)
                    .body(Map.of("name", "pt x", "type", "COURTESY", "months", 1, "offers", List.of("PRO")))
                    .when().post(PLATFORM + "/coupons").then().statusCode(403);
        } finally {
            exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE '" + product + "%'");
            exec("DELETE FROM miot_core.product_price WHERE product = '" + product + "'");
            exec("DELETE FROM miot_core.product_offer WHERE product = '" + product + "'");
            exec("DELETE FROM miot_core.product WHERE code = '" + product + "'");
        }
    }

    @Test
    void badCouponsAreRefused() {
        Map<String, Object> body = new HashMap<>(Map.of("name", "pt bad", "type", "PERCENT_OFF", "value", 100,
                "months", 1, "offers", List.of("PRO")));
        platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/coupons").then().statusCode(400);
        body.put("type", "AMOUNT_OFF");
        platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/coupons").then().statusCode(400);
        body.put("type", "INTRO_PRICE");
        body.put("currency", "CLP");
        body.put("offers", List.of("ENTERPRISE"));
        platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/coupons").then().statusCode(400);
        body.put("offers", List.of("PRO"));
        body.put("months", 0);
        platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/coupons").then().statusCode(400);
    }

    private long coupon(String name, String type, Long value, String currency, int months) {
        return coupon(name, type, value, currency, months, List.of("STARTER", "PRO"));
    }

    private long coupon(String name, String type, Long value, String currency, int months, List<String> offers) {
        Map<String, Object> body = new HashMap<>();
        body.put("name", name);
        body.put("type", type);
        body.put("value", value);
        body.put("currency", currency);
        body.put("months", months);
        body.put("offers", offers);
        return ((Number) platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/coupons")
                .then().log().ifValidationFails().statusCode(201).body("type", is(type))
                .extract().path("id")).longValue();
    }

    private static void code(long coupon, String code, Map<String, Object> extra) {
        Map<String, Object> body = new HashMap<>(extra);
        body.put("coupon", coupon);
        body.put("code", code);
        platform().contentType(ContentType.JSON).body(body).when().post(PLATFORM + "/promotion-codes")
                .then().log().ifValidationFails().statusCode(201).body("code", is(code));
    }

    private static Map<String, Object> offer() {
        Map<String, Object> limits = new HashMap<>();
        limits.put("members", 1);
        limits.put("sharedBoards", 1);
        limits.put("invitedReaders", 1);
        limits.put("minRefreshSeconds", 60);
        Map<String, Object> body = new HashMap<>();
        body.put("name", "Basic");
        body.put("monthlyPrice", 1000);
        body.put("limits", limits);
        body.put("features", Map.of("platformConnection", false, "teams", false, "earlyAccess", false,
                "saml", false, "emailSupport", false, "prioritySupport", false, "invoice", false));
        body.put("purchasable", true);
        return body;
    }

    private static Response check(String org, String code, String offer) {
        Map<String, String> body = new HashMap<>();
        body.put("code", code);
        body.put("offer", offer);
        return given().header("Authorization", bearer(owner(org))).contentType(ContentType.JSON).body(body)
                .when().post(base(org) + "/promo-codes/check");
    }

    private static Response checkout(String org, String code) {
        return checkout(org, code, owner(org));
    }

    private static Response checkout(String org, String code, String actor) {
        return given().header("Authorization", bearer(actor)).contentType(ContentType.JSON)
                .body(Map.of("offer", "PRO", "promoCode", code, "payerEmail", owner(org)))
                .when().post(base(org) + "/checkout");
    }

    private static Response redeem(String org, String code, String offer) {
        Map<String, String> body = new HashMap<>();
        body.put("code", code);
        body.put("offer", offer);
        return given().header("Authorization", bearer(owner(org))).contentType(ContentType.JSON).body(body)
                .when().post(base(org) + "/promo-codes/redeem");
    }

    private static io.restassured.specification.RequestSpecification platform() {
        return given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL));
    }

    private static String owner(String org) {
        return "owner-" + org + DOMAIN;
    }

    private static String base(String slug) {
        return "/api/v1/orgs/" + slug + "/products/trama";
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
    }

    private static WireMockServer mp() {
        return BillingTestProfile.MercadoPagoMock.server();
    }

    private String sql(String query) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement(); var rs = st.executeQuery(query)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private void exec(String statement) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(statement);
        }
    }
}
