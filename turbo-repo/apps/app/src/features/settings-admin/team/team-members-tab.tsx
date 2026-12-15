"use client";

import Link from "next/link";
import { Badge, Button, Select } from "flowbite-react";
import { HiOutlineKey, HiOutlineTrash } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { BASE_ROLES, labelOf, NON_OWNER_ROLES } from "./team-model";
import type { BaseRole, CatalogRole, TeamMember } from "./team.types";

export function formatDate(value: string | null, lang: string, fallback = "") {
  return value ? new Date(value).toLocaleDateString(lang) : fallback;
}

export interface MemberPermissions {
  canUpdate: boolean;
  canRemove: boolean;
  canManageOwners: boolean;
}

interface MemberRowProps {
  readonly member: TeamMember;
  readonly roles: CatalogRole[];
  readonly me: string | undefined;
  readonly allowed: MemberPermissions;
  readonly lang: string;
  readonly d: I18nRecord;
  readonly onBaseRole: (member: TeamMember, role: BaseRole) => void;
  readonly onRemove: (member: TeamMember) => void;
}

/** The base role select, shown only when the caller may change this member's role. */
function BaseRoleCell({
  member,
  allowed,
  d,
  onBaseRole,
}: Pick<MemberRowProps, "member" | "allowed" | "d" | "onBaseRole">) {
  const touchesOwner = member.baseRole === "OWNER";
  const editable =
    allowed.canUpdate && (!touchesOwner || allowed.canManageOwners);
  if (!editable) {
    return <Badge color="gray">{tr(`base${member.baseRole}`, d)}</Badge>;
  }
  return (
    <Select
      sizing="sm"
      className="min-w-40"
      value={member.baseRole}
      aria-label={tr("colRole", d)}
      onChange={(e) => onBaseRole(member, e.target.value as BaseRole)}
    >
      {(allowed.canManageOwners ? BASE_ROLES : NON_OWNER_ROLES).map((role) => (
        <option key={role} value={role}>
          {tr(`base${role}`, d)}
        </option>
      ))}
    </Select>
  );
}

/** The roles a person or a team holds, as badges; a note when none. */
export function RoleBadges({
  keys,
  roles,
  lang,
  d,
}: Readonly<{
  keys: readonly string[];
  roles: CatalogRole[];
  lang: string;
  d: I18nRecord;
}>) {
  return (
    <div className="flex flex-wrap gap-1">
      {keys.length === 0 && (
        <span className="text-xs text-gray-400">{tr("noAccess", d)}</span>
      )}
      {keys.map((key) => (
        <Badge key={key} color="gray">
          {labelOf(
            roles.find((r) => r.key === key),
            lang,
            key
          )}
        </Badge>
      ))}
    </div>
  );
}

/** The roles' names, for ordering by them. */
export function roleNames(
  keys: readonly string[],
  roles: CatalogRole[],
  lang: string
): string {
  return keys
    .map((key) =>
      labelOf(
        roles.find((r) => r.key === key),
        lang,
        key
      )
    )
    .join(", ");
}

function memberColumns({
  roles,
  me,
  allowed,
  lang,
  d,
  onBaseRole,
  onRemove,
}: Omit<
  TeamMembersTabProps,
  "members" | "total" | "rootDict"
>): BaseTableColumn<TeamMember>[] {
  const isMe = (member: TeamMember) => me !== undefined && member.email === me;
  return [
    {
      key: "name",
      label: tr("colMember", d),
      filter: "search",
      // The name and the email in one: its search finds either, and it
      // orders by the name.
      value: (member) => `${member.name ?? member.email} ${member.email}`,
      render: (member) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="font-medium text-gray-900 dark:text-white">
              {member.name ?? member.email}
            </span>
            {isMe(member) && (
              <Badge color="blue" className="inline-flex">
                {tr("you", d)}
              </Badge>
            )}
          </div>
          {member.name && (
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {member.email}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "role",
      label: tr("colRole", d),
      filter: "options",
      value: (member) => tr(`base${member.baseRole}`, d),
      render: (member) => (
        <BaseRoleCell
          member={member}
          allowed={allowed}
          d={d}
          onBaseRole={onBaseRole}
        />
      ),
    },
    {
      key: "access",
      label: tr("colAccess", d),
      filter: "search",
      value: (member) => roleNames(member.roles, roles, lang),
      render: (member) => (
        <RoleBadges keys={member.roles} roles={roles} lang={lang} d={d} />
      ),
    },
    {
      key: "joined",
      label: tr("colJoined", d),
      filter: "date",
      value: (member) => member.joinedAt,
      render: (member) => formatDate(member.joinedAt, lang),
    },
    {
      key: "last_seen",
      label: tr("colLastSeen", d),
      filter: "date",
      value: (member) => member.lastSeenAt,
      render: (member) => formatDate(member.lastSeenAt, lang, tr("never", d)),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (member) => (
        <div className="flex justify-end gap-1">
          <Button
            size="xs"
            color="alternative"
            className="whitespace-nowrap"
            as={Link}
            href={`/${lang}/users/settings/team/members/${encodeURIComponent(member.userId)}`}
          >
            <HiOutlineKey className="mr-1 h-4 w-4" />
            {allowed.canUpdate ? tr("editAccess", d) : tr("viewAccess", d)}
          </Button>
          {allowed.canRemove && !isMe(member) && (
            <Button
              size="xs"
              color="alternative"
              className="whitespace-nowrap"
              onClick={() => onRemove(member)}
            >
              <HiOutlineTrash className="mr-1 h-4 w-4" />
              {tr("remove", d)}
            </Button>
          )}
        </div>
      ),
    },
  ];
}

interface TeamMembersTabProps {
  /** The members that pass the filters. */
  readonly members: TeamMember[];
  /** All members, before the filters. Defaults to the shown count. */
  readonly total?: number;
  readonly roles: CatalogRole[];
  readonly me: string | undefined;
  readonly allowed: MemberPermissions;
  readonly lang: string;
  readonly d: I18nRecord;
  readonly onBaseRole: (member: TeamMember, role: BaseRole) => void;
  readonly onRemove: (member: TeamMember) => void;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/** The empty state of a filtered list that had rows before the filters. */
export function NoMatches({
  d,
  onClear,
}: Readonly<{ d: I18nRecord; onClear?: () => void }>) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-sm text-gray-500">
      <p>{tr("noMatches", d)}</p>
      {onClear && (
        <Button size="xs" color="light" onClick={onClear}>
          {tr("clearFilters", d)}
        </Button>
      )}
    </div>
  );
}

/**
 * The organization's members in the app's table: the page's bar filters them,
 * the headers order them, and with none to show the columns stay.
 */
export function TeamMembersTab(props: TeamMembersTabProps) {
  const { members, total = members.length, d, rootDict, ...rest } = props;
  return (
    // As tall as its rows: in the tab's column it would fill the page.
    <div>
      <BaseTable
        label={tr("tabMembers", d)}
        columns={memberColumns({ ...rest, d })}
        rows={members}
        rowKey={(member) => member.userId}
        dictionary={rootDict}
        striped
        emptyLabel={total === 0 ? tr("noMembers", d) : tr("noMatches", d)}
      />
    </div>
  );
}
