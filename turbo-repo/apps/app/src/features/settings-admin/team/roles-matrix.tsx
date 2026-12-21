"use client";

import { Badge } from "flowbite-react";
import { HiCheck } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { groupByModule, labelOf, type MatrixColumn } from "./team-model";
import type { AccessCatalog, CatalogPermission } from "./team.types";

/** The name of a module, in the page's language when the catalog has it. */
function moduleName(catalog: AccessCatalog, key: string, lang: string) {
  const found = catalog.modules?.find((m) => m.key === key);
  return found ? labelOf(found, lang) : key;
}

/** A role's header: its name, and under it its module or "base role". */
function RoleHeader({
  column,
  caption,
  customLabel,
}: Readonly<{ column: MatrixColumn; caption: string; customLabel: string }>) {
  return (
    <div className="flex min-w-36 flex-col items-center py-1.5 text-center leading-tight">
      <span className="text-xs font-medium text-gray-900 dark:text-white">
        {column.label}
      </span>
      <span className="text-[10px] font-normal uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {caption}
      </span>
      {column.custom && (
        <Badge color="purple" size="xs" className="mt-0.5 w-fit">
          {customLabel}
        </Badge>
      )}
    </div>
  );
}

function roleHeaderCell(
  column: MatrixColumn,
  caption: string,
  customLabel: string
) {
  return (
    <RoleHeader column={column} caption={caption} customLabel={customLabel} />
  );
}

/**
 * What each role allows: the app's table, one row per permission in its
 * module's section and one column per role. The permission names stay on the
 * left while the roles scroll sideways. Read-only: no filters, no order; the
 * page's search narrows the permissions.
 */
export function RolesMatrix({
  catalog,
  columns,
  permissions,
  lang,
  d,
  rootDict,
}: Readonly<{
  catalog: AccessCatalog;
  columns: readonly MatrixColumn[];
  permissions: readonly CatalogPermission[];
  lang: string;
  d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  rootDict: I18nRecord;
}>) {
  // In their modules' order, so each module's section opens once.
  const rows = groupByModule(permissions).flatMap((group) => group.items);
  const tableColumns: BaseTableColumn<CatalogPermission>[] = [
    {
      key: "permission",
      label: tr("permission", d),
      sortable: false,
      flush: true,
      value: (permission) => labelOf(permission, lang),
      render: (permission) => (
        <div className="flex min-h-7 min-w-56 flex-col justify-center gap-1 py-1 pr-1.5">
          <span>{labelOf(permission, lang)}</span>
          {(permission.ownerOnly || permission.explicitOnly) && (
            <span className="flex gap-1">
              {permission.ownerOnly && (
                <Badge color="gray" size="xs" className="w-fit">
                  {tr("ownerOnly", d)}
                </Badge>
              )}
              {permission.explicitOnly && (
                <Badge color="gray" size="xs" className="w-fit">
                  {tr("explicitOnly", d)}
                </Badge>
              )}
            </span>
          )}
        </div>
      ),
    },
    ...columns.map(
      (column): BaseTableColumn<CatalogPermission> => ({
        key: column.key,
        label: column.label,
        sortable: false,
        align: "center",
        value: (permission) => (column.permissions.has(permission.key) ? 1 : 0),
        render: (permission) =>
          column.permissions.has(permission.key) ? (
            <HiCheck
              className="h-4 w-4 text-blue-600 dark:text-blue-400"
              aria-label={column.label}
            />
          ) : (
            <span aria-hidden />
          ),
        header: () =>
          roleHeaderCell(
            column,
            column.module
              ? moduleName(catalog, column.module, lang)
              : tr("matrixBaseCaption", d),
            tr("customRoleBadge", d)
          ),
      })
    ),
  ];

  return (
    <div className="min-h-0 flex-1">
      <BaseTable
        label={tr("tabRoles", d)}
        columns={tableColumns}
        rows={rows}
        rowKey={(permission) => permission.key}
        dictionary={rootDict}
        groups={{
          of: (permission) => permission.module,
          label: (module) => moduleName(catalog, module, lang),
        }}
        stickyFirstColumn
        gridLines
      />
    </div>
  );
}
