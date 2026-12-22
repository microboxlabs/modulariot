import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import MapLayersCard, {
  CAPAS_POR_DEFECTO,
  capasDeVista,
  formaCapa,
  useCapasMapa,
} from "./map-layers-card";

const dict = {
  geographic_view: {
    layers: {
      title: "Capas",
      vehiculos: "Vehículos",
      geocercas: "Geocercas",
      trayectos: "Trayectos",
    },
  },
} as unknown as I18nRecord;

describe("map layers card", () => {
  beforeEach(() => globalThis.localStorage.clear());

  it("shows every layer by default and remembers the last choice", () => {
    const { result } = renderHook(() => useCapasMapa());
    expect(result.current[0]).toEqual(CAPAS_POR_DEFECTO);
    act(() => result.current[1]("vehiculos", false));
    expect(result.current[0].vehiculos).toBe(false);
    // a new visit starts with what was chosen last
    const otra = renderHook(() => useCapasMapa());
    expect(otra.result.current[0]).toEqual({
      ...CAPAS_POR_DEFECTO,
      vehiculos: false,
    });
  });

  it("ignores unknown or broken saved layers", () => {
    globalThis.localStorage.setItem(
      "geographic-view:capas",
      JSON.stringify({ geocercas: false, nombres: false })
    );
    expect(renderHook(() => useCapasMapa()).result.current[0]).toEqual({
      ...CAPAS_POR_DEFECTO,
      geocercas: false,
    });
    globalThis.localStorage.setItem("geographic-view:capas", "{roto");
    expect(renderHook(() => useCapasMapa()).result.current[0]).toEqual(
      CAPAS_POR_DEFECTO
    );
  });

  it("keeps the geofences off if the old Geocercas button was off", () => {
    globalThis.localStorage.setItem("geographic-view:ver-geocercas", "0");
    const { result } = renderHook(() => useCapasMapa());
    expect(result.current[0]).toEqual({
      ...CAPAS_POR_DEFECTO,
      geocercas: false,
    });
  });

  it("offers only the layers each view draws", () => {
    expect(capasDeVista(null)).toEqual(["vehiculos", "geocercas"]);
    expect(capasDeVista("places")).toEqual(["geocercas", "trayectos"]);
    expect(capasDeVista("historic")).toEqual(["geocercas"]);
    // sin places:view no hay geocercas que apagar
    expect(capasDeVista(null, false)).toEqual(["vehiculos"]);
  });

  it("switches a layer from its on/off button", () => {
    const onCambiar = vi.fn();
    render(
      <MapLayersCard
        dict={dict}
        capas={{ ...CAPAS_POR_DEFECTO, geocercas: false }}
        disponibles={["vehiculos", "geocercas"]}
        onCambiar={onCambiar}
      />
    );
    expect(screen.getByRole("region", { name: "Capas" })).toBeInTheDocument();
    // not offered in this view: not there at all
    expect(screen.queryByRole("button", { name: "Trayectos" })).toBeNull();
    const geocercas = screen.getByRole("button", { name: "Geocercas" });
    expect(geocercas).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(geocercas);
    expect(onCambiar).toHaveBeenCalledWith("geocercas", true);
    const vehiculos = screen.getByRole("button", { name: "Vehículos" });
    expect(vehiculos).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(vehiculos);
    expect(onCambiar).toHaveBeenCalledWith("vehiculos", false);
  });

  it("joins neighbouring active layers like a button group", () => {
    // alone: a circle; in a run: only the ends of the run are round
    expect(formaCapa(false, false)).toBe("rounded-full");
    expect(formaCapa(false, true)).toBe("rounded-none rounded-t-full");
    expect(formaCapa(true, true)).toBe("rounded-none");
    expect(formaCapa(true, false)).toBe("rounded-none rounded-b-full");

    render(
      <MapLayersCard
        dict={dict}
        capas={{ vehiculos: true, geocercas: true, trayectos: false }}
        disponibles={["vehiculos", "geocercas", "trayectos"]}
        onCambiar={vi.fn()}
      />
    );
    const boton = (name: string) => screen.getByRole("button", { name });
    expect(boton("Vehículos")).toHaveClass("rounded-t-full");
    expect(boton("Vehículos")).not.toHaveClass("rounded-full");
    expect(boton("Geocercas")).toHaveClass("rounded-b-full");
    // an inactive layer has no blue background to shape
    expect(boton("Trayectos")).toHaveClass("rounded-full");
  });

  it("swaps its buttons at once when the view changes", () => {
    const props = { dict, capas: CAPAS_POR_DEFECTO, onCambiar: vi.fn() };
    const botones = () =>
      [...document.querySelectorAll("[data-capa]")].map((el) =>
        el.getAttribute("data-capa")
      );
    const { rerender } = render(
      <MapLayersCard {...props} disponibles={capasDeVista(null)} />
    );
    expect(botones()).toEqual(["vehiculos", "geocercas"]);

    const geocercasAntes = screen.getByRole("button", { name: "Geocercas" });
    rerender(<MapLayersCard {...props} disponibles={capasDeVista("places")} />);
    // a new button, not the old one changing shape: its shape has no transition
    expect(screen.getByRole("button", { name: "Geocercas" })).not.toBe(
      geocercasAntes
    );
    // no fade and no wait: the new pair is there on the same render
    expect(botones()).toEqual(["vehiculos", "geocercas", "trayectos"]);
    const boton = (name: string) => screen.getByRole("button", { name });
    expect(boton("Vehículos")).toHaveClass("rounded-t-full");
    expect(boton("Geocercas")).toHaveClass("rounded-none");
    expect(boton("Trayectos")).toHaveClass("rounded-b-full");
  });
});
