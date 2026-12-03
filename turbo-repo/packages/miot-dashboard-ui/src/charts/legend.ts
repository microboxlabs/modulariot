/** Where a chart's legend sits around the plot. */
export type ChartLegendPosition = "top" | "bottom" | "left" | "right";
/** Where the legend lines up along its side: its start, middle or end. */
export type ChartLegendAlign = "start" | "center" | "end";

export interface ChartLegendPlacement {
  legendPosition?: ChartLegendPosition;
  legendAlign?: ChartLegendAlign;
}

/** Height a horizontal legend takes (one row of items). */
export const LEGEND_ROW_HEIGHT = 28;
const LEGEND_SIDE_MIN = 72;
const LEGEND_SIDE_MAX = 180;
/** Marker, its gap and the legend's padding around a label. */
const LEGEND_ITEM_CHROME = 40;
const LEGEND_CHAR_WIDTH = 6.5;

const HORIZONTAL_ALIGN = {
  start: "left",
  center: "center",
  end: "right",
} as const;
const VERTICAL_ALIGN = {
  start: "top",
  center: "middle",
  end: "bottom",
} as const;

/**
 * The legend's ECharts placement for a side and an alignment. Defaults to the
 * bottom, centered, as charts drew it before they could be placed.
 */
export function legendPlacement({
  legendPosition = "bottom",
  legendAlign = "center",
}: ChartLegendPlacement) {
  if (legendPosition === "left" || legendPosition === "right") {
    return {
      type: "scroll" as const,
      orient: "vertical" as const,
      [legendPosition]: 0,
      top: VERTICAL_ALIGN[legendAlign],
    };
  }
  return {
    type: "scroll" as const,
    orient: "horizontal" as const,
    [legendPosition]: 0,
    left: HORIZONTAL_ALIGN[legendAlign],
  };
}

/**
 * Width a vertical legend takes, from its longest label, kept within
 * bounds (and a third of the chart when its width is known).
 */
export function legendSideWidth(labels: string[], containerWidth = 0): number {
  const longest = labels.reduce((max, label) => Math.max(max, label.length), 0);
  const wanted = Math.round(longest * LEGEND_CHAR_WIDTH + LEGEND_ITEM_CHROME);
  const max =
    containerWidth > 0
      ? Math.min(LEGEND_SIDE_MAX, Math.round(containerWidth / 3))
      : LEGEND_SIDE_MAX;
  return Math.min(max, Math.max(LEGEND_SIDE_MIN, wanted));
}

export function sideLegendTextStyle(width: number) {
  return width > 0
    ? {
        width: Math.max(1, width - LEGEND_ITEM_CHROME),
        overflow: "truncate" as const,
      }
    : undefined;
}
