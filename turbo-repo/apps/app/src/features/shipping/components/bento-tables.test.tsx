import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";

const state = vi.hoisted(() => ({
  loads: undefined as unknown,
  history: undefined as unknown,
}));
vi.mock("../hooks/use-load-table", () => ({
  useLoadTable: () => ({ data: state.loads, isLoading: false }),
}));
vi.mock("../hooks/use-task-history", () => ({
  useTaskHistory: () => ({ data: state.history, isLoading: false }),
}));

import Historic from "./historic";
import Loads from "./loads";

const showLoads = () =>
  render(<Loads trip_id="1" msg={es} dict={es.pages.shipping} />);
const showHistory = () =>
  render(
    <Historic task_id="1" active dict={es.pages.shipping} dictionary={es} />
  );

describe("the kanban bento's tables", () => {
  it("lists the loads, each with its tracking link when it has a number", () => {
    const load = { volumen: 2, peso: 10, bultos: 3 };
    state.loads = {
      carga_json: [
        { ...load, expedicion_codigo: 77, expedicion_numero: "E-1" },
        { ...load, expedicion_codigo: null, expedicion_numero: null },
      ],
    };
    showLoads();
    expect(screen.getByText("77")).toBeInTheDocument();
    expect(screen.getAllByText("10 Kg")).toHaveLength(2);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute(
      "href",
      "/where-is-my-load?expeditionCode=77"
    );
  });

  it("shows the loads table without loads", () => {
    state.loads = { carga_json: null };
    showLoads();
    expect(screen.getAllByRole("columnheader")).toHaveLength(6);
    expect(screen.getByText("No hay cargas")).toBeInTheDocument();
  });

  it("shows the movements that ended, and the table without any", () => {
    const item = {
      activityId: "x",
      activityType: "t",
      taskResult: "Aprobado",
      startTime: "2026-10-25T08:00:00Z",
      assignee: "ana",
    };
    state.history = [
      { ...item, activityName: "Validar", endTime: "2026-10-25T09:30:00Z" },
      { ...item, activityName: "En curso", endTime: "" },
    ];
    const view = showHistory();
    expect(screen.getByText("Validar")).toBeInTheDocument();
    expect(screen.getByText("1h 30m")).toBeInTheDocument();
    expect(screen.queryByText("En curso")).toBeNull();
    view.unmount();
    state.history = [];
    showHistory();
    expect(screen.getAllByRole("columnheader")).toHaveLength(5);
    expect(screen.getByText("No hay movimientos")).toBeInTheDocument();
  });
});
