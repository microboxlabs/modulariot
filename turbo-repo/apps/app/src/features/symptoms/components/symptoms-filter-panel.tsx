"use client";

import { useMemo, type ReactNode } from "react";
import {
  HiOutlineBolt,
  HiOutlineBuildingOffice2,
  HiOutlineCalendarDays,
  HiOutlineClipboardDocumentCheck,
  HiOutlineClock,
  HiOutlineIdentification,
  HiOutlineMap,
  HiOutlineTruck,
  HiOutlineUserGroup,
} from "react-icons/hi2";
import type { BaseTableColumn } from "@/features/common/components/base-table/base-table";
import { FilterPanel } from "@/features/common/components/base-table/filter-panel";
import type { TableFilters } from "@/features/common/components/base-table/visible-rows";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import type { SymptomTableQuery } from "../hooks/use-symptom-names";
import {
  DEFAULT_OPERATOR_FILTER,
  OPERATOR_PARAM,
} from "../model/operator-filter";
import { symptomColumns } from "./symptoms-list-table";
import {
  DRIVER_KEY,
  ROUTE_KEY,
  TERMS_KEY,
  symptomPanelFields,
} from "./symptoms-panel-fields";
import type { TableItemType } from "./table-item.type";

/**
 * The filter bar's filters, which have no column in the table: here they
 * are columns with nothing to show, only a filter.
 */
function barFilterColumns(dict: I18nRecord): BaseTableColumn<TableItemType>[] {
  const bar = (key: string) => trDynamic(key, dict.searchbar as I18nRecord);
  const none = () => "";
  return [
    {
      key: "driver_rut",
      label: bar("driver_id"),
      value: none,
      filter: "search",
    },
    { key: "carrier", label: bar("carrier_id"), value: none, filter: "search" },
    {
      key: "operator",
      label: bar(OPERATOR_PARAM),
      value: none,
      filter: "options",
      single: true,
      options: [
        { value: "required", label: bar("operator_required") },
        { value: "none", label: bar("operator_none") },
      ],
    },
  ];
}

/** What each filter is about, at a glance. */
const FILTER_ICONS = {
  driver_rut: HiOutlineIdentification,
  carrier: HiOutlineBuildingOffice2,
  operator: HiOutlineUserGroup,
  symptom: HiOutlineBolt,
  plate: HiOutlineTruck,
  trip: HiOutlineMap,
  active_time: HiOutlineClock,
  treatment: HiOutlineClipboardDocumentCheck,
  created: HiOutlineCalendarDays,
};

/** The operator filter always has a choice: the operators' own cases. */
const RESTING_OPTIONS = { operator: [DEFAULT_OPERATOR_FILTER] };

/**
 * The symptoms list's filters, over its cards: the
 * conditions on the title's line, given as their own control, and every
 * other filter in its group, the filter bar's too.
 */
export default function SymptomsFilterPanel({
  dict,
  rows,
  filters,
  onFiltersChange,
  symptomNames,
  query,
  conditions,
  onlyWithoutColumn = false,
}: Readonly<{
  /** The whole dictionary. */
  dict: I18nRecord;
  rows: readonly TableItemType[];
  filters: TableFilters;
  onFiltersChange: (next: TableFilters) => void;
  /** The symptom names the list has, for its filter. */
  symptomNames: readonly string[];
  /** What the list asks for. */
  query: SymptomTableQuery;
  /** The conditions' own control, on the title's line. */
  conditions?: ReactNode;
  /**
   * Only the filters the table has no column for: the table's headers have
   * the rest.
   */
  onlyWithoutColumn?: boolean;
}>) {
  // The panel also has the filter bar's filters, which have no column.
  const columns = useMemo(
    () => [
      ...symptomColumns(dict, symptomNames, query.icu_code),
      ...barFilterColumns(dict),
    ],
    [dict, symptomNames, query.icu_code]
  );

  // Without the table's filters, the four left share the line.
  const fields = useMemo(
    () =>
      symptomPanelFields(dict, { driverById: onlyWithoutColumn }).map(
        (field) => (onlyWithoutColumn ? { ...field, span: 2 } : field)
      ),
    [dict, onlyWithoutColumn]
  );

  // Four places to a line: the case's three and the date, then the plate or
  // trip, the route and the people (two places).
  const allGroups = [
    {
      id: "case",
      label: tr("symptoms.list.groups.case", dict),
      keys: ["symptom", "treatment", "operator"],
    },
    {
      id: "time",
      label: tr("symptoms.list.groups.time", dict),
      keys: ["created"],
    },
    {
      id: "trip",
      label: tr("symptoms.list.groups.trip", dict),
      keys: [
        ...["plate", "trip"].filter((key) => filters.search[key]),
        TERMS_KEY,
        ROUTE_KEY,
      ],
    },
    {
      id: "people",
      label: tr("symptoms.list.groups.people", dict),
      keys: [DRIVER_KEY],
    },
  ];

  const groups = onlyWithoutColumn
    ? [
        { ...allGroups[0], keys: ["operator"] },
        { ...allGroups[2], keys: [TERMS_KEY, ROUTE_KEY] },
        allGroups[3],
      ]
    : allGroups;

  return (
    <FilterPanel
      label={tr("symptoms.list.filters_label", dict)}
      columns={columns}
      groups={groups}
      fields={fields}
      storageKey="miot.symptoms.filters"
      icons={FILTER_ICONS}
      resting={RESTING_OPTIONS}
      labels={{ created: tr("symptoms.list.created", dict) }}
      rows={rows}
      filters={filters}
      onFiltersChange={onFiltersChange}
      dictionary={dict}
      quick={conditions ? { control: conditions } : undefined}
      spans={onlyWithoutColumn ? { operator: 2 } : undefined}
      showApplied={!conditions}
      groupTitles={false}
      collapsible={false}
    />
  );
}
