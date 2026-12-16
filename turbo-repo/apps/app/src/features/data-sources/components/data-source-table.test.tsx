import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import es from "@/lang/es.json";
import type { DataSourceListItem } from "../types";
import { DataSourceTable } from "./data-source-table";

const dict = {
  title: "Fuentes",
  table: {
    name: "Nombre",
    type: "Tipo",
    auth: "Autenticación",
    url: "URL",
    status: "Estado",
    active: "Activa",
    inactive: "Inactiva",
    actions: "Acciones",
    empty: "Sin fuentes",
    test: "Probar",
    edit: "Editar",
    delete: "Eliminar",
  },
  badge: { notTested: "Sin probar", connected: "Conectada", failed: "Falló" },
} as unknown as I18nRecord;

const source = (patch: Partial<DataSourceListItem>): DataSourceListItem =>
  ({
    id: "a",
    name: "Alfresco",
    description: "Documentos",
    type: "REST",
    authMethod: "TOKEN",
    isActive: true,
    connectionConfig: { url: "https://a.test" },
    ...patch,
  }) as DataSourceListItem;

function renderTable(rows: DataSourceListItem[], onEdit = vi.fn()) {
  render(
    <DataSourceTable
      dataSources={rows}
      onEdit={onEdit}
      onDelete={vi.fn()}
      onTest={vi.fn()}
      onToggleActive={vi.fn()}
      dict={dict}
      rootDict={es as unknown as I18nRecord}
    />
  );
}

describe("DataSourceTable", () => {
  it("keeps the columns when there are no sources", () => {
    renderTable([]);
    expect(screen.getByRole("columnheader", { name: /Nombre/ })).toBeTruthy();
    expect(screen.getByText("Sin fuentes")).toBeTruthy();
  });

  it("shows each source with its description, auth and test state", () => {
    renderTable([
      source({}),
      source({ id: "b", name: "Drive", authMethod: "OAUTH" }),
    ]);
    expect(screen.getByText("Alfresco")).toBeTruthy();
    expect(screen.getByText("Drive")).toBeTruthy();
    expect(screen.getAllByText("Sin probar").length).toBeGreaterThan(0);
  });

  it("edits the source of the row's button", async () => {
    const onEdit = vi.fn();
    renderTable([source({})], onEdit);
    await userEvent.click(screen.getByLabelText("Editar"));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
  });
});
