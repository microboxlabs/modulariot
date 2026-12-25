package com.microboxlabs.miot.trama.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.microboxlabs.miot.trama.store.PgIslandStore.Run;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class RunReportsTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    static final String RUN = """
            {"id": "01940000-0000-7000-8000-000000000001", "recipe": "embudo-ventas", "requestId": null,
             "scheduledAt": "2026-12-24T09:00:00-03:00", "startedAt": "2026-12-24T12:00:01Z",
             "finishedAt": "2026-12-24T12:00:13.5Z", "status": "error", "seconds": 12.5, "rowsRead": 100,
             "bytesRead": 2048, "sources": [{"source": "ventas", "connection": "erp", "rows": 100, "bytes": 2048,
             "extra": true}], "tables": [{"table": "pedidos", "rows": 80, "bytes": 1024}], "findingsOpen": 2,
             "error": {"code": "source_failed", "stage": "source"}, "nuevoCampo": 1}""";

    @Test
    void keepsTheFieldsOfARun() throws Exception {
        List<Run> runs = RunReports.parse(JSON.readTree("{\"runs\": [" + RUN + "]}"));

        Run r = runs.get(0);
        assertEquals("embudo-ventas", r.recipe());
        assertEquals(Instant.parse("2026-12-24T12:00:00Z"), r.scheduledAt());
        assertEquals(Instant.parse("2026-12-24T12:00:13.500Z"), r.finishedAt());
        assertEquals(12.5, r.seconds());
        assertNull(r.requestId());
        assertEquals("[{\"source\":\"ventas\",\"connection\":\"erp\",\"rows\":100,\"bytes\":2048}]", r.sources());
        assertEquals("[{\"table\":\"pedidos\",\"rows\":80,\"bytes\":1024}]", r.tables());
        assertEquals("{\"code\":\"source_failed\",\"stage\":\"source\"}", r.error());
        assertEquals(2, r.findingsOpen());
    }

    @Test
    void dropsNulCharactersThatPostgresCannotStore() throws Exception {
        String run = RUN.replace("\"table\": \"pedidos\"", "\"table\": \"pedi\\u0000dos\"")
                .replace("\"stage\": \"source\"}", "\"stage\": \"source\", \"message\": \"sin\\u0000red\"}");
        Run r = RunReports.parse(JSON.readTree("{\"runs\": [" + run + "]}")).get(0);

        assertEquals("[{\"table\":\"pedidos\",\"rows\":80,\"bytes\":1024}]", r.tables());
        assertEquals("{\"code\":\"source_failed\",\"stage\":\"source\",\"message\":\"sinred\"}", r.error());
        JsonNode onlyNul = JSON.readTree("{\"runs\": [" + RUN.replace("\"pedidos\"", "\"\\u0000\"") + "]}");
        assertEquals("invalid_runs", assertThrows(IslandRefused.class, () -> RunReports.parse(onlyNul)).code());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "\"id\": \"01940000-0000-7000-8000-000000000001\"/\"id\": \"uno\"",
        "\"recipe\": \"embudo-ventas\"/\"recipe\": \"Embudo\"",
        "\"status\": \"error\"/\"status\": \"failed\"",
        "\"seconds\": 12.5/\"seconds\": -1",
        "\"rowsRead\": 100/\"rowsRead\": 1.5",
        "\"startedAt\": \"2026-12-24T12:00:01Z\"/\"startedAt\": \"2026-12-24 12:00\"",
        "\"tables\": [{\"table\": \"pedidos\"/\"tables\": [{\"tabla\": \"pedidos\"",
        "\"error\": {\"code\": \"source_failed\", /\"error\": {"
    })
    void refusesAReportWithAWrongField(String replacement) throws Exception {
        String[] parts = replacement.split("/", 2);
        String run = RUN.replace(parts[0], parts[1]);
        JsonNode body = JSON.readTree("{\"runs\": [" + run + "]}");
        IslandRefused refused = assertThrows(IslandRefused.class, () -> RunReports.parse(body));
        assertEquals("invalid_runs", refused.code());
    }

    @Test
    void takesOneToAHundredReports() throws Exception {
        JsonNode none = JSON.readTree("{\"runs\": []}");
        JsonNode missing = JSON.readTree("{}");
        assertThrows(IslandRefused.class, () -> RunReports.parse(none));
        assertThrows(IslandRefused.class, () -> RunReports.parse(missing));
        String many = String.join(",", java.util.Collections.nCopies(101, RUN));
        JsonNode tooMany = JSON.readTree("{\"runs\": [" + many + "]}");
        assertThrows(IslandRefused.class, () -> RunReports.parse(tooMany));
        assertEquals(100, RunReports.parse(JSON.readTree("{\"runs\": ["
                + String.join(",", java.util.Collections.nCopies(100, RUN)) + "]}")).size());
    }
}
