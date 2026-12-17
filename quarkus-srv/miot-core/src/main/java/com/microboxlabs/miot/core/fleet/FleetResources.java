package com.microboxlabs.miot.core.fleet;

import java.text.Normalizer;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The fleet's carriers, trucks, trailers and drivers, for modules that reference them by id. Implemented by the
 * fleet module. Reads take no row locks.
 */
public interface FleetResources {

    /** A truck or trailer. */
    record Vehicle(String licensePlate, UUID carrierId) {
    }

    /** {@code phone} is the mobile phone when there is one. */
    record Driver(String rut, String fullName, String phone, UUID carrierId) {

        public Driver(String rut, String fullName, String phone) {
            this(rut, fullName, phone, null);
        }
    }

    record Carrier(UUID id, String legalName, String phone, String rut) {

        public Carrier(UUID id, String legalName, String phone) {
            this(id, legalName, phone, null);
        }
    }

    /**
     * A driver's current row with its carrier. {@code phone} is the mobile phone when there is one; {@code active} is
     * false when the driver is deleted or switched off. {@code phoneChangedAt} is when {@code phone} took its value,
     * null when the driver never had another phone; {@code previousPhones} are the other phones it had in fleet.
     */
    record DriverDetails(UUID id, String document, String fullName, String phone, boolean active,
            String carrierLegalName, String carrierTaxId, OffsetDateTime updatedAt, OffsetDateTime phoneChangedAt,
            List<String> previousPhones) {

        public DriverDetails {
            previousPhones = previousPhones == null ? List.of() : List.copyOf(previousPhones);
        }

        public DriverDetails(UUID id, String document, String fullName, String phone, boolean active,
                String carrierLegalName, String carrierTaxId, OffsetDateTime updatedAt) {
            this(id, document, fullName, phone, active, carrierLegalName, carrierTaxId, updatedAt, null, List.of());
        }
    }

    /** A resource found by its natural key; {@code active} is false when it is switched off. */
    record Match(UUID id, boolean active) {
    }

    /** Whether {@code resourceType} (truck, trailer, driver) {@code id} exists for the tenant and is not inactive. */
    boolean exists(String tenantCode, String resourceType, UUID id);

    /** Whether {@code resourceType} (truck, trailer, driver) {@code id} is a current row, active or not. */
    default boolean known(String tenantCode, String resourceType, UUID id) {
        return exists(tenantCode, resourceType, id);
    }

    /** {@code resourceType} is truck or trailer. */
    Optional<Vehicle> vehicle(String tenantCode, String resourceType, UUID id);

    Optional<Driver> driver(String tenantCode, UUID id);

    Optional<Carrier> carrier(String tenantCode, UUID id);

    /**
     * The current truck or trailer ({@code resourceType}) whose plate matches {@code plate} ignoring case, spaces and
     * dashes; an active one first.
     */
    Optional<Match> byPlate(String tenantCode, String resourceType, String plate);

    /** The current driver whose document (RUT, DNI) matches {@code document} ignoring dots, dashes and spaces. */
    Optional<Match> driverByDocument(String tenantCode, String document);

    /** The tenant's active carriers whose RUT or legal name contains {@code query}, by legal name; at most {@code limit}. */
    default List<Carrier> carriers(String tenantCode, String query, int limit) {
        return List.of();
    }

    /** The current carrier whose tax id (RUT, RUC) matches {@code taxId} ignoring dots, dashes and spaces. */
    default Optional<Match> carrierByTaxId(String tenantCode, String taxId) {
        return Optional.empty();
    }

    /**
     * Registers a missing carrier or reuses its current normalized tax id, refusing an inactive match. Joins the
     * caller's transaction. {@code legalName} null takes the tax id; existing details are not overwritten.
     */
    default UUID registerCarrier(String tenantCode, String actor, String taxId, String legalName) {
        throw new UnsupportedOperationException("fleet is not enabled");
    }

    /** Registers or reuses a truck/trailer by normalized plate; a new one belongs to {@code carrierId}. */
    default UUID registerVehicle(String tenantCode, String actor, String resourceType, String plate,
            UUID carrierId) {
        throw new UnsupportedOperationException("fleet is not enabled");
    }

    /** Registers or reuses a driver by document; name, phone and carrier may be null and existing details stay intact. */
    default UUID registerDriver(String tenantCode, String actor, String document, String fullName,
            String mobilePhone, UUID carrierId) {
        throw new UnsupportedOperationException("fleet is not enabled");
    }

    /**
     * Sets the driver's full name, mobile phone and carrier. A null, implausible or equal value ({@link #sameName},
     * {@link #samePhone}) keeps the current one. Joins the caller's transaction. Returns whether the driver changed.
     */
    default boolean updateDriver(String tenantCode, String actor, UUID driverId, String fullName, String mobilePhone,
            UUID carrierId) {
        throw new UnsupportedOperationException("fleet is not enabled");
    }

    /**
     * Moves the truck or trailer ({@code resourceType}) to {@code carrierId}; null keeps it. Joins the caller's
     * transaction. Returns whether it changed.
     */
    default boolean updateVehicleCarrier(String tenantCode, String actor, String resourceType, UUID id,
            UUID carrierId) {
        throw new UnsupportedOperationException("fleet is not enabled");
    }

    /** Equal ignoring case and spaces: {@code Juan  PEREZ} and {@code juan perez} match. */
    static boolean sameName(String a, String b) {
        return spaced(a).equalsIgnoreCase(spaced(b));
    }

    /**
     * At most 255 characters with three or more letters, and not a placeholder such as {@code -}, {@code N/A} or
     * {@code sin dato}.
     */
    static boolean plausibleName(String name) {
        String t = spaced(name);
        String letters = Normalizer.normalize(t, Normalizer.Form.NFD).replaceAll("[^\\p{IsAlphabetic}]", "")
                .toUpperCase(Locale.ROOT);
        return t.length() <= 255 && letters.length() >= 3 && !Set.of("SINDATO", "SINDATOS", "SINNOMBRE",
                "SININFORMACION", "NOINFORMADO", "NOAPLICA", "DESCONOCIDO", "NULL", "NONE", "UNKNOWN")
                .contains(letters);
    }

    /** 7 to 15 digits, with dots, dashes or a check letter: a tax id, not a placeholder such as {@code 0}. */
    static boolean plausibleTaxId(String taxId) {
        if (taxId == null || taxId.trim().length() > 32) {
            return false;
        }
        int digits = taxId.replaceAll("\\D", "").length();
        return digits >= 7 && digits <= 15;
    }

    private static String spaced(String s) {
        return s == null ? "" : s.trim().replaceAll("\\s+", " ");
    }

    /**
     * The same digits, or one ends with the other's nine or more digits when at least one has no international prefix
     * ({@code +} or {@code 00}): {@code +56 9 1234 5678} and {@code 912345678} match, {@code +351 912345678} and
     * {@code +51 912345678} do not, nor do {@code 22538237} and {@code 922538237}.
     */
    static boolean samePhone(String a, String b) {
        String x = digits(a);
        String y = digits(b);
        if (x.equals(y)) {
            return true;
        }
        if (international(a) && international(b)) {
            return false;
        }
        return Math.min(x.length(), y.length()) >= 9 && (x.endsWith(y) || y.endsWith(x));
    }

    /** At most 64 characters with 8 to 15 digits: a phone, not a placeholder such as {@code -} or {@code sin dato}. */
    static boolean plausiblePhone(String phone) {
        if (phone == null || phone.trim().length() > 64) {
            return false;
        }
        int digits = phone.replaceAll("\\D", "").length();
        return digits >= 8 && digits <= 15;
    }

    private static String digits(String phone) {
        String d = phone == null ? "" : phone.replaceAll("\\D", "");
        return international(phone) && d.startsWith("00") ? d.substring(2) : d;
    }

    private static boolean international(String phone) {
        String t = phone == null ? "" : phone.trim();
        return t.startsWith("+") || t.startsWith("00");
    }

    /** Whether the fleet module is in the build; without it the driver reads below find nothing. */
    default boolean listsDrivers() {
        return false;
    }

    /** The tenant's current drivers among {@code ids}, active or not. */
    default List<DriverDetails> drivers(String tenantCode, Collection<UUID> ids) {
        return List.of();
    }

    /**
     * The tenant's current drivers whose row changed after {@code since}, ordered by {@code updatedAt} and id; at most
     * {@code limit}. {@code afterId} null starts at {@code since}; otherwise the page starts after the driver
     * ({@code since}, {@code afterId}), the last one of the previous page.
     */
    default List<DriverDetails> driversChangedSince(String tenantCode, OffsetDateTime since, UUID afterId,
            int limit) {
        return List.of();
    }
}
