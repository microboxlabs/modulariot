package com.microboxlabs.miot.trama.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PlanDocumentTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String DOCUMENT = """
            {"format": 1, "number": 7, "serveTables": true,
             "recipes": [
               {"schedule": {"every": "6h"}, "recipe": "sap-pedido-a-cobro", "connections": {"sap": "sap-prod"},
                "parameters": {"desde": "2026-01-01", "umbral": 0.25, "activo": true},
                "files": {"fbl5n": "/datos/entrada/fbl5n.xlsx"}},
               {"recipe": "embudo-ventas", "connections": {"crm": "crm"},
                "schedule": {"at": ["06:00", "18:00"], "timeZone": "America/Santiago"}}],
             "requests": [{"id": "6f1c2c56-1d0e-4bde-9a43-3e1f0c7b3c11", "recipe": "embudo-ventas", "at": "x"}],
             "limits": {"runSeconds": 3600, "concurrentRuns": 2}}""";

    @Test
    void rendersTheAppsPlanInAFixedOrderWithThePlatformsNumberAndRequests() throws Exception {
        PlanDocument.Plan plan = PlanDocument.fromApp(JSON.readTree(DOCUMENT));
        String text = plan.render(3);

        assertEquals("""
                {"format":1,"number":3,"recipes":[{"recipe":"sap-pedido-a-cobro","connections":{"sap":"sap-prod"},\
                "parameters":{"desde":"2026-01-01","umbral":0.25,"activo":true},\
                "files":{"fbl5n":"/datos/entrada/fbl5n.xlsx"},"schedule":{"every":"6h"}},\
                {"recipe":"embudo-ventas","connections":{"crm":"crm"},"parameters":{},"files":{},\
                "schedule":{"at":["06:00","18:00"],"timeZone":"America/Santiago"}}],"requests":[],\
                "limits":{"concurrentRuns":2,"runSeconds":3600},"serveTables":true}""", text);
        assertEquals(text, PlanDocument.fromStored(text).render(3), "a stored plan renders to the same bytes");
        assertEquals(Set.of("sap-pedido-a-cobro", "embudo-ventas"), plan.recipeNames());
    }

    @Test
    void anEmptyDocumentIsTheEmptyPlan() throws Exception {
        String text = PlanDocument.fromApp(JSON.readTree("{}")).render(0);
        assertEquals(PlanDocument.EMPTY, text);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "[]",
        "{\"format\": 2}",
        "{\"extra\": 1}",
        "{\"recipes\": {}}",
        "{\"recipes\": [{\"recipe\": \"Mayusculas\"}]}",
        "{\"recipes\": [{\"recipe\": \"-guion\"}]}",
        "{\"recipes\": [{\"recipe\": \"a\"}, {\"recipe\": \"a\"}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"otro\": 1}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"connections\": {\"r\": 3}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"connections\": {\"r\": \"\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"parameters\": {\"p\": [1]}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"parameters\": {\"p\": null}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"files\": {\"f\": \"relativo/x.csv\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"every\": \"4m\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"every\": \"31d\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"every\": \"721h\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"every\": \"6\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"every\": \"6h\", \"at\": [\"06:00\"]}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"at\": [], \"timeZone\": \"UTC\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"at\": [\"24:00\"], \"timeZone\": \"UTC\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"at\": [\"06:00\"], \"timeZone\": \"Chile/Nada\"}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": {\"at\": [\"06:00\"]}}]}",
        "{\"recipes\": [{\"recipe\": \"a\", \"schedule\": \"6h\"}]}",
        "{\"limits\": {\"concurrentRuns\": 5}}",
        "{\"limits\": {\"concurrentRuns\": 0}}",
        "{\"limits\": {\"runSeconds\": 59}}",
        "{\"limits\": {\"runSeconds\": 21601}}",
        "{\"limits\": {\"runSeconds\": 600.5}}",
        "{\"limits\": {\"memory\": 1}}",
        "{\"serveTables\": \"si\"}"
    })
    void refusesAStructureOutsideTheRules(String document) throws Exception {
        JsonNode doc = JSON.readTree(document);
        IslandRefused refused = assertThrows(IslandRefused.class, () -> PlanDocument.fromApp(doc));
        assertEquals(400, refused.status());
        assertEquals("invalid_plan", refused.code());
        assertTrue(refused.getMessage().startsWith("El plan no es válido: "), refused.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {"1e-2000", "1e101", "0.1e-100", "1e2147483647"})
    void refusesANumberOfMoreThan100Digits(String number) {
        JsonNode doc = PlanDocument.document(
                "{\"document\": {\"recipes\": [{\"recipe\": \"a\", \"parameters\": {\"n\": " + number + "}}]}}");
        IslandRefused refused = assertThrows(IslandRefused.class, () -> PlanDocument.fromApp(doc));
        assertEquals("El plan no es válido: recipes[0].parameters.n tiene más de 100 cifras.", refused.getMessage());
    }

    @Test
    void aNumberOf100DigitsReadsBack() {
        JsonNode doc = PlanDocument.document(
                "{\"document\": {\"recipes\": [{\"recipe\": \"a\", \"parameters\": {\"n\": 1e-100, \"m\": 1e100}}]}}");
        String text = PlanDocument.fromApp(doc).render(1);
        assertEquals(text, PlanDocument.fromStored(text).render(1));
    }

    @Test
    void acceptsTheBoundsOfTheRules() throws Exception {
        StringBuilder recipes = new StringBuilder();
        for (int i = 0; i < 50; i++) {
            recipes.append(i == 0 ? "" : ",").append("{\"recipe\":\"r").append(i)
                    .append("\",\"schedule\":{\"every\":\"").append(i % 2 == 0 ? "5m" : "30d").append("\"}}");
        }
        PlanDocument.fromApp(JSON.readTree("{\"recipes\":[" + recipes + "],"
                + "\"limits\":{\"concurrentRuns\":4,\"runSeconds\":21600}}")).render(1);
        PlanDocument.fromApp(JSON.readTree("{\"recipes\":[{\"recipe\":\"a\",\"files\":{\"f\":\"C:\\\\datos\\\\x.csv\"},"
                + "\"schedule\":{\"at\":[\"00:00\",\"23:59\"],\"timeZone\":\"UTC\"}}]}")).render(1);

        JsonNode fiftyOne = JSON.readTree("{\"recipes\":[" + recipes + ",{\"recipe\":\"r50\"}]}");
        IslandRefused tooMany = assertThrows(IslandRefused.class, () -> PlanDocument.fromApp(fiftyOne));
        assertEquals("invalid_plan", tooMany.code());
    }

    @Test
    void aDocumentOver256KiBIsRefused() throws Exception {
        String big = "x".repeat(6000);
        StringBuilder parameters = new StringBuilder();
        for (int i = 0; i < 45; i++) {
            parameters.append(i == 0 ? "" : ",").append("\"p").append(i).append("\":\"").append(big).append('"');
        }
        JsonNode doc = JSON.readTree("{\"recipes\":[{\"recipe\":\"a\",\"parameters\":{" + parameters + "}}]}");
        PlanDocument.Plan plan = PlanDocument.fromApp(doc);
        IslandRefused refused = assertThrows(IslandRefused.class, () -> plan.render(1));
        assertEquals("invalid_plan", refused.code());
    }

    @Test
    void numbersKeepTheirDigitsFromTheAppsBodyToTheStoredPlan() {
        JsonNode document = PlanDocument.document("""
                {"document": {"recipes": [{"recipe": "cobranza",
                 "parameters": {"umbral": 1.0, "monto": 12345678901234567.89, "veces": 3}}]}}""");
        String text = PlanDocument.fromApp(document).render(1);

        assertTrue(text.contains("\"parameters\":{\"umbral\":1.0,\"monto\":12345678901234567.89,\"veces\":3}"),
                text);
        assertEquals(text, PlanDocument.fromStored(text).render(1), "the same bytes after a round trip");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "no es json", "[]", "{\"plan\": {}}"})
    void aBodyWithoutADocumentIsRefused(String body) {
        IslandRefused refused = assertThrows(IslandRefused.class, () -> PlanDocument.document(body));
        assertEquals("invalid_plan", refused.code());
    }

    @Test
    void dropsRequestsWithAReportedRunAndRequestsOlderThanADay() {
        Instant now = Instant.parse("2026-12-24T12:00:00Z");
        UUID reported = UUID.randomUUID();
        UUID old = UUID.randomUUID();
        UUID pending = UUID.randomUUID();
        PlanDocument.Plan plan = PlanDocument.fromStored(PlanDocument.EMPTY).withRequests(List.of(
                new PlanDocument.Request(reported, "a", now.minusSeconds(60)),
                new PlanDocument.Request(old, "a", now.minusSeconds(24 * 3600 + 1)),
                new PlanDocument.Request(pending, "a", now.minusSeconds(24 * 3600))));

        PlanDocument.Plan pruned = plan.pruned(reported::equals, now);

        assertEquals(List.of(pending), pruned.requests().stream().map(PlanDocument.Request::id).toList());
        assertTrue(pruned.render(2).contains("\"requests\":[{\"id\":\"" + pending
                + "\",\"recipe\":\"a\",\"at\":\"2026-12-23T12:00:00Z\"}]"));
    }
}
