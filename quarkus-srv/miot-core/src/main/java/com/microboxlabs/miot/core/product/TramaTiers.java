package com.microboxlabs.miot.core.product;

import com.microboxlabs.miot.core.product.ProductPlan.Tier;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import org.eclipse.microprofile.config.Config;

/**
 * What each tier of product {@value #PRODUCT} allows. A limit of null is unlimited. Each value can be overridden
 * with {@code miot.products.trama.<tier>.<name>}, such as {@code miot.products.trama.free.boards=5}; a limit
 * also takes {@code unlimited}.
 */
@ApplicationScoped
public class TramaTiers {

    public static final String PRODUCT = "trama";

    public record Limits(Integer members, Integer boards, Integer nodesPerBoard, Integer minRefreshSeconds,
            Integer sharedBoards, Integer invitedReaders) {
    }

    public record Features(boolean platformConnection, boolean teams, boolean earlyAccess, boolean saml) {
    }

    public record Definition(Limits limits, Features features) {
    }

    static final Map<Tier, Definition> DEFAULTS = Map.of(
            Tier.FREE, new Definition(new Limits(1, 3, 5, 60, 1, 3),
                    new Features(false, false, false, false)),
            Tier.STANDARD, new Definition(new Limits(1, 30, 25, 10, 10, 25),
                    new Features(true, false, false, false)),
            Tier.MAX, new Definition(new Limits(5, null, 100, 10, null, null),
                    new Features(true, true, true, false)),
            Tier.ENTERPRISE, new Definition(new Limits(null, null, null, null, null, null),
                    new Features(true, true, true, true)));

    private static final String UNLIMITED = "unlimited";

    private final Map<Tier, Definition> tiers = new EnumMap<>(Tier.class);

    @Inject
    public TramaTiers(Config config) {
        this(key -> config.getOptionalValue(key, String.class));
    }

    TramaTiers(Function<String, Optional<String>> config) {
        for (Tier tier : Tier.values()) {
            tiers.put(tier, read(tier, DEFAULTS.get(tier), config));
        }
    }

    public Definition of(Tier tier) {
        return tiers.get(tier);
    }

    private static Definition read(Tier tier, Definition d, Function<String, Optional<String>> config) {
        String prefix = "miot.products." + PRODUCT + "." + tier.name().toLowerCase(Locale.ROOT) + ".";
        Function<String, Optional<String>> at = name -> config.apply(prefix + name).map(String::trim);
        Limits l = d.limits();
        Features f = d.features();
        return new Definition(
                new Limits(
                        limit(at, prefix, "members", l.members()),
                        limit(at, prefix, "boards", l.boards()),
                        limit(at, prefix, "nodes-per-board", l.nodesPerBoard()),
                        limit(at, prefix, "min-refresh-seconds", l.minRefreshSeconds()),
                        limit(at, prefix, "shared-boards", l.sharedBoards()),
                        limit(at, prefix, "invited-readers", l.invitedReaders())),
                new Features(
                        at.apply("platform-connection").map(Boolean::parseBoolean).orElse(f.platformConnection()),
                        at.apply("teams").map(Boolean::parseBoolean).orElse(f.teams()),
                        at.apply("early-access").map(Boolean::parseBoolean).orElse(f.earlyAccess()),
                        at.apply("saml").map(Boolean::parseBoolean).orElse(f.saml())));
    }

    private static Integer limit(Function<String, Optional<String>> at, String prefix, String name,
            Integer fallback) {
        Optional<String> value = at.apply(name);
        if (value.isEmpty()) {
            return fallback;
        }
        if (UNLIMITED.equalsIgnoreCase(value.get())) {
            return null;
        }
        try {
            int n = Integer.parseInt(value.get());
            if (n < 0) {
                throw new NumberFormatException();
            }
            return n;
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException(prefix + name + " must be a non-negative integer or " + UNLIMITED);
        }
    }
}
