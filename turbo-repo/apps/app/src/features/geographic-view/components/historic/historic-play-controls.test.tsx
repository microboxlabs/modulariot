import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import HistoricPlayControls from "./historic-play-controls";
import type { useReproduccion } from "./historic-playback";

const reproduccion = {
  reproduciendo: false,
  alternar: vi.fn(),
  velocidad: 1,
  setVelocidad: vi.fn(),
} as unknown as ReturnType<typeof useReproduccion>;

function show(onSoloViaje?: (solo: boolean) => void) {
  return render(
    <HistoricPlayControls
      dict={{} as I18nRecord}
      reproduccion={reproduccion}
      seguir={false}
      onSeguir={vi.fn()}
      soloViaje
      onSoloViaje={onSoloViaje}
    />
  );
}

describe("HistoricPlayControls", () => {
  it("offers 'Current trip only' when the view has trips", () => {
    const { container } = show(vi.fn());
    expect(container.querySelector("[data-historic-trip-only]")).not.toBeNull();
  });

  it("leaves it out on a view of one whole trip", () => {
    const { container } = show();
    expect(container.querySelector("[data-historic-trip-only]")).toBeNull();
  });

  it("switches the trip between line and pulses when it can", () => {
    const onVerPulsos = vi.fn();
    const { container, getAllByRole } = render(
      <HistoricPlayControls
        dict={{} as I18nRecord}
        reproduccion={reproduccion}
        seguir={false}
        onSeguir={vi.fn()}
        soloViaje={false}
        onVerPulsos={onVerPulsos}
      />
    );
    const grupo = container.querySelector("[data-historic-view]")!;
    const [linea, pulsos] = Array.from(grupo.querySelectorAll("button"));
    expect(linea.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(pulsos);
    expect(onVerPulsos).toHaveBeenCalledWith(true);
    expect(getAllByRole("button").length).toBeGreaterThan(2);
  });

  it("has no line/pulses switch without a handler", () => {
    const { container } = show();
    expect(container.querySelector("[data-historic-view]")).toBeNull();
  });

  it("stays visible but disabled while the route loads", () => {
    const { getAllByRole } = render(
      <HistoricPlayControls
        dict={{} as I18nRecord}
        bloqueado
        reproduccion={reproduccion}
        seguir={false}
        onSeguir={vi.fn()}
        soloViaje={false}
        onDescargarCsv={vi.fn()}
      />
    );
    for (const boton of getAllByRole("button"))
      expect(boton.matches(":disabled")).toBe(true);
  });
});
