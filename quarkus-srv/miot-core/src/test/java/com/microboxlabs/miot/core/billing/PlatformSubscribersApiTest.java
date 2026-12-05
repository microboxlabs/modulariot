package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.put;
import static com.github.tomakehurst.wiremock.client.WireMock.putRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.PlatformTestProfile;
import com.microboxlabs.miot.core.auth.TestMembers;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.agroal.api.AgroalDataSource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The platform's view of a product's customers, and its cancellation of a subscription. */
@QuarkusTest
@TestProfile(BillingTestProfile.class)
class PlatformSubscribersApiTest {

    private static final String PAID = "subs-paid";
    private static final String GIFT = "subs-gift";
    private static final String TRIAL = "subs-trial";
    private static final String DOMAIN = "@subs.test";
    private static final String PLATFORM = "/api/v1/platform/products/trama";

    @Inject
    AgroalDataSource ds;

    private String subscription;

    @BeforeEach
    void seed() throws SQLException {
        clean();
        exec("INSERT INTO miot_core.organizations (slug, name, tenant_client_id, active, membership_source) VALUES "
                + "('" + PAID + "', 'Subs Paid', 'subs-paid-client', true, 'NATIVE'), "
                + "('" + GIFT + "', 'Subs Gift', 'subs-gift-client', true, 'NATIVE'), "
                + "('" + TRIAL + "', 'Subs Trial', 'subs-trial-client', true, 'NATIVE')");
        try (Connection c = ds.getConnection()) {
            TestMembers.addMember(c, PAID, "owner" + DOMAIN, "OWNER");
            TestMembers.addMember(c, PAID, "member" + DOMAIN, "MEMBER");
            TestMembers.addMember(c, GIFT, "gift" + DOMAIN, "OWNER");
        }
        subscription = java.util.UUID.randomUUID().toString();
        exec("INSERT INTO miot_core.product_subscription (id, organization_id, product, offer, period, status,"
                + " provider, external_id, currency, list_amount, current_amount, payer_email, paid_until,"
                + " last_charge_at, activated_at) SELECT '" + subscription + "', id, 'trama', 'PRO', 'MONTHLY',"
                + " 'ACTIVE', 'mercadopago', 'mp-" + subscription + "', 'CLP', 19990, 19990, 'owner" + DOMAIN
                + "', now() + interval '20 days', now() - interval '10 days', now() - interval '40 days'"
                + " FROM miot_core.organizations WHERE slug = '" + PAID + "'");
        exec("INSERT INTO miot_core.product_subscription (id, organization_id, product, offer, period, status,"
                + " provider, currency, list_amount, current_amount, payer_email, paid_until, activated_at)"
                + " SELECT gen_random_uuid(), id, 'trama', 'TEAM', 'ANNUAL', 'ACTIVE', 'mercadopago', 'CLP',"
                + " 599900, 599900, 'gift" + DOMAIN + "', now() + interval '200 days', now()"
                + " FROM miot_core.organizations WHERE slug = '" + GIFT + "'");
        exec("INSERT INTO miot_core.organization_product_plan (organization_id, product, offer, source, valid_until)"
                + " SELECT id, 'trama', 'TEAM', 'PROMO', now() + interval '30 days' FROM miot_core.organizations"
                + " WHERE slug = '" + GIFT + "'");
        exec("INSERT INTO miot_core.product_trial (organization_id, product, offer, started_at, ends_at)"
                + " SELECT id, 'trama', 'PRO', now(), now() + interval '5 days' FROM miot_core.organizations"
                + " WHERE slug = '" + TRIAL + "'");
        exec("INSERT INTO miot_core.product_usage_report (organization_id, user_id, product, installation,"
                + " app_version, platform, reported_at, report_day, counters)"
                + " SELECT o.id, u.id, 'trama', 'subs-install-1', '0.4.1', 'macos', now(), current_date,"
                + " '{\"boards\":3}' FROM miot_core.organizations o, miot_iam.iam_user u"
                + " WHERE o.slug = '" + PAID + "' AND u.email = 'member" + DOMAIN + "'");
        mp().resetAll();
        mp().stubFor(put(urlPathMatching("/preapproval/.*")).willReturn(okJson("{}")));
        mp().stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(500)));
    }

    @AfterEach
    void clean() throws SQLException {
        exec("DELETE FROM miot_iam.iam_audit_event WHERE target LIKE 'subs-%'");
        exec("DELETE FROM miot_core.organizations WHERE slug LIKE 'subs-%'");
        exec("DELETE FROM miot_iam.iam_user WHERE email LIKE '%" + DOMAIN + "'");
    }

    @Test
    void theSubscribersListShowsPlanSubscriptionAndMembers() {
        platform().when().get(PLATFORM + "/subscribers?text=subs-").then().log().ifValidationFails()
                .statusCode(200).body("total", is(3)).body("items", hasSize(3))
                .body("items.organization.slug", is(List.of(GIFT, PAID, TRIAL)))
                .body("items[1].members", is(2))
                .body("items[1].plan.status", is("ACTIVE"))
                .body("items[1].plan.source", is("SUBSCRIPTION"))
                .body("items[1].plan.offer.code", is("PRO"))
                .body("items[1].subscription.id", is(subscription))
                .body("items[1].subscription.amount", is(19990))
                .body("items[1].subscription.currency", is("CLP"))
                .body("items[1].subscription.paidUntil", notNullValue())
                .body("items[1].subscription.lastChargeAt", notNullValue())
                .body("items[0].plan.source", is("PROMO"))
                .body("items[0].plan.offer.code", is("TEAM"))
                .body("items[2].plan.status", is("TRIAL"))
                .body("items[2].subscription", nullValue());

        platform().when().get(PLATFORM + "/subscribers?text=subs-&source=promo").then().statusCode(200)
                .body("total", is(1)).body("items[0].organization.slug", is(GIFT));
        platform().when().get(PLATFORM + "/subscribers?text=subs-&status=TRIAL").then().statusCode(200)
                .body("total", is(1)).body("items[0].organization.slug", is(TRIAL));
        platform().when().get(PLATFORM + "/subscribers?text=subs-&offer=PRO&size=1&page=1").then().statusCode(200)
                .body("total", is(2)).body("items", hasSize(1)).body("page", is(1));
        platform().when().get(PLATFORM + "/subscribers?size=500").then().statusCode(400);

        platform().when().get(PLATFORM + "/summary").then().statusCode(200)
                .body("product", is("trama"))
                .body("activeSubscriptions", notNullValue())
                .body("bySource.PROMO", notNullValue())
                .body("monthlyRecurring.find { it.currency == 'CLP' }.amount", notNullValue());

        platform().when().get(PLATFORM + "/orgs/" + PAID + "/usage").then().log().ifValidationFails()
                .statusCode(200).body("slug", is(PAID)).body("reports", hasSize(1))
                .body("reports[0].counters.boards", is(3));
        platform().when().get(PLATFORM + "/orgs/subs-none/usage").then().statusCode(404)
                .body("code", is("organization_not_found"));
    }

    @Test
    void theSummaryRoundsOncePerCurrency() throws SQLException {
        exec("UPDATE miot_core.product_subscription s SET current_amount = 599900, period = 'ANNUAL', currency = 'NZD'"
                + " FROM miot_core.organizations o WHERE s.organization_id = o.id AND o.slug IN ('"
                + PAID + "', '" + GIFT + "')");
        platform().when().get(PLATFORM + "/summary").then().statusCode(200)
                .body("monthlyRecurring.find { it.currency == 'NZD' }.amount", is(99983));
    }

    @Test
    void thePlatformCancelsASubscriptionAtTheProviderAndOthersCannot() throws SQLException {
        for (String email : List.of(PlatformTestProfile.NON_OWNER_EMAIL, "owner" + DOMAIN)) {
            given().header("Authorization", bearer(email)).contentType(ContentType.JSON)
                    .body(Map.of("reason", "test")).when().post(PLATFORM + "/subscriptions/" + subscription + "/cancel")
                    .then().statusCode(403);
        }
        mp().verify(0, putRequestedFor(urlPathMatching("/preapproval/.*")));
        assertEquals("ACTIVE", sql("SELECT status FROM miot_core.product_subscription WHERE id = '" + subscription
                + "'"));

        platform().contentType(ContentType.JSON).body(Map.of()).when()
                .post(PLATFORM + "/subscriptions/" + subscription + "/cancel").then().statusCode(400);
        platform().contentType(ContentType.JSON).body(Map.of("reason", "Fraudulent use"))
                .when().post(PLATFORM + "/subscriptions/" + subscription + "/cancel").then().log().ifValidationFails()
                .statusCode(200).body("status", is("CANCELED"));
        mp().verify(1, putRequestedFor(urlEqualTo("/preapproval/mp-" + subscription))
                .withRequestBody(matchingJsonPath("$.status", equalTo("cancelled"))));
        assertEquals(PlatformTestProfile.OWNER_EMAIL + "|Fraudulent use", sql("SELECT canceled_by || '|' ||"
                + " cancel_reason FROM miot_core.product_subscription WHERE id = '" + subscription + "'"));
        assertEquals(PlatformTestProfile.OWNER_EMAIL + "|Fraudulent use", sql("SELECT string_agg(actor || '|' ||"
                + " ((detail #>> '{}')::jsonb ->> 'reason'), ';') FROM miot_iam.iam_audit_event"
                + " WHERE action = 'subscription.canceled-by-platform'"));
        platform().when().get(PLATFORM + "/subscribers?text=" + PAID).then()
                .body("items[0].plan.status", is("CANCELED"))
                .body("items[0].subscription.cancelReason", is("Fraudulent use"));

        platform().contentType(ContentType.JSON).body(Map.of("reason", "again"))
                .when().post(PLATFORM + "/subscriptions/" + subscription + "/cancel").then().statusCode(404)
                .body("code", is("subscription_not_found"));
    }

    private static RequestSpecification platform() {
        return given().header("Authorization", bearer(PlatformTestProfile.OWNER_EMAIL));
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
