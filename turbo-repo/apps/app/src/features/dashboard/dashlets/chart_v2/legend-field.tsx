"use client";

/**
 * Chart v2's legend: the switch that shows it and, while it is shown, the
 * side of the chart it sits on and where it lines up along that side. Both
 * are small fixed choices, so segmented controls in labeled rows, as the
 * series' settings.
 */
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { SettingsToggleRow } from "../common/settings-fields";
import {
  FieldRow,
  SETTINGS_WELL_CLASS as WELL_CLASS,
} from "../common/settings-layout";
import type { LegendAlign, LegendPosition } from "./dashlet";

const KEY = "dashboard.dashlets.chart_v2";

const POSITIONS: readonly LegendPosition[] = ["top", "bottom", "left", "right"];
const ALIGNS: readonly LegendAlign[] = ["start", "center", "end"];

/** An alignment's name for the side's direction: left…right or top…bottom. */
const ALIGN_LABEL: Record<
  "horizontal" | "vertical",
  Record<LegendAlign, string>
> = {
  horizontal: {
    start: "legendAlignLeft",
    center: "legendAlignCenter",
    end: "legendAlignRight",
  },
  vertical: {
    start: "legendAlignTop",
    center: "legendAlignCenter",
    end: "legendAlignBottom",
  },
};

const POSITION_LABEL: Record<LegendPosition, string> = {
  top: "legendTop",
  bottom: "legendBottom",
  left: "legendLeft",
  right: "legendRight",
};

export function LegendField({
  show,
  onShowChange,
  position,
  onPositionChange,
  align,
  onAlignChange,
  canPlace = true,
  dictionary,
}: Readonly<{
  show: boolean;
  onShowChange: (show: boolean) => void;
  position: LegendPosition;
  onPositionChange: (position: LegendPosition) => void;
  align: LegendAlign;
  onAlignChange: (align: LegendAlign) => void;
  /** False where the chart has no legend to place (a gauge). */
  canPlace?: boolean;
  dictionary: I18nRecord;
}>) {
  const t = (key: string) => trDynamic(`${KEY}.${key}`, dictionary);
  const direction =
    position === "left" || position === "right" ? "vertical" : "horizontal";

  return (
    // One element, so the drawer's search shows or hides the legend whole.
    <div className="space-y-2">
      <SettingsToggleRow
        label={tr("dashboard.settings.showLegend", dictionary)}
        checked={show}
        onChange={onShowChange}
      />
      {show && canPlace && (
        <>
          <FieldRow label={t("legendPosition")}>
            <SegmentedControl
              kind="radio"
              size="sm"
              fill
              label={t("legendPosition")}
              value={position}
              onChange={onPositionChange}
              className={WELL_CLASS}
              options={POSITIONS.map((key) => ({
                key,
                label: t(POSITION_LABEL[key]),
              }))}
            />
          </FieldRow>
          <FieldRow label={t("legendAlign")}>
            <SegmentedControl
              kind="radio"
              size="sm"
              fill
              label={t("legendAlign")}
              value={align}
              onChange={onAlignChange}
              className={WELL_CLASS}
              options={ALIGNS.map((key) => ({
                key,
                label: t(ALIGN_LABEL[direction][key]),
              }))}
            />
          </FieldRow>
        </>
      )}
    </div>
  );
}
