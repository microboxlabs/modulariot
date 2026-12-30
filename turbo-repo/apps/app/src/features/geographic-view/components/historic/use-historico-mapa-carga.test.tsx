import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RefObject } from "react";
import type { MapRef } from "react-map-gl";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";

const pulso = (min: number, longitude: number) => ({
  assetid: "ABCD12",
  timestamp: new Date(Date.UTC(2026, 9, 22, 10, min)).toISOString(),
  longitude,
  latitude: -33,
  speed: 40,
  heading: 0,
});
const pedido = vi.hoisted(() => ({
  positions: [] as unknown[],
  isLoading: true,
  error: null,
  retry: () => {},
}));
vi.mock("@/features/signal-history/hooks/use-historic-pulse", () => ({
  useHistoricPulse: () => pedido,
}));
vi.mock("./use-casos-del-rango", () => {
  const casos: unknown[] = [];
  return { useCasosDelRango: () => ({ casos, cargando: false }) };
});
vi.mock("./use-umbral-sin-senal", () => ({ useUmbralSinSenal: () => 30 }));
vi.mock("./historic-sintomas", () => ({ useIconosSintomas: () => () => null }));
vi.mock("./historic-layers-card", () => ({ default: () => null }));
vi.mock("./historic-timeline", () => ({
  default: () => <div data-real-timeline />,
  HistoricTimelineSkeleton: () => <div data-skeleton />,
}));

import { useHistoricoMapa } from "./use-historico-mapa";

const oyentes = new Map<string, (e: { originalEvent?: unknown }) => void>();
const fitBounds = vi.fn();
const mapRef = {
  current: {
    fitBounds,
    getMap: () => ({
      on: (tipo: string, f: () => void) => oyentes.set(tipo, f),
      off: (tipo: string) => oyentes.delete(tipo),
    }),
  },
} as unknown as RefObject<MapRef | null>;
const dict = {} as I18nRecord;

function Mapa({ n }: Readonly<{ n: number }>) {
  const h = useHistoricoMapa({
    activo: true,
    placa: "ABCD12",
    desde: "2026-10-22T00:00:00Z",
    hasta: "2026-10-23T00:00:00Z",
    mapRef,
    zoom: 5,
    mapStyle: "dark",
    dict,
  });
  return (
    <div data-n={n}>
      {h.controles}
      {h.barraInferior}
    </div>
  );
}

const PULSOS = [pulso(0, -70), pulso(5, -71)];

describe("useHistoricoMapa while the route loads", () => {
  beforeEach(() => {
    oyentes.clear();
    fitBounds.mockClear();
    Object.assign(pedido, { positions: [], isLoading: true });
  });

  it("holds the timeline and the controls until every signal is in", () => {
    const { container, rerender } = render(<Mapa n={0} />);
    const play = () =>
      container.querySelector("[data-historic-play]")!.matches(":disabled");
    expect(container.querySelector("[data-skeleton]")).not.toBeNull();
    expect(play()).toBe(true);

    // the first signals do not unlock anything
    pedido.positions = PULSOS;
    rerender(<Mapa n={1} />);
    expect(container.querySelector("[data-real-timeline]")).toBeNull();
    expect(play()).toBe(true);

    pedido.isLoading = false;
    rerender(<Mapa n={2} />);
    expect(container.querySelector("[data-skeleton]")).toBeNull();
    expect(container.querySelector("[data-real-timeline]")).not.toBeNull();
    expect(play()).toBe(false);
    expect(fitBounds).toHaveBeenCalledOnce();
  });

  it("leaves the camera alone if the person moved the map meanwhile", () => {
    const { rerender } = render(<Mapa n={0} />);
    act(() => oyentes.get("movestart")?.({ originalEvent: {} }));
    Object.assign(pedido, { positions: PULSOS, isLoading: false });
    rerender(<Mapa n={1} />);
    expect(fitBounds).not.toHaveBeenCalled();
  });
});
