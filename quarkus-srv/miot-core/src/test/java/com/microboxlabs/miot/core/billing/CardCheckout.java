package com.microboxlabs.miot.core.billing;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static io.restassured.RestAssured.given;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.microboxlabs.miot.core.auth.TestTokenFactory;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Opens and pays card checkouts through the API, against the provider mock. */
final class CardCheckout {

    private CardCheckout() {
    }

    /** The provider authorizes every card and finds nothing by reference; the preapproval id is our reference. */
    static void stubAuthorized(WireMockServer mp) {
        mp.stubFor(get(urlPathEqualTo("/preapproval/search"))
                .willReturn(okJson("{\"paging\":{\"total\":0},\"results\":[]}")));
        mp.stubFor(get(urlPathEqualTo("/authorized_payments/search"))
                .willReturn(okJson("{\"paging\":{\"total\":0},\"results\":[]}")));
        mp.stubFor(post(urlEqualTo("/preapproval")).willReturn(aResponse().withStatus(201)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"{{jsonPath request.body '$.external_reference'}}\",\"status\":\"authorized\"}")
                .withTransformers("response-template")));
    }

    static Response open(String email, String slug, Map<String, ?> body) {
        return given().header("Authorization", "Bearer " + TestTokenFactory.signWebToken(email))
                .contentType(ContentType.JSON).body(body)
                .when().post("/api/v1/orgs/" + slug + "/products/trama/checkout-sessions");
    }

    static Response read(String id) {
        return given().when().get(path(id));
    }

    static Response pay(String id, String payerEmail) {
        return pay(id, Map.of("cardToken", "tok" + UUID.randomUUID().toString().replace("-", ""),
                "payerEmail", payerEmail));
    }

    static Response pay(String id, Map<String, ?> body) {
        return given().contentType(ContentType.JSON).body(body).when().post(path(id) + "/pay");
    }

    /** Opens a session and pays it; answers the refusal of the open when it fails. */
    static Response checkout(String email, String slug, Map<String, ?> body) {
        Map<String, Object> open = new HashMap<>(body);
        Object payer = open.remove("payerEmail");
        Response opened = open(email, slug, open);
        if (opened.statusCode() != 201) {
            return opened;
        }
        return pay(opened.path("id"), payer == null ? email : payer.toString());
    }

    static String path(String id) {
        return "/api/v1/products/trama/checkout-sessions/" + id;
    }
}
