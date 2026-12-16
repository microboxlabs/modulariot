"use client";
import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  useCallback,
  type RefObject,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
export interface WidthColumn {
  readonly key: string;
  readonly sticky?: boolean;
}
export interface TableColumnWidthsOptions {
  readonly columns: readonly WidthColumn[];
  readonly enabled?: boolean;
  readonly savedWidths?: Record<string, number>;
  readonly tableRef: RefObject<HTMLTableElement | null>;
  readonly headerRowRef: RefObject<HTMLTableRowElement | null>;
  readonly hasActions: boolean;
  readonly loading?: boolean;
  readonly error?: string | null;
  readonly editable?: boolean;
  readonly onCommit?: (widths: Record<string, number>) => void;
  readonly measureStickyOffsets: () => void;
  /**
   * The narrowest each column may get, by index: a drag, the arrow keys, an
   * auto-fit and fitting the table to its box all stop there, so a column is
   * never shown narrower than its header needs. Without it, 80px for a drag
   * or the keys and 40px when fitting.
   */
  readonly minColumnWidth?: (index: number) => number;
}
/** Overlay saved widths (by column key) onto measured widths (by index). */
function applySavedWidths(
  measured: (number | null)[],
  columns: readonly WidthColumn[],
  saved: Record<string, number> | undefined,
): (number | null)[] {
  if (!saved) return measured;
  const lastIdx = columns.length - 1;
  return measured.map((w, i) => {
    if (i === lastIdx) return null;
    const key = columns[i]?.key;
    const value =
      key !== undefined && Object.hasOwn(saved, key) ? saved[key] : undefined;
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? value
      : w;
  });
}

function fitColumnWidths(
  widths: (number | null)[],
  available: number,
  minimums: readonly number[] | undefined,
): (number | null)[] {
  const result = minimums
    ? widths.map((w, i) => (w == null ? null : Math.max(w, minimums[i] ?? 0)))
    : widths;
  let total = result.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  if (total <= available) return result;
  if (!minimums) {
    if (available <= 0) return widths;
    return widths.map((w) =>
      w == null ? null : Math.max(40, Math.round((w * available) / total)),
    );
  }

  // Allocate the columns that hit their minimum first, then scale the rest.
  const fixed = result.flatMap((width, index) =>
    width ? [{ index, width, min: minimums[index] ?? 0 }] : [],
  );
  fixed.sort((a, b) => b.min / b.width - a.min / a.width);
  for (const { index, width, min } of fixed) {
    const fitted = Math.max(min, Math.round((width * available) / total));
    result[index] = fitted;
    available -= fitted;
    total -= width;
  }
  return result;
}

/** Convert index-based widths into the key-based shape stored in config. */
function toColumnWidthRecord(
  widths: (number | null)[],
  columns: readonly WidthColumn[],
): Record<string, number> {
  const record: Record<string, number> = {};
  const lastIdx = columns.length - 1;
  columns.forEach((col, i) => {
    const w = widths[i];
    if (i !== lastIdx && w != null && Number.isFinite(w) && w > 0) {
      Object.defineProperty(record, col.key, {
        value: Math.round(w),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  });
  return record;
}

/**
 * True when the saved widths no longer match the widths on screen, e.g. after
 * undo/redo. A drag in edit mode saves the widths already shown, so it is false.
 */
function savedWidthsDiffer(
  widths: (number | null)[],
  columns: readonly WidthColumn[],
  saved: Record<string, number> | undefined,
): boolean {
  return (
    JSON.stringify(saved ?? {}) !==
    JSON.stringify(toColumnWidthRecord(widths, columns))
  );
}

/**
 * Drag-resize sizes the last column with inline styles React doesn't manage;
 * clear them so it fills the remaining space again after a re-measure.
 */
function clearColumnInlineWidth(table: HTMLTableElement, position: number) {
  const selector = `colgroup col:nth-child(${position}), thead th:nth-child(${position}), tbody td:nth-child(${position})`;
  table.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    el.style.width = "";
    el.style.minWidth = "";
    el.style.maxWidth = "";
  });
}

function captureWidths(table: HTMLTableElement) {
  const tableMinimum = table.style.minWidth;
  const entries = Array.from(
    table.querySelectorAll<HTMLElement>("col, th, td"),
    (element) => ({
      element,
      width: element.style.width,
      min: element.style.minWidth,
      max: element.style.maxWidth,
    }),
  );
  return () => {
    if (tableMinimum && !table.style.minWidth) table.style.minWidth = tableMinimum;
    entries.forEach(({ element, width, min, max }) => {
      element.style.width = width;
      element.style.minWidth = min;
      element.style.maxWidth = max;
    });
  };
}
function actionsWidth(row: HTMLTableRowElement | null, count: number, enabled: boolean) {
  return enabled ? ((row?.children[count] as HTMLElement | undefined)?.offsetWidth ?? 0) : 0;
}

export function useTableColumnWidths({
  columns,
  enabled = true,
  savedWidths,
  tableRef,
  headerRowRef,
  hasActions,
  loading,
  error,
  editable = false,
  onCommit,
  measureStickyOffsets,
  minColumnWidth,
}: TableColumnWidthsOptions) {
  const minimums = enabled && minColumnWidth
    ? columns.map((_, i) => Math.ceil(minColumnWidth(i)))
    : undefined;
  const minimumsRef = useRef(minimums);
  minimumsRef.current = minimums;

  const cancelDrag = useRef<(() => void) | undefined>(undefined);
  const [actionsColumnWidth, setActionsColumnWidth] = useState(0);
  const [columnWidths, setColumnWidths] = useState<(number | null)[]>([]);
  const thRefs = useRef<(HTMLTableCellElement | null)[]>([]);
  const colRefs = useRef<(HTMLTableColElement | null)[]>([]);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const columnWidthsRef = useRef(columnWidths);
  columnWidthsRef.current = columnWidths;
  const hasActionsRef = useRef(hasActions);
  hasActionsRef.current = hasActions;
  const savedWidthsRef = useRef(savedWidths);
  savedWidthsRef.current = savedWidths;
  // Re-measure when column keys/order or the saved widths change (undo/redo,
  // column edits), not only when the column count changes.
  const columnKeysSig = JSON.stringify([columns.map((c) => c.key), minimums]);
  useEffect(() => () => cancelDrag.current?.(), [columnKeysSig, loading, error, enabled]);
  const savedWidthsSig = JSON.stringify(savedWidths ?? {});
  const measuredKeysSigRef = useRef(columnKeysSig);
  const measuredSavedSigRef = useRef(savedWidthsSig);

  // Persist once per completed interaction (drag release / auto-fit), never
  // while dragging — and only in edit mode. In view mode the resize stays in
  // local state for this viewer. Read through a ref so the document-level
  // mouseup listener created at drag start always sees the latest config.
  const persistWidths = (widths: (number | null)[]) => {
    if (editable) onCommit?.(toColumnWidthRecord(widths, columnsRef.current));
  };
  const persistWidthsRef = useRef(persistWidths);
  persistWidthsRef.current = persistWidths;

  // Measure natural content widths (auto layout) and commit them so the table
  // can retain the host layout for all user interaction.
  // Temporarily overrides the host layout for measurement, then restores it.
  useLayoutEffect(() => {
    if (!enabled) return;
    const table = tableRef.current;
    const headerRow = headerRowRef.current;
    if (!table || !headerRow) return;
    const cols = columnsRef.current;
    setActionsColumnWidth(actionsWidth(headerRow, cols.length, hasActionsRef.current));
    if (!headerRow.children.length || !cols.length) return;

    // Clear stale ref-widths synchronously when the columns change so
    // measurement can proceed in this same layout pass without an extra render.
    const columnsChanged =
      columnWidthsRef.current.length !== cols.length ||
      measuredKeysSigRef.current !== columnKeysSig;
    // Only a change to the saved widths re-measures, so view-mode resizes
    // survive data refreshes.
    const savedChanged = measuredSavedSigRef.current !== savedWidthsSig;
    measuredKeysSigRef.current = columnKeysSig;
    measuredSavedSigRef.current = savedWidthsSig;
    if (columnsChanged) {
      columnWidthsRef.current = [];
      thRefs.current = [];
    } else if (
      savedChanged &&
      savedWidthsDiffer(columnWidthsRef.current, cols, savedWidthsRef.current)
    ) {
      columnWidthsRef.current = [];
    }

    if (!columnWidthsRef.current.every((w) => w === null)) return;

    const restoreWidths = captureWidths(table);
    cols.forEach((_, index) => clearColumnInlineWidth(table, index + 1));
    if (minimumsRef.current) table.style.minWidth = "";
    const containerWidth = table.offsetWidth;

    const previousLayout = table.style.tableLayout;
    const previousWidth = table.style.width;
    table.style.tableLayout = "auto";
    table.style.width = "max-content";
    table.getBoundingClientRect(); // force reflow in auto mode

    const cells = headerRow.children;
    const lastIdx = cols.length - 1;
    // Measure every data column except the last, which stays unconstrained
    // (null) so it fills whatever space is left — same rule drag-resize and
    // autoFitColumn already follow (see the block comment above).
    const measured = cols.map((_, i) =>
      i === lastIdx ? null : ((cells[i] as HTMLElement)?.offsetWidth ?? null),
    );
    // Saved widths win over measured ones; columns without a saved width
    // (e.g. newly added) keep their natural content width.
    const raw = applySavedWidths(measured, cols, savedWidthsRef.current);

    restoreWidths();
    table.style.tableLayout = previousLayout;
    table.style.width = previousWidth;

    // Account for the actions column so it doesn't eat into the last data column.
    const actionsW = actionsWidth(headerRow, cols.length, hasActionsRef.current);
    setActionsColumnWidth(actionsW);
    const lastReserve = Math.max(80, minimumsRef.current?.[lastIdx] ?? 0);
    const snapshot = fitColumnWidths(
      raw,
      containerWidth - actionsW - lastReserve,
      minimumsRef.current,
    );

    columnWidthsRef.current = snapshot;
    setColumnWidths(snapshot);
  }, [enabled, loading, error, hasActions, columns.length, columnKeysSig, savedWidthsSig]);

  // Fixed table layout ignores min-width on the flexible last column.
  const lastMinimum = minimums?.at(-1);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!enabled || !table || !lastMinimum || !columnWidths.length) return;
    const minimum = columnWidths.reduce<number>(
      (sum, width) => sum + (width ?? 0),
      actionsColumnWidth + lastMinimum,
    );
    const previous = table.style.minWidth;
    if (previous.endsWith("px") && Number.parseFloat(previous) >= minimum) return;
    table.style.minWidth = previous
      ? `max(${previous}, ${minimum}px)`
      : `${minimum}px`;
    const applied = table.style.minWidth;
    return () => {
      if (table.style.minWidth === applied) table.style.minWidth = previous;
    };
  }, [enabled, tableRef, loading, error, columnWidths, actionsColumnWidth, lastMinimum]);

  const handleResizeMouseDown = useCallback(
    (e: ReactMouseEvent | ReactPointerEvent, colIdx: number) => {
      if (e.button !== 0) return;
      const pointer = e.type === "pointerdown";
      const pointerId = "pointerId" in e ? e.pointerId : undefined;
      const moveEvent = pointer ? "pointermove" : "mousemove";
      const upEvent = pointer ? "pointerup" : "mouseup";
      e.preventDefault();
      e.stopPropagation();

      const colEl = colRefs.current[colIdx];
      const thEl = thRefs.current[colIdx];
      if (!colEl) return;

      cancelDrag.current?.();
      const restoreWidths = tableRef.current ? captureWidths(tableRef.current) : () => {};
      const startX = e.clientX;
      const startWidth = colEl.offsetWidth;
      const visualWidth = colEl.getBoundingClientRect().width;
      const scale =
        startWidth > 0 && visualWidth > 0 ? visualWidth / startWidth : 1;
      const widthAt = (clientX: number) =>
        Math.max(
          minimumsRef.current?.[colIdx] ?? 80,
          startWidth + (clientX - startX) / scale,
        );

      const doc = colEl.ownerDocument;
      const previousCursor = doc.body.style.cursor;
      const previousSelection = doc.body.style.userSelect;
      doc.body.style.cursor = "col-resize";
      doc.body.style.userSelect = "none";

      const applyWidth = (w: number) => {
        const table = tableRef.current;
        if (!table) return;
        const px = `${w}px`;
        colEl.style.width = px;
        colEl.style.minWidth = px;
        colEl.style.maxWidth = px;
        if (thEl) {
          thEl.style.width = px;
          thEl.style.minWidth = px;
          thEl.style.maxWidth = px;
        }
        table
          .querySelectorAll<HTMLTableCellElement>(
            `tbody tr td:nth-child(${colIdx + 1})`,
          )
          .forEach((td) => {
            td.style.width = px;
            td.style.minWidth = px;
            td.style.maxWidth = px;
          });

        // Keep the last column filling all remaining space.
        const lastIdx = columnsRef.current.length - 1;
        const lastColEl = colRefs.current[lastIdx];
        const lastThEl = thRefs.current[lastIdx];
        if (lastColEl && lastThEl) {
          const containerW =
            table.parentElement?.clientWidth ?? table.offsetWidth;
          const actionsW = actionsWidth(headerRowRef.current, columnsRef.current.length, hasActionsRef.current);
          let sumOthers = actionsW;
          colRefs.current.forEach((c, i) => {
            if (i === lastIdx) return;
            sumOthers +=
              i === colIdx ? w : Number.parseFloat(c?.style.width ?? "0") || 0;
          });
          const lastW = Math.max(
            minimumsRef.current?.[lastIdx] ?? 40,
            containerW - sumOthers,
          );
          if (minimumsRef.current) table.style.minWidth = "";
          const lastPx = `${lastW}px`;
          lastColEl.style.width = lastPx;
          lastColEl.style.minWidth = lastPx;
          lastColEl.style.maxWidth = lastPx;
          lastThEl.style.width = lastPx;
          lastThEl.style.minWidth = lastPx;
          lastThEl.style.maxWidth = lastPx;
          table
            .querySelectorAll<HTMLTableCellElement>(
              `tbody tr td:nth-child(${lastIdx + 1})`,
            )
            .forEach((td) => {
              td.style.width = lastPx;
              td.style.minWidth = lastPx;
              td.style.maxWidth = lastPx;
            });
        }

        if (columnsRef.current.some((c) => c.sticky)) {
          measureStickyOffsets();
        }
      };

      const onMouseMove = (ev: MouseEvent) => {
        if (pointer && "pointerId" in ev && ev.pointerId !== pointerId) return;
        applyWidth(widthAt(ev.clientX));
      };

      const onMouseUp = (ev: MouseEvent) => {
        if (pointer && "pointerId" in ev && ev.pointerId !== pointerId) return;
        finishDrag();
        const finalWidth = widthAt(ev.clientX);
        applyWidth(finalWidth);
        const next = [...columnWidthsRef.current];
        next[colIdx] = finalWidth;
        const lastIdx = columnsRef.current.length - 1;
        next[lastIdx] = null;
        restoreWidths();
        columnWidthsRef.current = next;
        setColumnWidths(next);

        // A click without movement changes nothing — don't save.
        if (finalWidth !== startWidth) persistWidthsRef.current(next);
      };

      const finishDrag = () => {
        doc.body.style.cursor = previousCursor;
        doc.body.style.userSelect = previousSelection;
        doc.removeEventListener(moveEvent, onMouseMove);
        doc.removeEventListener(upEvent, onMouseUp);
        doc.removeEventListener("pointercancel", onPointerCancel);
        doc.defaultView?.removeEventListener("blur", abortDrag);
        cancelDrag.current = undefined;
      };
      const abortDrag = () => {
        finishDrag();
        restoreWidths();
        measureStickyOffsets();
      };
      const onPointerCancel = (event: PointerEvent) => {
        if (event.pointerId === pointerId) abortDrag();
      };
      cancelDrag.current = abortDrag;
      doc.addEventListener(moveEvent, onMouseMove);
      doc.addEventListener(upEvent, onMouseUp);
      if (pointer) doc.addEventListener("pointercancel", onPointerCancel);
      doc.defaultView?.addEventListener("blur", abortDrag);
    },
    [measureStickyOffsets],
  );

  // Double-click a resize handle → auto-fit the column to its content width.
  const autoFitColumn = useCallback((colIdx: number) => {
    const colEl = colRefs.current[colIdx];
    const thEl = thRefs.current[colIdx];
    const table = tableRef.current;
    if (!colEl || !thEl || !table) return;

    const restoreWidths = captureWidths(table);

    // Clear all col widths + temp-switch to auto to measure content width.
    columnsRef.current.forEach((_, i) => {
      const col = colRefs.current[i];
      if (col) {
        col.style.width = "";
        col.style.minWidth = "";
        col.style.maxWidth = "";
      }
      const th = thRefs.current[i];
      if (th) {
        th.style.width = "";
        th.style.minWidth = "";
        th.style.maxWidth = "";
      }
      table
        .querySelectorAll<HTMLTableCellElement>(
          `tbody tr td:nth-child(${i + 1})`,
        )
        .forEach((td) => {
          td.style.width = "";
          td.style.minWidth = "";
          td.style.maxWidth = "";
        });
    });
    const previousLayout = table.style.tableLayout;
    const previousWidth = table.style.width;
    if (minimumsRef.current) table.style.minWidth = "";
    table.style.tableLayout = "auto";
    table.style.width = "max-content";
    table.getBoundingClientRect(); // force reflow
    const contentWidth = Math.max(
      minimumsRef.current?.[colIdx] ?? 0,
      thEl.offsetWidth,
    );

    restoreWidths();
    table.style.tableLayout = previousLayout;
    table.style.width = previousWidth;
    table.getBoundingClientRect(); // force reflow

    colEl.style.width = `${contentWidth}px`;

    if (columnWidthsRef.current.every((w) => w === null)) {
      const cols = columnsRef.current;
      const snapshot = cols.map((_, i): number | null => {
        if (i === cols.length - 1) return null;
        if (i === colIdx) return contentWidth;
        const col = colRefs.current[i];
        return col ? Number.parseFloat(col.style.width) || null : null;
      });
      columnWidthsRef.current = snapshot;
      setColumnWidths(snapshot);
      persistWidthsRef.current(snapshot);
    } else {
      const next = [...columnWidthsRef.current];
      next[colIdx] = contentWidth;
      columnWidthsRef.current = next;
      setColumnWidths(next);
      persistWidthsRef.current(next);
    }
  }, []);

  const resizeColumnBy = useCallback((colIdx: number, delta: number) => {
    const col = colRefs.current[colIdx];
    const table = tableRef.current;
    if (
      !col ||
      !table ||
      colIdx >= columnsRef.current.length - 1 ||
      !Number.isFinite(delta)
    )
      return;
    cancelDrag.current?.();
    const next = [...columnWidthsRef.current];
    next[colIdx] = Math.max(
      minimumsRef.current?.[colIdx] ?? 80,
      col.offsetWidth + delta,
    );
    next[columnsRef.current.length - 1] = null;
    columnWidthsRef.current = next;
    setColumnWidths(next);
    persistWidthsRef.current(next);
  }, []);

  return {
    actionsColumnWidth,
    handleResizePointerDown: handleResizeMouseDown,
    resizeColumnBy,
    columnWidths,
    thRefs,
    colRefs,
    handleResizeMouseDown,
    autoFitColumn,
  };
}
