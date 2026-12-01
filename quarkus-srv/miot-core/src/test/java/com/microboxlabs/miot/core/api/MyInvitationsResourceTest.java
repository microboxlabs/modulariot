package com.microboxlabs.miot.core.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microboxlabs.miot.core.iam.TeamService;
import io.quarkus.runtime.LaunchMode;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

/** X-Dev-User-Email stands in for a missing email claim only in dev and test mode. */
class MyInvitationsResourceTest {

    private static final String INVITEE = "invitee@example.test";
    private static final String CALLER = "caller@example.test";

    private final RecordingTeamService team = new RecordingTeamService();

    @Test
    void inNormalModeTheHeaderDoesNotNameTheCaller() {
        MyInvitationsResource resource = new MyInvitationsResource(team, token(null), LaunchMode.NORMAL);

        Response listed = resource.list(INVITEE).await().indefinitely();
        resource.acceptToken(INVITEE, new MyInvitationsResource.AcceptRequest("t")).await().indefinitely();
        resource.accept(UUID.randomUUID(), INVITEE).await().indefinitely();

        assertEquals(List.of(), listed.getEntity());
        assertTrue(team.listed.isEmpty());
        assertEquals(2, team.accepted.size());
        team.accepted.forEach(Assertions::assertNull);
    }

    @Test
    void inDevModeTheHeaderNamesTheCaller() {
        MyInvitationsResource resource = new MyInvitationsResource(team, token(null), LaunchMode.DEVELOPMENT);

        resource.list(INVITEE).await().indefinitely();
        resource.acceptToken(INVITEE, new MyInvitationsResource.AcceptRequest("t")).await().indefinitely();
        resource.accept(UUID.randomUUID(), INVITEE).await().indefinitely();

        assertEquals(List.of(INVITEE), team.listed);
        assertEquals(List.of(INVITEE, INVITEE), team.accepted);
    }

    @Test
    void theTokenEmailIgnoresTheHeader() {
        for (LaunchMode mode : List.of(LaunchMode.NORMAL, LaunchMode.DEVELOPMENT)) {
            RecordingTeamService calls = new RecordingTeamService();
            MyInvitationsResource resource = new MyInvitationsResource(calls, token(CALLER), mode);

            resource.list(INVITEE).await().indefinitely();
            resource.acceptToken(INVITEE, new MyInvitationsResource.AcceptRequest("t")).await().indefinitely();
            resource.accept(UUID.randomUUID(), INVITEE).await().indefinitely();

            assertEquals(List.of(CALLER), calls.listed, mode.name());
            assertEquals(List.of(CALLER, CALLER), calls.accepted, mode.name());
        }
    }

    private static SecurityIdentity token(String email) {
        Map<String, Object> claims = new HashMap<>();
        claims.put("sub", "auth0|someone");
        if (email != null) {
            claims.put("email", email);
        }
        return QuarkusSecurityIdentity.builder().setPrincipal(new Jwt(claims)).build();
    }

    private record Jwt(Map<String, Object> claims) implements JsonWebToken {
        @Override
        public String getName() {
            return (String) claims.get("sub");
        }

        @Override
        public Set<String> getClaimNames() {
            return claims.keySet();
        }

        @Override
        @SuppressWarnings("unchecked")
        public <T> T getClaim(String claimName) {
            return (T) claims.get(claimName);
        }
    }

    private static final class RecordingTeamService extends TeamService {
        final List<String> listed = new ArrayList<>();
        final List<String> accepted = new ArrayList<>();

        RecordingTeamService() {
            super(null, null, null, null);
        }

        @Override
        public Uni<List<InvitationView>> mine(String email) {
            listed.add(email);
            return Uni.createFrom().item(List.of());
        }

        @Override
        public Uni<AcceptedInvitation> acceptToken(String token, String email, String subject, String name) {
            accepted.add(email);
            return Uni.createFrom().nullItem();
        }

        @Override
        public Uni<AcceptedInvitation> acceptMine(UUID invitationId, String email, String subject, String name) {
            accepted.add(email);
            return Uni.createFrom().nullItem();
        }
    }
}
