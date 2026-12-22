import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_TABLE_FILTERS } from "@/features/common/components/base-table/visible-rows";
import {
  DEFAULT_OPERATOR_FILTER,
  OPERATOR_FILTER_KEY,
} from "../model/operator-filter";
import { symptomListKey, type SymptomListQuery } from "./use-symptom-list";
import {
  columnFilters,
  filtersFromParams,
  paramsWithFilters,
  useSymptomTableFilters,
} from "./use-symptom-table-filters";

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.params,
}));

const RANGE = { from: "2026-11-01 00:00:00", to: "2026-11-02 23:59:59" };

describe("the symptoms table's filters in the URL", () => {
  it("reads every column's filter from the filter bar's parameters", () => {
    const filters = filtersFromParams(
      new URLSearchParams({
        icu_code: "3",
        asset_id: "AB12",
        symptom_name: "Lost Signal",
        trip_id: "T-1",
        treatment: "in_treatment",
        date_from: RANGE.from,
        date_to: RANGE.to,
        operator: "none",
        driver_name: "aravena",
        origin: "Santiago",
        sla: "overdue",
      })
    );
    expect(filters).toEqual({
      search: {
        plate: "AB12",
        trip: "T-1",
        driver: "aravena",
        driver_rut: "",
        carrier: "",
        origin: "Santiago",
        destination: "",
        terms: "",
      },
      options: {
        condition: ["3"],
        symptom: ["Lost Signal"],
        treatment: ["in_treatment"],
        active_time: [],
        sla: ["overdue"],
        recurrence: [],
      },
      dates: { created: RANGE },
    });
  });

  it("writes them back, keeping the bar's own filters", () => {
    const before = new URLSearchParams("operator=none&icu_code=3");
    const out = paramsWithFilters(
      before,
      {
        search: { plate: "AB12", trip: "   " },
        options: { condition: [], treatment: ["treated"] },
        dates: { created: RANGE },
      },
      filtersFromParams(before)
    );
    expect(Object.fromEntries(out)).toEqual({
      operator: "none",
      asset_id: "AB12",
      treatment: "treated",
      date_from: RANGE.from,
      date_to: RANGE.to,
    });
  });

  it("leaves the filters a table has no column for as they are", () => {
    const before = new URLSearchParams(
      "operator=none&origin=Santiago&icu_code=4"
    );
    const filters = filtersFromParams(before, "none");
    const shown = columnFilters(filters);
    expect(shown.search).not.toHaveProperty("origin");
    expect(shown.options).not.toHaveProperty("operator");
    expect(shown.options).not.toHaveProperty("condition");
    const out = paramsWithFilters(
      before,
      { ...shown, search: { ...shown.search, plate: "AB" } },
      filters
    );
    expect(out.get("origin")).toBe("Santiago");
    expect(out.get("operator")).toBe("none");
    expect(out.get("icu_code")).toBe("4");
    expect(out.get("asset_id")).toBe("AB");
  });

  it("asks for every case when the operator filter is taken out", () => {
    const before = filtersFromParams(new URLSearchParams(), "required");
    expect(before.options.operator).toEqual(["required"]);
    const out = paramsWithFilters(
      new URLSearchParams(),
      { ...before, options: { ...before.options, operator: [] } },
      before
    );
    expect(out.get("operator")).toBe("all");
  });

  it("keeps one value per filter, the one just ticked, but any conditions", () => {
    const before = new URLSearchParams("icu_code=3&sla=overdue");
    const saved = filtersFromParams(before);
    const out = paramsWithFilters(
      before,
      {
        ...saved,
        options: { condition: ["3", "4"], sla: ["overdue", "none"] },
      },
      saved
    );
    expect(out.get("icu_code")).toBe("4,3");
    expect(out.get("sla")).toBe("none");
  });
});

describe("useSymptomTableFilters", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nav.params = new URLSearchParams("operator=all");
    // The browser's path keeps the app's base, which the router leaves out.
    globalThis.history.replaceState(null, "", "/app/es/symptoms");
    nav.push.mockReset();
    nav.replace.mockReset();
    // The URL is written natively; its third argument is the URL.
    vi.spyOn(globalThis.history, "pushState").mockImplementation((...args) =>
      nav.push(args[2])
    );
    vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) =>
      nav.replace(args[2])
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("applies a chosen option at once", () => {
    const { result } = renderHook(() => useSymptomTableFilters());
    act(() =>
      result.current.onFiltersChange({
        ...NO_TABLE_FILTERS,
        options: { condition: ["4"] },
      })
    );
    expect(nav.push).toHaveBeenCalledWith(
      "/app/es/symptoms?operator=all&icu_code=4"
    );
    // Shown before the URL has it.
    expect(result.current.filters.options.condition).toEqual(["4"]);
  });

  it("shows what is typed at once and asks the server after a pause", () => {
    const { result } = renderHook(() => useSymptomTableFilters());
    act(() =>
      result.current.onFiltersChange({
        ...result.current.filters,
        search: { plate: "AB" },
      })
    );
    expect(result.current.filters.search.plate).toBe("AB");
    expect(nav.replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(400));
    expect(nav.replace).toHaveBeenCalledWith(
      "/app/es/symptoms?operator=all&asset_id=AB"
    );
  });

  it("drops a pending search on navigation", () => {
    const { result, rerender } = renderHook(() => useSymptomTableFilters());
    act(() =>
      result.current.onFiltersChange({
        ...result.current.filters,
        search: { plate: "AB" },
      })
    );
    nav.params = new URLSearchParams("trip_id=12");
    rerender();
    act(() => vi.advanceTimersByTime(400));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(result.current.filters.search.trip).toBe("12");
  });

  it("waits for typing in the table too, which has fewer filters", () => {
    const { result } = renderHook(() => useSymptomTableFilters());
    const shown = columnFilters(result.current.filters);
    act(() =>
      result.current.onFiltersChange({
        ...shown,
        search: { ...shown.search, plate: "AB" },
      })
    );
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("keeps what is being typed in the panel when the table filters", () => {
    const { result } = renderHook(() => useSymptomTableFilters());
    const type = (key: string, text: string, inTable: boolean) => {
      const { filters, onFiltersChange } = result.current;
      const shown = inTable ? columnFilters(filters) : filters;
      act(() =>
        onFiltersChange({ ...shown, search: { ...shown.search, [key]: text } })
      );
    };
    type("origin", "Santiago", false);
    type("trip", "T-1", true);
    expect(result.current.filters.search.origin).toBe("Santiago");

    const shown = columnFilters(result.current.filters);
    act(() =>
      result.current.onFiltersChange({
        ...shown,
        options: { ...shown.options, sla: ["overdue"] },
      })
    );
    const url = new URL(nav.push.mock.lastCall?.[0], "https://app.test");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      operator: "all",
      origin: "Santiago",
      trip_id: "T-1",
      sla: "overdue",
    });
  });

  it("clears everything at once, and keeps the operator choice", () => {
    nav.params = new URLSearchParams(
      "operator=none&origin=Santiago&sla=overdue"
    );
    const { result } = renderHook(() => useSymptomTableFilters());
    const { filters } = result.current;
    act(() =>
      result.current.onFiltersChange({
        ...filters,
        search: { ...filters.search, origin: "" },
        options: { ...filters.options, sla: [], operator: ["required"] },
      })
    );
    expect(nav.push).toHaveBeenCalledWith("/app/es/symptoms?operator=required");
    expect(localStorage.getItem(OPERATOR_FILTER_KEY)).toBe("required");
    localStorage.clear();
  });
});

describe("symptomListKey", () => {
  const query: SymptomListQuery = {
    icu_code: "3",
    trip_id: "",
    asset_id: "AB 12",
    driver_id: "",
    carrier_id: "",
    origin: "",
    destination: "",
    symptom_name: "",
    date_range: { from: RANGE.from, to: RANGE.to },
    operator: DEFAULT_OPERATOR_FILTER,
    treatment: undefined,
  };

  it("asks for one page with the filters that have a value, encoded", () => {
    const key = symptomListKey(query, 2);
    expect(key.startsWith("/app/api/symptoms/table?")).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(key.split("?")[1]))).toEqual({
      page: "2",
      limit: "30",
      icu_code: "3",
      asset_id: "AB 12",
      from: RANGE.from,
      to: RANGE.to,
      operator: DEFAULT_OPERATOR_FILTER,
    });
  });
});
