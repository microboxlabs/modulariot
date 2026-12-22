import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderPageActionsProvider } from "@/features/layout/components/unified-header/header-page-actions-context";
import es from "@/lang/es.json";
import SymptomsTable from "./table";

const page = vi.hoisted(() => ({
  params: "",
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
    rows: [],
    total: 0,
    loadingMore: false,
    hasMore: false,
    loadMore: vi.fn(),
    ...page.list,
  }),
}));
vi.mock("./components/symptoms-filter-panel", () => ({ default: () => null }));

const { check_later, treated_needs_dates } = es.symptoms;
const { noMatches } = es.common.table;

describe.each(["table", "cards"] as const)("SymptomsTable as %s", (view) => {
  const show = () =>
    render(<SymptomsTable dict={es} view={view} />, {
      wrapper: HeaderPageActionsProvider,
    });

  beforeEach(() => {
    localStorage.clear();
    page.params = "";
    page.list = { loading: false, error: undefined };
  });

  it("shows the animation when nothing is filtered", () => {
    show();
    expect(screen.getByText(check_later)).toBeInTheDocument();
  });

  it.each([
    ["icu_code=4", noMatches],
    ["date_from=2026-12-01", noMatches],
    ["date_to=2026-12-01", noMatches],
    ["treatment=treated", treated_needs_dates],
  ])("says why with %s", (params, reason) => {
    page.params = params;
    show();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(check_later)).not.toBeInTheDocument();
  });

  it.each([
    { loading: true, error: undefined },
    { loading: false, error: new Error("sin red") },
  ])("leaves the animation out with %o", (list) => {
    page.list = list;
    show();
    expect(screen.queryByText(check_later)).not.toBeInTheDocument();
  });
});
