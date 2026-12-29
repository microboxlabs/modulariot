import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import PlacesToggle from "./places-toggle";

const dict = {
  geographic_view: {
    notch: {
      label: "Map views",
      places: "Places of interest",
      historic: "Historic",
    },
  },
} as unknown as I18nRecord;

describe("PlacesToggle", () => {
  it("works outside the geographic view and toggles Lugares", () => {
    // no GeographicProfileProvider: the trip map keeps its own state
    const onCambiar = vi.fn();
    const { rerender } = render(
      <PlacesToggle dict={dict} abierto={false} onCambiar={onCambiar} />
    );
    const boton = screen.getByRole("button", { name: "Places of interest" });
    expect(boton).toHaveAttribute("aria-pressed", "false");
    expect(boton.querySelector("[data-notch-close]")).toHaveAttribute(
      "data-notch-close",
      "hidden"
    );
    fireEvent.click(boton);
    expect(onCambiar).toHaveBeenCalledWith(true);

    // open: the pin turns into an X that closes it
    rerender(<PlacesToggle dict={dict} abierto onCambiar={onCambiar} />);
    const abierto = screen.getByRole("button", { name: "Places of interest" });
    expect(abierto).toHaveAttribute("aria-pressed", "true");
    expect(abierto.querySelector("[data-notch-close]")).toHaveAttribute(
      "data-notch-close",
      "shown"
    );
    fireEvent.click(abierto);
    expect(onCambiar).toHaveBeenLastCalledWith(false);
  });

  it("puts Historic under Lugares and toggles it on its own", () => {
    const onLugares = vi.fn();
    const onHistorico = vi.fn();
    render(
      <PlacesToggle
        dict={dict}
        abierto={false}
        onCambiar={onLugares}
        historico={{ abierto: true, onCambiar: onHistorico }}
      />
    );
    const botones = screen.getAllByRole("button");
    expect(
      botones.map((b) => b.getAttribute("aria-label") ?? b.textContent)
    ).toHaveLength(2);
    const historico = screen.getByRole("button", { name: "Historic" });
    expect(historico).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(historico);
    expect(onHistorico).toHaveBeenCalledWith(false);
    expect(onLugares).not.toHaveBeenCalled();
  });

  it("shows only Historic without the Lugares permission", () => {
    render(
      <PlacesToggle
        dict={dict}
        abierto={false}
        historico={{ abierto: false, onCambiar: vi.fn() }}
      />
    );
    expect(
      screen.queryByRole("button", { name: "Places of interest" })
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Historic" })
    ).toBeInTheDocument();
  });
});
