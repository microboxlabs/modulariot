import { describe, expect, it } from "vitest";
import type { ExtendedTaskResponse } from "@/features/task-forms/components/task-form/task-form.types";
import es from "@/lang/es.json";
import { taskCrumbs } from "./task-crumbs";

const trail = (task: object) =>
  taskCrumbs(
    { mintral_serviceCode: "1712217", ...task } as ExtendedTaskResponse,
    "es",
    es.layout.secured.sidebar
  );

describe("taskCrumbs", () => {
  it.each([
    ["wfship2:assignDriverTask", "/es/planning"],
    ["wfship2:monitorTripTask", "/es/shipping"],
    ["wfship2:receiveDeliveryTask", "/es/delivery"],
  ])("leads %s back to its board", (taskFormKey, href) => {
    const [root, board, current] = trail({ taskFormKey });
    expect(root).toEqual({ label: "Kanban", href: "/es/planning" });
    expect(board.href).toBe(href);
    expect(current).toEqual({ label: "1712217" });
  });

  it("leads a closed task back to the finished ones", () => {
    expect(trail({ persistentState: { endTime: "2026-11-01" } })[1]).toEqual({
      label: "Finalizados",
      href: "/es/finished",
    });
  });
});
