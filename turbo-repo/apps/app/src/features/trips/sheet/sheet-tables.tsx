"use client";

import { useMemo } from "react";
import { HiOutlineCheckCircle, HiOutlineCube } from "react-icons/hi";
import { MdOutlineTimeline } from "react-icons/md";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import { TabbedTables } from "@/features/common/components/base-table/tabbed-tables";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { shortTime } from "../board/trip-card";
import type { TripMilestone } from "../milestones/milestones-api";
import type { Milestone } from "../monitors/monitors-api";
import type { SheetCargo, SheetTransition, TripSheet } from "./sheet-api";
import { plannedAt } from "./milestone-checklist";

const STAGE_ACTIONS = new Set(["advance", "start", "close"]);

function actionText(a: SheetTransition["actions"][number], d: I18nRecord) {
  const name = trDynamic(`sheet.actions.${a.type ?? "other"}`, d);
  if (!a.value) return name;
  const stage = STAGE_ACTIONS.has(a.type ?? "");
  const value = stage ? trDynamic(`sheet.stages.${a.value}`, d) : a.value;
  return `${name} ${value}`;
}

const transitionKey = (t: SheetTransition) => String(t.id);

function eventText({ event }: SheetTransition) {
  return [event.on, event.kind].filter(Boolean).join(" · ");
}

function Movements({
  transitions,
  d,
  general,
  lang,
}: Readonly<{
  transitions: SheetTransition[];
  d: I18nRecord;
  general: I18nRecord;
  lang: string;
}>) {
  const columns = useMemo<BaseTableColumn<SheetTransition>[]>(
    () => [
      {
        key: "at",
        label: tr("sheet.table.at", d),
        value: (t) => t.at,
        render: (t) => shortTime(t.at, lang),
        filter: "date",
      },
      {
        key: "event",
        label: tr("sheet.table.event", d),
        value: eventText,
        filter: "options",
      },
      {
        key: "rule",
        label: tr("sheet.table.rule", d),
        value: (t) => t.ruleKey ?? t.matched.join(", "),
        filter: "options",
      },
      {
        key: "stage",
        label: tr("sheet.table.stage", d),
        value: (t) => t.toStage && trDynamic(`sheet.stages.${t.toStage}`, d),
        filter: "options",
      },
      {
        key: "actions",
        label: tr("sheet.table.actions", d),
        value: (t) =>
          t.error ?? t.actions.map((a) => actionText(a, d)).join(" · "),
        render: (t) =>
          t.error && (
            <span className="text-red-600 dark:text-red-400">{t.error}</span>
          ),
        filter: "search",
      },
    ],
    [d, lang]
  );
  return (
    <BaseTable
      striped
      label={tr("sheet.tabs.movements", d)}
      columns={columns}
      rows={transitions}
      rowKey={transitionKey}
      dictionary={general}
      emptyLabel={tr("sheet.noHistory", d)}
    />
  );
}

const AMOUNT = { maximumFractionDigits: 2 };

function amount(value: number | null, lang: string, unit?: string | null) {
  if (value == null) return undefined;
  const text = value.toLocaleString(lang, AMOUNT);
  return unit ? `${text} ${unit}` : text;
}

const cargoKey = (c: SheetCargo) => c.id;

/** The cargo units mounted on the trip, by order. */
function Cargo({
  cargo,
  d,
  general,
  lang,
}: Readonly<{
  cargo: SheetCargo[];
  d: I18nRecord;
  general: I18nRecord;
  lang: string;
}>) {
  const columns = useMemo<BaseTableColumn<SheetCargo>[]>(
    () => [
      {
        key: "order",
        label: tr("sheet.table.order", d),
        value: (c) => (c.orderRef ? `${c.mandate} · ${c.orderRef}` : c.mandate),
        filter: "options",
      },
      {
        key: "description",
        label: tr("sheet.table.description", d),
        value: (c) => c.description,
        filter: "search",
      },
      {
        key: "qty",
        label: tr("sheet.table.qty", d),
        value: (c) => c.qty,
        render: (c) => amount(c.qty, lang, c.qtyUnit),
      },
      {
        key: "weight",
        label: tr("sheet.weight", d),
        value: (c) => c.weightKg,
        render: (c) => amount(c.weightKg, lang),
      },
      {
        key: "volume",
        label: tr("sheet.volume", d),
        value: (c) => c.volumeM3,
        render: (c) => amount(c.volumeM3, lang),
      },
      {
        key: "status",
        label: tr("sheet.table.status", d),
        value: (c) => trDynamic(`sheet.cargoStatus.${c.status}`, d),
        filter: "options",
      },
    ],
    [d, lang]
  );
  return (
    <BaseTable
      striped
      label={tr("sheet.tabs.cargo", d)}
      columns={columns}
      rows={cargo}
      rowKey={cargoKey}
      dictionary={general}
      emptyLabel={tr("sheet.noCargo", d)}
    />
  );
}

const milestoneKey = (m: TripMilestone) => m.milestone;

function Milestones({
  sheet,
  d,
  general,
  lang,
  onOpen,
}: Readonly<{
  sheet: TripSheet;
  d: I18nRecord;
  general: I18nRecord;
  lang: string;
  onOpen: (m: Milestone) => void;
}>) {
  const columns = useMemo<BaseTableColumn<TripMilestone>[]>(
    () => [
      {
        key: "milestone",
        label: tr("sheet.table.milestone", d),
        value: (m) => trDynamic(`milestone.${m.milestone}`, d),
        render: (m) => (
          <button
            type="button"
            onClick={() => onOpen(m.milestone)}
            className="cursor-pointer text-left text-primary-700 hover:underline dark:text-primary-400"
          >
            {trDynamic(`milestone.${m.milestone}`, d)}
          </button>
        ),
        filter: "options",
      },
      {
        key: "status",
        label: tr("sheet.table.status", d),
        value: (m) => trDynamic(`milestoneStatus.${m.status}`, d),
        filter: "options",
      },
      {
        key: "planned",
        label: tr("sheet.planned", d),
        value: (m) => plannedAt(sheet, m),
        render: (m) => shortTime(plannedAt(sheet, m), lang),
        filter: "date",
      },
      {
        key: "detected",
        label: tr("sheet.detected", d),
        value: (m) => m.proposedAt,
        render: (m) =>
          m.proposedAt &&
          [shortTime(m.proposedAt, lang), m.source].filter(Boolean).join(" · "),
        filter: "date",
      },
      {
        key: "confirmed",
        label: tr("sheet.confirmed", d),
        value: (m) => m.confirmedAt,
        render: (m) => shortTime(m.confirmedAt, lang),
        filter: "date",
      },
    ],
    [sheet, d, lang, onOpen]
  );
  return (
    <BaseTable
      striped
      label={tr("sheet.tabs.milestones", d)}
      columns={columns}
      rows={sheet.milestones}
      rowKey={milestoneKey}
      dictionary={general}
    />
  );
}

const NO_CARGO: SheetCargo[] = [];

/** The milestones, what the monitor did and the trip's cargo, one tab each. */
export function SheetTables({
  sheet,
  d,
  general,
  lang,
  onMilestone,
}: Readonly<{
  sheet: TripSheet;
  d: I18nRecord;
  /** The whole dictionary, for the tables' filters. */
  general: I18nRecord;
  lang: string;
  onMilestone: (m: Milestone) => void;
}>) {
  const shared = { d, general, lang };
  return (
    <TabbedTables
      label={tr("sheet.tabs.label", d)}
      tabs={[
        {
          key: "milestones",
          label: tr("sheet.tabs.milestones", d),
          icon: HiOutlineCheckCircle,
          table: <Milestones {...shared} sheet={sheet} onOpen={onMilestone} />,
        },
        {
          key: "movements",
          label: tr("sheet.tabs.movements", d),
          icon: MdOutlineTimeline,
          table: <Movements {...shared} transitions={sheet.transitions} />,
        },
        {
          key: "cargo",
          label: tr("sheet.tabs.cargo", d),
          icon: HiOutlineCube,
          table: <Cargo {...shared} cargo={sheet.details?.cargo ?? NO_CARGO} />,
        },
      ]}
    />
  );
}
