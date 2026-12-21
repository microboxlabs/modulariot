"use client";

import { useMemo } from "react";
import { Badge, Spinner } from "flowbite-react";
import {
  HiOutlineChartBar,
  HiOutlineDatabase,
  HiPencil,
  HiPlay,
  HiTrash,
} from "react-icons/hi";
import { BrandLogo } from "@/features/common/components/brand-logo";
import type { BaseTableColumn } from "@/features/common/components/base-table/base-table";
import { useColumnFilterState } from "@/features/common/components/base-table/filtered-cards";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type {
  CredentialListItem,
  CredentialTypeId,
} from "@/features/credentials/credential.types";
import {
  connectionMark,
  connectionState,
  connectionTypeName,
  isPlatformManaged,
} from "../connection-catalog";
import type {
  IntegrationConnection,
  IntegrationTemplate,
} from "../integration-config.types";
import { IntegrationList } from "./integration-list";
import { CARD, CARD_BUTTON, RowMenu, SUBLINE } from "./integration-row";
import { isBigQueryConnection } from "../bigquery-query";

interface ConnectionsListProps {
  readonly controlled?: ReturnType<typeof useColumnFilterState>;
  readonly connections: readonly IntegrationConnection[];
  /** Resolve each connection's type name and credential label. */
  readonly templates: readonly IntegrationTemplate[];
  readonly credentials: readonly CredentialListItem[];
  readonly onOpen: (connection: IntegrationConnection) => void;
  /** Opens a platform-managed connection; absent where it cannot be opened. */
  readonly onOpenManaged?: () => void;
  readonly onTest: (connection: IntegrationConnection) => void;
  readonly onDelete: (connection: IntegrationConnection) => void;
  /** A platform owner may remove a connection the platform manages. */
  readonly canRemoveManaged?: boolean;
  /** Pick the functions a PostgREST connection exposes to dashboards. */
  readonly onFunctions: (connection: IntegrationConnection) => void;
  /** Write the SQL queries a BigQuery connection offers to dashboards. */
  readonly onQueries: (connection: IntegrationConnection) => void;
  /** Id of the connection currently being exercised, if any. */
  readonly testing: string | null;
  readonly emptyMessage: string;
  readonly layout: CatalogLayout;
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/**
 * Connections as cards or as a table, like Settings › Credentials. Clicking a
 * connection opens it; the kebab tests, edits or deletes it without opening.
 */
export function ConnectionsList({
  controlled,
  connections,
  templates,
  credentials,
  onOpen,
  onOpenManaged,
  onTest,
  onDelete,
  canRemoveManaged = false,
  onFunctions,
  onQueries,
  testing,
  emptyMessage,
  layout,
  dict,
  rootDict,
}: Readonly<ConnectionsListProps>) {
  // The filters and the order are the same in both views: the table has them
  // in its header, the cards in a card of capsules over them.
  const localState = useColumnFilterState();
  const state = controlled ?? localState;
  const missing = tr("connections.noCredential", dict);
  const credentialTypes = useMemo(
    () => new Map(credentials.map(({ id, typeId }) => [id, typeId])),
    [credentials]
  );
  const labels = useMemo(
    () =>
      new Map(
        credentials.map(({ id, name }) => [
          id,
          name === missing ? `«${name}»` : name,
        ])
      ),
    [credentials, missing]
  );
  const columns = useMemo(() => {
    const ids = new Set(connections.map((row) => row.credentialProfileId));
    const options = Array.from(ids, (id) => ({
      value: id ?? "",
      label: id === null ? missing : (labels.get(id) ?? id),
    })).sort((a, b) => a.label.localeCompare(b.label));
    return connectionColumns(dict, options);
  }, [dict, labels, connections, missing]);

  const items = connections.map((connection) => {
    const managed = isPlatformManaged(connection);
    return {
      connection,
      typeName: connectionTypeName(connection, templates),
      credentialType:
        connection.credentialProfileId === null
          ? undefined
          : credentialTypes.get(connection.credentialProfileId),
      credentialName:
        connection.credentialProfileId === null
          ? null
          : (labels.get(connection.credentialProfileId) ??
            connection.credentialProfileId),
      actions: {
        onOpen: managed ? onOpenManaged : () => onOpen(connection),
        // A managed connection is tested through the platform's provider, so it stays read-only.
        onTest: () => onTest(connection),
        onDelete:
          managed && !canRemoveManaged ? undefined : () => onDelete(connection),
        onFunctions:
          connection.providerType === "POSTGREST"
            ? () => onFunctions(connection)
            : undefined,
        onQueries: isBigQueryConnection(connection)
          ? () => onQueries(connection)
          : undefined,
      },
      testing: testing === connection.id,
    };
  });

  return (
    <IntegrationList
      label={tr("sections.connections", dict)}
      columns={columns}
      rows={items}
      rowKey={(item) => item.connection.id}
      dictionary={rootDict}
      dict={dict}
      emptyMessage={emptyMessage}
      layout={layout}
      state={state}
    >
      {(item) => <ConnectionCard {...item} dict={dict} />}
    </IntegrationList>
  );
}

/** An action is left out when the connection does not allow it. */
interface ConnectionActions {
  readonly onOpen?: () => void;
  readonly onTest?: () => void;
  readonly onDelete?: () => void;
  readonly onFunctions?: () => void;
  readonly onQueries?: () => void;
}

interface ConnectionItemProps {
  readonly connection: IntegrationConnection;
  readonly typeName: string;
  readonly credentialType: CredentialTypeId | undefined;
  readonly credentialName: string | null;
  readonly actions: ConnectionActions;
  readonly testing: boolean;
  readonly dict: I18nRecord;
}

function ConnectionCard({
  connection,
  typeName,
  credentialType,
  credentialName,
  actions,
  testing,
  dict,
}: ConnectionItemProps) {
  return (
    <div className={CARD}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <ConnectionLogo
          connection={connection}
          typeName={typeName}
          credentialType={credentialType}
          size={40}
        />
        <div className="min-w-0 flex-1">
          {actions.onOpen ? (
            <button
              type="button"
              onClick={actions.onOpen}
              className={CARD_BUTTON}
            >
              {connection.name}
            </button>
          ) : (
            <span className={CARD_BUTTON}>{connection.name}</span>
          )}
          <div className={SUBLINE}>{typeName}</div>
        </div>
        <div className="relative shrink-0">
          <ConnectionMenu actions={actions} testing={testing} dict={dict} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 px-4">
        <StatusBadge connection={connection} dict={dict} />
        <span className={SUBLINE}>{testLine(connection, dict)}</span>
      </div>
      <p className="mt-2 truncate px-4 font-mono text-xs text-gray-600 dark:text-gray-300">
        {connection.baseUrl}
      </p>
      <div className="min-h-3 flex-1" />
      <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-700/60 dark:text-gray-400">
        <span className="shrink-0">{tr("connections.credential", dict)}</span>
        <span className="truncate text-gray-700 dark:text-gray-300">
          {credentialName ?? tr("connections.noCredential", dict)}
        </span>
      </div>
    </div>
  );
}

type ConnectionItem = Omit<ConnectionItemProps, "dict">;

/**
 * The columns, each filtered and ordered from its header; the cards have the
 * same filters in a card over them.
 */
function connectionColumns(
  dict: I18nRecord,
  options: { value: string; label: string }[]
): BaseTableColumn<ConnectionItem>[] {
  return [
    {
      key: "name",
      label: tr("list.colConnection", dict),
      filter: "search",
      value: (item) => item.connection.name,
      searchText: (item) =>
        `${item.connection.name} ${item.connection.baseUrl}`,
      render: ({ connection, typeName, credentialType, actions }) => (
        <div className="flex max-w-96 items-center gap-3">
          <ConnectionLogo
            connection={connection}
            typeName={typeName}
            credentialType={credentialType}
            size={24}
          />
          <div className="min-w-0">
            {actions.onOpen ? (
              <button
                type="button"
                onClick={actions.onOpen}
                className="block max-w-full cursor-pointer truncate text-left text-gray-900 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-400"
              >
                {connection.name}
              </button>
            ) : (
              <span className="block truncate text-gray-900 dark:text-white">
                {connection.name}
              </span>
            )}
            <div className={`${SUBLINE} font-mono`}>{connection.baseUrl}</div>
          </div>
        </div>
      ),
    },
    {
      key: "type",
      label: tr("list.colType", dict),
      filter: "options",
      value: (item) => item.typeName,
    },
    {
      key: "status",
      label: tr("list.colStatus", dict),
      filter: "options",
      value: (item) =>
        trDynamic(`status.${connectionState(item.connection)}`, dict),
      render: ({ connection }) => (
        <StatusBadge connection={connection} dict={dict} />
      ),
    },
    {
      key: "tested",
      label: tr("list.colTested", dict),
      filter: "date",
      value: (item) => item.connection.lastTestedAt,
      render: ({ connection }) => testLine(connection, dict),
    },
    {
      key: "credential",
      options,
      values: (item) => [item.connection.credentialProfileId ?? ""],
      label: tr("list.colCredential", dict),
      filter: "options",
      value: (item) =>
        item.credentialName ?? tr("connections.noCredential", dict),
      render: (item) => (
        <span className="block max-w-48 truncate">
          {item.credentialName ?? tr("connections.noCredential", dict)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: ({ actions, testing }) => (
        <div className="flex justify-end">
          <ConnectionMenu actions={actions} testing={testing} dict={dict} />
        </div>
      ),
    },
  ];
}

function ConnectionLogo({
  connection,
  typeName,
  credentialType,
  size,
}: Readonly<{
  connection: IntegrationConnection;
  typeName: string;
  credentialType: CredentialTypeId | undefined;
  size: number;
}>) {
  return (
    <BrandLogo
      {...connectionMark(connection, typeName, credentialType)}
      alt={typeName}
      size={size}
    />
  );
}

function ConnectionMenu({
  actions,
  testing,
  dict,
}: Readonly<{
  actions: ConnectionActions;
  testing: boolean;
  dict: I18nRecord;
}>) {
  if (testing) {
    return (
      <span className="inline-flex h-8 w-8 items-center justify-center">
        <Spinner size="sm" aria-label={tr("connections.test", dict)} />
      </span>
    );
  }
  if (!actions.onOpen && !actions.onTest && !actions.onDelete) return null;
  const items = [
    {
      label: tr("common.edit", dict),
      icon: HiPencil,
      onClick: actions.onOpen,
    },
    {
      label: tr("connections.test", dict),
      icon: HiPlay,
      onClick: actions.onTest,
    },
    {
      label: tr("postgrest.functions", dict),
      icon: HiOutlineDatabase,
      onClick: actions.onFunctions,
    },
    {
      label: tr("bigquery.queries", dict),
      icon: HiOutlineChartBar,
      onClick: actions.onQueries,
    },
    {
      label: tr("common.delete", dict),
      icon: HiTrash,
      onClick: actions.onDelete,
    },
  ];
  return (
    <RowMenu
      dict={dict}
      items={items.flatMap(({ onClick, ...item }) =>
        onClick ? [{ ...item, onClick }] : []
      )}
    />
  );
}

const STATE_TONE = {
  active: "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400",
  failed: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400",
  draft: "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400",
} as const;

/** Same colours as the credential test badge: green connected, red failed, gray draft. */
function StatusBadge({
  connection,
  dict,
}: Readonly<{ connection: IntegrationConnection; dict: I18nRecord }>) {
  const state = connectionState(connection);
  return (
    <Badge color="gray" size="xs" className={`w-fit ${STATE_TONE[state]}`}>
      {trDynamic(`status.${state}`, dict)}
    </Badge>
  );
}

/** When it was last exercised — one nobody ever tested says so plainly. */
function testLine(connection: IntegrationConnection, dict: I18nRecord): string {
  if (!connection.lastTestedAt) return tr("connections.neverTested", dict);
  return tr("connections.testedOn", dict, {
    // YYYY-MM-DD reads the same in every language; the browser's locale may not be the page's.
    date: connection.lastTestedAt.slice(0, 10),
  });
}
