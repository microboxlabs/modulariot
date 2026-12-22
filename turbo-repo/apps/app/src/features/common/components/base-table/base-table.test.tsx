import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import BaseTable, { columnMinWidth, type BaseTableColumn } from "./base-table";

interface Cargo {
  id: string;
  name: string;
  status: string;
  weight: number | null;
}

const onOpen = vi.fn();

const columns: BaseTableColumn<Cargo>[] = [
  {
    key: "name",
    label: "Nombre",
    value: (c) => c.name,
    render: (c) => (
      <button type="button" onClick={() => onOpen(c.id)}>
        {c.name}
      </button>
    ),
    filter: "search",
  },
  { key: "status", label: "Estado", value: (c) => c.status, filter: "options" },
  {
    key: "weight",
    label: "Peso",
    value: (c) => c.weight,
    render: (c) => (c.weight == null ? undefined : `${c.weight} kg`),
  },
];

const cargo: Cargo[] = [
  { id: "a", name: "Camión A", status: "Pendiente", weight: 1.5 },
  { id: "b", name: "Camión B", status: "Entregada", weight: 1.25 },
  { id: "c", name: "Camión C", status: "Entregada", weight: null },
];

const show = (props: Partial<Parameters<typeof BaseTable<Cargo>>[0]> = {}) =>
  render(
    <BaseTable
      label="Cargas"
      columns={columns}
      rows={cargo}
      rowKey={(c) => c.id}
      dictionary={es}
      emptyLabel="Sin cargas"
      {...props}
    />
  );

const names = () =>
  screen
    .queryAllByRole("button", { name: /^Camión/ })
    .map((b) => b.textContent);

describe("columnMinWidth", () => {
  it("fits half the name, the sort arrow and the filter's icon", () => {
    const plain = { sortable: false, selectBox: false };
    // "Responsable": 6 of 11 letters.
    expect(
      columnMinWidth({ label: "Responsable", filter: "options" }, plain)
    ).toBe(18 + 22 + 42 + 26 + 30);
    expect(
      columnMinWidth(
        { label: "Id", header: () => null },
        { sortable: true, selectBox: true }
      )
    ).toBe(18 + 22 + 21 + 14 + 26 + 30 + 26);
  });
});

describe("BaseTable", () => {
  beforeEach(() => onOpen.mockClear());

  it("renders cells with their content, and a dash without a value", () => {
    show();
    expect(screen.getByText("1.5 kg")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Camión B" }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it.each([
    ["without rows", { rows: [] }, "Sin cargas"],
    ["after an error", { rows: [], error: "boom" }, /boom/],
  ])("keeps its columns %s", (_, props, text) => {
    show(props);
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("keeps its columns while loading, without saying it is empty", () => {
    show({ rows: [], loading: true });
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
    expect(screen.queryByText("Sin cargas")).toBeNull();
  });

  it("shows the page's own content when it has no rows", () => {
    show({ rows: [], emptyContent: <p>Todo en orden</p> });
    expect(screen.getByText("Todo en orden")).toBeInTheDocument();
    expect(screen.queryByText("Sin cargas")).not.toBeInTheDocument();
  });

  it.each([{ loading: true }, { error: "sin red" }])(
    "leaves that content out with %o",
    (state) => {
      show({ rows: [], emptyContent: <p>Todo en orden</p>, ...state });
      expect(screen.queryByText("Todo en orden")).not.toBeInTheDocument();
    }
  );

  it("searches in a column's own header, whatever the accents", () => {
    show();
    const search = screen.getByRole("searchbox", { name: "Buscar por nombre" });
    expect(search).toHaveAttribute("placeholder", "Nombre");
    fireEvent.change(search, { target: { value: "camion b" } });
    expect(names()).toEqual(["Camión B"]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(names()).toEqual([]);
    expect(
      screen.getByText("Ninguna fila coincide con los filtros")
    ).toBeInTheDocument();
  });

  it("filters by the values a column has, and clears", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Filtrar por estado" }));
    fireEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "Entregada" })
    );
    expect(names()).toEqual(["Camión B", "Camión C"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Quitar filtro" }));
    expect(names()).toHaveLength(3);
  });

  it("sorts by a column's value, then backwards, then as it came", () => {
    show();
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Ordenar por peso");
    expect(names()).toEqual(["Camión B", "Camión A", "Camión C"]);
    click("Ordenado por peso, ascendente");
    expect(names()).toEqual(["Camión A", "Camión B", "Camión C"]);
    click("Ordenado por peso, descendente");
    expect(names()).toEqual(["Camión A", "Camión B", "Camión C"]);
  });
});

describe("BaseTable with striped", () => {
  const rowOf = (text: string) => screen.getByText(text).closest("tr");

  it("shades every other row, and only with the option", () => {
    const { unmount } = show({ striped: true });
    expect(rowOf("Camión A")?.className).not.toContain("bg-gray-100/60");
    expect(rowOf("Camión B")?.className).toContain("bg-gray-100/60");
    unmount();
    show();
    expect(rowOf("Camión B")?.className).not.toContain("bg-gray-100/60");
  });

  it("opens a row's detail under it, in its row's shade", () => {
    show({
      striped: true,
      rowDetail: (c) => (c.id === "b" ? <p>Detalle de B</p> : null),
    });
    const detail = rowOf("Detalle de B");
    expect(detail?.previousElementSibling).toBe(rowOf("Camión B"));
    expect(detail?.className).toContain("bg-gray-100/60");
    expect(screen.queryByText("Detalle de A")).toBeNull();
  });
});

describe("BaseTable with remote filters", () => {
  const remoteFilters = {
    search: { name: "B" },
    options: {},
    dates: {},
  };

  it("shows the rows as given and hands the filters to the page", () => {
    const onFiltersChange = vi.fn();
    show({ remote: { filters: remoteFilters, onFiltersChange } });
    // The server filtered them: all three show, though "B" is typed.
    expect(names()).toHaveLength(3);
    expect(screen.getByRole("searchbox")).toHaveValue("B");
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "C" },
    });
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({ search: { name: "C" } })
    );
  });

  it("does not sort, since the server orders the rows", () => {
    show({ remote: { filters: remoteFilters, onFiltersChange: vi.fn() } });
    expect(
      screen.queryByRole("button", { name: /Ordenar por/ })
    ).not.toBeInTheDocument();
  });

  it("leaves it to the page to say why there are no rows", () => {
    show({
      rows: [],
      remote: { filters: remoteFilters, onFiltersChange: vi.fn() },
    });
    expect(screen.getByText("Sin cargas")).toBeInTheDocument();
  });

  it("offers fixed options with their names", () => {
    const onFiltersChange = vi.fn();
    render(
      <BaseTable
        label="Cargas"
        columns={[
          {
            ...columns[1],
            options: [{ value: "2", label: "Entregada hoy" }],
          },
        ]}
        rows={cargo}
        rowKey={(c) => c.id}
        dictionary={es}
        remote={{
          filters: { search: {}, options: {}, dates: {} },
          onFiltersChange,
        }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Filtrar por estado" }));
    fireEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "Entregada hoy" })
    );
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({ options: { status: ["2"] } })
    );
  });
});

describe("BaseTable as an endless list", () => {
  let seen: (visible: boolean) => void = () => {};
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          seen = (visible) =>
            callback(
              [{ isIntersecting: visible } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver
            );
        }
        observe() {}
        disconnect() {}
      }
    );
  });

  it("asks for more when its last row comes into view", () => {
    const onEndReached = vi.fn();
    show({ onEndReached });
    seen(false);
    expect(onEndReached).not.toHaveBeenCalled();
    seen(true);
    expect(onEndReached).toHaveBeenCalledOnce();
  });

  it("observes the last row again after an error with unchanged data", () => {
    const onEndReached = vi.fn();
    const onVisibleRowsChange = vi.fn();
    const { rerender } = show({ onEndReached, onVisibleRowsChange });
    const initial = seen;
    const table = (error: string | null) => (
      <BaseTable
        label="Cargas"
        rows={cargo}
        columns={[...columns]}
        rowKey={(r) => r.id}
        dictionary={es}
        onEndReached={onEndReached}
        onVisibleRowsChange={onVisibleRowsChange}
        error={error}
      />
    );
    rerender(table("Error"));
    rerender(table(null));
    expect(seen).not.toBe(initial);
    seen(true);
    expect(onEndReached).toHaveBeenCalledOnce();
    expect(onVisibleRowsChange).toHaveBeenCalledOnce();
  });

  it("shows placeholders under the rows while more load", () => {
    const { container } = show({ onEndReached: vi.fn(), loadingMore: true });
    expect(names()).toHaveLength(3);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(9);
  });

  it("gives a row its own look", () => {
    show({ rowClassName: (c) => (c.id === "a" ? "!bg-black" : undefined) });
    expect(screen.getByText("Pendiente").closest("tr")?.className).toContain(
      "!bg-black"
    );
  });

  it("tints a row with its own style", () => {
    show({
      rowStyle: (c) => (c.id === "a" ? { backgroundColor: "red" } : undefined),
    });
    expect(
      screen.getByText("Pendiente").closest("tr")?.style.backgroundColor
    ).toBe("red");
  });

  it("follows a row's link from a click on the row, not on its buttons", () => {
    show({
      columns: columns.slice(1),
      rowLink: (c) => ({
        href: `/cargo/${c.id}`,
        target: "_self",
        label: c.name,
      }),
      actions: {
        label: "Acciones",
        render: (c) => <button type="button">Editar {c.id}</button>,
      },
    });
    const link = screen.getByRole("link", { name: "Camión A" });
    expect(link).toHaveAttribute("href", "/cargo/a");
    const follow = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", follow);
    fireEvent.click(screen.getByText("1.5 kg"));
    expect(follow).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Editar a" }));
    expect(follow).toHaveBeenCalledOnce();
  });

  it("keeps normal clicks separate from selection and controls", () => {
    const onRowClick = vi.fn();
    const onChange = vi.fn();
    show({ selection: { selected: new Set(), onChange }, onRowClick });
    fireEvent.click(screen.getByText("Pendiente"));
    fireEvent.click(screen.getByText("Camión A"));
    fireEvent.click(screen.getByText("Pendiente"), { ctrlKey: true });
    expect(onRowClick).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(new Set(["a"]));
  });

  it("keeps a custom cell link outside the row link", () => {
    const { container } = show({
      columns: [
        { ...columns[0], render: (c) => <a href="#custom">{c.name}</a> },
      ],
      rowLink: (c) => ({ href: "/cargo/" + c.id, target: "_self" }),
    });
    expect(container.querySelector("a a")).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(6);
  });

  it("adds a column with each row's actions", () => {
    show({
      actions: {
        label: "Acciones",
        render: (c) => <button type="button">Editar {c.id}</button>,
      },
    });
    expect(screen.getByText("Acciones")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Editar c" })
    ).toBeInTheDocument();
  });

  it("opens the right-click menu on the row clicked", () => {
    const onSelect = vi.fn();
    const items = vi.fn(() => [{ key: "open", label: "Abrir", onSelect }]);
    show({ contextMenu: { label: () => "Menú", items } });
    fireEvent.contextMenu(screen.getByText("Pendiente"));
    expect(items).toHaveBeenCalledWith([cargo[0]], cargo[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Abrir" }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("leaves the browser's menu when there is nothing to offer", () => {
    show({ contextMenu: { label: () => "Menú", items: () => [] } });
    expect(fireEvent.contextMenu(screen.getByText("Pendiente"))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("tells the page which rows it shows", () => {
    const onVisibleRowsChange = vi.fn();
    show({ onVisibleRowsChange });
    expect(onVisibleRowsChange).toHaveBeenLastCalledWith(cargo);
  });

  it("puts a resize handle between columns, not after the last", () => {
    show({ resizing: { handleLabel: (column) => `Ajustar ${column}` } });
    expect(
      screen.getByRole("button", { name: "Ajustar Nombre" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ajustar Estado" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajustar Peso" })).toBeNull();
  });

  it("selects rows with their box, Ctrl/⌘ and Shift, and all from the header", () => {
    let selected: ReadonlySet<string> = new Set();
    const onChange = vi.fn((next: ReadonlySet<string>) => {
      selected = next;
    });
    const { rerender } = show({ selection: { selected, onChange } });
    const again = () =>
      rerender(
        <BaseTable
          label="Cargas"
          columns={columns}
          rows={cargo}
          rowKey={(c) => c.id}
          dictionary={es}
          selection={{ selected, onChange }}
        />
      );
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect([...selected]).toEqual(["a"]);
    again();
    fireEvent.click(screen.getByText("Pendiente"), { shiftKey: false });
    expect([...selected]).toEqual(["a"]);
    fireEvent.click(screen.getAllByText("Entregada")[1], { shiftKey: true });
    expect([...selected].sort()).toEqual(["a", "b", "c"]);
    again();
    fireEvent.click(screen.getAllByText("Entregada")[0], { metaKey: true });
    expect([...selected].sort()).toEqual(["a", "c"]);
    again();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect([...selected].sort()).toEqual(["a", "b", "c"]);
    again();
    expect(screen.getAllByRole("row")[1]).toHaveAttribute(
      "aria-selected",
      "true"
    );
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(selected.size).toBe(0);
  });

  it("opens the menu on the whole selection from a selected row", () => {
    const items = vi.fn(() => [
      { key: "all", label: "Todas", onSelect: vi.fn() },
    ]);
    show({
      selection: { selected: new Set(["a", "c"]), onChange: vi.fn() },
      contextMenu: { label: (rows) => `${rows.length} filas`, items },
    });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Camión A" },
    });
    fireEvent.contextMenu(screen.getByText("Pendiente"));
    expect(items).toHaveBeenLastCalledWith([cargo[0], cargo[2]], cargo[0]);
    expect(screen.getByRole("menu", { name: "2 filas" })).toBeInTheDocument();
  });

  it("opens a row's link on a plain click even with selection on", () => {
    show({
      columns: columns.slice(1),
      selection: { selected: new Set(), onChange: vi.fn() },
      rowLink: (c) => ({ href: `/cargo/${c.id}`, target: "_self" }),
    });
    const link = screen.getAllByRole("link")[0];
    const follow = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", follow);
    fireEvent.click(screen.getByText("1.5 kg"));
    expect(follow).toHaveBeenCalledOnce();
  });

  it("keeps resized columns at least as wide as their header needs", () => {
    const width = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockReturnValue(900);
    show({
      resizing: {
        savedWidths: { name: 30, status: 300 },
        handleLabel: (column) => `Ajustar ${column}`,
      },
      selection: { selected: new Set(), onChange: vi.fn() },
    });
    width.mockRestore();
    const [name, status] = screen.getAllByRole("columnheader");
    // Half its name, its sort arrow, its magnifier, its count and the box.
    expect(name?.style.width).toBe("157px");
    expect(status?.style.width).toBe("300px");
  });
});

describe("BaseTable with a row click", () => {
  it("calls it for the row, but not for a control inside it", () => {
    const onRowClick = vi.fn();
    show({
      onRowClick,
      actions: { label: "Acciones", render: () => <button>Quitar</button> },
    });
    fireEvent.click(screen.getByText("1.25 kg"));
    expect(onRowClick).toHaveBeenCalledWith(cargo[1]);
    fireEvent.click(screen.getAllByRole("button", { name: "Quitar" })[0]);
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });
});

describe("BaseTable with column widths", () => {
  it("gives each column its width, in a fixed layout", () => {
    show({ columnWidths: ["50%", "25%", "25%"] });
    const heads = screen.getAllByRole("columnheader");
    expect(heads[0]).toHaveStyle({ width: "50%" });
    expect(heads[2]).toHaveStyle({ width: "25%" });
    expect(screen.getByRole("table")).toHaveClass("table-fixed");
  });
});

describe("BaseTable without its box", () => {
  it("draws no border or background of its own", () => {
    const { container } = show({ bare: true });
    expect(container.firstElementChild?.className).not.toContain("border");
  });
});

describe("BaseTable sections", () => {
  const sectioned = (stickyFirstColumn = false) =>
    render(
      <BaseTable
        label="Cargas"
        columns={columns}
        rows={cargo}
        rowKey={(c) => c.id}
        dictionary={es as never}
        groups={{ of: (c) => c.status, label: (status) => `— ${status}` }}
        stickyFirstColumn={stickyFirstColumn}
      />
    );

  it("opens each run of rows with its section's heading, once", () => {
    sectioned();
    expect(screen.getAllByText("— Pendiente")).toHaveLength(1);
    expect(screen.getAllByText("— Entregada")).toHaveLength(1);
    const headings = screen.getAllByRole("rowheader");
    expect(headings.map((h) => h.textContent)).toEqual([
      "— Pendiente",
      "— Entregada",
    ]);
  });

  it("holds the first column on the left, with a line after it", () => {
    sectioned(true);
    const header = screen.getByRole("columnheader", { name: "Nombre" });
    expect(header.className).toContain("sticky");
    expect(header.className).toContain("border-r");
  });
});
