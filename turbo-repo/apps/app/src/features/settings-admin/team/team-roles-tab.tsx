"use client";

import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { CustomRolesSection } from "./custom-roles-section";
import { filterPermissions } from "./team-filters";
import { NoMatches } from "./team-members-tab";
import { RolesMatrix as RolesMatrixGrid } from "./roles-matrix";
import { matrixColumns } from "./team-model";
import type { AccessCatalog, BaseRole } from "./team.types";

interface TeamRolesTabProps {
  readonly catalog: AccessCatalog;
  readonly query?: string;
  /** Owner or Admin: may create, edit and delete custom roles. */
  readonly canManageRoles?: boolean;
  readonly can?: (permission: string) => boolean;
  readonly lang: string;
  readonly d: I18nRecord;
  /** The whole dictionary, for the tables' own words. */
  readonly rootDict: I18nRecord;
}

const NO_PERMISSION = () => false;

/**
 * The organization's custom roles, then a read-only matrix: permissions
 * (grouped by module) × base, module and custom roles.
 */
export function TeamRolesTab({
  catalog,
  query = "",
  canManageRoles = false,
  can = NO_PERMISSION,
  lang,
  d,
  rootDict,
}: TeamRolesTabProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <CustomRolesSection
        catalog={catalog}
        canManage={canManageRoles}
        can={can}
        lang={lang}
        d={d}
        rootDict={rootDict}
      />
      <RolesMatrix
        catalog={catalog}
        query={query}
        lang={lang}
        d={d}
        rootDict={rootDict}
      />
    </div>
  );
}

function RolesMatrix({
  catalog,
  query,
  lang,
  d,
  rootDict,
}: Pick<TeamRolesTabProps, "catalog" | "lang" | "d" | "rootDict"> & {
  readonly query: string;
}) {
  const baseLabels: Record<BaseRole, string> = {
    OWNER: tr("baseOWNER", d),
    ADMIN: tr("baseADMIN", d),
    MEMBER: tr("baseMEMBER", d),
  };
  const columns = matrixColumns(catalog, lang, baseLabels);
  const permissions = filterPermissions(catalog.permissions, query);
  if (catalog.permissions.length > 0 && permissions.length === 0) {
    return <NoMatches d={d} />;
  }
  return (
    <div className="flex min-h-64 flex-1 flex-col gap-3">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {tr("rolesHelp", d)}
      </p>
      <RolesMatrixGrid
        catalog={catalog}
        columns={columns}
        permissions={permissions}
        lang={lang}
        d={d}
        rootDict={rootDict}
      />
    </div>
  );
}
