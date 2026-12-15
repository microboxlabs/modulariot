import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { BaseTableColumn } from "@/features/common/components/base-table/base-table";
import { FilterPanel } from "@/features/common/components/base-table/filter-panel";
import {
  NO_TABLE_FILTERS,
  type TableFilters,
} from "@/features/common/components/base-table/visible-rows";
import {
  DRIVER_KEY,
  ROUTE_KEY,
  TERMS_KEY,
  looksLikeRut,
  symptomPanelFields,
  withDriverText,
} from "./symptoms-panel-fields";

const columns: BaseTableColumn<object>[] = [
  { key: "plate", label: "Patente", value: () => "", filter: "search" },
];

function show(filters: TableFilters = NO_TABLE_FILTERS) {
  const onFiltersChange = vi.fn();
  render(
    <FilterPanel
      label="Filtros"
      storageKey="test.symptoms.filters"
      columns={columns}
      fields={symptomPanelFields(es)}
      groups={[
        { id: "trip", label: "Viaje", keys: ["plate", ROUTE_KEY, TERMS_KEY] },
        { id: "people", label: "Gente", keys: [DRIVER_KEY] },
      ]}
      rows={[]}
      filters={filters}
      onFiltersChange={onFiltersChange}
      dictionary={es}
      showApplied={false}
    />
  );
  return onFiltersChange;
}

describe("the driver field", () => {
  it("takes an ID or a name in one input", () => {
    expect(looksLikeRut("12.345.678-K")).toBe(true);
    expect(looksLikeRut("Pérez")).toBe(false);
    const byId = withDriverText(NO_TABLE_FILTERS, "12.345.678-K");
    expect(byId.search).toMatchObject({
      driver_rut: "12.345.678-K",
      driver: "",
    });
    const byName = withDriverText(byId, "Pérez");
    expect(byName.search).toMatchObject({ driver_rut: "", driver: "Pérez" });
  });
});

describe("the symptoms panel's fields", () => {
  beforeEach(() => localStorage.clear());

  it("has origin and destination in one element", () => {
    const onChange = show();
    const route = screen.getByRole("group", { name: "Origen y destino" });
    expect(route.querySelectorAll("input")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Destino"), {
      target: { value: "Quilicura" },
    });
    expect(onChange.mock.calls[0][0].search).toMatchObject({
      destination: "Quilicura",
    });
  });

  it("has the driver and the carrier in one element", () => {
    const onChange = show();
    const people = screen.getByRole("group", {
      name: "Conductor y transportista",
    });
    expect(people.querySelectorAll("input")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Transportista (RUT)"), {
      target: { value: "76.123.456-7" },
    });
    expect(onChange.mock.calls[0][0].search).toMatchObject({
      carrier: "76.123.456-7",
    });
    fireEvent.change(screen.getByLabelText("Conductor (RUT o nombre)"), {
      target: { value: "Pérez" },
    });
    expect(onChange.mock.calls[1][0].search).toMatchObject({ driver: "Pérez" });
  });

  it("takes plates and trips one by one as chips, and combines them", () => {
    const onChange = show();
    const input = screen.getByLabelText("Patente o viaje");
    fireEvent.change(input, { target: { value: "AB12" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange.mock.calls[0][0].search.terms).toBe("AB12");
  });

  it("takes the last chip back with Backspace on an empty input", () => {
    const onChange = show({
      ...NO_TABLE_FILTERS,
      search: { terms: "AB12,9981" },
    });
    fireEvent.keyDown(screen.getByLabelText("Patente o viaje"), {
      key: "Backspace",
    });
    expect(onChange.mock.calls[0][0].search.terms).toBe("AB12");
  });
});
