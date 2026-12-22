import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import { NO_TABLE_FILTERS } from "@/features/common/components/base-table/visible-rows";
import type { SymptomTableQuery } from "../hooks/use-symptom-names";
import SymptomsFilterPanel from "./symptoms-filter-panel";

function show(onlyWithoutColumn: boolean, search: Record<string, string> = {}) {
  const onFiltersChange = vi.fn();
  const { container } = render(
    <SymptomsFilterPanel
      dict={es}
      rows={[]}
      filters={{ ...NO_TABLE_FILTERS, search }}
      onFiltersChange={onFiltersChange}
      symptomNames={[]}
      query={{ icu_code: "" } as SymptomTableQuery}
      onlyWithoutColumn={onlyWithoutColumn}
    />
  );
  const keys = [...container.querySelectorAll("[data-focus-key]")].map(
    (element) => element.getAttribute("data-focus-key")
  );
  return { keys, onFiltersChange };
}

describe("SymptomsFilterPanel", () => {
  beforeEach(() => localStorage.clear());

  it("has every filter over the cards", () => {
    expect(show(false).keys).toEqual(
      expect.arrayContaining(["symptom", "treatment", "created", "operator"])
    );
  });

  it("has only the filters without a column over the table", () => {
    const { keys } = show(true);
    expect(keys).toContain("operator");
    for (const key of ["symptom", "treatment", "created"]) {
      expect(keys).not.toContain(key);
    }
    expect(
      screen.queryByText(es.symptoms.list.created)
    ).not.toBeInTheDocument();
  });

  it("takes any driver ID over the table, whose header has the name", () => {
    const { onFiltersChange } = show(true, { driver: "Juan" });
    const input = screen.getByLabelText(es.searchbar.driver_id);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "P1234567" } });
    expect(onFiltersChange.mock.lastCall?.[0].search).toEqual({
      driver: "Juan",
      driver_rut: "P1234567",
    });
  });
});
