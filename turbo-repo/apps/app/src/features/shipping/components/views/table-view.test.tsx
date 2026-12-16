import { act, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import es from "@/lang/es.json";
import { configureLocale } from "@/features/common/services/days.service";
import { taskRows } from "../../hooks/use-task-pages";
import type {
  KanbanBoard,
  KanbanBoardTask,
  KanbanBoardTaskResponse,
} from "../../types/common.types";
import { TableView } from "./table-view";

// The status badge counts days, with the locale the page sets up.
configureLocale("es");

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "es" }) }));

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/features/common/providers/fetcher", () => ({ default: fetcher }));

const task = (id: string) =>
  ({ id, name: `Servicio ${id}` }) as KanbanBoardTask;
const boards = [
  { id: "1", title: "a", title2: "b" },
] as unknown as KanbanBoard[];
const page = (key: string, ids: string[]) =>
  ({
    total: 2,
    data: { [key]: { tasks: ids.map(task) } },
  }) as unknown as KanbanBoardTaskResponse;

describe("taskRows", () => {
  it("puts every page's tasks under their board's stage, once", () => {
    const rows = taskRows([page("a", ["1"]), page("b", ["1", "2"])], boards);
    expect(rows.map((r) => [r.id, r.title])).toEqual([
      ["1", "a"],
      ["2", "a"],
    ]);
  });
});

describe("shipping TableView", () => {
  const base = es.pages.shipping as unknown as I18nRecord;
  const signIn = vi.fn();
  const show = (found?: KanbanBoardTask[]) =>
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TableView
          boards={boards}
          query={{ columns: ["a"], showFinished: false, params: "" }}
          found={found}
          onUnauthorized={signIn}
          dict={base}
          rootDict={es as unknown as I18nRecord}
        />
      </SWRConfig>
    );

  it("asks for the first page and lists its tasks", async () => {
    fetcher.mockResolvedValue(page("a", ["1", "2"]));
    show();
    expect(await screen.findByText("Servicio 2")).toBeInTheDocument();
    expect(fetcher.mock.calls[0][0]).toContain("from=0&size=50");
  });

  it("shows a search's results without asking for pages", () => {
    fetcher.mockClear();
    show([task("9")]);
    expect(screen.getByText("Servicio 9")).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("redirects when a page returns 401", async () => {
    fetcher.mockRejectedValueOnce({ status: 401 });
    show();
    await waitFor(() => expect(signIn).toHaveBeenCalledOnce());
  });

  it("appends the second page and stops at the total", async () => {
    let reachEnd = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          callback: (entries: { isIntersecting: boolean }[]) => void,
          options?: IntersectionObserverInit
        ) {
          if (!options?.root) return;
          reachEnd = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    try {
      fetcher.mockClear();
      fetcher.mockImplementation(async (url: string) => ({
        ...page(
          "a",
          url.includes("from=50")
            ? ["51"]
            : Array.from({ length: 50 }, (_, i) => String(i + 1))
        ),
        total: 51,
      }));
      show();
      await screen.findByText("Servicio 50");
      await act(async () => reachEnd());
      expect(await screen.findByText("Servicio 51")).toBeInTheDocument();
      expect(screen.getByText("Servicio 1")).toBeInTheDocument();
      await act(async () => reachEnd());
      expect(fetcher.mock.calls.some(([url]) => url.includes("from=50&"))).toBe(
        true
      );
      expect(
        fetcher.mock.calls.some(([url]) => url.includes("from=100&"))
      ).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
