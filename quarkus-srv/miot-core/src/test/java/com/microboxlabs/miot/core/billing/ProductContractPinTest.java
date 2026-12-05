package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The JSON the desktop app and the site read: the public offers, the code check, card checkout and the platform's
 * discount code endpoints. These literals were taken from trunk before the billing model changed.
 */
@QuarkusTest
@TestProfile(BillingTestProfile.class)
class ProductContractPinTest {

    private static final String ORG = "pin-acme";
    private static final String OWNER = "owner@pin.test";
    private static final String CODE = "PIN-INTRO";

    static final String OFFERS = "["
            + "{\"code\":\"STARTER\",\"name\":\"Starter\",\"description\":null,\"currency\":\"CLP\",\"monthlyPrice\":9990,"
            + "\"annualPrice\":99900,\"limits\":{\"members\":1,\"sharedBoards\":3,\"invitedReaders\":10,"
            + "\"minRefreshSeconds\":60},\"features\":{\"platformConnection\":false,\"teams\":false,"
            + "\"earlyAccess\":false,\"saml\":false,\"emailSupport\":false,\"prioritySupport\":false,"
            + "\"invoice\":false},\"sortOrder\":10,\"visible\":true,\"purchasable\":true},"
            + "{\"code\":\"PRO\",\"name\":\"Pro\",\"description\":null,\"currency\":\"CLP\",\"monthlyPrice\":19990,"
            + "\"annualPrice\":199900,\"limits\":{\"members\":1,\"sharedBoards\":20,\"invitedReaders\":50,"
            + "\"minRefreshSeconds\":10},\"features\":{\"platformConnection\":true,\"teams\":false,"
            + "\"earlyAccess\":false,\"saml\":false,\"emailSupport\":true,\"prioritySupport\":false,"
            + "\"invoice\":false},\"sortOrder\":20,\"visible\":true,\"purchasable\":true},"
            + "{\"code\":\"TEAM\",\"name\":\"Equipo\",\"description\":null,\"currency\":\"CLP\",\"monthlyPrice\":59990,"
            + "\"annualPrice\":599900,\"limits\":{\"members\":5,\"sharedBoards\":null,\"invitedReaders\":null,"
            + "\"minRefreshSeconds\":10},\"features\":{\"platformConnection\":true,\"teams\":true,"
            + "\"earlyAccess\":true,\"saml\":false,\"emailSupport\":true,\"prioritySupport\":true,"
            + "\"invoice\":false},\"sortOrder\":30,\"visible\":true,\"purchasable\":true},"
            + "{\"code\":\"ENTERPRISE\",\"name\":\"Enterprise\",\"description\":null,\"currency\":\"CLP\",\"monthlyPrice\":null,"
            + "\"annualPrice\":null,\"limits\":{\"members\":null,\"sharedBoards\":null,\"invitedReaders\":null,"
            + "\"minRefreshSeconds\":null},\"features\":{\"platformConnection\":true,\"teams\":true,"
            + "\"earlyAccess\":true,\"saml\":true,\"emailSupport\":true,\"prioritySupport\":true,"
            + "\"invoice\":true},\"sortOrder\":40,\"visible\":true,\"purchasable\":false}]";

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) VALUES "
                + "('" + ORG + "', 'Acme', 'pin-acme-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG, OWNER, "OWNER");
        }
        BillingTestProfile.MercadoPagoMock.server().resetAll();
        BillingTestProfile.MercadoPagoMock.server().stubFor(post(urlEqualTo("/preapproval"))
                .willReturn(aResponse().withStatus(201).withHeader("Content-Type", "application/json")
                        .withBody("{\"id\":\"pin-1\",\"status\":\"authorized\"}")));
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'pin-%' OR target LIKE 'PIN-%'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'pin-%'");
        for (String table : List.of("promotion_code", "coupon", "promo_code")) {
            execIfTable(table, "DELETE FROM miot_core." + table + (table.equals("coupon")
                    ? " WHERE name LIKE 'PIN-%'" : " WHERE code LIKE 'PIN-%'"));
        }
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%@pin.test'");
    }

    @Test
    void thePublicOffersAnswerTheSameJson() {
        String body = given().when().get("/api/v1/products/trama/offers").then().statusCode(200)
                .header("Cache-Control", "public, max-age=300").extract().asString();
        assertEquals(OFFERS, body);
    }

    @Test
    void theCodeCheckCheckoutAndPlatformCodesAnswerTheSameJson() throws SQLException {
        String created = given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .contentType(ContentType.JSON)
                .body(Map.of("code", "pin-intro", "offers", List.of("STARTER", "PRO"), "introPrice", 4500,
                        "introMonths", 3, "maxRedemptions", 5, "validUntil", "2099-01-01T00:00:00Z"))
                .when().post("/api/v1/platform/products/trama/promo-codes")
                .then().statusCode(201).extract().asString();
        JsonPath promo = JsonPath.from(created);
        assertEquals(new TreeSet<>(List.of("code", "product", "offers", "introPrice", "introMonths",
                "maxRedemptions", "redemptions", "validFrom", "validUntil", "active", "createdAt")),
                new TreeSet<>(promo.getMap("").keySet()));
        assertEquals(CODE, promo.getString("code"));
        assertEquals("trama", promo.getString("product"));
        assertEquals(List.of("STARTER", "PRO"), promo.getList("offers"));
        assertEquals(4500, promo.getInt("introPrice"));
        assertEquals(3, promo.getInt("introMonths"));
        assertEquals(5, promo.getInt("maxRedemptions"));
        assertEquals(0, promo.getInt("redemptions"));
        assertEquals(null, promo.getString("validFrom"));
        assertEquals("2099-01-01T00:00:00Z", promo.getString("validUntil"));
        assertEquals(true, promo.getBoolean("active"));

        var checkBody = Map.of("code", "pin-intro", "offer", "PRO");
        String checkJson = "{\"code\":\"PIN-INTRO\",\"offers\":[\"STARTER\",\"PRO\"],\"introPrice\":4500,\"introMonths\":3}";
        assertEquals(checkJson, check(checkBody).then().statusCode(200).extract().asString());
        try {
            exec("UPDATE miot_core.product_offer SET purchasable = false WHERE product = 'trama' AND code = 'PRO'");
            assertEquals(checkJson, check(checkBody).then().statusCode(200).extract().asString());
        } finally {
            exec("UPDATE miot_core.product_offer SET purchasable = true WHERE product = 'trama' AND code = 'PRO'");
        }

        String refused = check(Map.of("code", "PIN-NOPE", "offer", "PRO")).then().statusCode(422).extract()
                .asString();
        assertEquals(Map.of("error", "The code is not valid", "code", "promo_code_invalid"),
                JsonPath.from(refused).getMap(""));

        String session = given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON)
                .body(Map.of("offer", "PRO", "promoCode", "pin-intro"))
                .when().post(base() + "/checkout-sessions")
                .then().statusCode(201).body("size()", is(2)).extract().path("id");
        assertEquals("{\"status\":\"ACTIVE\"}", CardCheckout.pay(session, OWNER).then().statusCode(200).extract()
                .asString());

        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().get("/api/v1/platform/products/trama/promo-codes")
                .then().statusCode(200).body("find { it.code == 'PIN-INTRO' }.redemptions", is(1));
        given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL))
                .when().post("/api/v1/platform/products/trama/promo-codes/pin-intro/deactivate")
                .then().statusCode(200).body("code", is(CODE)).body("active", is(false));
    }

    private static io.restassured.response.Response check(Map<String, String> body) {
        return given().header("Authorization", bearer(OWNER)).contentType(ContentType.JSON).body(body)
                .when().post(base() + "/promo-codes/check");
    }

    private static String base() {
        return "/api/v1/orgs/" + ORG + "/products/trama";
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
    }

    private void execIfTable(String table, String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement();
                var rs = st.executeQuery("SELECT to_regclass('miot_core." + table + "') IS NOT NULL")) {
            rs.next();
            if (rs.getBoolean(1)) {
                exec(sql);
            }
        }
    }

    private void exec(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); var st = c.createStatement()) {
            st.executeUpdate(sql);
        }
    }
}
