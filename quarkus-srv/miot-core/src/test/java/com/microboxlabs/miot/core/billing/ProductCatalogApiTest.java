package com.microboxlabs.miot.core.billing;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Product definitions, offer creation and archiving, accepted currencies and product stats. */
@QuarkusTest
@TestProfile(BillingTestProfile.class)
class ProductCatalogApiTest {

    private static final String PRODUCTS = "/api/v1/platform/products";
    private static final String PRODUCT = "pc-cat";
    private static final String DOMAIN = "@pc.test";
    private static final String ORG_A = "pc-alpha";
    private static final String ORG_B = "pc-beta";
    private static final String ORG_C = "pc-gamma";
    private static final String ORG_D = "pc-delta";

    @Inject
    AgroalDataSource ds;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        StringBuilder orgs = new StringBuilder();
        for (String slug : List.of(ORG_A, ORG_B, ORG_C, ORG_D)) {
            orgs.append(orgs.isEmpty() ? "" : ", ").append("('").append(slug).append("', '").append(slug)
                    .append("', '").append(slug).append("-client', true, 'NATIVE')");
        }
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) VALUES "
                + orgs);
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, ORG_B, "owner-b" + DOMAIN, "OWNER");
        }
        platform().contentType(ContentType.JSON).body(Map.of("code", PRODUCT, "name", "Catalog",
                        "limitDefinitions", List.of(limit("seats", "Seats", null)),
                        "featureDefinitions", List.of(Map.of("key", "export", "name", "Export"))))
                .when().post(PRODUCTS).then().log().ifValidationFails().statusCode(201)
                .body("limitDefinitions[0].key", is("seats")).body("limitDefinitions[0].unit", nullValue())
                .body("featureDefinitions[0].name", is("Export")).body("stats.offers", is(0))
                .body("stats.monthlyRecurring.size()", is(0));
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'pc-%'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'pc-%'");
        exec("DELETE FROM miot_core.promotion_code WHERE coupon_id IN (SELECT id FROM miot_core.coupon"
                + " WHERE product LIKE 'pc-%')");
        exec("DELETE FROM miot_core.coupon WHERE product LIKE 'pc-%'");
        exec("DELETE FROM miot_core.product_price WHERE product LIKE 'pc-%'");
        exec("DELETE FROM miot_core.product_offer WHERE product LIKE 'pc-%'");
        exec("DELETE FROM miot_core.product WHERE code LIKE 'pc-%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void changedDefinitionsReshapeEveryOffer() throws SQLException {
        createOffer("BASIC", Map.of("seats", 3), Map.of("export", true)).then().statusCode(201)
                .body("limits.seats", is(3)).body("features.export", is(true)).body("archived", is(false));

        updateProduct(Map.of("name", "Catalog", "limitDefinitions", List.of(limit("storage", "Storage", "GB"),
                        limit("seats", "Seats", null)),
                "featureDefinitions", List.of(Map.of("key", "sso", "name", "SSO"))))
                .then().log().ifValidationFails().statusCode(200)
                .body("limitDefinitions.key", contains("storage", "seats"))
                .body("limitDefinitions[0].unit", is("GB"))
                .body("featureDefinitions.key", contains("sso"))
                .body("stats.offers", is(1));

        String offers = platform().when().get(PRODUCTS + "/" + PRODUCT + "/offers").then().statusCode(200)
                .extract().asString();
        assertTrue(offers.contains("\"limits\":{\"storage\":null,\"seats\":3},\"features\":{\"sso\":false}"),
                offers);
        assertEquals("{\"sso\": false}|{\"seats\": 3, \"storage\": null}", sql("SELECT features::text || '|' ||"
                + " limits::text FROM miot_core.product_offer WHERE product = '" + PRODUCT + "'"));

        updateProduct(Map.of("name", "Renamed")).then().statusCode(200)
                .body("limitDefinitions.key", contains("storage", "seats"))
                .body("featureDefinitions.key", contains("sso"));
        assertEquals("product.updated", sql("SELECT action FROM miot_iam.iam_audit_event WHERE target = '"
                + PRODUCT + "' ORDER BY id DESC LIMIT 1"));
    }

    @Test
    void offersFollowTheirProductsDefinitions() {
        createOffer("BASIC", Map.of("members", 1), Map.of("export", true)).then().statusCode(400)
                .body("code", is("invalid_request"));
        createOffer("BASIC", Map.of(), Map.of("export", true)).then().statusCode(400);
        createOffer("BASIC", Map.of("seats", 1), Map.of("export", true, "saml", true)).then().statusCode(400);
        createOffer("BASIC", Map.of("seats", 1), Map.of("export", true)).then().statusCode(201);

        for (Map<String, Object> bad : List.of(
                Map.of("name", "C", "limitDefinitions", List.of(limit("Seats", "Seats", null))),
                Map.of("name", "C", "limitDefinitions", List.of(limit("seats", "A", null), limit("seats", "B", null))),
                Map.of("name", "C", "limitDefinitions", List.of(limit("seats", "", null))),
                Map.of("name", "C", "limitDefinitions", List.of(limit("seats", "x".repeat(81), null))),
                Map.of("name", "C", "featureDefinitions", List.of(Map.of("key", "a-b", "name", "A"))),
                Map.of("name", "C", "featureDefinitions", manyFeatures(31)))) {
            updateProduct(bad).then().statusCode(400).body("code", is("invalid_request"));
        }
        updateProduct(Map.of("name", "C", "featureDefinitions", manyFeatures(30))).then().statusCode(200);
    }

    @Test
    void creatingAnExistingOfferIsAConflictAndPutStillEdits() {
        createOffer("BASIC", Map.of("seats", 1), Map.of("export", false)).then().statusCode(201)
                .body("code", is("BASIC"));
        String refused = createOffer("basic", Map.of("seats", 2), Map.of("export", false)).then().statusCode(409)
                .extract().asString();
        assertEquals(Map.of("error", "The offer already exists", "code", "offer_exists"),
                JsonPath.from(refused).getMap(""));
        platform().contentType(ContentType.JSON).body(offerBody("Basic", Map.of("seats", 5), Map.of("export", true)))
                .when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC").then().statusCode(200)
                .body("limits.seats", is(5)).body("archived", is(false));
        platform().contentType(ContentType.JSON).body(offerBody("Plus", Map.of("seats", 9), Map.of("export", true)))
                .when().put(PRODUCTS + "/" + PRODUCT + "/offers/PLUS").then().statusCode(200);
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/offers").then().body("code", contains("BASIC", "PLUS"));
    }

    @Test
    void staleProductEditsKeepTheCurrentStatusAndOfferDefinitions() {
        String version = platform().when().get(PRODUCTS).then().statusCode(200).extract()
                .path("find { it.code == '" + PRODUCT + "' }.updatedAt");
        createOffer("BASIC", Map.of("seats", 3), Map.of("export", true)).then().statusCode(201);
        updateProduct(Map.of("name", "Catalog", "status", "ARCHIVED", "expectedUpdatedAt", version,
                "limitDefinitions", List.of(limit("seats", "Seats", null), limit("storage", "Storage", "GB"))))
                .then().statusCode(200).body("status", is("ARCHIVED"));

        updateProduct(Map.of("name", "Stale name", "status", "ACTIVE", "expectedUpdatedAt", version,
                "limitDefinitions", List.of(limit("seats", "Seats", null))))
                .then().statusCode(409).body("code", is("product_changed"));

        platform().when().get(PRODUCTS).then().statusCode(200)
                .body("find { it.code == '" + PRODUCT + "' }.status", is("ARCHIVED"))
                .body("find { it.code == '" + PRODUCT + "' }.limitDefinitions.key", contains("seats", "storage"));
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/offers").then().statusCode(200)
                .body("[0].limits.keySet()", contains("seats", "storage"));
    }

    @Test
    void anArchivedOfferIsNotChosenAgainAndItsOrganizationsKeepIt() throws SQLException {
        Map<String, Object> gold = offerBody("Gold", Map.of("seats", 1), Map.of("export", true));
        gold.put("code", "GOLD");
        gold.put("monthlyPrice", 1000);
        gold.put("purchasable", true);
        platform().contentType(ContentType.JSON).body(gold).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(201).body("prices.size()", is(1));
        setPlan(ORG_A, "GOLD").then().statusCode(200).body("offer.code", is("GOLD"));
        setPlan(ORG_D, "GOLD").then().statusCode(200);
        exec("UPDATE miot_core.organization_product_plan SET valid_until = now() - interval '1 day'"
                + " WHERE product = '" + PRODUCT + "' AND organization_id ="
                + " (SELECT id FROM miot_core.organizations WHERE slug = '" + ORG_D + "')");

        platform().when().post(PRODUCTS + "/" + PRODUCT + "/offers/GOLD/archive").then().statusCode(200)
                .body("archived", is(true)).body("visible", is(false)).body("purchasable", is(false));
        given().when().get("/api/v1/products/" + PRODUCT + "/offers").then().statusCode(200)
                .body("code", not(hasItem("GOLD")));
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/offers").then()
                .body("find { it.code == 'GOLD' }.archived", is(true));

        setPlan(ORG_C, "GOLD").then().statusCode(409).body("code", is("offer_archived"));
        setPlan(ORG_D, "GOLD").then().statusCode(409).body("code", is("offer_archived"));
        setPlan(ORG_A, "GOLD").then().statusCode(200).body("offer.code", is("GOLD"))
                .body("limits.seats", is(1));
        given().header("Authorization", bearer("owner-b" + DOMAIN)).contentType(ContentType.JSON)
                .body(Map.of("offer", "GOLD", "payerEmail", "owner-b" + DOMAIN))
                .when().post("/api/v1/orgs/" + ORG_B + "/products/" + PRODUCT + "/checkout")
                .then().statusCode(409).body("code", is("offer_archived"));
        platform().contentType(ContentType.JSON).body(Map.of("name", "pc gift", "type", "COURTESY", "months", 1,
                "offers", List.of("GOLD"))).when().post(PRODUCTS + "/" + PRODUCT + "/coupons")
                .then().statusCode(409).body("code", is("offer_archived"));

        gold.remove("code");
        platform().contentType(ContentType.JSON).body(gold).when().put(PRODUCTS + "/" + PRODUCT + "/offers/GOLD")
                .then().statusCode(409).body("code", is("offer_archived"));
        gold.put("purchasable", false);
        gold.remove("visible");
        platform().contentType(ContentType.JSON).body(gold).when().put(PRODUCTS + "/" + PRODUCT + "/offers/GOLD")
                .then().statusCode(200).body("visible", is(false)).body("archived", is(true));

        platform().when().post(PRODUCTS + "/" + PRODUCT + "/offers/GOLD/unarchive").then().statusCode(200)
                .body("archived", is(false)).body("visible", is(false));
        setPlan(ORG_C, "GOLD").then().statusCode(200);
        assertEquals("2", sql("SELECT count(*) FROM miot_iam.iam_audit_event WHERE target = '" + PRODUCT
                + "/GOLD' AND action IN ('product-offer.archived', 'product-offer.unarchived')"));
    }

    @Test
    void editingAnOfferWithoutPricesKeepsEveryPrice() throws SQLException {
        Map<String, Object> body = offerBody("Basic", Map.of("seats", 1), Map.of("export", false));
        body.put("code", "BASIC");
        body.put("monthlyPrice", 1000);
        body.put("annualPrice", 10000);
        body.put("purchasable", true);
        platform().contentType(ContentType.JSON).body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(201);
        platform().contentType(ContentType.JSON).body(Map.of("prices", List.of(
                        Map.of("currency", "CLP", "period", "MONTHLY", "amount", 1000),
                        Map.of("currency", "CLP", "period", "ANNUAL", "amount", 10000),
                        Map.of("currency", "USD", "period", "MONTHLY", "amount", 2))))
                .when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC/prices").then().statusCode(200);
        String before = activePrices();

        Map<String, Object> edit = offerBody("Basic II", Map.of("seats", 4), Map.of("export", true));
        edit.put("purchasable", true);
        platform().contentType(ContentType.JSON).body(edit).when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC")
                .then().log().ifValidationFails().statusCode(200).body("name", is("Basic II"))
                .body("limits.seats", is(4)).body("monthlyPrice", is(1000)).body("annualPrice", is(10000))
                .body("prices.size()", is(3));
        assertEquals(before, activePrices());

        edit.put("monthlyPrice", 1500);
        edit.put("annualPrice", null);
        platform().contentType(ContentType.JSON).body(edit).when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC")
                .then().statusCode(200).body("monthlyPrice", is(1500)).body("annualPrice", nullValue());
        assertEquals("CLP/MONTHLY=1500,USD/MONTHLY=2", activePrices());
    }

    @Test
    void anOfferDescriptionIsOptionalKeptWhenOmittedAndClearedWhenEmpty() throws SQLException {
        Map<String, Object> body = offerBody("Basic", Map.of("seats", 1), Map.of("export", false));
        body.put("code", "BASIC");
        body.put("description", "  For small teams.  ");
        platform().contentType(ContentType.JSON).body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(201).body("description", is("For small teams."));
        createOffer("PLUS", Map.of("seats", 2), Map.of("export", false)).then().statusCode(201)
                .body("description", nullValue());
        given().when().get("/api/v1/products/" + PRODUCT + "/offers").then().statusCode(200)
                .body("find { it.code == 'BASIC' }.description", is("For small teams."))
                .body("find { it.code == 'PLUS' }", hasKey("description"))
                .body("find { it.code == 'PLUS' }.description", nullValue());

        Map<String, Object> edit = offerBody("Basic", Map.of("seats", 1), Map.of("export", false));
        edit.put("description", "For growing teams.");
        putOffer("BASIC", edit).then().statusCode(200).body("description", is("For growing teams."));
        edit.remove("description");
        putOffer("BASIC", edit).then().statusCode(200).body("description", is("For growing teams."));
        edit.put("description", null);
        putOffer("BASIC", edit).then().statusCode(200).body("description", is("For growing teams."));
        edit.put("description", "   ");
        putOffer("BASIC", edit).then().statusCode(200).body("description", nullValue());
        edit.put("description", "For small teams.");
        putOffer("BASIC", edit).then().statusCode(200).body("description", is("For small teams."));
        edit.put("description", "");
        putOffer("BASIC", edit).then().statusCode(200).body("description", nullValue());
        assertNull(sql("SELECT description FROM miot_core.product_offer WHERE product = '" + PRODUCT
                + "' AND code = 'BASIC'"));

        String longestDescription = "😀".repeat(280);
        edit.put("description", longestDescription);
        putOffer("BASIC", edit).then().statusCode(200).body("description", is(longestDescription));
        edit.put("description", longestDescription + "😀");
        putOffer("BASIC", edit).then().statusCode(400).body("code", is("invalid_request"));
        body.put("code", "GOLD");
        body.put("description", "x".repeat(281));
        platform().contentType(ContentType.JSON).body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(400).body("code", is("invalid_request"));
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/offers").then().statusCode(200)
                .body("find { it.code == 'BASIC' }.description", is(longestDescription))
                .body("code", contains("BASIC", "PLUS"));
    }

    @Test
    void rejectsNulInAnOfferDescription() {
        Map<String, Object> body = offerBody("Basic", Map.of("seats", 1), Map.of("export", false));
        body.put("code", "BASIC");
        body.put("description", "For\0teams.");
        platform().contentType(ContentType.JSON).body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(400).body("code", is("invalid_request"));

        createOffer("BASIC", Map.of("seats", 1), Map.of("export", false)).then().statusCode(201);
        body.remove("code");
        body.put("description", "For teams.\0");
        putOffer("BASIC", body).then().statusCode(400).body("code", is("invalid_request"));
    }

    private static Response putOffer(String code, Map<String, Object> body) {
        return platform().contentType(ContentType.JSON).body(body).when()
                .put(PRODUCTS + "/" + PRODUCT + "/offers/" + code);
    }

    private String activePrices() throws SQLException {
        return sql("SELECT string_agg(currency || '/' || period || '=' || amount, ',' ORDER BY currency, period)"
                + " FROM miot_core.product_price WHERE product = '" + PRODUCT + "' AND active");
    }

    @Test
    void currenciesAreTheIsoOnesInUse() {
        JsonPath list = JsonPath.from(platform().when().get(PRODUCTS + "/catalog/currencies").then().statusCode(200)
                .extract().asString());
        List<String> codes = list.getList("code");
        List<String> sorted = new ArrayList<>(codes);
        sorted.sort(null);
        assertEquals(sorted, codes);
        assertTrue(codes.containsAll(List.of("CLP", "USD", "EUR", "BRL")), codes.toString());
        assertTrue(codes.stream().noneMatch(List.of("XAU", "XXX", "XTS", "CLF", "USN")::contains), codes.toString());
        assertEquals(Map.of("code", "CLP", "name", "Chilean Peso", "decimals", 0),
                list.getMap("find { it.code == 'CLP' }"));
        assertEquals(2, list.getInt("find { it.code == 'USD' }.decimals"));

        createOffer("BASIC", Map.of("seats", 1), Map.of("export", false)).then().statusCode(201);
        for (String bad : List.of("ABC", "XAU", "US")) {
            platform().contentType(ContentType.JSON).body(Map.of("prices", List.of(
                            Map.of("currency", bad, "period", "MONTHLY", "amount", 10))))
                    .when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC/prices").then().statusCode(400)
                    .body("code", is("invalid_request"));
        }
        platform().contentType(ContentType.JSON).body(Map.of("prices", List.of(
                        Map.of("currency", "usd", "period", "MONTHLY", "amount", 10))))
                .when().put(PRODUCTS + "/" + PRODUCT + "/offers/BASIC/prices").then().statusCode(200)
                .body("[0].currency", is("USD"));
        Map<String, Object> coupon = new HashMap<>(Map.of("name", "pc off", "type", "AMOUNT_OFF", "value", 5,
                "currency", "ZZZ", "months", 1, "offers", List.of("BASIC")));
        platform().contentType(ContentType.JSON).body(coupon).when().post(PRODUCTS + "/" + PRODUCT + "/coupons")
                .then().statusCode(400).body("error", containsString("ISO 4217"));
        Map<String, Object> offer = offerBody("Euro", Map.of("seats", 1), Map.of("export", false));
        offer.put("code", "EURO");
        offer.put("currency", "EUX");
        platform().contentType(ContentType.JSON).body(offer).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(400).body("error", containsString("ISO 4217"));
        offer.put("currency", "EUR");
        platform().contentType(ContentType.JSON).body(offer).when().post(PRODUCTS + "/" + PRODUCT + "/offers")
                .then().statusCode(201).body("currency", is("EUR"));
    }

    @Test
    void theProductListCarriesStats() throws SQLException {
        createOffer("BASIC", Map.of("seats", 1), Map.of("export", false)).then().statusCode(201);
        createOffer("PLUS", Map.of("seats", 2), Map.of("export", true)).then().statusCode(201);
        setPlan(ORG_A, "BASIC").then().statusCode(200);
        subscription(ORG_B, "BASIC", "MONTHLY", "CLP", 1000);
        subscription(ORG_C, "PLUS", "ANNUAL", "USD", 12000);
        exec("INSERT INTO miot_core.product_trial (organization_id, product, offer, started_at, ends_at)"
                + " SELECT id, '" + PRODUCT + "', 'PLUS', now() - interval '20 days', now() - interval '5 days'"
                + " FROM miot_core.organizations WHERE slug = '" + ORG_D + "'");
        long kept = coupon("pc keep");
        long gone = coupon("pc gone");
        long future = coupon("pc future");
        exec("UPDATE miot_core.coupon SET valid_from = now() + interval '1 day' WHERE id = " + future);
        platform().when().post(PRODUCTS + "/" + PRODUCT + "/coupons/" + gone + "/deactivate").then().statusCode(200);
        assertNotEquals(kept, gone);

        String stats = "find { it.code == '" + PRODUCT + "' }.stats";
        platform().when().get(PRODUCTS).then().statusCode(200)
                .body(stats + ".offers", is(2))
                .body(stats + ".organizations", is(3))
                .body(stats + ".activeSubscriptions", is(2))
                .body(stats + ".activeCoupons", is(1))
                .body(stats + ".monthlyRecurring.currency", contains("CLP", "USD"))
                .body(stats + ".monthlyRecurring.amount", contains(1000, 1000))
                .body("find { it.code == 'trama' }.limitDefinitions.key",
                        contains("members", "sharedBoards", "invitedReaders", "minRefreshSeconds"))
                .body("find { it.code == 'trama' }.limitDefinitions[3].unit", is("s"))
                .body("find { it.code == 'trama' }.featureDefinitions.key", contains("platformConnection", "teams",
                        "earlyAccess", "saml", "emailSupport", "prioritySupport", "invoice"));
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/summary").then().statusCode(200)
                .body("organizations", is(3)).body("payingOrganizations", is(2))
                .body("monthlyRecurring.amount", contains(1000, 1000));
        subscription(ORG_D, "PLUS", "MONTHLY", "CLP", 1000);
        exec("UPDATE miot_core.product_subscription SET paid_until = now() - interval '10 days'"
                + " WHERE product = '" + PRODUCT + "' AND organization_id ="
                + " (SELECT id FROM miot_core.organizations WHERE slug = '" + ORG_D + "')");
        platform().when().get(PRODUCTS + "/" + PRODUCT + "/summary").then().statusCode(200)
                .body("organizations", is(3)).body("activeSubscriptions", is(3)).body("payingOrganizations", is(2));
        updateProduct(Map.of("name", "Catalog")).then().statusCode(200).body("stats.organizations", is(3));
    }

    @Test
    void onlyThePlatformOwnerManagesTheCatalog() {
        RequestSpecification stranger = given()
                .header("Authorization", bearer(PlatformTestProfile.NON_OWNER_EMAIL)).contentType(ContentType.JSON);
        stranger.when().get(PRODUCTS + "/catalog/currencies").then().statusCode(403);
        stranger.body(Map.of("name", "X")).when().put(PRODUCTS + "/" + PRODUCT).then().statusCode(403);
        Map<String, Object> body = offerBody("Basic", Map.of("seats", 1), Map.of("export", false));
        body.put("code", "BASIC");
        stranger.body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers").then().statusCode(403);
        createOffer("BASIC", Map.of("seats", 1), Map.of("export", false)).then().statusCode(201);
        given().header("Authorization", bearer(PlatformTestProfile.NON_OWNER_EMAIL))
                .when().post(PRODUCTS + "/" + PRODUCT + "/offers/BASIC/archive").then().statusCode(403);
        given().header("Authorization", bearer(PlatformTestProfile.NON_OWNER_EMAIL))
                .when().post(PRODUCTS + "/" + PRODUCT + "/offers/BASIC/unarchive").then().statusCode(403);
    }

    private static Map<String, Object> limit(String key, String name, String unit) {
        Map<String, Object> out = new HashMap<>();
        out.put("key", key);
        out.put("name", name);
        out.put("unit", unit);
        return out;
    }

    private static List<Map<String, Object>> manyFeatures(int n) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            out.add(Map.of("key", "f" + i, "name", "F" + i));
        }
        return out;
    }

    private static Map<String, Object> offerBody(String name, Map<String, Object> limits,
            Map<String, Object> features) {
        Map<String, Object> body = new HashMap<>();
        body.put("name", name);
        body.put("limits", limits);
        body.put("features", features);
        return body;
    }

    private static Response createOffer(String code, Map<String, Object> limits, Map<String, Object> features) {
        Map<String, Object> body = offerBody(code, limits, features);
        body.put("code", code);
        return platform().contentType(ContentType.JSON).body(body).when().post(PRODUCTS + "/" + PRODUCT + "/offers");
    }

    private static Response updateProduct(Map<String, Object> body) {
        return platform().contentType(ContentType.JSON).body(body).when().put(PRODUCTS + "/" + PRODUCT);
    }

    private static Response setPlan(String slug, String offer) {
        return platform().contentType(ContentType.JSON).body(Map.of("offer", offer))
                .when().put("/api/v1/platform/orgs/" + slug + "/products/" + PRODUCT + "/plan");
    }

    private long coupon(String name) {
        return ((Number) platform().contentType(ContentType.JSON).body(Map.of("name", name, "type", "COURTESY",
                        "months", 1, "offers", List.of("BASIC"))).when().post(PRODUCTS + "/" + PRODUCT + "/coupons")
                .then().statusCode(201).extract().path("id")).longValue();
    }

    private void subscription(String slug, String offer, String period, String currency, long amount)
            throws SQLException {
        exec("INSERT INTO miot_core.product_subscription (id, organization_id, product, offer, period, status,"
                + " provider, currency, list_amount, current_amount, payer_email, paid_until, activated_at)"
                + " SELECT gen_random_uuid(), id, '" + PRODUCT + "', '" + offer + "', '" + period + "', 'ACTIVE',"
                + " 'mercadopago', '" + currency + "', " + amount + ", " + amount + ", 'pay" + DOMAIN + "',"
                + " now() + interval '20 days', now() FROM miot_core.organizations WHERE slug = '" + slug + "'");
    }

    private static RequestSpecification platform() {
        return given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL));
    }

    private static String bearer(String email) {
        return "Bearer " + TestTokenFactory.signWebToken(email);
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
