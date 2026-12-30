import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import HistoricLoadPill, { type CargaHistorico } from "./historic-load-pill";

const LISTO: CargaHistorico = {
  cargando: false,
  error: false,
  reintentar: vi.fn(),
  sintomas: {
    cargando: false,
    error: false,
    reintentando: false,
    reintentar: vi.fn(),
  },
};

function show(carga: Partial<CargaHistorico>, senales = 0) {
  return render(
    <HistoricLoadPill
      dict={{} as I18nRecord}
      placa="ABCD12"
      senales={senales}
      carga={{ ...LISTO, ...carga }}
    />
  );
}

const pill = () => document.querySelector("[data-historic-load]");

describe("HistoricLoadPill", () => {
  it("names the plate, then counts the signals as they arrive", () => {
    const { unmount } = show({ cargando: true });
    expect(pill()?.textContent).toContain("ABCD12");
    unmount();
    show({ cargando: true }, 12);
    expect(pill()?.textContent).toContain("12");
  });

  it("offers to retry a failed load, not an empty one", () => {
    const reintentar = vi.fn();
    const { unmount } = show({ error: true, reintentar });
    fireEvent.click(screen.getByRole("button"));
    expect(reintentar).toHaveBeenCalledOnce();
    unmount();
    show({});
    expect(pill()).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reports the symptoms apart and retries only them", () => {
    const reintentar = vi.fn();
    show({ sintomas: { ...LISTO.sintomas, error: true, reintentar } }, 5);
    fireEvent.click(screen.getByRole("button"));
    expect(reintentar).toHaveBeenCalledOnce();
  });

  it("goes away once everything is loaded", () => {
    const { container } = show({}, 5);
    expect(container.innerHTML).toBe("");
  });
});
