package com.microboxlabs.miot.trama.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Request bodies and small answers of the island endpoints. */
public final class IslandApi {

    private IslandApi() {
    }

    public record CreateIsland(String name, String placement) {
    }

    public record RunRequest(String recipe) {
    }

    public record SealedConnection(String type, String sealed, String encryptionKeyId) {
    }

    public record SealedBoardServer(String runnerId, String sealed, String encryptionKeyId) {
    }

    public record Agent(String version, String os, String arch) {
    }

    /** Keys are base64url without padding: Ed25519 for signing, X25519 for sealing. */
    public record Enroll(String token, String signingKey, String encryptionKey, Agent agent) {
    }

    public record Enrollment(String token, Instant expiresAt) {
    }

    /** {@code enrollment} is null for an island Microboxlabs installs. */
    public record Created(IslandView island, Enrollment enrollment) {
    }

    /** {@code document} is the plan.json body as stored. */
    public record Plan(int number, String hash, @JsonRawValue String document, Instant createdAt, String createdBy) {
    }

    public record PlanWritten(int number, String hash) {
    }

    public record RunRequested(UUID requestId, int number) {
    }

    public record IslandRef(UUID id, String name) {
    }

    public record OrganizationRef(String slug, String name) {
    }

    public record Enrolled(IslandRef island, OrganizationRef organization, UUID serviceAccountId, UUID keyId) {
    }

    public record PlatformIsland(OrganizationRef organization, IslandView island) {
    }

    public record Items<T>(List<T> items) {
    }
}
