import { init, type ECElementEvent, type EChartsOption } from "echarts";
import type { ChartEngine, ChartPointEvent } from "@microboxlabs/miot-dashboard-ui/react";

/**
 * The source row a point was drawn from: a pie slice carries `rowIndex`, a
 * mixed-chart scatter dot carries it third in its value, and bars and line
 * points are drawn one per row, in order.
 */
export function pointRowIndex(params: Pick<ECElementEvent, "data" | "value" | "dataIndex">): number | undefined {
  const data = params.data as { rowIndex?: unknown } | null | undefined;
  if (data && typeof data === "object" && typeof data.rowIndex === "number") return data.rowIndex;
  const value = Array.isArray(params.value) ? params.value : (data as { value?: unknown } | null)?.value;
  if (Array.isArray(value) && typeof value[2] === "number") return value[2];
  return typeof params.dataIndex === "number" ? params.dataIndex : undefined;
}

/** The app supplies ECharts; portable UI owns mount/update/resize/dispose timing. */
export function createDashboardChartEngine(element: HTMLDivElement): ChartEngine<EChartsOption> {
  const instance = init(element, undefined, { renderer: "canvas" });
  const hideTooltip = () => {
    instance.dispatchAction({ type: "hideTip" });
    instance.dispatchAction({ type: "downplay" });
  };
  instance.on("globalout", hideTooltip);
  return {
    update: (option) => { instance.setOption(option, { notMerge: true }); },
    resize: () => { instance.resize(); },
    dispose: () => { instance.dispose(); },
    hideTooltip,
    onPoint: (listener) => {
      const handle = (kind: ChartPointEvent["kind"]) => (params: ECElementEvent) => {
        if (params.componentType !== "series") return;
        const native = params.event?.event as MouseEvent | undefined;
        listener({
          kind,
          rowIndex: pointRowIndex(params),
          seriesName: params.seriesName,
          name: params.name,
          value: params.value,
          clientX: native?.clientX ?? 0,
          clientY: native?.clientY ?? 0,
          newTab: Boolean(native && (native.metaKey || native.ctrlKey || native.shiftKey)),
          preventDefault:
            kind === "contextmenu" && native
              ? () => native.preventDefault()
              : undefined,
        });
      };
      const onClick = handle("click");
      const onContextMenu = handle("contextmenu");
      instance.on("click", onClick);
      instance.on("contextmenu", onContextMenu);
      return () => {
        instance.off("click", onClick);
        instance.off("contextmenu", onContextMenu);
      };
    },
  };
}
