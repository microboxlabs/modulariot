import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import dictionary from "@/lang/es.json";
import type { DashletSettingsProps } from "../types";
import { DashletSettings } from "./dashlet.settings";
import type { DashletConfig } from "./dashlet";

vi.mock("../common/use-active-providers", () => ({
  useActiveProviders: () => [],
}));
vi.mock("../../context/dashboard-context", () => ({
  useOptionalDashboard: () => ({}),
}));
vi.mock("../../context/planner-context", () => ({
  usePlannerContext: () => ({ schemas: new Map() }),
}));

const config: DashletConfig = {
  title: "Ventas",
  chartFamily: "cartesian",
  xAxisColumn: "month",
  representations: [
    { columnKey: "sales", label: "Ventas", type: "bar" },
    { columnKey: "returns", label: "Devoluciones", type: "line", yAxisIndex: 1 },
  ],
  xAxisLabel: "",
  yAxisLabel: "",
  showLegend: true,
  horizontal: false,
  dualYAxis: false,
  colorPalette: "default",
  customColors: [],
  dataMode: "static",
  rows: [{ month: "Jan", sales: "120", returns: "15" }],
  pgrestFunctionName: "",
  pgrestParams: [],
  pgrestHttpMethod: "POST",
};

function renderSettings() {
  const onSave = vi.fn<DashletSettingsProps<DashletConfig>["onSave"]>();
  render(
    <DashletSettings
      isOpen
      onClose={vi.fn()}
      config={config}
      onSave={onSave}
      dictionary={dictionary}
    />
  );
  return onSave;
}

afterEach(cleanup);

it("preserves the effective single axis when only the title changes", () => {
  const onSave = renderSettings();
  expect(screen.getAllByRole("radio", { name: "Izquierdo", checked: true })).toHaveLength(2);
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), {
    target: { value: "Ventas por mes" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  const saved = onSave.mock.calls[0]?.[0];
  expect(saved?.title).toBe("Ventas por mes");
  expect(saved?.dualYAxis).toBeUndefined();
  expect(saved?.representations).toEqual(config.representations);
});

it("enables the second axis for an explicitly selected series", () => {
  const onSave = renderSettings();
  fireEvent.click(screen.getAllByRole("radio", { name: "Derecho" })[0]!);
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  const saved = onSave.mock.calls[0]?.[0];
  expect(saved?.dualYAxis).toBe(true);
  expect(saved?.representations?.map((series) => series.yAxisIndex)).toEqual([
    1, 0,
  ]);
});

it("clears the X axis column and a series column from their menus", () => {
  const onSave = renderSettings();
  fireEvent.click(screen.getByRole("button", { name: "Columna Eje X" }));
  fireEvent.click(
    screen.getByRole("button", {
      name: dictionary.dashboard.dashlets.chart.selectPlaceholder,
    })
  );
  fireEvent.click(screen.getAllByRole("button", { name: "Columna" })[0]!);
  fireEvent.click(screen.getByRole("button", { name: "Sin columna" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  const saved = onSave.mock.calls[0]?.[0];
  expect(saved?.xAxisColumn).toBe("");
  expect(saved?.representations).toEqual([config.representations?.[1]]);
});
