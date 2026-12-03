// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RowAction } from "@microboxlabs/miot-dashboard-ui/core";
import type { ChartPointEvent } from "@microboxlabs/miot-dashboard-ui/react";
import {
  resolvePointActions,
  useChartClickActions,
} from "./chart-click-actions";
import { pointRowIndex } from "./chart-engine";

const rows = [
  { estado: "Aprobada", total: "30" },
  { estado: "Rechazada", total: "12" },
];
const detail: RowAction = {
  method: "goto",
  name: "Ver casos",
  link: "/app/es/dashboards/detalle?estado={{row.estado}}&desde={{filter.desde}}",
  target: "_self",
};
const search: RowAction = {
  method: "goto",
  name: "Buscar",
  link: "https://example.com/?q={{point.name}}",
  target: "_blank",
};
const click = (patch: Partial<ChartPointEvent> = {}): ChartPointEvent => ({
  kind: "click",
  rowIndex: 1,
  name: "Rechazada",
  value: 12,
  clientX: 10,
  clientY: 20,
  newTab: false,
  ...patch,
});

describe("resolvePointActions", () => {
  it("fills links from the clicked point's row, the point and the filters", () => {
    const items = resolvePointActions([detail, search], click(), rows, {
      desde: "2026-01",
    });
    expect(items.map((i) => i.href)).toEqual([
      "/app/es/dashboards/detalle?estado=Rechazada&desde=2026-01",
      "https://example.com/?q=Rechazada",
    ]);
  });

  it("drops empty and unsafe links", () => {
    const unsafe: RowAction = {
      ...detail,
      link: "javascript:alert({{row.total}})",
    };
    const empty: RowAction = { ...detail, link: "  " };
    expect(resolvePointActions([unsafe, empty], click(), rows, {})).toEqual([]);
  });

  it("encodes interpolated URL components and keeps dashboard filters available", () => {
    const action: RowAction = {
      ...detail,
      link: "/cases/{{row.estado}}?filter={{filter.desde}}&column={{row.filter}}&total={{multiply row.total 2}}#chart",
    };
    const [item] = resolvePointActions(
      [action],
      click({ rowIndex: 0 }),
      [{ estado: "A/B #1", filter: "A&B", total: "12" }],
      { desde: "x+y" }
    );
    expect(item?.href).toBe(
      "/cases/A%2FB%20%231?filter=x%2By&column=A%26B&total=24#chart"
    );
  });
});

describe("useChartClickActions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has no handler without actions", () => {
    const { result } = renderHook(() =>
      useChartClickActions({ actions: [], rows, filters: {}, menuLabel: "Más" })
    );
    expect(result.current.onPoint).toBeUndefined();
  });

  it("runs the first action on click, in a new tab when asked", () => {
    const assign = vi.fn();
    const open = vi.fn();
    vi.stubGlobal("location", { assign });
    vi.stubGlobal("open", open);
    const { result } = renderHook(() =>
      useChartClickActions({
        actions: [detail, search],
        rows,
        filters: {},
        menuLabel: "Más",
      })
    );
    result.current.onPoint?.(click());
    expect(assign).toHaveBeenCalledWith(
      "/app/es/dashboards/detalle?estado=Rechazada&desde="
    );
    result.current.onPoint?.(click({ newTab: true }));
    expect(open).toHaveBeenCalledWith(
      "/app/es/dashboards/detalle?estado=Rechazada&desde=",
      "_blank",
      "noopener,noreferrer"
    );
  });

  it("never promotes the second action when the first does not resolve", () => {
    const assign = vi.fn();
    const open = vi.fn();
    vi.stubGlobal("location", { assign });
    vi.stubGlobal("open", open);
    const broken: RowAction = { ...detail, link: "javascript:void(0)" };
    const { result } = renderHook(() =>
      useChartClickActions({
        actions: [broken, search],
        rows,
        filters: {},
        menuLabel: "Más",
      })
    );
    result.current.onPoint?.(click());
    expect(assign).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("lists every action on right-click in the app's context menu", () => {
    const assign = vi.fn();
    const preventDefault = vi.fn();
    vi.stubGlobal("location", { assign });
    const { result } = renderHook(() =>
      useChartClickActions({
        actions: [detail, search],
        rows,
        filters: {},
        menuLabel: "Más",
      })
    );
    expect(result.current.menu).toBeNull();
    act(() =>
      result.current.onPoint?.(click({ kind: "contextmenu", preventDefault }))
    );
    expect(preventDefault).toHaveBeenCalledOnce();
    render(<>{result.current.menu}</>);
    const menu = screen.getByRole("menu", { name: "Más" });
    const entries = within(menu).getAllByRole("menuitem");
    expect(entries.map((e) => e.textContent)).toEqual(["Ver casos", "Buscar"]);
    fireEvent.click(entries[0]!);
    expect(assign).toHaveBeenCalledWith(
      "/app/es/dashboards/detalle?estado=Rechazada&desde="
    );
  });

  it("leaves the native context menu available if no link is usable", () => {
    const preventDefault = vi.fn();
    const { result } = renderHook(() =>
      useChartClickActions({
        actions: [{ ...detail, link: "{{row.missing}}" }],
        rows,
        filters: {},
        menuLabel: "Más",
      })
    );
    result.current.onPoint?.(click({ kind: "contextmenu", preventDefault }));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(result.current.menu).toBeNull();
  });
});

describe("pointRowIndex", () => {
  it("reads a pie slice's rowIndex, a scatter dot's third value, else the data index", () => {
    expect(
      pointRowIndex({
        data: { name: "A", value: 1, rowIndex: 4 },
        value: 1,
        dataIndex: 0,
      })
    ).toBe(4);
    expect(
      pointRowIndex({ data: [0, 5, 3], value: [0, 5, 3], dataIndex: 0 })
    ).toBe(3);
    expect(
      pointRowIndex({
        data: { value: [0, 5, 2] },
        value: [0, 5, 2],
        dataIndex: 0,
      })
    ).toBe(2);
    expect(pointRowIndex({ data: 7, value: 7, dataIndex: 6 })).toBe(6);
  });
});
