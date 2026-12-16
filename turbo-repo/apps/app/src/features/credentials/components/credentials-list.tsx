"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { HiDotsVertical, HiPencil, HiTrash } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import FilteredCards, {
  useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import KebabMenu from "@/features/common/components/kebab-menu";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  findCredentialType,
  maskIdentifier,
  usagePath,
  type CredentialListItem,
} from "../credential.types";
import {
  CredentialTestBadge,
  EnvironmentBadge,
  environmentLabel,
} from "./credential-badges";
import { usageDetail } from "./credential-modal-parts";
import { BrandLogo } from "@/features/common/components/brand-logo";

interface CredentialsListProps {
  readonly credentials: readonly CredentialListItem[];
  readonly onOpen: (credential: CredentialListItem) => void;
  readonly onDelete: (credential: CredentialListItem) => void;
  /** Empty-state copy differs for "nothing yet" vs "nothing matches". */
  readonly emptyMessage: string;
  readonly layout: CatalogLayout;
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/**
 * Credentials as cards or as a table, like the other settings catalogs. Clicking a
 * credential opens the details modal (edit, test, delete); the kebab offers the
 * same without opening.
 */
export function CredentialsList({
  credentials,
  onOpen,
  onDelete,
  emptyMessage,
  layout,
  dict,
  rootDict,
}: CredentialsListProps) {
  // The filters and the order are the same in both views.
  const state = useColumnFilterState();
  const columns = useMemo(
    () => credentialColumns(dict, onOpen, onDelete),
    [dict, onOpen, onDelete]
  );

  if (layout === "list") {
    return (
      <BaseTable
        label={tr("title", dict)}
        columns={columns}
        rows={credentials}
        rowKey={(credential) => credential.id}
        dictionary={rootDict}
        emptyLabel={emptyMessage}
        controlled={state}
      />
    );
  }

  // The table keeps its columns with nothing to show; the cards say so alone.
  if (credentials.length === 0) return <EmptyCard message={emptyMessage} />;

  return (
    <FilteredCards
      label={tr("title", dict)}
      columns={columns}
      rows={credentials}
      dictionary={rootDict}
      state={state}
      noMatches={<EmptyCard message={tr("filters.noMatches", dict)} />}
    >
      {(shown) => (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((credential) => (
            <CredentialCard
              key={credential.id}
              credential={credential}
              onOpen={() => onOpen(credential)}
              onDelete={() => onDelete(credential)}
              dict={dict}
            />
          ))}
        </div>
      )}
    </FilteredCards>
  );
}

function EmptyCard({ message }: Readonly<{ message: string }>) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
      {message}
    </div>
  );
}

function typeNameOf(credential: CredentialListItem, dict: I18nRecord) {
  const descriptor = findCredentialType(credential.typeId);
  return descriptor
    ? trDynamic(descriptor.nameKey, dict)
    : credential.typeId.toLowerCase();
}

/** The kebab: open or delete without opening the details first. */
function CredentialMenu({
  onOpen,
  onDelete,
  dict,
}: Readonly<{ onOpen: () => void; onDelete: () => void; dict: I18nRecord }>) {
  return (
    <KebabMenu
      label={tr("menu.label", dict)}
      trigger={<HiDotsVertical className="h-4 w-4" />}
      triggerClassName="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-600 dark:hover:text-gray-200"
      items={[
        { label: tr("menu.open", dict), icon: HiPencil, onClick: onOpen },
        { label: tr("menu.delete", dict), icon: HiTrash, onClick: onDelete },
      ]}
    />
  );
}

interface CredentialRowProps {
  readonly credential: CredentialListItem;
  readonly onOpen: () => void;
  readonly onDelete: () => void;
  readonly dict: I18nRecord;
}

/** Secondary line of every block: same size, same grey. */
const SUBLINE = "truncate text-xs text-gray-500 dark:text-gray-400";

/** A credential as a card: identity on top, state in the middle, provenance in the footer. */
function CredentialCard({
  credential,
  onOpen,
  onDelete,
  dict,
}: CredentialRowProps) {
  const descriptor = findCredentialType(credential.typeId);
  const typeName = typeNameOf(credential, dict);
  return (
    <div className="relative flex flex-col rounded-lg border border-gray-200 bg-white transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500 hover:border-blue-400 hover:shadow-md dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-500">
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center">
          <BrandLogo
            logo={descriptor?.logo}
            icon={descriptor?.icon}
            keyline={descriptor?.keyline}
            alt={typeName}
            size={40}
          />
        </span>
        <div className="min-w-0 flex-1">
          {/* A real button stretched over the card, so the kebab beside it stays a valid, clickable sibling. */}
          <button
            type="button"
            onClick={onOpen}
            className="block w-full cursor-pointer truncate text-left font-semibold text-gray-900 after:absolute after:inset-0 after:rounded-lg focus:outline-none dark:text-white"
          >
            {credential.name}
          </button>
          <div className={SUBLINE}>
            {typeName}
            {" · "}
            <span className="font-mono">
              {maskIdentifier(credential.summary)}
            </span>
          </div>
        </div>
        <div className="relative shrink-0">
          <CredentialMenu onOpen={onOpen} onDelete={onDelete} dict={dict} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 px-4">
        <EnvironmentBadge environment={credential.environment} dict={dict} />
        <CredentialTestBadge
          lastTestedAt={credential.lastTestedAt}
          lastTestResult={credential.lastTestResult}
          dict={dict}
          compact
        />
      </div>
      <p className="mt-2 line-clamp-2 h-8 px-4 text-xs text-gray-600 dark:text-gray-300">
        {usageLine(credential, dict)}
      </p>
      <div className="min-h-3 flex-1" />
      <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-700/60 dark:text-gray-400">
        <span>{new Date(credential.updatedAt).toLocaleDateString()}</span>
        {/* Credentials created before the API recorded an actor have none. */}
        {credential.updatedBy && (
          <span className="truncate">· {credential.updatedBy}</span>
        )}
      </div>
    </div>
  );
}

/**
 * The columns, each filtered and ordered from its header; the cards have the
 * same filters in a card over them.
 */
function credentialColumns(
  dict: I18nRecord,
  onOpen: (credential: CredentialListItem) => void,
  onDelete: (credential: CredentialListItem) => void
): BaseTableColumn<CredentialListItem>[] {
  return [
    {
      key: "name",
      label: tr("list.colCredential", dict),
      filter: "search",
      // The name orders; the search also finds the masked identifier.
      value: (credential) => credential.name,
      searchText: (credential) =>
        `${credential.name} ${maskIdentifier(credential.summary)}`,
      render: (credential) => {
        const descriptor = findCredentialType(credential.typeId);
        return (
          <div className="flex items-center gap-3">
            <BrandLogo
              logo={descriptor?.logo}
              icon={descriptor?.icon}
              keyline={descriptor?.keyline}
              alt={typeNameOf(credential, dict)}
              size={24}
            />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(credential)}
                className="block max-w-full cursor-pointer truncate text-left text-gray-900 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-400"
              >
                {credential.name}
              </button>
              <div className={`${SUBLINE} font-mono`}>
                {maskIdentifier(credential.summary)}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "type",
      label: tr("list.colType", dict),
      filter: "options",
      value: (credential) => typeNameOf(credential, dict),
    },
    {
      key: "environment",
      label: tr("list.colEnvironment", dict),
      filter: "options",
      value: (credential) => environmentLabel(credential.environment, dict),
      render: (credential) => (
        <div className="flex items-center gap-2">
          <EnvironmentBadge environment={credential.environment} dict={dict} />
          <CredentialTestBadge
            lastTestedAt={credential.lastTestedAt}
            lastTestResult={credential.lastTestResult}
            dict={dict}
            compact
          />
        </div>
      ),
    },
    {
      key: "usedBy",
      label: tr("list.colUsedBy", dict),
      filter: "search",
      value: (credential) => usageLine(credential, dict),
      render: (credential) => (
        <div className="max-w-64">
          <UsageLinks credential={credential} dict={dict} />
        </div>
      ),
    },
    {
      key: "created",
      label: tr("list.colCreated", dict),
      filter: "date",
      value: (credential) => credential.createdAt,
      render: (credential) =>
        new Date(credential.createdAt).toLocaleDateString(),
    },
    {
      key: "updated",
      label: tr("list.colUpdated", dict),
      filter: "date",
      value: (credential) => credential.updatedAt,
      render: (credential) => (
        <div className="whitespace-nowrap">
          {new Date(credential.updatedAt).toLocaleDateString()}
          {credential.updatedBy && (
            <div className={SUBLINE}>{credential.updatedBy}</div>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (credential) => (
        <div className="flex justify-end">
          <CredentialMenu
            onOpen={() => onOpen(credential)}
            onDelete={() => onDelete(credential)}
            dict={dict}
          />
        </div>
      ),
    },
  ];
}

/** The table's "Usada por": each consumer links to where it is managed, as in the details modal. */
function UsageLinks({
  credential,
  dict,
}: Readonly<{ credential: CredentialListItem; dict: I18nRecord }>) {
  const params = useParams<{ lang?: string }>();
  const lang = params?.lang ?? "es";
  if (credential.usedBy.length === 0) {
    return <span>{tr("list.unused", dict)}</span>;
  }
  return (
    <ul className="flex flex-col gap-0.5">
      {credential.usedBy.map((usage) => {
        const detail = usageDetail(usage, dict);
        return (
          <li key={usage.id} className="min-w-0">
            <Link
              href={`/${lang}${usagePath(usage)}`}
              className="block truncate text-gray-700 hover:text-blue-700 hover:underline dark:text-gray-300 dark:hover:text-blue-300"
            >
              {usage.label}
            </Link>
            {detail && <div className={SUBLINE}>{detail}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Reuse summary: the count plus who holds the references. */
function usageLine(credential: CredentialListItem, dict: I18nRecord): string {
  if (credential.usedBy.length === 0) {
    return tr("list.unused", dict);
  }
  const count = tr("list.usedByCount", dict, {
    count: String(credential.usedBy.length),
  });
  return `${count} · ${credential.usedBy.map((usage) => usage.label).join(", ")}`;
}
