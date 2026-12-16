"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button } from "flowbite-react";
import { HiOutlineKey, HiOutlineTrash, HiPlus } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { deleteTeam, useTeams } from "./team-api";
import { TeamFormModal } from "./team-form-modal";
import { filterTeams } from "./team-filters";
import { memberLabels } from "./team-model";
import { roleNames, RoleBadges } from "./team-members-tab";
import type { CatalogRole, Team, TeamMember } from "./team.types";

export interface TeamsPermissions {
  /** teams:manage: create, rename, delete and set members. */
  canManage: boolean;
  /** members:update: change the team's roles. */
  canBind: boolean;
}

function teamPath(lang: string, id: string) {
  return `/${lang}/users/settings/team/teams/${encodeURIComponent(id)}`;
}

/** Members named in a row before the rest are counted. */
const SHOWN_MEMBERS = 3;

function teamColumns({
  members,
  roles,
  allowed,
  lang,
  d,
  onDelete,
}: Readonly<{
  members: TeamMember[];
  roles: CatalogRole[];
  allowed: TeamsPermissions;
  lang: string;
  d: I18nRecord;
  onDelete: (team: Team) => void;
}>): BaseTableColumn<Team>[] {
  return [
    {
      key: "name",
      label: tr("colName", d),
      filter: "search",
      value: (team) => team.name,
      render: (team) => (
        <div>
          <div className="font-medium text-gray-900 dark:text-white">
            {team.name}
          </div>
          {team.description && (
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {team.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "members",
      label: tr("tabMembers", d),
      filter: "search",
      value: (team) => memberLabels(team.members, members).join(", "),
      render: (team) => {
        const labels = memberLabels(team.members, members);
        const hidden = labels.length - SHOWN_MEMBERS;
        return (
          <div className="flex flex-wrap items-center gap-1">
            {labels.length === 0 && (
              <span className="text-xs text-gray-400">
                {tr("noMembers", d)}
              </span>
            )}
            {labels.slice(0, SHOWN_MEMBERS).map((label) => (
              <Badge key={label} color="gray">
                {label}
              </Badge>
            ))}
            {hidden > 0 && (
              <span className="text-xs text-gray-500">+{hidden}</span>
            )}
          </div>
        );
      },
    },
    {
      key: "access",
      label: tr("colAccess", d),
      filter: "search",
      value: (team) => roleNames(team.roles, roles, lang),
      render: (team) => (
        <RoleBadges keys={team.roles} roles={roles} lang={lang} d={d} />
      ),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (team) => (
        <div className="flex justify-end gap-1">
          <Button
            size="xs"
            color="alternative"
            className="whitespace-nowrap"
            as={Link}
            href={teamPath(lang, team.id)}
          >
            <HiOutlineKey className="mr-1 h-4 w-4" />
            {allowed.canManage || allowed.canBind
              ? tr("editAccess", d)
              : tr("viewAccess", d)}
          </Button>
          {allowed.canManage && (
            <Button
              size="xs"
              color="alternative"
              className="whitespace-nowrap"
              onClick={() => onDelete(team)}
            >
              <HiOutlineTrash className="mr-1 h-4 w-4" />
              {tr("delete", d)}
            </Button>
          )}
        </div>
      ),
    },
  ];
}

interface TeamTeamsTabProps {
  readonly members: TeamMember[];
  /** Search over the team name and description. */
  readonly query?: string;
  readonly roles: CatalogRole[];
  readonly allowed: TeamsPermissions;
  readonly lang: string;
  readonly d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/** The organization's teams, their members and the roles they hold. */
export function TeamTeamsTab({
  members,
  query = "",
  roles,
  allowed,
  lang,
  d,
  rootDict,
}: TeamTeamsTabProps) {
  const teams = useTeams(true);
  const router = useRouter();

  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Team | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = () => {
    void teams.mutate();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await deleteTeam(deleting.id);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("saveFailed", d));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const all = teams.data ?? [];
  const list = filterTeams(all, query);

  return (
    <div className="flex flex-col gap-3">
      {allowed.canManage && (
        <div className="flex justify-end">
          <Button color="blue" size="sm" onClick={() => setCreating(true)}>
            <HiPlus className="mr-1.5 h-4 w-4" />
            {tr("teamCreate", d)}
          </Button>
        </div>
      )}
      {error && (
        <Alert color="gray" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}
      {teams.error && <Alert color="gray">{tr("loadFailed", d)}</Alert>}
      {(!teams.error || teams.data) && (
        <BaseTable
          label={tr("tabTeams", d)}
          columns={teamColumns({
            members,
            roles,
            allowed,
            lang,
            d,
            onDelete: setDeleting,
          })}
          rows={list}
          rowKey={(team) => team.id}
          dictionary={rootDict}
          striped
          loading={teams.isLoading}
          emptyLabel={all.length === 0 ? tr("noTeams", d) : tr("noMatches", d)}
        />
      )}

      <TeamFormModal
        show={creating}
        team={null}
        onClose={() => setCreating(false)}
        onSaved={(team) => {
          void teams.mutate((current) => [...(current ?? []), team]);
          router.push(teamPath(lang, team.id));
        }}
        d={d}
      />
      <ConfirmationModal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        isProcessing={busy}
        variant="danger"
        title={tr("teamDeleteTitle", d)}
        description={tr("teamDeleteBody", d, { name: deleting?.name ?? "" })}
        confirmLabel={tr("delete", d)}
      />
    </div>
  );
}
