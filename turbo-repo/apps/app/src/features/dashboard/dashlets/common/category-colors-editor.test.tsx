import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import {
  CategoryColorsEditor,
  categoriesIn,
  useCategoryColors,
  type CategorySource,
} from "./category-colors-editor";

const remote = vi.hoisted(() => ({
  rows: [] as Record<string, string>[],
  loading: false,
  fetchError: null,
}));
vi.mock("./use-dashlet-data", () => ({ useDashletData: () => remote }));

const dictionary = es as unknown as I18nRecord;

const staticSource = (rows: object[]): CategorySource => ({
  dataMode: "static",
  column: "estado",
  rowsJson: JSON.stringify(rows),
  pgrestFunctionName: "",
  pgrestHttpMethod: "POST",
  pgrestParams: [],
});

let saved: Record<string, string> | undefined;

function Harness({
  initial,
  source,
}: Readonly<{ initial?: Record<string, string>; source: CategorySource }>) {
  const state = useCategoryColors(initial);
  saved = state.saveValue;
  return (
    <CategoryColorsEditor
      state={state}
      source={source}
      dictionary={dictionary}
    />
  );
}

const ROWS = [
  { estado: "Entregado", total: "10" },
  { estado: "Fallido", total: "2" },
  { estado: "Entregado", total: "4" },
];

afterEach(() => {
  cleanup();
  saved = undefined;
  remote.rows = [];
  remote.loading = false;
});

/** The options a category field offers, read from its opened menu. */
const optionsOf = (field: HTMLElement) => {
  fireEvent.click(field);
  const names = screen.getAllByRole("menuitem").map((item) => item.textContent);
  fireEvent.keyDown(field, { key: "Escape" });
  return names;
};

describe("CategoryColorsEditor", () => {
  it("offers the categories of the static rows in a selector", () => {
    render(<Harness source={staticSource(ROWS)} />);
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    const select = screen.getByRole("button", { name: "Categoría" });
    // The new row starts on the first category without a color.
    expect(select.textContent).toBe("Entregado");
    expect(optionsOf(select)).toEqual(["Entregado", "Fallido"]);
    expect(Object.keys(saved ?? {})).toEqual(["Entregado"]);
  });

  it("offers the categories fetched from the data provider", () => {
    remote.rows = ROWS;
    render(
      <Harness
        initial={{ Entregado: "#16a34a" }}
        source={{ ...staticSource([]), dataMode: "pgrest" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    const [first, second] = screen.getAllByRole("button", {
      name: "Categoría",
    });
    // The new row takes the free category; a category taken by one row is
    // not offered to the others.
    expect(second!.textContent).toBe("Fallido");
    expect(optionsOf(first!)).toEqual(["Entregado"]);
    expect(optionsOf(second!)).toEqual(["Fallido"]);
    expect(saved).toEqual({
      Entregado: "#16a34a",
      Fallido: expect.any(String),
    });
  });

  it("keeps a saved category missing from the data, marked as such", () => {
    render(
      <Harness initial={{ Anulado: "#000000" }} source={staticSource(ROWS)} />
    );
    expect(screen.getByText("Anulado · no está en los datos")).toBeTruthy();
  });

  it("shows the loading label before remote categories arrive", () => {
    remote.loading = true;
    render(<Harness source={{ ...staticSource([]), dataMode: "pgrest" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    expect(
      screen.getByRole("button", {
        name: "Categoría",
        description: es.dashboard.settings.loadingCategories,
      })
    ).toBeTruthy();
  });

  it("saves the exact category name, including spaces from the data", () => {
    render(<Harness source={staticSource([{ estado: " En ruta " }])} />);
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    expect(Object.keys(saved ?? {})).toEqual([" En ruta "]);
  });

  it("accepts typed names and omits names that are only whitespace", () => {
    render(<Harness source={staticSource([])} />);
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    const field = screen.getByRole("textbox", { name: "Categoría" });
    fireEvent.change(field, { target: { value: " " } });
    expect(saved).toBeUndefined();
    fireEvent.change(field, {
      target: { value: " Fallido " },
    });
    expect(Object.keys(saved ?? {})).toEqual([" Fallido "]);
  });

  it("marks duplicate category names entered manually", () => {
    render(
      <Harness initial={{ Fallido: "#000000" }} source={staticSource([])} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    const [, second] = screen.getAllByRole("textbox", { name: "Categoría" });
    fireEvent.change(second!, { target: { value: "Fallido" } });
    expect(second?.getAttribute("aria-invalid")).toBe("true");
    expect(saved).toEqual({ Fallido: "#000000" });
    fireEvent.change(second!, { target: { value: "Entregado" } });
    expect(second?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("removes a row", () => {
    render(
      <Harness initial={{ Entregado: "#16a34a" }} source={staticSource(ROWS)} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar color" }));
    expect(saved).toBeUndefined();
  });
});

describe("categoriesIn", () => {
  it("reads the distinct, non-blank categories of a column", () => {
    const rows = [{ s: "A" }, { s: "B" }, { s: "A" }, { s: 3 }, { s: " " }];
    expect(categoriesIn(rows, "s")).toEqual(["A", "B", "3"]);
    expect(categoriesIn(rows, "")).toEqual([]);
  });
});
