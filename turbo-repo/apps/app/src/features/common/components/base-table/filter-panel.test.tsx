import { fireEvent, render, screen, within } from "@testing-library/react";
import { HiOutlineUser } from "react-icons/hi2";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { BaseTableColumn } from "./base-table";
import { FilterPanel } from "./filter-panel";
import { NO_TABLE_FILTERS, type TableFilters } from "./visible-rows";

interface Row {
  name: string;
  status: string;
}
const columns: BaseTableColumn<Row>[] = [
  { key: "status", label: "Estado", value: (r) => r.status, filter: "options" },
  { key: "name", label: "Nombre", value: (r) => r.name, filter: "search" },
  { key: "note", label: "Nota", value: () => "" },
];

function show(
  filters: TableFilters = NO_TABLE_FILTERS,
  resting?: Record<string, string[]>
) {
  const onFiltersChange = vi.fn();
  const view = render(
    <FilterPanel
      label="Filtros de cargas"
      storageKey="test.filters"
      columns={columns}
      groups={[
        { id: "case", label: "Caso", keys: ["status", "note"] },
        { id: "find", label: "Buscar", keys: ["name"] },
      ]}
      icons={{ name: HiOutlineUser }}
      resting={resting}
      rows={[]}
      filters={filters}
      onFiltersChange={onFiltersChange}
      dictionary={es}
    />
  );
  return { ...view, onFiltersChange };
}

const clearAll = () => screen.getByRole("button", { name: "Quitar filtros" });
/** Not there at all with nothing to clear. */
const noClearAll = () =>
  expect(screen.queryByRole("button", { name: "Quitar filtros" })).toBeNull();

describe("FilterPanel", () => {
  beforeEach(() => localStorage.clear());

  it("compares defaults by membership, including commas", () => {
    const defaults = { status: ["A", "B"] };
    const { unmount } = show(
      { ...NO_TABLE_FILTERS, options: { status: ["B", "A"] } },
      defaults
    );
    noClearAll();
    unmount();
    show({ ...NO_TABLE_FILTERS, options: { status: ["A,B"] } }, defaults);
    expect(clearAll()).toBeEnabled();
  });

  it("says how many filters are applied, and closes and stays closed", () => {
    const { unmount } = show({
      search: { name: "a" },
      options: { status: ["open"] },
      dates: {},
    });
    const title = screen.getByRole("button", { name: "Filtros" });
    // Not in the title: it grew with the count and moved what follows.
    expect(title).not.toHaveTextContent("aplicados");
    expect(screen.getByText("2 aplicados")).toBeInTheDocument();
    expect(title).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(title);
    expect(screen.queryByRole("group", { name: "Caso" })).toBeNull();
    // Still there to clear them without opening it.
    expect(clearAll()).toBeEnabled();
    unmount();
    show();
    expect(screen.getByRole("button", { name: "Filtros" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByText("Sin filtros aplicados")).toBeInTheDocument();
  });

  it("puts each filter in its group", () => {
    show();
    const [first, second] = screen.getAllByRole("group");
    expect(first).toHaveAccessibleName("Caso");
    expect(first).toHaveTextContent("Estado");
    expect(first).not.toHaveTextContent("Nota");
    expect(second).toHaveAccessibleName("Buscar");
    expect(within(second).getByPlaceholderText("Nombre")).toBeInTheDocument();
  });

  it("clears the filters it shows, and leaves the others", () => {
    const { onFiltersChange } = show({
      search: { name: "a", other: "b" },
      options: {},
      dates: {},
    });
    expect(clearAll()).toBeEnabled();
    fireEvent.click(clearAll());
    expect(onFiltersChange).toHaveBeenCalledWith({
      search: { name: "", other: "b" },
      options: { status: [] },
      dates: {},
    });
  });

  it("shows a menu default but has nothing to clear, and goes back to it", () => {
    const resting = { status: ["open"] };
    const { unmount } = show(
      { ...NO_TABLE_FILTERS, options: { status: ["open"] } },
      resting
    );
    noClearAll();
    // Its default still filters, so it shows what it has chosen.
    expect(
      screen.getByRole("button", { name: "Filtrar por estado" })
    ).toHaveTextContent("1");
    unmount();
    const { onFiltersChange } = show(
      { ...NO_TABLE_FILTERS, options: { status: ["closed"] } },
      resting
    );
    fireEvent.click(clearAll());
    expect(onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({ options: resting })
    );
  });

  it("looks off with nothing chosen, even when its default has a choice", () => {
    // Cleared below its default: every row, so not blue, though it counts.
    show(
      { ...NO_TABLE_FILTERS, options: { status: [] } },
      { status: ["open"] }
    );
    const boton = screen.getByRole("button", { name: "Filtrar por estado" });
    expect(boton.className).not.toContain("border-blue-500");
    expect(clearAll()).toBeInTheDocument();
  });
});
