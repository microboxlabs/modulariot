// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { SeriesList, type SeriesItemConfig } from "./series-editor";

const dictionary = es as unknown as I18nRecord;

function renderList(series: SeriesItemConfig[], overrides = {}) {
  const handlers = {
    onAdd: vi.fn(),
    onUpdate: vi.fn(),
    onRemove: vi.fn(),
    onColor: vi.fn(),
  };
  render(
    <SeriesList
      series={series}
      colors={[]}
      single={false}
      isCartesian
      columnOptions={["month", "sales"]}
      dictionary={dictionary}
      {...handlers}
      {...overrides}
    />
  );
  return handlers;
}

const bar: SeriesItemConfig = {
  _id: "a",
  columnKey: "sales",
  label: "Sales",
  type: "bar",
};

describe("SeriesList", () => {
  afterEach(cleanup);

  it("heads each series with its name field and counts them", () => {
    renderList([bar]);
    expect(screen.getByText("Representaciones (1)")).toBeTruthy();
    // The name is the series' heading, as a field.
    expect(
      screen.getByRole("textbox", { name: "Nombre · Serie 1" })
    ).toHaveProperty("value", "Sales");
  });

  it("puts a series on the right Y axis from its own row", () => {
    const { onUpdate } = renderList([bar]);
    fireEvent.click(screen.getByRole("radio", { name: "Derecho" }));
    expect(onUpdate).toHaveBeenCalledWith("a", { yAxisIndex: 1 });
  });

  it("changes a series' type", () => {
    const { onUpdate } = renderList([bar]);
    fireEvent.click(screen.getByRole("radio", { name: /Línea/ }));
    expect(onUpdate).toHaveBeenCalledWith("a", { type: "line" });
  });

  it("adds a series, but not for single-series families", () => {
    const { onAdd } = renderList([bar]);
    fireEvent.click(
      screen.getByRole("button", { name: "Agregar representación" })
    );
    expect(onAdd).toHaveBeenCalled();
    cleanup();
    renderList([bar], { single: true });
    expect(
      screen.queryByRole("button", { name: "Agregar representación" })
    ).toBeNull();
  });

  it("only offers removing when more than one series is left", () => {
    renderList([bar]);
    expect(
      screen.queryByRole("button", { name: "Eliminar representación" })
    ).toBeNull();
  });
});
