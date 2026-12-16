import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DashletComponentProps } from "@/features/dashboard/dashlets/types";
import { Dashlet, rowTint } from "./dashlet";
import {
  dateFilter,
  numberFilter,
} from "@/features/dashboard/dashlets/common/table-column-filter";

const rows = [
  { truck: "FL-1", km: "9,000 km", status: "Crítico" },
  { truck: "FL-2", km: "47,400 km", status: "Medio" },
  { truck: "FL-3", km: "800 km", status: "Medio" },
];

function show(config: Record<string, unknown> = {}) {
  const widget = {
    id: "w1",
    type: "data_table_v2",
    config: {
      title: "Flota",
      dataMode: "static",
      rows,
      columns: [
        { key: "{{row.truck}}", label: "Camión", type: "text" },
        { key: "{{row.km}}", label: "KM", type: "text", dataType: "number" },
        { key: "{{row.status}}", label: "Estado", type: "badge" },
      ],
      sort: { enabled: true, columns: ["{{row.km}}"] },
      filter: { enabled: false, items: [] },
      ...config,
    },
  } as unknown as DashletComponentProps["widget"];
  const view = render(<Dashlet widget={widget} editMode={false} />);
  return (nextRows: Record<string, string>[]) =>
    view.rerender(
      <Dashlet
        widget={{ ...widget, config: { ...widget.config, rows: nextRows } }}
        editMode={false}
      />
    );
}

const trucks = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent);

describe("data_table_v2 on the base table", () => {
  it("renders the rows through the base table", () => {
    show();
    expect(screen.getByRole("table", { name: "Flota" })).toBeInTheDocument();
    expect(trucks()).toEqual(["FL-1", "FL-2", "FL-3"]);
    expect(screen.getByText("Crítico")).toHaveClass("miot-table-cell__badge");
  });

  it("sorts a number column by its number, not as text", () => {
    show();
    const kmHeader = screen.getAllByRole("columnheader")[1];
    fireEvent.click(within(kmHeader).getAllByRole("button")[0]);
    expect(trucks()).toEqual(["FL-3", "FL-1", "FL-2"]);
  });

  it("sorts scientific notation numerically", () => {
    show({
      rows: [
        { truck: "A", km: "1e3" },
        { truck: "B", km: "20" },
      ],
    });
    const km = screen.getByRole("columnheader", { name: "KM" });
    fireEvent.click(within(km).getAllByRole("button")[0]);
    expect(trucks()).toEqual(["B", "A"]);
  });

  it("opens the first row action on the first cell, as a link", () => {
    show({
      rowActions: [
        {
          name: "Ver",
          method: "goto",
          target: "_self",
          link: "/trucks/{{row.truck}}",
        },
      ],
    });
    expect(screen.getAllByRole("link")[0]).toHaveAttribute(
      "href",
      "/trucks/FL-1"
    );
  });
});

/** Opens a column's filter menu, from the capsule in its header. */
const openFilter = (column: string) =>
  fireEvent.click(
    within(screen.getByRole("columnheader", { name: column })).getByRole(
      "button",
      { name: /common\.table\.filter/ }
    )
  );

describe("data_table_v2 column filters, on the base table's capsules", () => {
  afterEach(() => vi.useRealTimers());

  it("filters a number column between two values, after typing stops", () => {
    vi.useFakeTimers();
    show();
    openFilter("KM");
    const menu = screen.getByRole("menu");
    fireEvent.change(within(menu).getByRole("combobox"), {
      target: { value: "between" },
    });
    const [min, max] = within(menu).getAllByRole("spinbutton");
    fireEvent.change(min, { target: { value: "1000" } });
    fireEvent.change(max, { target: { value: "10000" } });
    expect(trucks()).toEqual(["FL-1", "FL-2", "FL-3"]);
    act(() => vi.advanceTimersByTime(300));
    expect(trucks()).toEqual(["FL-1"]);
  });

  it("filters a number column over a value, and the capsule reads it", () => {
    vi.useFakeTimers();
    show();
    openFilter("KM");
    const menu = screen.getByRole("menu");
    fireEvent.change(within(menu).getByRole("combobox"), {
      target: { value: "gt" },
    });
    fireEvent.change(within(menu).getByRole("spinbutton"), {
      target: { value: "5000" },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(trucks()).toEqual(["FL-1", "FL-2"]);
    expect(
      within(screen.getByRole("columnheader", { name: "KM" })).getByText(
        "KM > 5000"
      )
    ).toBeInTheDocument();
  });

  it("keeps a number typed just before the menu closes", () => {
    vi.useFakeTimers();
    show();
    openFilter("KM");
    fireEvent.change(within(screen.getByRole("menu")).getByRole("spinbutton"), {
      target: { value: "800" },
    });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trucks()).toEqual(["FL-3"]);
  });

  it("picks among a list's values, counts what shows, and drops them from by the title", () => {
    show();
    expect(
      screen.getByText("dashboard.settings.totalItems")
    ).toBeInTheDocument();
    openFilter("Estado");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Medio" }));
    expect(trucks()).toEqual(["FL-2", "FL-3"]);
    // The count by the download button says some are hidden.
    expect(
      screen.getByText("dashboard.settings.shownOfTotalItems")
    ).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "Flota" });
    fireEvent.click(
      within(heading.parentElement!).getByRole("button", {
        name: /clearFilters/,
      })
    );
    expect(trucks()).toEqual(["FL-1", "FL-2", "FL-3"]);
    expect(within(heading.parentElement!).queryByRole("button")).toBeNull();
  });

  it("searches a text column with many values from its header", () => {
    vi.useFakeTimers();
    const many = Array.from({ length: 60 }, (_, index) => ({
      truck: `FL-${index + 1}`,
    }));
    show({
      rows: many,
      columns: [{ key: "{{row.truck}}", label: "Camión", type: "text" }],
      sort: { enabled: false, columns: [] },
    });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "FL-42" },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(trucks()).toEqual(["FL-42"]);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "FL-43" },
    });
    fireEvent.click(screen.getByRole("button", { name: /clearFilters/ }));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(trucks()).toHaveLength(60);
  });

  it("filters yes/no columns, one answer at a time", () => {
    show({
      rows: [
        { truck: "FL-1", active: "true" },
        { truck: "FL-2", active: "false" },
      ],
      columns: [
        { key: "{{row.truck}}", label: "Camión", type: "text" },
        {
          key: "{{row.active}}",
          label: "Activo",
          type: "text",
          dataType: "boolean",
        },
      ],
    });
    openFilter("Activo");
    fireEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /columnFilterNo$/ })
    );
    expect(trucks()).toEqual(["FL-2"]);
    fireEvent.click(
      screen.getByRole("menuitemcheckbox", { name: /columnFilterYes$/ })
    );
    expect(trucks()).toEqual(["FL-1"]);
  });
});

describe("data_table_v2 selection and right-click actions", () => {
  const withIds = rows.map((row, index) => ({ ...row, id: `T${index + 1}` }));

  it.each(["", "shared"])("isolates ambiguous IDs (%s) until refresh", (id) => {
    const refresh = show({
      rows: [
        { id, truck: "A" },
        { id, truck: "B" },
        { id: "unique", truck: "C" },
      ],
      selectionActions: { enabled: true, items: [] },
    });
    const selected = () => screen.getAllByRole("row", { selected: true });
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(selected()).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("checkbox")[3]);
    refresh([
      { id, truck: "D" },
      { id: "unique", truck: "C" },
    ]);
    expect(selected()).toHaveLength(1);
    expect(selected()[0]).toHaveTextContent("C");
  });

  it("has no boxes unless multiple selection is on", () => {
    show({ rows: withIds });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("offers the row's other actions on a right click, not the main one", () => {
    show({
      rows: withIds,
      rowActions: [
        { method: "goto", name: "Ver", target: "_self", link: "#ver" },
        {
          method: "goto",
          name: "Historial",
          target: "_blank",
          link: "https://example.com/h/{{row.truck}}",
        },
      ],
    });
    fireEvent.contextMenu(screen.getByText("FL-2", { selector: "span" }));
    expect(
      screen.getByRole("menuitem", { name: "Historial" })
    ).toBeInTheDocument();
    // The main action is the click's alone: it is not in the menu.
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent)
    ).toEqual(["Historial"]);
  });

  it("opens the same menu from the row's ⋮ as from a right click", () => {
    show({
      rows: withIds,
      rowActions: [
        { method: "goto", name: "Ver", target: "_self", link: "#ver" },
        { method: "goto", name: "Historial", target: "_blank", link: "#h" },
      ],
      actions: {
        enabled: true,
        items: [
          { name: "Mapa", target: "_blank", link: "#mapa/{{row.truck}}" },
        ],
      },
    });
    const entries = () =>
      screen.getAllByRole("menuitem").map((item) => item.textContent);
    fireEvent.contextMenu(screen.getByText("FL-2", { selector: "span" }));
    const fromRightClick = entries();
    expect(fromRightClick).toEqual(["Historial", "Mapa"]);
    fireEvent.keyDown(document, { key: "Escape" });
    const row = screen.getByText("FL-2", { selector: "span" }).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /moreActions/ }));
    expect(entries()).toEqual(fromRightClick);
    // Each entry shows its icon, as in the dashboards list.
    for (const item of screen.getAllByRole("menuitem")) {
      expect(item.querySelector("svg")).not.toBeNull();
    }
  });

  it("has no ⋮ on rows without actions", () => {
    show({ rows: withIds });
    expect(screen.queryByRole("button", { name: /moreActions/ })).toBeNull();
  });

  it("puts the selection's main action beside the title, built from all the selected rows", () => {
    const open = vi.spyOn(globalThis, "open").mockReturnValue(null);
    show({
      rows: withIds,
      selectionActions: {
        enabled: true,
        items: [
          {
            name: "Reporte",
            target: "_blank",
            link: 'https://example.com/r?ids={{join rows "id"}}&n={{count}}',
          },
          { name: "Exportar", target: "_blank", link: "https://example.com/x" },
        ],
      },
    });
    const heading = screen.getByRole("heading", { name: "Flota" });
    const bar = heading.parentElement!;
    // Nothing selected: no bar.
    expect(within(bar).queryByRole("button", { name: /Reporte/ })).toBeNull();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[1]);
    fireEvent.click(boxes[3]);
    // How many are selected joins the row count, not another counter.
    expect(bar).not.toHaveTextContent("selectedCount");
    expect(
      screen.getByText("dashboard.settings.selectedCount")
    ).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: /Reporte/ }));
    expect(open).toHaveBeenCalledWith(
      "https://example.com/r?ids=T1%2CT3&n=2",
      "_blank",
      "noopener,noreferrer"
    );
    // Its ⋮ and a right click on the selection offer the secondary ones.
    fireEvent.click(within(bar).getByRole("button", { name: /selectionMore/ }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent)
    ).toEqual(["Exportar"]);
    // A click elsewhere closes it, as a right click's press does.
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.contextMenu(screen.getByText("FL-3"));
    expect(
      screen.getByRole("menu", { name: /selectedRows/ })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent)
    ).toEqual(["Exportar"]);
    open.mockRestore();
  });

  it("keeps the selection on the same rows after sorting", () => {
    show({
      rows: withIds,
      selectionActions: { enabled: true, items: [] },
    });
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    const kmHeader = screen.getAllByRole("columnheader")[1];
    fireEvent.click(within(kmHeader).getAllByRole("button")[0]);
    const selectedRow = screen
      .getAllByRole("row")
      .find((row) => row.getAttribute("aria-selected") === "true");
    expect(within(selectedRow!).getByText("FL-1")).toBeInTheDocument();
  });
});

describe("date filters, by whole days as before", () => {
  it("keeps the picker's range as days, and gives it back", () => {
    const filter = dateFilter("{{row.seen}}", {
      from: "2026-02-01 00:00:00",
      to: "2026-03-31 23:59:59",
    });
    expect(filter?.value).toEqual(["2026-02-01", "2026-03-31"]);
    expect(dateFilter("{{row.seen}}", null)).toBeNull();
  });
});

describe("number filters", () => {
  it("leaves an open side of a range open", () => {
    expect(
      numberFilter("k", { operator: "between", first: "", second: "10" })?.value
    ).toEqual([-Number.MAX_VALUE, 10]);
    expect(
      numberFilter("k", { operator: "gt", first: "", second: "" })
    ).toBeNull();
  });
});

describe("rowTint", () => {
  it("tints named and hex colours, and ignores anything else", () => {
    expect(rowTint("red")?.backgroundColor).toContain("#ef4444");
    expect(rowTint("0ea5e9")?.backgroundColor).toContain("#0ea5e9");
    expect(rowTint("url(x)")).toBeUndefined();
    expect(rowTint(null)).toBeUndefined();
  });
});
