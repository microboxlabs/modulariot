import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderPageActionsProvider } from "@/features/layout/components/unified-header/header-page-actions-context";
import es from "@/lang/es.json";
import type { TableItemType } from "./components/table-item.type";
import type { SymptomsView } from "./model/symptoms-version";
import SymptomsTable from "./table";

const page = vi.hoisted(() => ({
  params: "",
  rows: [] as TableItemType[],
  list: { loading: false, error: undefined as Error | undefined },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(page.params),
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ lang: "es" }),
}));
vi.mock("@/features/common/providers/client-api.provider", () => ({
  useSymptomCounts: () => ({}),
  useSymptomsTable: () => ({}),
}));
vi.mock("./hooks/use-symptom-list", async (original) => ({
  ...(await original<typeof import("./hooks/use-symptom-list")>()),
  useConditionLists: () => ({
    rows: page.rows,
    total: page.rows.length,
    loadingMore: false,
    hasMore: false,
    loadMore: vi.fn(),
    ...page.list,
  }),
}));

const { check_later, treated_needs_dates } = es.symptoms;
const { noMatches } = es.common.table;

const blackCode: TableItemType = {
  id: "1",
  condition: "code black",
  icu_code: "4",
  licensePlate: "MIOT-27",
  time: "00:04:00",
  trip: "1",
  tripCode: "V-2208",
  driver: "Andrés Soto",
  date: "2026-12-21T22:40:00",
  service: "",
  alertType: "FATIGUE",
  status: null,
  last_assigned_to: null,
  sla_minutes: 15,
  recurrence_events: 2,
};

/** The filters over the list, by key. */
const panelFilters = () =>
  [...document.querySelectorAll("[data-focus-key]")]
    .filter((element) => !element.closest("table"))
    .map((element) => element.getAttribute("data-focus-key"));

const show = (view: SymptomsView) =>
  render(<SymptomsTable dict={es} view={view} />, {
    wrapper: HeaderPageActionsProvider,
  });

beforeEach(() => {
  localStorage.clear();
  page.params = "";
  page.rows = [];
  page.list = { loading: false, error: undefined };
});

describe.each(["table", "cards"] as const)("SymptomsTable as %s", (view) => {
  it.each(["", "operator=all"])("shows the animation with '%s'", (params) => {
    page.params = params;
    show(view);
    expect(screen.getByText(check_later)).toBeInTheDocument();
  });

  it.each([
    ["icu_code=4", noMatches],
    ["operator=none", noMatches],
    ["date_from=2026-12-01", noMatches],
    ["date_to=2026-12-01", noMatches],
    ["treatment=treated", treated_needs_dates],
  ])("says why with %s", (params, reason) => {
    page.params = params;
    show(view);
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(check_later)).not.toBeInTheDocument();
  });

  it.each([
    { loading: true, error: undefined },
    { loading: false, error: new Error("sin red") },
  ])("leaves the animation out with %o", (list) => {
    page.list = list;
    show(view);
    expect(screen.queryByText(check_later)).not.toBeInTheDocument();
  });
});

describe("where each view filters", () => {
  beforeEach(() => {
    page.rows = [blackCode];
  });

  it("leaves the panel the filters the table has no column for", () => {
    show("table");
    expect(panelFilters()).toContain("operator");
    expect(panelFilters()).not.toContain("symptom");
    const plate = screen.getByRole("cell", { name: /MIOT-27/ });
    expect(within(plate).getByAltText("code black")).toBeInTheDocument();
  });

  it("gives the panel every filter over the cards", () => {
    show("cards");
    expect(panelFilters()).toEqual(
      expect.arrayContaining(["operator", "symptom"])
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("MIOT-27")).toBeInTheDocument();
  });
});
