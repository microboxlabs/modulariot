// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { LegendField } from "./legend-field";

const dictionary = es as unknown as I18nRecord;

function renderField(overrides = {}) {
  const handlers = {
    onShowChange: vi.fn(),
    onPositionChange: vi.fn(),
    onAlignChange: vi.fn(),
  };
  render(
    <LegendField
      show
      position="bottom"
      align="center"
      dictionary={dictionary}
      {...handlers}
      {...overrides}
    />
  );
  return handlers;
}

describe("LegendField", () => {
  afterEach(cleanup);

  it("picks the legend's side and its alignment", () => {
    const handlers = renderField();
    const position = screen.getByRole("radiogroup", { name: "Posición" });
    const align = screen.getByRole("radiogroup", { name: "Alineación" });
    expect(
      within(position).getByRole("radio", { checked: true }).textContent
    ).toBe("Abajo");
    fireEvent.click(within(position).getByRole("radio", { name: "Arriba" }));
    expect(handlers.onPositionChange).toHaveBeenCalledWith("top");
    fireEvent.click(within(align).getByRole("radio", { name: "Derecha" }));
    expect(handlers.onAlignChange).toHaveBeenCalledWith("end");
  });

  it("names the alignment top…bottom on a side legend", () => {
    renderField({ position: "right" });
    const align = screen.getByRole("radiogroup", { name: "Alineación" });
    expect(align.textContent).toBe("ArribaCentroAbajo");
  });

  it("hides the placement while the legend is off or there is none", () => {
    renderField({ show: false });
    expect(screen.queryByRole("radiogroup")).toBeNull();
    cleanup();
    renderField({ canPlace: false });
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
