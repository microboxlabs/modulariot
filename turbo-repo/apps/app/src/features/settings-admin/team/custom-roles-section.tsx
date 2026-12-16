"use client";

import { useState } from "react";
import { Alert, Badge, Button } from "flowbite-react";
import { HiOutlinePencil, HiOutlineTrash, HiPlus } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { CustomRoleFormModal } from "./custom-role-form-modal";
import { SectionTitle } from "./module-access";
import { deleteCustomRole, refreshTeamData, useCustomRoles } from "./team-api";
import { holderCounts, labelOf, textOf } from "./team-model";
import type { AccessCatalog, CustomRole } from "./team.types";

interface CustomRolesSectionProps {
  readonly catalog: AccessCatalog;
  /** Owner or Admin: shows create, edit and delete. */
  readonly canManage: boolean;
  readonly can: (permission: string) => boolean;
  readonly lang: string;
  readonly d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

function customRoleColumns({
  canManage,
  lang,
  d,
  onEdit,
  onDelete,
}: Readonly<{
  canManage: boolean;
  lang: string;
  d: I18nRecord;
  onEdit: (role: CustomRole) => void;
  onDelete: (role: CustomRole) => void;
}>): BaseTableColumn<CustomRole>[] {
  const columns: BaseTableColumn<CustomRole>[] = [
    {
      key: "name",
      label: tr("colName", d),
      filter: "search",
      value: (role) => labelOf(role, lang),
      render: (role) => (
        <div>
          <div className="flex items-center gap-2 font-medium text-gray-900 dark:text-white">
            {labelOf(role, lang)}
            <Badge color="purple" size="xs">
              {tr("customRoleBadge", d)}
            </Badge>
          </div>
          {textOf(role.description, lang) && (
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {textOf(role.description, lang)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "permissions",
      label: tr("customRolePermissions", d),
      filter: "options",
      value: (role) => role.permissions.length,
      render: (role) =>
        tr("customRolePermissionCount", d, {
          count: String(role.permissions.length),
        }),
    },
    {
      key: "holders",
      label: tr("customRoleHeldBy", d),
      filter: "options",
      value: (role) =>
        (role.holders?.members ?? 0) +
        (role.holders?.teams ?? 0) +
        (role.holders?.serviceAccounts ?? 0) +
        (role.holders?.clients ?? 0),
      render: (role) => tr("customRoleHolders", d, holderCounts(role.holders)),
    },
  ];
  if (!canManage) return columns;
  return [
    ...columns,
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (role) => (
        <div className="flex justify-end gap-2">
          <Button color="alternative" size="xs" onClick={() => onEdit(role)}>
            <HiOutlinePencil className="mr-1 h-3.5 w-3.5" />
            {tr("edit", d)}
          </Button>
          <Button color="alternative" size="xs" onClick={() => onDelete(role)}>
            <HiOutlineTrash className="mr-1 h-3.5 w-3.5" />
            {tr("delete", d)}
          </Button>
        </div>
      ),
    },
  ];
}

/** Settings › Team › Roles: the organization's custom roles, with who holds each. */
export function CustomRolesSection({
  catalog,
  canManage,
  can,
  lang,
  d,
  rootDict,
}: CustomRolesSectionProps) {
  const { data, error: loadError } = useCustomRoles();
  const roles = data ?? [];
  const [editing, setEditing] = useState<CustomRole | "new" | null>(null);
  const [deleting, setDeleting] = useState<CustomRole | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await deleteCustomRole(deleting.id);
      await refreshTeamData();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("saveFailed", d));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <section
      className="flex flex-col gap-3"
      aria-label={tr("customRolesTitle", d)}
    >
      <SectionTitle
        title={tr("customRolesTitle", d)}
        help={tr("customRolesHelp", d)}
        action={
          canManage && (
            <Button color="blue" size="sm" onClick={() => setEditing("new")}>
              <HiPlus className="mr-1.5 h-4 w-4" />
              {tr("customRoleNew", d)}
            </Button>
          )
        }
      />
      {error && (
        <Alert color="gray" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}
      {loadError && <Alert color="gray">{tr("loadFailed", d)}</Alert>}
      {!loadError && (
        <BaseTable
          label={tr("customRolesTitle", d)}
          columns={customRoleColumns({
            canManage,
            lang,
            d,
            onEdit: setEditing,
            onDelete: setDeleting,
          })}
          rows={roles}
          rowKey={(role) => role.id}
          dictionary={rootDict}
          striped
          loading={!data}
          emptyLabel={
            canManage
              ? tr("customRolesEmptyManage", d)
              : tr("customRolesEmpty", d)
          }
        />
      )}
      {canManage && (
        <>
          <CustomRoleFormModal
            show={editing !== null}
            role={editing === "new" ? null : editing}
            catalog={catalog}
            can={can}
            lang={lang}
            d={d}
            onClose={() => setEditing(null)}
            onSaved={() => void refreshTeamData()}
          />
          <ConfirmationModal
            isOpen={deleting !== null}
            onClose={() => setDeleting(null)}
            onConfirm={remove}
            isProcessing={busy}
            variant="danger"
            title={tr("customRoleDeleteTitle", d)}
            description={tr("customRoleDeleteBody", d, {
              name: deleting ? labelOf(deleting, lang) : "",
              ...holderCounts(deleting?.holders),
            })}
            confirmLabel={tr("delete", d)}
          />
        </>
      )}
    </section>
  );
}
