// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ExpandableSection } from "./settings-fields";
import { OptionRow, SettingsList } from "./settings-layout";
import { SettingsShell } from "./settings-shell";

vi.mock("@/features/notifications/notification", () => ({
  ShowNotification: vi.fn(),
}));

const dictionary = es as unknown as I18nRecord;

function renderShell() {
  render(
    <SettingsShell
      isOpen
      onClose={vi.fn()}
      onSave={vi.fn()}
      dictionary={dictionary}
      tabs={[
        {
          id: "visualization",
          label: "Visualización",
          content: (
            <ExpandableSection title="Apariencia">
              <label>Mostrar leyenda</label>
              <SettingsList
                title="Representaciones"
                count={0}
                addLabel="Agregar representación"
                onAdd={vi.fn()}
              >
                {null}
              </SettingsList>
            </ExpandableSection>
          ),
        },
        {
          id: "data",
          label: "Proveedor de Datos",
          content: (
            <ExpandableSection title="Consulta">
              <label>Función</label>
            </ExpandableSection>
          ),
        },
      ]}
    />
  );
}

function search(text: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar ajustes" }), {
    target: { value: text },
  });
}

function selectedTab() {
  return screen
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-selected") === "true");
}

describe("SettingsShell search", () => {
  afterEach(cleanup);

  it("moves to the tab that has the match when the open one has none", () => {
    renderShell();
    expect(selectedTab()?.textContent).toContain("Visualización");
    search("función");
    expect(selectedTab()?.textContent).toContain("Proveedor de Datos");
    expect(screen.getByText("Función")).toBeTruthy();
  });

  it("stays on the open tab while it has a match, counting each tab's", () => {
    renderShell();
    search("leyenda");
    expect(selectedTab()?.textContent).toContain("Visualización (1)");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toContain(
      "Proveedor de Datos (0)"
    );
  });

  it("finds a list by the visible text of its add button", () => {
    renderShell();
    search("agregar representacion");
    expect(screen.getByRole("button", { name: "Agregar representación" })).toBeVisible();
    expect(screen.getByText("Mostrar leyenda")).not.toBeVisible();
  });

  it("labels the optional switch and deactivates its controls when off", () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <OptionRow label="Icono" checked={false} onCheckedChange={onCheckedChange}>
        <button type="button">Elegir icono</button>
      </OptionRow>
    );
    expect(screen.getByRole("switch", { name: "Icono", checked: false })).toBeVisible();
    expect(screen.getByText("Elegir icono").closest("[inert]")).not.toBeNull();
    fireEvent.click(screen.getByText("Icono"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    rerender(
      <OptionRow label="Icono" checked onCheckedChange={onCheckedChange}>
        <button type="button">Elegir icono</button>
      </OptionRow>
    );
    expect(screen.getByRole("button", { name: "Elegir icono" }).closest("[inert]")).toBeNull();
  });
});
