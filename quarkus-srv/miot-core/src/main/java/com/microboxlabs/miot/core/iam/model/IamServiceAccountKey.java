package com.microboxlabs.miot.core.iam.model;

import io.quarkus.hibernate.reactive.panache.PanacheEntityBase;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** An Ed25519 public key of a service account; the account signs its bearer JWTs with the private key. */
@Entity
@Table(name = "iam_service_account_key", schema = "miot_iam")
public class IamServiceAccountKey extends PanacheEntityBase {

    public static final String ED25519 = "Ed25519";

    @Id
    public UUID id;

    @Column(name = "service_account_id", nullable = false)
    public UUID serviceAccountId;

    @Column(nullable = false)
    public String algorithm = ED25519;

    /** The raw 32 bytes. */
    @Column(name = "public_key", nullable = false)
    public byte[] publicKey;

    @Column(name = "created_at", nullable = false)
    public Instant createdAt = Instant.now();

    @Column(name = "last_used_at")
    public Instant lastUsedAt;

    @Column(name = "revoked_at")
    public Instant revokedAt;
}
