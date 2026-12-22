import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import { NO_TABLE_FILTERS } from "@/features/common/components/base-table/visible-rows";
import type { SymptomTableQuery } from "../hooks/use-symptom-names";
import SymptomsFilterPanel from "./symptoms-filter-panel";

function filterKeys(onlyWithoutColumn: boolean) {
  const { container } = render(
    <SymptomsFilterPanel
      dict={es}
      rows={[]}
      filters={NO_TABLE_FILTERS}
      onFiltersChange={vi.fn()}
      symptomNames={[]}
      query={{ icu_code: "" } as SymptomTableQuery}
      onlyWithoutColumn={onlyWithoutColumn}
    />
  );
  return [...container.querySelectorAll("[data-focus-key]")].map((element) =>
    element.getAttribute("data-focus-key")
  );
}

describe("SymptomsFilterPanel", () => {
  beforeEach(() => localStorage.clear());

  it("has every filter over the cards", () => {
    expect(filterKeys(false)).toEqual(
      expect.arrayContaining(["symptom", "treatment", "created", "operator"])
    );
  });

  it("has only the filters without a column over the table", () => {
    const keys = filterKeys(true);
    expect(keys).toContain("operator");
    for (const key of ["symptom", "treatment", "created"]) {
      expect(keys).not.toContain(key);
    }
    expect(
      screen.queryByText(es.symptoms.list.created)
    ).not.toBeInTheDocument();
  });
});
