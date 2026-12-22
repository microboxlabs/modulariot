"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { Badge } from "flowbite-react";
import { FaChevronRight } from "react-icons/fa6";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { TableFilters } from "@/features/common/components/base-table/visible-rows";
import { FormattedDate } from "@/features/common/components/formatted-date";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import icu_condition from "@/features/symptoms/model/icu_condition.json";
import { treatmentHref } from "@/features/symptoms/model/treatment-link";
import { TREATMENT_STATES } from "@/features/symptoms/model/treatment-state";
import ConditionIcon from "./condition-icon";
import IgnoredHoldCell from "./ignored-hold-cell";
import {
  ROW_LINK,
  TreatmentColumn,
  TripPlateNow,
  slaBadge,
} from "./table-item";
import { Conditions, type TableItemType } from "./table-item.type";
import { toSymptomOptions } from "../hooks/use-symptom-names";
import { CONDITION_CODES } from "../model/condition-filter";
import {
  ACTIVE_BUCKETS,
  RECURRENCE_BUCKETS,
  SLA_STATES,
} from "../model/local-filters";

/** Under treatment: the list shows each case's level beside it. */
const UNDER_TREATMENT_CODE = "6";

/** Code black and critical rows keep their colour, the rest the table's. */
function conditionRowClass(row: TableItemType): string | undefined {
  const condition = Conditions[row.condition];
  if (!condition?.bgColor?.startsWith("!bg-")) return undefined;
  return `${condition.bgColor} ${condition.hoverColor ?? ""} ${condition.textColor}`;
}

export function symptomLabel(row: TableItemType, dict: I18nRecord): string {
  const types = (dict.symptoms as I18nRecord)?.types as
    | Record<string, string>
    | undefined;
  return types?.[row.alertType] || row.alertType;
}

export function symptomColumns(
  dict: I18nRecord,
  symptomNames: readonly string[],
  icuCode: string
): BaseTableColumn<TableItemType>[] {
  const symptoms = dict.symptoms as I18nRecord;
  const searchbar = dict.searchbar as I18nRecord;
  const t = (key: string) => (symptoms[key] as string | undefined) ?? key;
  const list = (key: string) => (value: string) => ({
    value,
    label: tr(`symptoms.list.filters.${key}.${value}`, dict),
  });
  const open = (row: TableItemType) => ({
    href: treatmentHref(row.id, row.trip, row.licensePlate),
    title: tr("symptoms.open_treatment", dict, { plate: row.licensePlate }),
  });

  return [
    {
      key: "condition",
      label: t("condition"),
      value: (row) => trDynamic(`symptoms.${row.condition}`, dict),
      filter: "options",
      options: CONDITION_CODES.map((code) => ({
        value: code,
        label: tr(`icu_code_${code}`, searchbar),
      })),
      render: (row) => (
        <Link {...open(row)} className={ROW_LINK}>
          {icuCode === UNDER_TREATMENT_CODE && (
            <>
              <ConditionIcon
                condition={icu_condition[
                  row.icu_code as keyof typeof icu_condition
                ]?.toLowerCase()}
                size="h-7 w-7"
                dict={dict}
              />
              <FaChevronRight aria-hidden className="h-3 w-3" />
            </>
          )}
          <ConditionIcon condition={row.condition} size="h-7 w-7" dict={dict} />
        </Link>
      ),
    },
    {
      key: "plate",
      label: tr("asset_id", searchbar),
      value: (row) => row.licensePlate,
      filter: "search",
      render: (row) => (
        <Link {...open(row)} className={`${ROW_LINK} whitespace-nowrap`}>
          <span>
            {row.licensePlate}
            <TripPlateNow data={row} dict={dict} />
          </span>
        </Link>
      ),
    },
    {
      key: "symptom",
      label: t("symptom"),
      value: (row) => symptomLabel(row, dict),
      filter: "options",
      options: toSymptomOptions([...symptomNames], dict),
      render: (row) => (
        <Link {...open(row)} className={`${ROW_LINK} whitespace-nowrap`}>
          {symptomLabel(row, dict)}
        </Link>
      ),
    },
    {
      key: "active_time",
      label: t("active_time"),
      value: (row) => row.time,
      filter: "options",
      options: ACTIVE_BUCKETS.map(list("active")),
      render: (row) => (
        <span className="whitespace-nowrap">{row.time || "—"}</span>
      ),
    },
    {
      key: "sla",
      label: t("sla_column"),
      value: (row) => slaBadge(row, dict)?.texto,
      filter: "options",
      options: SLA_STATES.map(list("sla")),
      render: (row) => {
        if (row.ignored)
          return <IgnoredHoldCell info={row.ignored} dict={dict} />;
        const sla = slaBadge(row, dict);
        return (
          <div className="flex items-center gap-2 whitespace-nowrap">
            {sla ? (
              <Badge color={sla.color} className="w-fit">
                {sla.texto}
              </Badge>
            ) : (
              <span className="text-gray-400">—</span>
            )}
            {row.returnedAfterIgnoreAt && (
              <Badge color="warning" className="w-fit">
                {t("returned_after_ignore")}
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      key: "recurrence",
      label: t("recurrence"),
      // Earlier events on the trip, and this one.
      value: (row) => (row.recurrence_events ?? 0) + 1,
      filter: "options",
      options: RECURRENCE_BUCKETS.map(list("recurrence")),
      render: (row) => {
        const occurrence = (row.recurrence_events ?? 0) + 1;
        return occurrence > 1 ? (
          <Badge color="purple" className="w-fit">
            ×{occurrence}
          </Badge>
        ) : (
          <span className="text-gray-400">—</span>
        );
      },
    },
    {
      key: "trip",
      label: t("trip"),
      value: (row) => row.tripCode?.trim() || row.trip,
      filter: "search",
      render: (row) => (
        <span className="whitespace-nowrap">
          {row.tripCode?.trim() || row.trip || "—"}
        </span>
      ),
    },
    {
      key: "driver",
      label: t("driver"),
      value: (row) => row.driver,
      filter: "search",
      render: (row) => (
        <span className="whitespace-nowrap">{row.driver || "—"}</span>
      ),
    },
    {
      key: "created",
      label: t("creation_date"),
      value: (row) => row.date,
      filter: "date",
      render: (row) => (
        <span className="whitespace-nowrap">
          <FormattedDate date={row.date} format="datetime" />
        </span>
      ),
    },
    {
      key: "treatment",
      label: t("treatment_column"),
      value: (row) => row.treatmentState ?? "",
      filter: "options",
      options: TREATMENT_STATES.map((state) => ({
        value: state,
        label: trDynamic(`treatment_${state}`, searchbar),
      })),
      render: (row) => (
        <TreatmentColumn data={row} href={open(row).href} dict={dict} />
      ),
    },
  ];
}

/**
 * What the table shows: the plate, led by its condition's icon, then one
 * column each for the rest. Each filters from its header, so the panel over
 * the table keeps only the filters without a column.
 */
export function symptomTableColumns(
  dict: I18nRecord,
  symptomNames: readonly string[],
  icuCode: string
): BaseTableColumn<TableItemType>[] {
  const byKey = new Map(
    symptomColumns(dict, symptomNames, icuCode).map((column) => [
      column.key,
      column,
    ])
  );
  const of = (key: string) => {
    const column = byKey.get(key);
    if (!column) throw new Error(`No symptoms column ${key}`);
    return column;
  };
  // The condition has no column: its pills filter it, and its icon leads the
  // plate, whose cell is then the case's way in.
  const plate = of("plate");
  const condition = of("condition");
  return [
    {
      ...plate,
      render: (row) => (
        <div className="flex items-center gap-3">
          {condition.render?.(row)}
          {plate.render?.(row)}
        </div>
      ),
    },
    of("symptom"),
    of("active_time"),
    of("sla"),
    of("recurrence"),
    of("trip"),
    of("driver"),
    of("created"),
    of("treatment"),
  ];
}

/**
 * The symptoms list in the app's table: the server filters it, from the
 * column headers and the bar over it, and it loads more as it scrolls in its
 * box, its header staying on top.
 */
export default function SymptomsListTable({
  dict,
  rows,
  loading,
  loadingMore,
  error,
  onEndReached,
  filters,
  onFiltersChange,
  symptomNames,
  icuCode,
  emptyLabel,
  emptyContent,
}: Readonly<{
  /** The whole dictionary. */
  dict: I18nRecord;
  rows: readonly TableItemType[];
  loading: boolean;
  loadingMore: boolean;
  error?: string | null;
  onEndReached: () => void;
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  /** The symptom names the list has, for its filter. */
  symptomNames: readonly string[];
  /** The condition filter in effect. */
  icuCode: string;
  emptyLabel: string;
  /** What shows instead of the label when the fleet is quiet. */
  emptyContent?: ReactNode;
}>) {
  const columns = useMemo(
    () => symptomTableColumns(dict, symptomNames, icuCode),
    [dict, symptomNames, icuCode]
  );
  return (
    <BaseTable
      label={(dict.symptoms as I18nRecord).active_symptoms as string}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      dictionary={dict}
      emptyLabel={emptyLabel}
      emptyContent={emptyContent}
      loading={loading}
      loadingMore={loadingMore}
      error={error}
      onEndReached={onEndReached}
      remote={{ filters, onFiltersChange }}
      rowClassName={conditionRowClass}
    />
  );
}
