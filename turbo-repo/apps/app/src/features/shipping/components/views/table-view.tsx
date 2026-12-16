"use client";

import { useEffect } from "react";
import Link from "next/link";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { useTaskPages, type TaskPagesQuery } from "../../hooks/use-task-pages";
import type { KanbanBoard, KanbanBoardTask } from "../../types/common.types";
import DepartureDateShip from "../departure-date-ship/departure-date-ship";

interface TableViewProps {
  /** The page's boards, for each task's stage. */
  readonly boards: readonly KanbanBoard[];
  readonly query: TaskPagesQuery;
  /** A search's results, shown as they are, in place of the pages. */
  readonly found?: readonly KanbanBoardTask[];
  readonly searching?: boolean;
  readonly onUnauthorized: () => void;
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

const arrivalOf = (task: KanbanBoardTask): string =>
  (task.arrivalDate as string) ?? (task.estimatedArrivalDate as string) ?? "";

function taskColumns(dict: I18nRecord): BaseTableColumn<KanbanBoardTask>[] {
  return [
    {
      key: "service",
      label: tr("table.service", dict),
      filter: "search",
      value: (task) => task.name,
      render: (task) => (
        <Link
          href={`/task/edit/${task.id}`}
          prefetch={false}
          className="font-medium text-gray-900 hover:underline dark:text-white"
        >
          {task.name}
        </Link>
      ),
    },
    {
      key: "plate",
      label: tr("table.licensePlate", dict),
      filter: "search",
      value: (task) => task.mintral_truckLicensePlate as string | undefined,
    },
    {
      key: "departure",
      label: tr("table.departureDateTime", dict),
      filter: "date",
      value: (task) => task.expectedDepartureDate as string | undefined,
      render: (task) =>
        task.expectedDepartureDate
          ? new Date(task.expectedDepartureDate as string).toLocaleString()
          : "-",
    },
    {
      key: "serviceKind",
      label: tr("table.serviceKind", dict),
      filter: "options",
      value: (task) => task.serviceKind as string | undefined,
    },
    {
      key: "stage",
      label: tr("table.stage", dict),
      filter: "options",
      value: (task) => trDynamic(`kanban.${task.title}`, dict),
    },
    {
      key: "route",
      label: `${tr("table.origin", dict)}-${tr("table.destination", dict)}`,
      filter: "search",
      value: (task) => `${task.origin ?? ""}-${task.destination ?? ""}`,
    },
    {
      key: "status",
      label: tr("table.status", dict),
      // The badge says how the arrival date stands, so it filters by it.
      filter: "date",
      value: arrivalOf,
      render: (task) => (
        <div className="w-fit">
          <DepartureDateShip
            dict={dict}
            table_name={task.title ?? ""}
            date={arrivalOf(task)}
          />
        </div>
      ),
    },
  ];
}

/**
 * The board's tasks in the app's table, which loads more as it scrolls. Its
 * headers filter the tasks loaded so far.
 */
export function TableView({
  boards,
  query,
  found,
  searching = false,
  onUnauthorized,
  dict,
  rootDict,
}: TableViewProps) {
  const pages = useTaskPages(query, boards, !found);
  const unauthorized = !found && pages.error?.status === 401;
  useEffect(() => {
    if (unauthorized) onUnauthorized();
  }, [unauthorized, onUnauthorized]);
  if (unauthorized) return null;

  return (
    <BaseTable
      label={tr("views.table", dict)}
      columns={taskColumns(dict)}
      rows={found ?? pages.rows}
      rowKey={(task) => task.id}
      dictionary={rootDict}
      loading={found ? searching : pages.isLoading}
      loadingMore={!found && pages.loadingMore}
      error={found ? null : pages.error?.message}
      onEndReached={found ? undefined : pages.loadMore}
      striped
    />
  );
}
