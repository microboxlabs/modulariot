import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ListaCasosFijables, posicionAlLado } from "./tarjeta-fijada";
import type { CasoDelRango } from "./use-casos-del-rango";

const dict = {} as I18nRecord;
const caso: CasoDelRango = {
  id: "a",
  nombre: "Door open",
  nivel: 3,
  desde: Date.parse("2026-12-01T10:00:00Z"),
  hasta: Date.parse("2026-12-01T10:30:00Z"),
  abierto: false,
  viaje: "T-1",
  conductor: "",
  condicion: "",
  tratado: false,
};

function Lista() {
  const [bloqueado, setBloqueado] = useState<CasoDelRango | null>(null);
  return (
    <ListaCasosFijables
      casos={[caso]}
      dict={dict}
      iconoDe={() => ""}
      velocidadDe={() => null}
      retrasoDe={() => null}
      bloqueado={bloqueado?.id ?? null}
      onPrevia={() => {}}
      onBloquear={setBloqueado}
      detalleAlLado
    />
  );
}

const alLado = () => document.querySelector("[data-tarjeta-al-lado]");

describe("ListaCasosFijables beside the list", () => {
  it("shows the card beside on hover and keeps it after a click", () => {
    const { container } = render(<Lista />);
    const fila = screen.getByRole("button", { expanded: false });

    fireEvent.mouseEnter(fila);
    expect(alLado()?.textContent).toContain("T-1");
    // nothing opens inside the row
    expect(container.querySelector(".rounded.border")).toBeNull();

    fireEvent.click(fila);
    fireEvent.mouseLeave(screen.getByRole("list"));
    expect(alLado()).not.toBeNull();

    fireEvent.keyDown(globalThis.window, { key: "Escape" });
    expect(alLado()).toBeNull();
  });

  it("goes to the left when there is no room on the right", () => {
    const fila = { left: 900, right: 1200, top: 100 } as DOMRect;
    expect(posicionAlLado(fila, 1300, 800).left).toBe(900 - 12 - 288);
    expect(posicionAlLado(fila, 2000, 800).left).toBe(1212);
  });
});
