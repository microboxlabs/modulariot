"use client";
import { useEffect, useRef } from "react";

/** A click (or right-click) on one data point of the chart: a bar, a slice, a dot. */
export interface ChartPointEvent {
  readonly kind: "click" | "contextmenu";
  /** The source row the point was drawn from, when the engine can tell. */
  readonly rowIndex?: number;
  readonly seriesName?: string;
  /** The point's category or slice name. */
  readonly name?: string;
  readonly value?: unknown;
  /** Where it happened, in viewport coordinates. */
  readonly clientX: number;
  readonly clientY: number;
  /** Ctrl, Cmd or Shift was held: open in a new tab. */
  readonly newTab: boolean;
}

export interface ChartEngine<Option> {
  /** Replace the previous options/data; do not retain series omitted by the new option. */
  update: (option: Option) => void;
  resize: () => void;
  dispose: () => void;
  hideTooltip?: () => void;
  /** Report clicks and right-clicks on data points; returns the unsubscribe. */
  onPoint?: (listener: (event: ChartPointEvent) => void) => () => void;
}
export interface ChartEngineViewProps<Option> {
  /** Keep factory identity stable. A new factory disposes and recreates the engine. */
  createEngine: (element: HTMLDivElement) => ChartEngine<Option>;
  option: Option;
  ariaLabel: string;
  /** Called when a data point is clicked or right-clicked (engines with `onPoint`). */
  onPoint?: (event: ChartPointEvent) => void;
}

/** Host engine bridge with deterministic update and cleanup, including Strict Mode. */
export function ChartEngineView<Option>({
  createEngine,
  option,
  ariaLabel,
  onPoint,
}: Readonly<ChartEngineViewProps<Option>>) {
  const elementRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ChartEngine<Option> | null>(null);
  // The latest handler, so a new callback never recreates the engine.
  const onPointRef = useRef(onPoint);
  onPointRef.current = onPoint;
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const engine = createEngine(element);
    engineRef.current = engine;
    let active = true;
    const resize = () => {
      if (active) engine.resize();
    };
    const hostWindow = element.ownerDocument.defaultView;
    const observer = globalThis.ResizeObserver
      ? new ResizeObserver(resize)
      : undefined;
    if (observer) observer.observe(element);
    else hostWindow?.addEventListener("resize", resize);
    const unsubscribe = engine.onPoint?.((event) =>
      onPointRef.current?.(event),
    );
    return () => {
      active = false;
      unsubscribe?.();
      observer?.disconnect();
      hostWindow?.removeEventListener("resize", resize);
      if (engineRef.current === engine) engineRef.current = null;
      engine.dispose();
    };
  }, [createEngine]);
  useEffect(() => {
    engineRef.current?.update(option);
  }, [createEngine, option]);
  return (
    <>
      <div
        ref={elementRef}
        className="miot-chart-engine"
        aria-hidden="true"
        onPointerLeave={() => engineRef.current?.hideTooltip?.()}
      />
      {ariaLabel && <span className="miot-sr-only">{ariaLabel}</span>}
    </>
  );
}
