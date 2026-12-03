"use client";

/**
 * Drill-down from a chart: what clicking one of its points (a bar, a slice, a
 * dot) does, with the same actions as the tables' rows. The first action runs
 * on click (in a new tab with Ctrl, Cmd or Shift); right-click lists them all
 * in the app's one right-click menu (ContextMenu, as the dashboards list).
 *
 * Each action's link is a template filled from the clicked point: its source
 * row (`{{row.estado}}`), the point itself (`{{point.name}}`, `{{point.value}}`,
 * `{{point.series}}`) and the dashboard's filters (`{{filter.x}}`).
 */
import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  isSafeActionUrl,
  type RowAction,
} from "@microboxlabs/miot-dashboard-ui/core";
import type {
  ChartPointEvent,
  ResolvedContextItem,
} from "@microboxlabs/miot-dashboard-ui/react";
import { HiArrowRight, HiArrowTopRightOnSquare } from "react-icons/hi2";
import {
  ContextMenu,
  type ContextMenuItem,
} from "@/features/common/components/context-menu";
import { resolveHandlebarsUrl } from "./use-handlebars-templates";

/** An action that can run: it has a link that resolved to a safe URL. */
function isUsable(item: ResolvedContextItem): boolean {
  return (
    item.action.method === "goto" &&
    item.action.link.trim() !== "" &&
    isSafeActionUrl(item.href)
  );
}

/** The actions' links filled from the clicked point; only the usable ones. */
export function resolvePointActions(
  actions: readonly RowAction[],
  event: Pick<ChartPointEvent, "rowIndex" | "name" | "value" | "seriesName">,
  rows: readonly Record<string, string>[],
  filters: Record<string, unknown>
): ResolvedContextItem[] {
  const row =
    (event.rowIndex === undefined ? undefined : rows[event.rowIndex]) ?? {};
  const context = {
    ...row,
    filter: filters,
    row,
    point: {
      name: event.name ?? "",
      value: event.value ?? "",
      series: event.seriesName ?? "",
    },
  };
  return actions
    .map((action) => ({
      action,
      href: resolveHandlebarsUrl(action.link, context).trim(),
    }))
    .filter(isUsable);
}

/** A resolved action as an entry of the app's right-click menu. */
function toMenuItem(
  { action, href }: ResolvedContextItem,
  index: number
): ContextMenuItem {
  const newTab = action.target === "_blank";
  return {
    key: `${index}-${action.name}`,
    label: action.name || href,
    icon: newTab ? HiArrowTopRightOnSquare : HiArrowRight,
    onSelect: () => openLink(href, newTab),
  };
}

function openLink(href: string, newTab: boolean) {
  if (newTab) {
    globalThis.open(href, "_blank", "noopener,noreferrer");
    return;
  }
  globalThis.location.assign(href);
}

/**
 * The chart's point handler and the right-click menu it opens. Without
 * actions there is no handler, so the chart behaves as before.
 */
export function useChartClickActions({
  actions,
  rows,
  filters,
  menuLabel,
}: {
  actions: readonly RowAction[] | undefined;
  rows: readonly Record<string, string>[];
  filters: Record<string, unknown>;
  menuLabel: string;
}): { onPoint?: (event: ChartPointEvent) => void; menu: ReactNode } {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    items: ResolvedContextItem[];
  } | null>(null);
  // Stable, so the open menu does not resubscribe its listeners.
  const closeMenu = useCallback(() => setMenu(null), []);
  const hasActions = useMemo(
    () => (actions ?? []).some((action) => action.link.trim() !== ""),
    [actions]
  );
  const onPoint = useCallback(
    (event: ChartPointEvent) => {
      // The first action is the click's, even when it does not resolve: a
      // broken first action never promotes the next one to the click.
      const all = actions ?? [];
      const items = resolvePointActions(all, event, rows, filters);
      if (event.kind === "contextmenu") {
        if (items.length > 0) {
          event.preventDefault?.();
          setMenu({ x: event.clientX, y: event.clientY, items });
        }
        return;
      }
      const primary = items[0];
      if (!primary || primary.action !== all[0]) return;
      openLink(
        primary.href,
        event.newTab || primary.action.target === "_blank"
      );
    },
    [actions, rows, filters]
  );
  return {
    onPoint: hasActions ? onPoint : undefined,
    menu: menu && (
      <ContextMenu
        x={menu.x}
        y={menu.y}
        label={menuLabel}
        items={menu.items.map((item, index) => toMenuItem(item, index))}
        onClose={closeMenu}
      />
    ),
  };
}
