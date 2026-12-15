import type { Crumb } from "@/features/common/components/Breadcrumb/Breadcrumb";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type { ExtendedTaskResponse } from "@/features/task-forms/components/task-form/task-form.types";
import {
  DELIVERY_COORDINATOR_PROCESS_TASKS,
  PLANNING_COORDINATOR_PROCESS_TASKS,
} from "@/features/task-forms/services/form.service";
import { taskShippingBoardMap } from "./data.service";

type KanbanView = "planning" | "shipping" | "delivery" | "finished";

/** The kanban page whose columns hold the task. */
function kanbanViewOf(task: ExtendedTaskResponse): KanbanView {
  if (task.persistentState?.endTime) return "finished";
  const column = taskShippingBoardMap[task.taskFormKey ?? ""];
  const isIn = (columns: readonly string[]) => columns.includes(column);
  if (isIn(PLANNING_COORDINATOR_PROCESS_TASKS)) return "planning";
  if (isIn(DELIVERY_COORDINATOR_PROCESS_TASKS)) return "delivery";
  return "shipping";
}

/** A task's breadcrumb: Kanban / the page it is on / its service code. */
export function taskCrumbs(
  task: ExtendedTaskResponse,
  lang: string,
  sidebarDict: I18nRecord
): Crumb[] {
  const view = kanbanViewOf(task);
  return [
    { label: tr("kanban", sidebarDict), href: `/${lang}/planning` },
    { label: trDynamic(view, sidebarDict), href: `/${lang}/${view}` },
    { label: String(task.mintral_serviceCode ?? task.id ?? "-") },
  ];
}
