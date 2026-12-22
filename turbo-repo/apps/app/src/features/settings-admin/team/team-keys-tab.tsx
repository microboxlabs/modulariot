"use client";

import Link from "next/link";
import { Alert, Badge, Button } from "flowbite-react";
import {
  HiChevronRight,
  HiOutlineChip,
  HiOutlineShieldCheck,
  HiPlus,
} from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useServiceAccounts } from "./team-api";
import { filterServiceAccounts } from "./team-filters";
import { formatDate, roleNames, RoleBadges } from "./team-members-tab";
import { activeKeyCount, lastKeyUse } from "./team-model";
import type { CatalogRole, ServiceAccount } from "./team.types";

function accountColumns({
  base,
  roles,
  lang,
  d,
}: Readonly<{
  base: string;
  roles: CatalogRole[];
  lang: string;
  d: I18nRecord;
}>): BaseTableColumn<ServiceAccount>[] {
  const href = (account: ServiceAccount) =>
    `${base}/${encodeURIComponent(account.id)}`;
  return [
    {
      key: "name",
      label: tr("serviceAccount", d),
      filter: "search",
      value: (account) => account.name,
      render: (account) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
            <HiOutlineChip className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <Link
              href={href(account)}
              className="font-medium text-gray-900 hover:underline dark:text-white"
            >
              {account.name}
            </Link>
            {account.description && (
              <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                {account.description}
              </p>
            )}
          </div>
          {account.disabled && <Badge color="gray">{tr("disabled", d)}</Badge>}
        </div>
      ),
    },
    {
      key: "access",
      label: tr("colAccess", d),
      filter: "search",
      value: (account) => roleNames(account.roles, roles, lang),
      render: (account) => (
        <RoleBadges keys={account.roles} roles={roles} lang={lang} d={d} />
      ),
    },
    {
      key: "active_keys",
      label: tr("activeKeys", d),
      filter: "options",
      value: (account) => activeKeyCount(account, new Date()),
    },
    {
      key: "last_used",
      label: tr("colLastUsed", d),
      filter: "date",
      value: (account) => lastKeyUse(account),
      render: (account) =>
        formatDate(lastKeyUse(account), lang, tr("never", d)),
    },
    {
      key: "token",
      label: tr("tokenCredential", d),
      filter: "options",
      value: (account) =>
        account.tokenCredentialRef
          ? tr("linked", d)
          : tr("tokenCredentialDefaultShort", d),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (account) => (
        <div className="flex justify-end">
          <Button as={Link} href={href(account)} size="xs" color="alternative">
            {tr("manage", d)}
            <HiChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];
}

interface TeamKeysTabProps {
  /** Search over account names, descriptions and key names and ids. */
  readonly query?: string;
  readonly roles: CatalogRole[];
  readonly lang: string;
  readonly d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/** Service accounts, for calls made without a person. Each opens its own page. */
export function TeamKeysTab({
  query = "",
  roles,
  lang,
  d,
  rootDict,
}: TeamKeysTabProps) {
  const accounts = useServiceAccounts(true);
  const base = `/${lang}/users/settings/team/service-accounts`;
  const all = accounts.data ?? [];
  const list = filterServiceAccounts(all, query);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <HiOutlineShieldCheck className="h-4 w-4 shrink-0" />
          {tr("keysHelp", d)}
        </p>
        <Button
          as={Link}
          href={`${base}/new`}
          color="blue"
          size="sm"
          className="shrink-0"
        >
          <HiPlus className="mr-1.5 h-4 w-4" />
          {tr("accountCreate", d)}
        </Button>
      </div>
      {accounts.error && <Alert color="gray">{tr("loadFailed", d)}</Alert>}
      {(!accounts.error || accounts.data) && (
        <BaseTable
          label={tr("tabKeys", d)}
          columns={accountColumns({ base, roles, lang, d })}
          rows={list}
          rowKey={(account) => account.id}
          dictionary={rootDict}
          striped
          loading={accounts.isLoading}
          emptyLabel={
            all.length === 0 ? tr("noAccounts", d) : tr("noMatches", d)
          }
        />
      )}
    </div>
  );
}
