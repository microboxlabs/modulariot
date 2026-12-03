"use client";

/**
 * Chart v2's family choice and its list of series, laid out like the
 * dashboards' permissions list: a bordered list under a small header with the
 * count, one item per series (its color, name and a remove button on top,
 * then one labeled row per setting), and a dashed button that adds one.
 *
 * Small fixed choices (family, type, Y axis) are segmented controls; only
 * open-ended ones (a column) are dropdowns: the settings' SettingsSelect.
 */
import type { ComponentProps, FC } from "react";
import { ToggleSwitch } from "flowbite-react";
import { HiOutlineChartBar } from "react-icons/hi2";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { AdvancedColorPicker } from "@/features/common/components/advanced-color-picker";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { HbInlineInput } from "../common/settings-fields";
import { DeleteItemButton } from "../common/delete-item-button";
import { SettingsSelect } from "../common/settings-select";
import {
  ChoiceField,
  FieldRow,
  SETTINGS_WELL_CLASS as WELL_CLASS,
  SettingsList,
} from "../common/settings-layout";
import { CHART_ICON } from "../chart/chart-type-picker";
import type {
  ChartFamily,
  RepresentationConfig,
  RepresentationType,
} from "./dashlet";

type Icon = FC<ComponentProps<"svg">>;
type YAxis = "left" | "right";

const KEY = "dashboard.dashlets.chart_v2";

const FAMILIES: readonly {
  key: ChartFamily;
  label: string;
  desc: string;
  icon: Icon;
}[] = [
  {
    key: "cartesian",
    label: "familyCartesian",
    desc: "familyCartesianDesc",
    icon: HiOutlineChartBar,
  },
  {
    key: "pie",
    label: "familyPie",
    desc: "familyPieDesc",
    icon: CHART_ICON.pie,
  },
  {
    key: "gauge",
    label: "familyGauge",
    desc: "familyGaugeDesc",
    icon: CHART_ICON.gauge,
  },
];

const TYPES: readonly { key: RepresentationType; label: string; icon: Icon }[] =
  [
    {
      key: "line",
      label: "dashboard.dashlets.chart.typeLine",
      icon: CHART_ICON.line,
    },
    {
      key: "bar",
      label: "dashboard.dashlets.chart.typeBar",
      icon: CHART_ICON.bar,
    },
    {
      key: "scatter",
      label: "dashboard.dashlets.chart.typeScatter",
      icon: CHART_ICON.scatter,
    },
  ];

// ============================================================================
// Family
// ============================================================================

/** Cartesian / Pie / Gauge, with what the chosen one does under it. */
export function ChartFamilyField({
  value,
  onChange,
  dictionary,
}: Readonly<{
  value: ChartFamily;
  onChange: (family: ChartFamily) => void;
  dictionary: I18nRecord;
}>) {
  const label = trDynamic(`${KEY}.chartFamily`, dictionary);
  const active = FAMILIES.find((family) => family.key === value) ?? FAMILIES[0];
  return (
    <ChoiceField
      label={label}
      description={active && trDynamic(`${KEY}.${active.desc}`, dictionary)}
    >
      <SegmentedControl
        kind="radio"
        size="sm"
        fill
        label={label}
        value={value}
        onChange={onChange}
        className={WELL_CLASS}
        options={FAMILIES.map((family) => ({
          key: family.key,
          label: trDynamic(`${KEY}.${family.label}`, dictionary),
          icon: family.icon,
        }))}
      />
    </ChoiceField>
  );
}

// ============================================================================
// Series
// ============================================================================

export type SeriesItemConfig = RepresentationConfig & { _id: string };

/** The on/off settings a series' type has: smooth, stacked, value labels. */
function SeriesOptions({
  rep,
  onUpdate,
  dictionary,
}: Readonly<{
  rep: SeriesItemConfig;
  onUpdate: (patch: Partial<RepresentationConfig>) => void;
  dictionary: I18nRecord;
}>) {
  const options: {
    key: string;
    label: string;
    checked: boolean;
    patch: (v: boolean) => Partial<RepresentationConfig>;
  }[] = [];
  if (rep.type === "line") {
    options.push({
      key: "smooth",
      label: "repSmooth",
      checked: rep.smooth ?? false,
      patch: (v) => ({ smooth: v }),
    });
  }
  if (rep.type === "line" || rep.type === "bar") {
    options.push({
      key: "stacked",
      label: "repStacked",
      checked: rep.stacked ?? false,
      patch: (v) => ({ stacked: v }),
    });
  }
  if (rep.type === "bar") {
    options.push({
      key: "labels",
      label: "repShowLabels",
      checked: rep.showLabels ?? false,
      patch: (v) => ({ showLabels: v }),
    });
  }
  if (options.length === 0) return null;
  return (
    <FieldRow label={trDynamic(`${KEY}.fieldOptions`, dictionary)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {options.map((option) => (
          <label
            key={option.key}
            className="flex cursor-pointer items-center gap-2 text-xs text-gray-700 dark:text-gray-300"
          >
            <ToggleSwitch
              checked={option.checked}
              onChange={(v) => onUpdate(option.patch(v))}
              label=""
              sizing="sm"
            />
            {trDynamic(`${KEY}.${option.label}`, dictionary)}
          </label>
        ))}
      </div>
    </FieldRow>
  );
}

interface SeriesItemProps {
  rep: SeriesItemConfig;
  index: number;
  color: string;
  isCartesian: boolean;
  /** False for a pie: its slices are colored by category, not by series. */
  colorable?: boolean;
  canRemove: boolean;
  columnOptions: readonly string[];
  schemaSuggestions?: string[];
  dictionary: I18nRecord;
  onUpdate: (id: string, patch: Partial<RepresentationConfig>) => void;
  onRemove: (id: string) => void;
  onColor: (index: number, color: string) => void;
}

function SeriesItem({
  rep,
  index,
  color,
  isCartesian,
  colorable = true,
  canRemove,
  columnOptions,
  schemaSuggestions,
  dictionary,
  onUpdate,
  onRemove,
  onColor,
}: Readonly<SeriesItemProps>) {
  const t = (key: string) => trDynamic(`${KEY}.${key}`, dictionary);
  const title = trDynamic(`${KEY}.seriesTitle`, dictionary, {
    n: String(index + 1),
  });
  const update = (patch: Partial<RepresentationConfig>) =>
    onUpdate(rep._id, patch);
  const axis: YAxis = (rep.yAxisIndex ?? 0) === 1 ? "right" : "left";
  return (
    <li className="space-y-2.5 p-3">
      <div className="flex items-center gap-2.5">
        {colorable && (
          <AdvancedColorPicker
            value={color.replace(/^#/, "")}
            onChange={(c) => onColor(index, `#${c}`)}
            className={`h-8.5 w-8.5 shrink-0 ${WELL_CLASS}`}
            title={title}
          />
        )}
        {/* The series' name is its heading: one field that shows and edits
            it, falling back to its column, then to "Serie 1". */}
        <HbInlineInput
          value={rep.label}
          onChange={(label) => update({ label })}
          placeholder={rep.columnKey || title}
          aria-label={`${t("fieldName")} · ${title}`}
          className="min-w-0 flex-1"
          schemaSuggestions={schemaSuggestions}
        />
        {canRemove && (
          <DeleteItemButton
            onClick={() => onRemove(rep._id)}
            ariaLabel={t("removeRepresentation")}
          />
        )}
      </div>

      {isCartesian && (
        <FieldRow label={t("fieldType")}>
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={t("fieldType")}
            value={rep.type}
            onChange={(type) => update({ type })}
            className={WELL_CLASS}
            options={TYPES.map((type) => ({
              key: type.key,
              label: trDynamic(type.label, dictionary),
              icon: type.icon,
            }))}
          />
        </FieldRow>
      )}

      <FieldRow label={t("fieldColumn")}>
        <SettingsSelect
          ariaLabel={t("fieldColumn")}
          value={rep.columnKey}
          onChange={(columnKey) => update({ columnKey })}
          options={[
            { value: "", label: t("seriesNoColumn") },
            ...columnOptions.map((column) => ({ value: column, label: column })),
          ]}
        />
      </FieldRow>

      {isCartesian && (
        <FieldRow label={t("fieldAxis")}>
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={t("fieldAxis")}
            value={axis}
            onChange={(next) => {
              if (next !== axis) update({ yAxisIndex: next === "right" ? 1 : 0 });
            }}
            className={WELL_CLASS}
            options={[
              { key: "left", label: t("axisLeft") },
              { key: "right", label: t("axisRight") },
            ]}
          />
        </FieldRow>
      )}

      {isCartesian && (
        <SeriesOptions rep={rep} onUpdate={update} dictionary={dictionary} />
      )}
    </li>
  );
}

interface SeriesListProps extends Omit<
  SeriesItemProps,
  "rep" | "index" | "color" | "canRemove"
> {
  series: readonly SeriesItemConfig[];
  colors: readonly string[];
  /** Pie and gauge draw one series: no adding. */
  single: boolean;
  onAdd: () => void;
}

const DEFAULT_COLOR = "#5470c6";

export function SeriesList({
  series,
  colors,
  single,
  onAdd,
  ...item
}: Readonly<SeriesListProps>) {
  return (
    <SettingsList
      title={trDynamic(`${KEY}.representations`, item.dictionary)}
      count={series.length}
      addLabel={
        single
          ? undefined
          : trDynamic(`${KEY}.addRepresentation`, item.dictionary)
      }
      onAdd={onAdd}
    >
      {series.map((rep, index) => (
        <SeriesItem
          key={rep._id}
          rep={rep}
          index={index}
          color={colors[index] ?? DEFAULT_COLOR}
          canRemove={series.length > 1}
          {...item}
        />
      ))}
    </SettingsList>
  );
}
