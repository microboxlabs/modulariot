// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { DataSourceTab } from "./data-source-tab";
import { PgrestDataTab } from "./pgrest-data-tab";
import { SettingsList } from "./settings-layout";
import type { usePgrestSettingsState } from "./use-pgrest-settings-state";

const dashboard = vi.hoisted(() => ({ hostAccess: false }));

vi.mock("../../context/dashboard-context", () => ({
  useDashboard: () => ({ filters: [], hostAccess: dashboard.hostAccess }),
}));
vi.mock("./pgrest-function-autocomplete", () => ({
  PgrestFunctionAutocomplete: ({ id }: { id: string }) => <input id={id} />,
}));

const dictionary = es as unknown as I18nRecord;

function pgrestState(): ReturnType<typeof usePgrestSettingsState> {
  return {
    pgrestFunctionName: "",
    setPgrestFunctionName: vi.fn(),
    pgrestHttpMethod: "POST",
    setPgrestHttpMethod: vi.fn(),
    pgrestParams: [{ _id: "p1", key: "limit", value: "10" }],
    addPgrestParam: vi.fn(),
    removePgrestParam: vi.fn(),
    updatePgrestParam: vi.fn(),
    paramHints: {},
    handleFunctionSelect: vi.fn(),
    introspecting: false,
    detecting: false,
    introspectError: null,
    detectError: null,
    sampleRows: [],
    detectColumns: vi.fn(),
  } as unknown as ReturnType<typeof usePgrestSettingsState>;
}

describe("DataSourceTab", () => {
  afterEach(cleanup);

  it("offers the sources and shows the chosen one's section", () => {
    const onChange = vi.fn();
    render(
      <DataSourceTab
        sources={["static", "dynamic"]}
        value="static"
        onChange={onChange}
        panels={{ static: { title: "Filas", content: <p>rows editor</p> } }}
        dictionary={dictionary}
      />
    );
    expect(screen.getByText("Filas escritas a mano, en JSON")).toBeTruthy();
    expect(screen.getByText("rows editor")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /API/ }));
    expect(onChange).toHaveBeenCalledWith("dynamic");
  });
});

describe("PgrestDataTab", () => {
  afterEach(() => {
    cleanup();
    dashboard.hostAccess = false;
  });

  function renderTab(onStaticDataChange?: (v: string) => void) {
    const pg = pgrestState();
    render(
      <PgrestDataTab
        id="t"
        dataMode="pgrest"
        onDataModeChange={vi.fn()}
        pgrest={pg}
        dictionary={dictionary}
        onStaticDataChange={onStaticDataChange}
      />
    );
    return pg;
  }

  it("lays the query out as rows and the parameters as a list", () => {
    const pg = renderTab();
    expect(screen.getByText("Consulta")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Función" })).toBeVisible();
    expect(screen.getByText("Parámetros (1)")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "GET" }));
    expect(pg.setPgrestHttpMethod).toHaveBeenCalledWith("GET");
    fireEvent.click(screen.getByRole("button", { name: /Agregar parámetro/i }));
    expect(pg.addPgrestParam).toHaveBeenCalled();
  });

  it("leaves the query out when the host owns the data access", () => {
    dashboard.hostAccess = true;
    renderTab();
    expect(screen.queryByText("Consulta")).toBeNull();
  });
});

describe("SettingsList", () => {
  afterEach(cleanup);

  it("counts its items and adds one only when it can", () => {
    const onAdd = vi.fn();
    const { rerender } = render(
      <SettingsList
        title="Variables"
        count={0}
        addLabel="Agregar"
        onAdd={onAdd}
      >
        {null}
      </SettingsList>
    );
    expect(screen.getByText("Variables (0)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(onAdd).toHaveBeenCalled();
    rerender(
      <SettingsList title="Variables" count={0}>
        {null}
      </SettingsList>
    );
    expect(screen.queryByRole("button", { name: "Agregar" })).toBeNull();
  });
});
