"use client";

import { STORY_KINDS } from "@/features/storytelling/storytelling.types";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  DEFAULT_SERVICE_TYPE,
  SERVICE_TYPES,
  serviceTypeLabel,
} from "@/features/calendar/services/service-types";
import type { DashboardFilterOption } from "@/features/dashboard/types/dashboard.types";
import type { QuickRangeDef } from "@/features/dashboard/components/dashboard-filter-bar/time-range-picker";
import {
  MAX_DIAS_HISTORICO,
  RANGOS_HISTORICO,
} from "@/features/geographic-view/historic-ranges";
import {
  DEFAULT_OPERATOR_FILTER,
  OPERATOR_PARAM,
} from "@/features/symptoms/model/operator-filter";

export type NavParam = {
  label: string;
  param: { key: string; type: string };
  unique: boolean;
  options?: DashboardFilterOption[];
  /**
   * Value the URL is given when this param names no choice (see
   * `defaultServiceTypeFor`). Clearing such a param writes `FILTER_ANY` rather
   * than dropping it, or landing would put the default straight back.
   */
  defaultValue?: string;
  /** Solo date_range: el filtro de fechas como el que cada página necesita. */
  fecha?: OpcionesFecha;
};

/**
 * Un date_range con hora (no solo días), sus propios rangos rápidos y un
 * máximo de días: el de la vista geográfica, que abre Histórico.
 */
export type OpcionesFecha = {
  conHora?: boolean;
  rangos?: QuickRangeDef[];
  maxDias?: number;
};

export type ParamType =
  | string
  | {
      param: string;
      type: "date_range" | "text" | "bool" | "selector";
      options?: DashboardFilterOption[];
      defaultValue?: string;
      fecha?: OpcionesFecha;
    };

/** Same closed set the calendar filter offers, so both name a type alike. */
const SERVICE_TYPE_OPTIONS = SERVICE_TYPES.map((code) => ({
  value: code,
  label: serviceTypeLabel(code),
}));

function kanban_params(searchbarDict: I18nRecord): ParamType[] {
  return [
    setParam("service", "text"),
    setParam(
      "serviceType",
      "selector",
      SERVICE_TYPE_OPTIONS,
      DEFAULT_SERVICE_TYPE
    ),
    setParam("licensePlate", "text"),
    setParam("driverId", "text"),
    setParam("carrierId", "text"),
    setParam("origin", "text"),
    setParam("destination", "text"),
    setParam("customer", "text"),
    setParam("originType", "selector", [
      { value: "INTERNAL", label: tr("internal", searchbarDict) },
      { value: "EXTERNAL", label: tr("external", searchbarDict) },
    ]),
    setParam("date_range", "date_range"),
  ];
}

/**
 * Calendar search params. Deliberately not a copy of `kanban_params`: the
 * calendar searches the service blob stored on a booking, which holds different
 * fields than an ECM task.
 *
 * - `originType` has no equivalent on the stored service.
 * - `date_range` is redundant — the calendar's own date axis is the date filter.
 * - driver/carrier are absent because the blob stores resource *UUIDs*
 *   (`assignedDriver`, `assignedCarrier`), not the RUTs the kanban searches.
 *   Only `licensePlate` survives, because `assignedTruckExternalId` really is
 *   the plate (`cami_matricula`).
 *
 * `assignment` is calendar-only: it finds services that are planned but not yet
 * crewed, which is the whole point of searching the calendar.
 */
function calendar_params(searchbarDict: I18nRecord): ParamType[] {
  return [
    setParam("service", "text"),
    setParam("customer", "text"),
    setParam("origin", "text"),
    setParam("destination", "text"),
    setParam("licensePlate", "text"),
    setParam("tipoViaje", "selector", [
      { value: "Sider", label: "Sider" },
      { value: "Doble Sider", label: "Doble Sider" },
      { value: "Rampla", label: "Rampla" },
    ]),
    setParam("assignment", "selector", [
      { value: "unassigned", label: tr("unassigned", searchbarDict) },
      { value: "partial", label: tr("partial", searchbarDict) },
      { value: "assigned", label: tr("assigned", searchbarDict) },
    ]),
  ];
}

const where_is_my_load_params: ParamType[] = [
  setParam("expeditionCode", "text"),
  setParam("expeditionNumber", "text"),
];

const collaborators_management_params: ParamType[] = [
  setParam("name", "text"),
  setParam("rut", "text"),
];

function storytelling_params(storyDict: I18nRecord): ParamType[] {
  return [
    setParam("name", "text"),
    setParam(
      "artifactType",
      "selector",
      STORY_KINDS.map((kind) => ({
        value: kind,
        label: trDynamic(`kind.${kind}`, storyDict),
      }))
    ),
    setParam("createdAt", "date_range"),
  ];
}

/**
 * The symptoms filters without a column in the symptoms table, in a bar over
 * the page (`SYMPTOMS_PAST_LIST`). The level, plate, symptom, trip, date and
 * treatment state are filtered from the table's headers
 * (`useSymptomTableFilters`), in the same URL parameters. The list as cards has
 * all of them in a panel of its own, and no bar.
 */
function symptoms_params(searchbarDict: I18nRecord): ParamType[] {
  return [
    // "Todos" is the badge's own first entry, which writes `FILTER_ANY`.
    setParam(
      OPERATOR_PARAM,
      "selector",
      [
        { value: "required", label: tr("operator_required", searchbarDict) },
        { value: "none", label: tr("operator_none", searchbarDict) },
      ],
      DEFAULT_OPERATOR_FILTER
    ),
    setParam("driver_id", "text"),
    setParam("carrier_id", "text"),
    setParam("origin", "text"),
    setParam("destination", "text"),
  ];
}

function setParam(
  param: ParamType,
  type: "date_range" | "text" | "bool" | "selector",
  options?: DashboardFilterOption[],
  defaultValue?: string
) {
  return { param, type, options, defaultValue } as ParamType;
}

export function getNavegationParams(dict: I18nRecord, size: number) {
  const searchbarDict = dict.searchbar as I18nRecord;
  const kanban = kanban_params(searchbarDict);
  const calendar = calendar_params(searchbarDict);
  const storytelling = storytelling_params(dict.storytelling as I18nRecord);

  return {
    finished: getParamsFixed(kanban, dict),
    shipping: getParamsFixed(kanban, dict),
    delivery: getParamsFixed(kanban, dict),
    planning: getParamsFixed(kanban, dict),
    mytasks: getParamsFixed(kanban, dict),
    // Synthetic key — see `resolveSection` in section-filter-bar-controller.
    // Not a path segment, so `/calendar` (the landing page) stays bar-less.
    "calendar-planning": getParamsFixed(calendar, dict),
    "trips-board": getParamsFixed([setParam("q", "text")], dict),
    "trips-finished": getParamsFixed(
      [setParam("q", "text"), setParam("date_range", "date_range")],
      dict
    ),
    "where-is-my-load": getParamsFixed(
      where_is_my_load_params,
      dict,
      size > 0,
      true
    ),
    symptoms: getParamsFixed(symptoms_params(searchbarDict), dict),
    // patente y rango (con hora) juntos abren Histórico en el mapa
    "geographic-view": getParamsFixed(
      [
        setParam("licensePlate", "text"),
        {
          param: "date_range",
          type: "date_range",
          fecha: {
            conHora: true,
            rangos: RANGOS_HISTORICO,
            maxDias: MAX_DIAS_HISTORICO,
          },
        },
      ],
      dict
    ),
    "collaborators-management": getParamsFixed(
      collaborators_management_params,
      dict,
      true
    ),
    storytelling: getParamsFixed(storytelling, dict),
  };
}

function getParamsFixed(
  params: ParamType[],
  dict: I18nRecord,
  shouldExist: boolean = true,
  unique: boolean = false
) {
  if (!shouldExist) {
    return null;
  }

  return params.map((param) => {
    const paramKey = typeof param === "string" ? param : param.param;
    const paramType = typeof param === "string" ? "text" : param.type;

    return {
      label: trDynamic(paramKey, dict.searchbar as I18nRecord),
      param: {
        key: paramKey,
        type: paramType,
      },
      unique,
      options: typeof param === "string" ? undefined : param.options,
      defaultValue: typeof param === "string" ? undefined : param.defaultValue,
      fecha: typeof param === "string" ? undefined : param.fecha,
    };
  });
}
