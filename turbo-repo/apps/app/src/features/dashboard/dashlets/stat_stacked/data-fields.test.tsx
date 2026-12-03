import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { useCategoryColors } from "../common/category-colors-editor";
import { StackedDataFields } from "./data-fields";

const dictionary = es as unknown as I18nRecord;

const ROWS = JSON.stringify([
  null,
  { estado: "Entregado", total: 10 },
  { estado: "Fallido", total: 2 },
]);

function Harness() {
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const colors = useCategoryColors();
  return (
    <StackedDataFields
      source={{
        dataMode: "static",
        rowsJson: ROWS,
        pgrestFunctionName: "",
        pgrestHttpMethod: "POST",
        pgrestParams: [],
      }}
      labelColumn={label}
      valueColumn={value}
      onLabelColumnChange={setLabel}
      onValueColumnChange={setValue}
      categoryColors={colors}
      dictionary={dictionary}
    />
  );
}

afterEach(cleanup);

describe("StackedDataFields", () => {
  it("picks the category and value columns from the data's columns", () => {
    render(<Harness />);
    const category = screen.getByRole("button", {
      name: "Columna de Categoría",
    });
    fireEvent.click(category);
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent)
    ).toEqual(["Seleccionar...", "estado", "total"]);
    expect(
      screen.getByRole("button", { name: "Seleccionar..." })
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "estado" }));
    expect(category.textContent).toBe("estado");

    const value = screen.getByRole("button", { name: "Columna de Valor" });
    fireEvent.click(value);
    fireEvent.click(screen.getByRole("button", { name: "total" }));
    expect(value.textContent).toBe("total");

    // The category colors then offer the data's categories.
    fireEvent.click(screen.getByRole("button", { name: /Agregar color/ }));
    expect(screen.getByRole("button", { name: "Categoría" }).textContent).toBe(
      "Entregado"
    );
  });
});
