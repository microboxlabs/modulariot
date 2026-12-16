import { useMemo } from "react";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { TaskHistory, useTaskHistory } from "../hooks/use-task-history";

function historyKey(item: TaskHistory, index: number) {
  return `${item.activityId}-${item.endTime}-${index}`;
}

function durationMs(item: TaskHistory) {
  return new Date(item.endTime).getTime() - new Date(item.startTime).getTime();
}

export default function Historic({
  task_id,
  dict,
  active,
  dictionary,
}: {
  task_id: string;
  dict: I18nRecord;
  active: boolean;
  /** The whole dictionary, for the table's filters. */
  dictionary: I18nRecord;
}) {
  const { data, isLoading, error } = useTaskHistory(task_id, active);
  const kanban = dict.kanban as I18nRecord;

  // Only what already ended; the response isn't always a list.
  const rows = useMemo(
    () =>
      (Array.isArray(data) ? data : [])
        .filter((item) => item.endTime)
        .map((item, index) => ({
          ...item,
          rowId: historyKey(item, index),
        })),
    [data]
  );

  const columns = useMemo<BaseTableColumn<TaskHistory & { rowId: string }>[]>(
    () => [
      {
        key: "task",
        label: tr("taskType", kanban),
        value: (item) =>
          (kanban[item.activityId] as string) ?? item.activityName,
        filter: "options",
      },
      {
        key: "action",
        label: tr("taskAction", kanban),
        value: (item) => (kanban[item.taskResult] as string) ?? item.taskResult,
        filter: "options",
      },
      {
        key: "endedAt",
        label: tr("finalizationDate", kanban),
        value: (item) => item.endTime,
        render: (item) => formatDate(item.endTime),
        filter: "date",
      },
      {
        key: "duration",
        label: tr("duration", kanban),
        value: durationMs,
        render: (item) => get_duration(item.startTime, item.endTime),
      },
      {
        key: "completedBy",
        label: tr("completedBy", kanban),
        value: (item) => item.assignee,
        filter: "options",
      },
    ],
    [kanban]
  );

  return (
    <BaseTable
      striped
      label={tr("kanban_movements", kanban)}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.rowId}
      dictionary={dictionary}
      emptyLabel={tr("noMovements", kanban)}
      loading={isLoading}
      error={error?.message}
    />
  );
}

function get_duration(start: string, end: string) {
  const endTimestamp = new Date(end).getTime();
  const startTimestamp = new Date(start).getTime();
  const duration = endTimestamp - startTimestamp;
  const seconds = Math.floor((duration / 1000) % 60);
  const minutes = Math.floor((duration / (1000 * 60)) % 60);
  const hours = Math.floor((duration / (1000 * 60 * 60)) % 24);
  const days = Math.floor(duration / (1000 * 60 * 60 * 24));
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0) parts.push(`${seconds}s`);
  return parts.length > 0 ? parts.join(" ") : "0s";
}

function formatDate(dateString: string) {
  const date = new Date(dateString);
  const formattedDate = `${date.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })} ${date.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  return formattedDate;
}
