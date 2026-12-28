import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TarjetaFijada from "./tarjeta-fijada";
import type { CasoDelRango } from "./use-casos-del-rango";

afterEach(cleanup);

const caso = (id: string, nivel: number): CasoDelRango => ({
  id,
  nombre: `S${id}`,
  nivel,
  desde: 0,
  hasta: 60_000,
  abierto: false,
  viaje: "",
  conductor: "",
  condicion: "",
  tratado: false,
});

function montar(casos: CasoDelRango[]) {
  const props = {
    onPrevia: vi.fn(),
    onBloquear: vi.fn(),
    onCerrar: vi.fn(),
  };
  const { container } = render(
    <TarjetaFijada
      x={10}
      y={20}
      casos={casos}
      dict={{}}
      iconoDe={() => ""}
      velocidadDe={() => null}
      retrasoDe={() => null}
      bloqueado={null}
      {...props}
    />
  );
  return { container, ...props };
}

describe("TarjetaFijada", () => {
  it("lists every case of a group, worst first, and previews or locks one", () => {
    const casos = Array.from({ length: 12 }, (_, i) => caso(String(i), i % 5));
    const { container, onPrevia, onBloquear } = montar(casos);
    const filas = container.querySelectorAll("[data-caso-fila]");
    expect(filas).toHaveLength(12);
    expect(filas[0].getAttribute("data-caso-fila")).toBe("4");
    const boton = filas[0].querySelector("button") as HTMLButtonElement;
    fireEvent.mouseEnter(boton);
    expect(onPrevia).toHaveBeenCalledWith(casos[4]);
    fireEvent.click(boton);
    expect(onBloquear).toHaveBeenCalledWith(casos[4]);
  });

  it("shows a single case's details and closes with Escape", () => {
    const { container, onCerrar } = montar([caso("1", 2)]);
    expect(container.querySelector("[data-tarjeta-fijada]")).not.toBeNull();
    fireEvent.keyDown(globalThis.window, { key: "Escape" });
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});
