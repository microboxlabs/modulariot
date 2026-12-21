package com.microboxlabs.miot.core.model;

import io.vertx.pgclient.PgException;
import org.hibernate.exception.ConstraintViolationException;

public final class PgConstraints {

    private PgConstraints() {
    }

    public static boolean isUniqueViolation(Throwable failure, String constraint) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof PgException pg && "23505".equals(pg.getSqlState())
                    && constraint.equals(pg.getConstraint())) {
                return true;
            }
            if (cause instanceof ConstraintViolationException violation && "23505".equals(violation.getSQLState())
                    && constraint.equals(violation.getConstraintName())) {
                return true;
            }
        }
        return false;
    }
}
