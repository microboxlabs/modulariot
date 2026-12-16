// @vitest-environment jsdom
import { useRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTableColumnWidths } from "./use-table-column-widths";
const columns = [{ key: "first" }, { key: "second" }, { key: "last" }];
const measure = () => {};
function Host({
  editable = false,
  onCommit = () => {},
  savedWidths,
  columns: currentColumns = columns,
  minColumnWidth,
}: {
  readonly minColumnWidth?: (index: number) => number;
  readonly columns?: typeof columns;
  readonly editable?: boolean;
  readonly onCommit?: (w: Record<string, number>) => void;
  readonly savedWidths?: Record<string, number>;
}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const headerRowRef = useRef<HTMLTableRowElement>(null);
  const controls = useTableColumnWidths({
    columns: currentColumns,
    savedWidths,
    tableRef,
    headerRowRef,
    hasActions: false,
    editable,
    onCommit,
    measureStickyOffsets: measure,
    minColumnWidth,
  });
  return (
    <>
      <table ref={tableRef} style={{ tableLayout: "fixed", width: "100%" }}>
        <colgroup>
          {columns.map((c, i) => (
            <col
              key={c.key}
              ref={(el) => {
                controls.colRefs.current[i] = el;
              }}
              style={{ width: controls.columnWidths[i] ?? undefined }}
            />
          ))}
        </colgroup>
        <thead>
          <tr ref={headerRowRef}>
            {columns.map((c, i) => (
              <th
                key={c.key}
                ref={(el) => {
                  controls.thRefs.current[i] = el;
                }}
              >
                <button
                  type="button"
                  onMouseDown={(e) => controls.handleResizeMouseDown(e, i)}
                  onDoubleClick={() => controls.autoFitColumn(i)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") controls.resizeColumnBy(i, 10);
                    if (e.key === "ArrowLeft") controls.resizeColumnBy(i, -10);
                  }}
                >
                  {c.key}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {columns.map((c) => (
              <td key={c.key}>{c.key}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <output>{JSON.stringify(controls.columnWidths)}</output>
    </>
  );
}
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return this.tagName === "TABLE"
        ? 500
        : Number.parseFloat(this.style.width) || 100;
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.style.cursor = "";
  document.body.style.userSelect = "";
});
it("persists only once on completed edit-mode resize, excluding the filling last column", () => {
  const onCommit = vi.fn();
  render(<Host editable onCommit={onCommit} />);
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), {
    clientX: 10,
  });
  fireEvent.mouseMove(document, { clientX: 60 });
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.mouseUp(document, { clientX: 60 });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 150, second: 100 });
  expect(document.body.style.cursor).toBe("");
});
it("keeps viewer resizing local and restores previous document styles after unmount", () => {
  const onCommit = vi.fn();
  const view = render(<Host onCommit={onCommit} />);
  document.body.style.cursor = "wait";
  document.body.style.userSelect = "text";
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), {
    clientX: 10,
  });
  fireEvent.mouseUp(document, { clientX: 60 });
  expect(onCommit).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toContain("150");
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), {
    clientX: 10,
  });
  view.unmount();
  expect(document.body.style.cursor).toBe("wait");
  expect(document.body.style.userSelect).toBe("text");
  fireEvent.mouseUp(document, { clientX: 90 });
  expect(onCommit).not.toHaveBeenCalled();
});
it("restores saved widths after undo and ignores nonfinite saved values", () => {
  const view = render(<Host savedWidths={{ first: 160, second: Infinity }} />);
  expect(screen.getByRole("status").textContent).toBe("[160,100,null]");
  view.rerender(<Host savedWidths={{ first: 120, second: 140 }} />);
  expect(screen.getByRole("status").textContent).toBe("[120,140,null]");
});

it("preserves the host inline layout when measuring and auto-fitting", () => {
  const onCommit = vi.fn();
  render(<Host editable onCommit={onCommit} savedWidths={{ first: 160 }} />);
  const table = screen.getByRole("table");
  expect(table.style.tableLayout).toBe("fixed");
  expect(table.style.width).toBe("100%");
  fireEvent.doubleClick(screen.getByRole("button", { name: "first" }));
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 100, second: 100 });
  expect(table.style.tableLayout).toBe("fixed");
  expect(table.style.width).toBe("100%");
});

it("keeps an active drag across equivalent host column arrays", () => {
  const onCommit = vi.fn();
  const view = render(
    <Host
      editable
      onCommit={onCommit}
      columns={columns.map((c) => ({ ...c }))}
    />,
  );
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), {
    clientX: 10,
  });
  fireEvent.mouseMove(document, { clientX: 30 });
  view.rerender(
    <Host
      editable
      onCommit={onCommit}
      columns={columns.map((c) => ({ ...c }))}
    />,
  );
  fireEvent.mouseMove(document, { clientX: 60 });
  fireEvent.mouseUp(document, { clientX: 60 });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 150, second: 100 });
});
it("reserves space for the final column before scaling wide content", () => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return this.tagName === "TABLE" ? 500 : 300;
    },
  );
  render(<Host />);
  expect(screen.getByRole("status").textContent).toBe("[210,210,null]");
});

it("converts screen drag distance to column units inside a scaled dashboard", () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 50,
    height: 20,
    left: 0,
    top: 0,
    right: 50,
    bottom: 20,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const onCommit = vi.fn();
  render(<Host editable onCommit={onCommit} />);
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), {
    clientX: 10,
  });
  fireEvent.mouseUp(document, { clientX: 60 });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 200, second: 100 });
});

it("stops a drag at the column's own minimum instead of going under it", () => {
  const onCommit = vi.fn();
  render(
    <Host editable onCommit={onCommit} minColumnWidth={(index) => (index === 0 ? 90 : 0)} />,
  );
  const first = screen.getByRole("button", { name: "first" });
  fireEvent.mouseDown(first, { clientX: 100 });
  fireEvent.mouseMove(document, { clientX: 20 });
  // While dragging, the column is never drawn under its minimum.
  expect(document.querySelector("col")?.style.width).toBe("90px");
  fireEvent.mouseUp(document, { clientX: 20 });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 90, second: 100 });
});

it("keeps the 80px drag floor for tables without minimums", () => {
  const onCommit = vi.fn();
  render(<Host editable onCommit={onCommit} />);
  fireEvent.mouseDown(screen.getByRole("button", { name: "first" }), { clientX: 100 });
  fireEvent.mouseUp(document, { clientX: 0 });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 80, second: 100 });
});

it("applies minimums to saved and measured widths even when both fit", () => {
  render(
    <Host
      savedWidths={{ first: 70 }}
      minColumnWidth={(index) => [90, 120, 100][index] ?? 0}
    />,
  );
  expect(screen.getByRole("status").textContent).toBe("[90,120,null]");
});

it("redistributes the remaining space after reserving the last column and a fixed minimum", () => {
  render(
    <Host
      savedWidths={{ first: 200, second: 200 }}
      minColumnWidth={(index) => [80, 180, 200][index] ?? 0}
    />,
  );
  expect(screen.getByRole("status").textContent).toBe("[120,180,null]");
});

it("keeps the 80px reserve when the last minimum is smaller", () => {
  render(
    <Host
      savedWidths={{ first: 300, second: 300 }}
      minColumnWidth={() => 75}
    />,
  );
  expect(screen.getByRole("status").textContent).toBe("[210,210,null]");
});

it("lets the table scroll when the minimums exceed the available width", () => {
  render(<Host minColumnWidth={() => 180} />);
  expect(screen.getByRole("status").textContent).toBe("[180,180,null]");
  expect(screen.getByRole("table").style.minWidth).toBe("540px");
});

it("keeps the last column flexible above its minimum after an arrow key", () => {
  const onCommit = vi.fn();
  render(
    <Host
      editable
      onCommit={onCommit}
      savedWidths={{ second: 295 }}
      minColumnWidth={(index) => (index === 0 ? 95 : 100)}
    />,
  );
  const first = screen.getByRole("button", { name: "first" });
  fireEvent.keyDown(first, { key: "ArrowRight" });
  expect(screen.getByRole("table").style.minWidth).toBe("505px");
  expect(onCommit).toHaveBeenLastCalledWith({ first: 110, second: 295 });
  fireEvent.keyDown(first, { key: "ArrowLeft" });
  fireEvent.keyDown(first, { key: "ArrowLeft" });
  expect(screen.getByRole("table").style.minWidth).toBe("490px");
  expect(onCommit).toHaveBeenLastCalledWith({ first: 95, second: 295 });
});

it("auto-fits to at least the minimum and leaves room for the last column", () => {
  const onCommit = vi.fn();
  render(
    <Host
      editable
      onCommit={onCommit}
      savedWidths={{ first: 200 }}
      minColumnWidth={() => 125}
    />,
  );
  fireEvent.doubleClick(screen.getByRole("button", { name: "first" }));
  expect(onCommit).toHaveBeenCalledExactlyOnceWith({ first: 125, second: 125 });
  expect(screen.getByRole("table").style.minWidth).toBe("375px");
});
