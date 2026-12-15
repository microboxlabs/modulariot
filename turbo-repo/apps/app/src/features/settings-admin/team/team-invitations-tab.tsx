"use client";

import { Badge, Button } from "flowbite-react";
import { HiOutlineMail, HiOutlineXCircle } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { formatDate, roleNames, RoleBadges } from "./team-members-tab";
import type { CatalogRole, Invitation } from "./team.types";

interface TeamInvitationsTabProps {
  /** The invitations that pass the search. */
  readonly invitations: Invitation[];
  /** All invitations, before the search. Defaults to the shown count. */
  readonly total?: number;
  readonly roles: CatalogRole[];
  readonly canInvite: boolean;
  readonly lang: string;
  readonly d: I18nRecord;
  readonly onResend: (invitation: Invitation) => void;
  readonly onRevoke: (invitation: Invitation) => void;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

function invitationColumns({
  roles,
  canInvite,
  lang,
  d,
  onResend,
  onRevoke,
}: Omit<
  TeamInvitationsTabProps,
  "invitations" | "total" | "rootDict"
>): BaseTableColumn<Invitation>[] {
  return [
    {
      key: "email",
      label: tr("colEmail", d),
      filter: "search",
      value: (invitation) => invitation.email,
      render: (invitation) => (
        <span className="font-medium text-gray-900 dark:text-white">
          {invitation.email}
        </span>
      ),
    },
    {
      key: "role",
      label: tr("colRole", d),
      filter: "options",
      value: (invitation) => tr(`base${invitation.baseRole}`, d),
      render: (invitation) => (
        <Badge color="gray" className="w-fit">
          {tr(`base${invitation.baseRole}`, d)}
        </Badge>
      ),
    },
    {
      key: "access",
      label: tr("colAccess", d),
      filter: "search",
      value: (invitation) => roleNames(invitation.roles, roles, lang),
      render: (invitation) => (
        <RoleBadges keys={invitation.roles} roles={roles} lang={lang} d={d} />
      ),
    },
    {
      key: "invited_by",
      label: tr("colInvitedBy", d),
      filter: "search",
      value: (invitation) => invitation.invitedBy,
    },
    {
      key: "expires",
      label: tr("colExpires", d),
      filter: "date",
      value: (invitation) => invitation.expiresAt,
      render: (invitation) => (
        <span className="flex items-center gap-2 whitespace-nowrap">
          {formatDate(invitation.expiresAt, lang)}
          {invitation.expired && (
            <Badge color="gray" className="w-fit">
              {tr("expired", d)}
            </Badge>
          )}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (invitation) =>
        canInvite && (
          <div className="flex justify-end gap-1">
            <Button
              size="xs"
              color="alternative"
              className="whitespace-nowrap"
              onClick={() => onResend(invitation)}
            >
              <HiOutlineMail className="mr-1 h-4 w-4" />
              {tr("resend", d)}
            </Button>
            <Button
              size="xs"
              color="alternative"
              className="whitespace-nowrap"
              onClick={() => onRevoke(invitation)}
            >
              <HiOutlineXCircle className="mr-1 h-4 w-4" />
              {tr("revoke", d)}
            </Button>
          </div>
        ),
    },
  ];
}

/** Pending invitations in the app's table, searched from the page's bar. */
export function TeamInvitationsTab(props: TeamInvitationsTabProps) {
  const { invitations, total = invitations.length, d, rootDict } = props;
  return (
    // As tall as its rows: in the tab's column it would fill the page.
    <div>
      <BaseTable
        label={tr("tabInvitations", d)}
        columns={invitationColumns(props)}
        rows={invitations}
        rowKey={(invitation) => invitation.id}
        dictionary={rootDict}
        striped
        emptyLabel={total === 0 ? tr("noInvitations", d) : tr("noMatches", d)}
      />
    </div>
  );
}
