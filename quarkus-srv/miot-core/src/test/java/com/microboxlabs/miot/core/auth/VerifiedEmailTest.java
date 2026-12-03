package com.microboxlabs.miot.core.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.config.EnvConfigSource;
import io.smallrye.config.PropertiesConfigSource;
import io.smallrye.config.SmallRyeConfigBuilder;
import io.smallrye.jwt.auth.principal.DefaultJWTCallerPrincipal;
import java.util.List;
import java.util.Map;
import org.eclipse.microprofile.config.Config;
import org.jose4j.jwt.JwtClaims;
import org.junit.jupiter.api.Test;

class VerifiedEmailTest {

    private static final List<String> DEFAULT = List.of("auth0|");

    @Test
    void aDatabaseUserProvesTheEmailOnlyWhenVerified() {
        assertNull(VerifiedEmail.of(token("auth0|1", "a@x.test", false), DEFAULT));
        assertNull(VerifiedEmail.of(token("auth0|1", "a@x.test", null), DEFAULT));
        assertNull(VerifiedEmail.of(token("auth0|1", "a@x.test", "false"), DEFAULT));
        assertEquals("a@x.test", VerifiedEmail.of(token("auth0|1", "a@x.test", true), DEFAULT));
        assertEquals("a@x.test", VerifiedEmail.of(token("auth0|1", "a@x.test", "true"), DEFAULT));
    }

    @Test
    void federatedAndEnterpriseSubjectsKeepTheirEmail() {
        assertEquals("a@x.test", VerifiedEmail.of(token("google-oauth2|1", "a@x.test", false), DEFAULT));
        assertEquals("a@x.test", VerifiedEmail.of(token("samlp|corp|a", "a@x.test", null), DEFAULT));
        assertEquals("a@x.test", VerifiedEmail.of(token("waad|corp|a", "a@x.test", false), DEFAULT));
    }

    @Test
    void anEmptyPrefixListTurnsTheRuleOff() {
        assertEquals("a@x.test", VerifiedEmail.of(token("auth0|1", "a@x.test", false), List.of()));
    }

    @Test
    void theRuleIsOnByDefaultAndOffWhenThePropertyIsEmpty() {
        assertEquals(DEFAULT, VerifiedEmail.subjectPrefixes(config(Map.of())));
        assertEquals(List.of(), VerifiedEmail.subjectPrefixes(
                config(Map.of(VerifiedEmail.SUBJECT_PREFIXES, ""))));
        assertEquals(List.of(), VerifiedEmail.subjectPrefixes(new SmallRyeConfigBuilder()
                .withSources(new EnvConfigSource(Map.of("MIOT_AUTH_VERIFIED_EMAIL_REQUIRED_SUBJECT_PREFIXES", ""), 300))
                .build()));
        assertEquals(List.of("auth0|", "email|"), VerifiedEmail.subjectPrefixes(
                config(Map.of(VerifiedEmail.SUBJECT_PREFIXES, "auth0|, email|"))));
    }

    @Test
    void withheldOnlyWhenTheTokenHasAnEmailTheRuleRejects() {
        assertTrue(VerifiedEmail.withheld(identity(token("auth0|1", "a@x.test", false))));
        assertFalse(VerifiedEmail.withheld(identity(token("auth0|1", "a@x.test", true))));
        assertFalse(VerifiedEmail.withheld(identity(token("google-oauth2|1", "a@x.test", false))));
        assertFalse(VerifiedEmail.withheld(identity(m2m())));
        assertNull(VerifiedEmail.of(identity(m2m())));
        assertFalse(VerifiedEmail.withheld(null));
    }

    private static DefaultJWTCallerPrincipal token(String subject, String email, Object verified) {
        JwtClaims claims = new JwtClaims();
        claims.setSubject(subject);
        claims.setClaim("email", email);
        if (verified != null) {
            claims.setClaim("email_verified", verified);
        }
        return new DefaultJWTCallerPrincipal(claims);
    }

    private static DefaultJWTCallerPrincipal m2m() {
        JwtClaims claims = new JwtClaims();
        claims.setSubject("client-1@clients");
        claims.setClaim("azp", "client-1");
        return new DefaultJWTCallerPrincipal(claims);
    }

    private static SecurityIdentity identity(DefaultJWTCallerPrincipal principal) {
        return QuarkusSecurityIdentity.builder().setPrincipal(principal).build();
    }

    private static Config config(Map<String, String> values) {
        return new SmallRyeConfigBuilder()
                .withSources(new PropertiesConfigSource(values, "test", 500))
                .build();
    }
}
