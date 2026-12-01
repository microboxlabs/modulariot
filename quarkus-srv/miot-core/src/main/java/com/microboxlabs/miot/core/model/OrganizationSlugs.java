package com.microboxlabs.miot.core.model;

import io.smallrye.mutiny.Uni;
import java.util.Set;

/** Slug rules shared by every path that creates an organization. */
public final class OrganizationSlugs {

    /** 3 to 100 lowercase letters, digits and inner hyphens. Platform scopes start with "_", so never match. */
    public static final String PATTERN = "[a-z0-9][a-z0-9-]{1,98}[a-z0-9]";

    /** Slugs a person cannot take through self-service sign-up. */
    public static final Set<String> RESERVED = Set.of("admin", "api", "app", "auth", "me", "platform", "public",
            "www", "support", "help", "status", "trama", "modulariot", "microboxlabs", "login", "signup",
            "settings", "billing", "docs", "static", "assets");

    public static final String INVALID = "slug_invalid";
    public static final String RESERVED_CODE = "slug_reserved";
    public static final String TAKEN = "slug_taken";

    /** A slug that cannot be used, with a stable {@code code}. */
    public static final class Refused extends RuntimeException {
        private final String code;

        public Refused(String code, String message) {
            super(message);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    private OrganizationSlugs() {
    }

    /** The trimmed slug; {@link Refused} when it does not match {@link #PATTERN}. */
    public static String valid(String slug) {
        String trimmed = slug == null ? "" : slug.trim();
        if (!trimmed.matches(PATTERN)) {
            throw new Refused(INVALID, "slug must be 3-100 chars: lowercase letters, digits and hyphens");
        }
        return trimmed;
    }

    /** {@link #valid}, and not in {@link #RESERVED}. */
    public static String validForSelfService(String slug) {
        String trimmed = valid(slug);
        if (RESERVED.contains(trimmed)) {
            throw new Refused(RESERVED_CODE, "slug is reserved: " + trimmed);
        }
        return trimmed;
    }

    /** Fails with {@link Refused} ({@link #TAKEN}) when any organization, active or deleted, has the slug. */
    public static Uni<Void> requireUnused(String slug) {
        return Organization.slugTaken(slug).flatMap(taken -> Boolean.TRUE.equals(taken)
                ? Uni.createFrom().failure(new Refused(TAKEN, "Slug already in use: " + slug))
                : Uni.createFrom().voidItem());
    }
}
