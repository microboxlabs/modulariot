"use client";

import { Button, ToggleSwitch } from "flowbite-react";
import { HiPencil, HiPlay, HiTrash } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { DataSourceListItem } from "../types";
import { ConnectionTestBadge } from "./connection-test-badge";

interface DataSourceTableProps {
  readonly dataSources: DataSourceListItem[];
  readonly onEdit: (ds: DataSourceListItem) => void;
  readonly onDelete: (ds: DataSourceListItem) => void;
  readonly onTest: (ds: DataSourceListItem) => void;
  readonly onToggleActive: (ds: DataSourceListItem) => void;
  readonly loading?: boolean;
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/** The words of a connection's last test, as its badge reads them. */
function testState(ds: DataSourceListItem, dict: I18nRecord): string {
  if (!ds.lastTestedAt) return tr("badge.notTested", dict);
  return ds.lastTestResult
    ? tr("badge.connected", dict)
    : tr("badge.failed", dict);
}

export function DataSourceTable({
  dataSources,
  onEdit,
  onDelete,
  onTest,
  onToggleActive,
  loading,
  dict,
  rootDict,
}: DataSourceTableProps) {
  const columns: BaseTableColumn<DataSourceListItem>[] = [
    {
      key: "name",
      label: tr("table.name", dict),
      filter: "search",
      // The description is found by the same search.
      value: (ds) => `${ds.name} ${ds.description ?? ""}`.trim(),
      render: (ds) => (
        <div>
          <div className="text-gray-900 dark:text-white">{ds.name}</div>
          {ds.description && (
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {ds.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "type",
      label: tr("table.type", dict),
      filter: "options",
      value: (ds) => ds.type,
    },
    {
      key: "auth",
      label: tr("table.auth", dict),
      filter: "options",
      value: (ds) => (ds.authMethod === "OAUTH" ? "OAuth" : "Token"),
    },
    {
      key: "url",
      label: tr("table.url", dict),
      filter: "search",
      value: (ds) => ds.connectionConfig.url,
      render: (ds) => (
        <span className="block max-w-[200px] truncate text-xs">
          {ds.connectionConfig.url}
        </span>
      ),
    },
    {
      key: "status",
      label: tr("table.status", dict),
      filter: "options",
      value: (ds) => testState(ds, dict),
      render: (ds) => (
        <ConnectionTestBadge
          lastTestedAt={ds.lastTestedAt}
          lastTestResult={ds.lastTestResult}
          dict={dict}
        />
      ),
    },
    {
      key: "active",
      label: tr("table.active", dict),
      filter: "options",
      value: (ds) =>
        ds.isActive ? tr("table.active", dict) : tr("table.inactive", dict),
      render: (ds) => (
        <ToggleSwitch
          checked={ds.isActive}
          onChange={() => onToggleActive(ds)}
          disabled={loading}
          label={
            ds.isActive ? tr("table.active", dict) : tr("table.inactive", dict)
          }
        />
      ),
    },
  ];

  return (
    <BaseTable
      label={tr("title", dict)}
      columns={columns}
      rows={dataSources}
      rowKey={(ds) => ds.id}
      dictionary={rootDict}
      emptyLabel={tr("table.empty", dict)}
      actions={{
        label: tr("table.actions", dict),
        render: (ds) => (
          <div className="flex justify-end gap-2">
            <Button
              size="xs"
              color="light"
              onClick={() => onTest(ds)}
              disabled={loading}
              title={tr("table.test", dict)}
              aria-label={tr("table.test", dict)}
            >
              <HiPlay className="h-4 w-4" />
            </Button>
            <Button
              size="xs"
              color="light"
              onClick={() => onEdit(ds)}
              disabled={loading}
              title={tr("table.edit", dict)}
              aria-label={tr("table.edit", dict)}
            >
              <HiPencil className="h-4 w-4" />
            </Button>
            <Button
              size="xs"
              color="failure"
              onClick={() => onDelete(ds)}
              disabled={loading}
              title={tr("table.delete", dict)}
              aria-label={tr("table.delete", dict)}
            >
              <HiTrash className="h-4 w-4" />
            </Button>
          </div>
        ),
      }}
    />
  );
}
