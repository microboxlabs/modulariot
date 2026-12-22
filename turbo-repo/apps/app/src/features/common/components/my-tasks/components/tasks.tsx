"use client";

import { I18nRecord } from "@/features/i18n/i18n.service.types";
import BaseTable, { type BaseTableColumn } from "../../base-table/base-table";
import TaskListElement, { get_alert_color } from "./task-element";
import { TaskOpenButton } from "./task-open-button";
import { TaskPrimaryInfo } from "./task-primary-info";
import { getTimeDifference } from "@/features/task-forms/components/task-bento-form/time-element";
import { Spinner } from "flowbite-react";
import { tr } from "@/features/i18n/tr.service";
import { useEffect, useRef } from "react";

import { KanbanBoardTask } from "@/features/shipping/types/common.types";

/** The rows whose alert level has a colour of its own, as the cards have. */
const ALERT_ROW_CLASS: Record<number, string | undefined> = {
  3: "bg-rose-500 text-white hover:bg-rose-600 dark:bg-rose-500 dark:hover:bg-rose-600",
  4: "bg-black text-white hover:bg-zinc-800 dark:bg-black dark:hover:bg-zinc-800",
};

export default function TaskList({
  setSelectedTask,
  dict,
  tasks,
  isLoading = false,
  hasMore = true,
  loadMore,
}: {
  setSelectedTask: (taskId: string | null) => void;
  dict: I18nRecord;
  tasks: KanbanBoardTask[];
  isLoading?: boolean;
  hasMore?: boolean;
  loadMore?: () => Promise<void>;
}) {
  // A line under the lists: the next tasks load when it comes into view.
  const lastElementRef = useRef<HTMLDivElement>(null);
  const hasLoggedRef = useRef(false);

  const mintralIcuConditionImportance = (icuCode = 0) => {
    if (icuCode > 4) {
      return 0;
    }
    return icuCode;
  };

  const sortingTaskRelevance = (
    elem1: KanbanBoardTask,
    elem2: KanbanBoardTask
  ) => {
    return (
      mintralIcuConditionImportance(elem2.mintral_icuCondition) -
      mintralIcuConditionImportance(elem1.mintral_icuCondition)
    );
  };

  const sortedTasks = [...tasks].sort(sortingTaskRelevance);

  const columns: BaseTableColumn<KanbanBoardTask>[] = [
    {
      key: "stage",
      label: tr("my_tasks.stage", dict),
      filter: "search",
      value: (task) => task.name,
      render: (task) => {
        const alertLevel = task.mintral_icuCondition || 0;
        return (
          <TaskPrimaryInfo
            task={task}
            dict={dict}
            alert_level={alertLevel}
            alert_style={get_alert_color(alertLevel)}
          />
        );
      },
    },
    {
      key: "duration",
      label: tr("my_tasks.duration", dict),
      filter: "date",
      value: (task) => task.cm_created ?? null,
      render: (task) => (
        <span className="whitespace-nowrap">
          {getTimeDifference(task.cm_created as string)}
        </span>
      ),
    },
    {
      key: "licensePlate",
      label: tr("my_tasks.license_plate", dict),
      filter: "search",
      value: (task) => task.mintral_truckLicensePlate ?? "",
    },
    {
      key: "route",
      label: tr("my_tasks.route", dict),
      filter: "search",
      value: (task) => `${task.origin ?? ""}-${task.destination ?? ""}`,
    },
    {
      key: "client",
      label: tr("my_tasks.client", dict),
      filter: "options",
      value: (task) => task.client || "-",
    },
  ];

  // Reset the logged flag when tasks change
  useEffect(() => {
    hasLoggedRef.current = false;
  }, [tasks]);

  // Intersection observer to detect when last element is visible and load more
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (
            entry.isIntersecting &&
            !hasLoggedRef.current &&
            hasMore &&
            !isLoading &&
            loadMore
          ) {
            hasLoggedRef.current = true;
            loadMore();
          }
        });
      },
      {
        threshold: 0.1, // Trigger when 10% of the element is visible
      }
    );

    if (lastElementRef.current) {
      observer.observe(lastElementRef.current);
    }

    return () => {
      if (lastElementRef.current) {
        observer.unobserve(lastElementRef.current);
      }
    };
  }, [tasks, hasMore, isLoading, loadMore]);

  return (
    <div className="w-full h-fit relative">
      <div className="flex flex-col md:hidden w-full gap-2">
        {sortedTasks.map((task) => (
          <TaskListElement
            key={task.id}
            task={task}
            dict={dict}
            setSelectedTask={setSelectedTask}
          />
        ))}
      </div>
      <div className="hidden md:block">
        <BaseTable
          label={tr("my_tasks.table", dict)}
          columns={columns}
          rows={sortedTasks}
          rowKey={(task) => task.id}
          dictionary={dict}
          loading={isLoading && tasks.length === 0}
          emptyLabel={tr("my_tasks.empty", dict)}
          rowClassName={(task) =>
            ALERT_ROW_CLASS[task.mintral_icuCondition ?? 0]
          }
          actions={{
            label: tr("my_tasks.open", dict),
            render: (task) => (
              <div className="flex justify-end">
                <TaskOpenButton
                  taskId={task.id}
                  dict={dict}
                  setSelectedTask={setSelectedTask}
                />
              </div>
            ),
          }}
        />
      </div>
      <div ref={lastElementRef} aria-hidden className="h-px" />
      {hasMore && (
        <div className="flex justify-center pt-4 pb-2">
          <Spinner size="lg" />
        </div>
      )}
      {!hasMore && tasks.length > 0 && (
        <div className="flex justify-center pt-4 pb-2 text-gray-500 text-sm">
          {tr("my_tasks.no_more_tasks_to_load", dict)}
        </div>
      )}
    </div>
  );
}
