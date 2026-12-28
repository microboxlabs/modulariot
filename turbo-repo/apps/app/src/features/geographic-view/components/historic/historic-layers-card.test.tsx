import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import HistoricLayersCard from "./historic-layers-card";
import type { CapaDibujo } from "./capas-historico";

const DICT: I18nRecord = {
  geographic_view: {
    layers: {
      historic_title: "Capas de Histórico",
      historic_camion: "Camión",
      historic_sintomas: "Síntomas",
      historic_ruta: "Ruta",
      historic_sinSenal: "Sin señal",
      historic_hide: "Ocultar capas",
      historic_move: "Mover",
      historic_move_hint: "Arrastra",
    },
  },
};

// jsdom no trae PointerEvent: sin él, fireEvent.pointer* pierde clientY y
// button. Uno mínimo sobre MouseEvent alcanza para estas pruebas.
if (globalThis.PointerEvent === undefined) {
  class PointerEventDePrueba extends MouseEvent {
    pointerId: number;
    constructor(tipo: string, init: PointerEventInit = {}) {
      super(tipo, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  globalThis.PointerEvent =
    PointerEventDePrueba as unknown as typeof PointerEvent;
}

const ORDEN: CapaDibujo[] = ["camion", "sintomas", "sinSenal", "ruta"];
/** el alto que usa la tarjeta cuando jsdom no mide (0) */
const ALTO = 28;

afterEach(cleanup);

function card(over: Partial<Parameters<typeof HistoricLayersCard>[0]> = {}) {
  const props = {
    dict: DICT,
    orden: ORDEN,
    visible: () => true,
    conteos: { sintomas: 12, ruta: 340 },
    onAlternar: vi.fn(),
    onReordenar: vi.fn(),
    ...over,
  };
  render(<HistoricLayersCard {...props} />);
  return props;
}

const ids = () =>
  [...document.querySelectorAll("[data-capa-historico]")].map((el) =>
    el.getAttribute("data-capa-historico")
  );
const asa = (nombre: string) =>
  screen.getByRole("button", { name: `Mover ${nombre}` });
const fila = (id: string) =>
  document.querySelector(`[data-capa-historico="${id}"]`) as HTMLElement;

/** Toma la fila por su asa y la lleva `filas` filas (negativo = arriba). */
function arrastrar(nombre: string, filas: number, soltar = true) {
  const a = asa(nombre);
  fireEvent.pointerDown(a, { button: 0, clientY: 200, pointerId: 1 });
  fireEvent.pointerMove(a, { clientY: 200 + filas * ALTO, pointerId: 1 });
  if (soltar) fireEvent.pointerUp(a, { pointerId: 1 });
}

describe("the historic layers card", () => {
  it("lists the layers in order, with their counts", () => {
    card();
    expect(ids()).toEqual(ORDEN);
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("340")).toBeTruthy();
  });

  it("toggles a layer with its eye", () => {
    const p = card();
    fireEvent.click(screen.getByRole("button", { name: "Ruta" }));
    expect(p.onAlternar).toHaveBeenCalledWith("ruta");
  });

  it("shows a layer that is off as not pressed", () => {
    card({ visible: (id) => id !== "ruta" });
    expect(
      screen.getByRole("button", { name: "Ruta" }).getAttribute("aria-pressed")
    ).toBe("false");
  });
});

describe("dragging a layer into a gap", () => {
  it("drops it at the start", () => {
    const p = card();
    arrastrar("Ruta", -3);
    expect(p.onReordenar).toHaveBeenCalledWith([
      "ruta",
      "camion",
      "sintomas",
      "sinSenal",
    ]);
  });

  it("drops it at the end", () => {
    const p = card();
    arrastrar("Camión", 3);
    expect(p.onReordenar).toHaveBeenCalledWith([
      "sintomas",
      "sinSenal",
      "ruta",
      "camion",
    ]);
  });

  it("drops it between two rows, not swapping with them", () => {
    const p = card();
    arrastrar("Camión", 2);
    expect(p.onReordenar).toHaveBeenCalledWith([
      "sintomas",
      "sinSenal",
      "camion",
      "ruta",
    ]);
  });

  it("does nothing when let go in its own place", () => {
    const p = card();
    arrastrar("Síntomas", 0.3);
    expect(p.onReordenar).not.toHaveBeenCalled();
  });

  it("shows the move while dragging: the row follows, the others open a gap", () => {
    card();
    arrastrar("Camión", 2, false);

    expect(fila("camion").style.transform).toBe(`translateY(${2 * ALTO}px)`);
    expect(fila("camion").dataset.arrastrando).toBe("true");
    // las dos que quedan entre su lugar y el destino suben una fila
    expect(fila("sintomas").style.transform).toBe(`translateY(-${ALTO}px)`);
    expect(fila("sinSenal").style.transform).toBe(`translateY(-${ALTO}px)`);
    expect(fila("ruta").style.transform).toBe("translateY(0px)");
  });

  it("puts every row back in place after dropping", () => {
    card();
    arrastrar("Camión", 2);
    for (const id of ORDEN) expect(fila(id).style.transform).toBe("");
  });

  it("does not start a drag from the eye button", () => {
    const p = card();
    const ojo = screen.getByRole("button", { name: "Camión" });
    fireEvent.pointerDown(ojo, { button: 0, clientY: 200 });
    fireEvent.pointerMove(ojo, { clientY: 300 });
    fireEvent.pointerUp(ojo);
    expect(p.onReordenar).not.toHaveBeenCalled();
  });
});

describe("moving a layer with the keyboard", () => {
  it("moves it one row with the arrow keys", () => {
    const p = card();
    fireEvent.keyDown(asa("Síntomas"), { key: "ArrowUp" });
    expect(p.onReordenar).toHaveBeenLastCalledWith([
      "sintomas",
      "camion",
      "sinSenal",
      "ruta",
    ]);
    fireEvent.keyDown(asa("Síntomas"), { key: "ArrowDown" });
    expect(p.onReordenar).toHaveBeenLastCalledWith([
      "camion",
      "sinSenal",
      "sintomas",
      "ruta",
    ]);
  });

  it("does not move past the ends", () => {
    const p = card();
    fireEvent.keyDown(asa("Camión"), { key: "ArrowUp" });
    fireEvent.keyDown(asa("Ruta"), { key: "ArrowDown" });
    expect(p.onReordenar).not.toHaveBeenCalled();
  });
});

describe("the layers panel beside the timeline", () => {
  it("has a hide button when it can be hidden", () => {
    const onOcultar = vi.fn();
    card({ onOcultar, embebida: true });
    fireEvent.click(screen.getByRole("button", { name: "Ocultar capas" }));
    expect(onOcultar).toHaveBeenCalledTimes(1);
  });

  it("has no hide button as a floating card", () => {
    card();
    expect(screen.queryByRole("button", { name: "Ocultar capas" })).toBeNull();
  });
});
