package com.microboxlabs.miot.trama.access;

import com.microboxlabs.miot.core.iam.AccessCatalog;
import com.microboxlabs.miot.core.iam.PermissionDef;
import com.microboxlabs.miot.core.iam.RoleDef;
import io.quarkus.arc.properties.IfBuildProperty;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;

/** Trama islands. No module roles: an Owner or Admin holds both permissions through the base role. */
@ApplicationScoped
@IfBuildProperty(name = "miot.component.trama.enabled", stringValue = "true")
public class TramaAccessCatalog implements AccessCatalog {

    /** Seeing the organization's islands, their plans and runs. */
    public static final String ISLANDS_VIEW = "trama:islands.view";
    /** Adding, enrolling, configuring, restarting and removing islands. */
    public static final String ISLANDS_MANAGE = "trama:islands.manage";

    @Override
    public List<PermissionDef> permissions() {
        return List.of(
                PermissionDef.of(ISLANDS_VIEW, "Ver islas de Trama", "View Trama islands"),
                PermissionDef.of(ISLANDS_MANAGE, "Administrar islas de Trama", "Manage Trama islands"));
    }

    @Override
    public List<RoleDef> roles() {
        return List.of();
    }
}
