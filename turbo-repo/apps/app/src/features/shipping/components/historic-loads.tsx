"use client";

import { HiTruck, HiViewBoards } from "react-icons/hi";
import { TabbedTables } from "@/features/common/components/base-table/tabbed-tables";
import { TaskResponse } from "@/features/common/providers/alfresco-api/alfresco-api.types";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import Historic from "./historic";
import Loads from "./loads";

/** What happened to the task and what it carries, one tab each. */
export default function HistoricLoads({
  task,
  dictionary,
  active,
}: {
  task: TaskResponse;
  dictionary: I18nRecord;
  active: boolean;
}) {
  const shipping = (dictionary.pages as I18nRecord).shipping as I18nRecord;
  const kanban = shipping.kanban as I18nRecord;

  return (
    <TabbedTables
      label={tr("tables", kanban)}
      tabs={[
        {
          key: "movements",
          label: tr("kanban_movements", kanban),
          icon: HiViewBoards,
          table: (
            <Historic
              task_id={task.id as string}
              dict={shipping}
              active={active}
              dictionary={dictionary}
            />
          ),
        },
        {
          key: "loads",
          label: tr("load_table", kanban),
          icon: HiTruck,
          table: (
            <Loads
              trip_id={task.mintral_serviceCode as string}
              msg={dictionary}
              dict={shipping}
            />
          ),
        },
      ]}
    />
  );
}
