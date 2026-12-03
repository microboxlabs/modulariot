import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import { SettingsRowsSourceProvider } from "./settings-rows-source";
import { TemplatePicker } from "./template-picker";

vi.mock("../../context/dashboard-context", () => ({
  useOptionalDashboard: () => ({ dictionary: es }),
}));

const ROWS = [
  { estado: "Entregado", total: 10 },
  { estado: "En ruta", total: 5 },
  { estado: "Fallido", total: 2 },
];

let value = "";
function Field({ initial = "" }: Readonly<{ initial?: string }>) {
  const [v, setV] = useState(initial);
  value = v;
  return (
    <SettingsRowsSourceProvider
      source={{
        dataMode: "static",
        rowsJson: JSON.stringify(ROWS),
        pgrestFunctionName: "",
        pgrestHttpMethod: "POST",
        pgrestParams: [],
      }}
    >
      <div className="relative">
        <TemplatePicker
          value={v}
          onChange={setV}
          columns={["estado", "total"]}
        />
      </div>
    </SettingsRowsSourceProvider>
  );
}

const pick = (field: string, option: string) => {
  fireEvent.click(screen.getByRole("button", { name: field }));
  fireEvent.click(screen.getByRole("button", { name: option }));
};

afterEach(cleanup);
beforeAll(() => {
  // jsdom has no layout; suggestion lists scroll their active item into view.
  Element.prototype.scrollIntoView = () => undefined;
});

describe("TemplatePicker", () => {
  it("builds a sum over every row, with its preview", () => {
    render(<Field />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Calcular" }));
    pick("Columna", "total");
    expect(screen.getByText('{{sumRows rows "total"}}')).toBeTruthy();
    expect(screen.getByText("17")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(value).toBe('{{sumRows rows "total"}}');
  });

  it("looks a row up by a value offered from the data", () => {
    render(<Field />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Buscar" }));
    pick("Mostrar", "total");
    pick("Columna de la condición", "estado");
    // Typed, with the column's values suggested: pick one.
    fireEvent.focus(screen.getByRole("textbox", { name: "Valor a comparar" }));
    fireEvent.click(screen.getByRole("button", { name: "Fallido" }));
    expect(screen.getByText("2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(value).toBe('{{pickRow rows "estado" "Fallido" "total" op="eq"}}');
  });

  it("compares with another operator, typing the value", () => {
    render(<Field />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Buscar" }));
    pick("Mostrar", "estado");
    pick("Columna de la condición", "total");
    pick("Comparación", "< menor");
    fireEvent.change(
      screen.getByRole("textbox", { name: "Valor a comparar" }),
      {
        target: { value: "4" },
      }
    );
    expect(screen.getByText("Fallido")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(value).toBe('{{pickRow rows "total" "4" "estado" op="lt"}}');
  });

  it("calculates over only the rows passing a condition", () => {
    render(<Field />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Calcular" }));
    pick("Columna", "total");
    fireEvent.click(screen.getByRole("button", { name: /Agregar condición/ }));
    expect(screen.getByText("Completa la selección")).toBeTruthy();
    pick("Columna de la condición", "estado");
    pick("Comparación", "≠ distinto");
    fireEvent.change(
      screen.getByRole("textbox", { name: "Valor a comparar" }),
      {
        target: { value: "Entregado" },
      }
    );
    expect(screen.getByText("7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(value).toBe(
      '{{sumRows rows "total" where="estado" op="ne" value="Entregado"}}'
    );
  });

  it("combines several conditions, all or any", () => {
    render(<Field />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    fireEvent.click(screen.getByRole("radio", { name: "Calcular" }));
    pick("Función", "Contar filas");
    const add = () =>
      fireEvent.click(
        screen.getByRole("button", { name: /Agregar condición/ })
      );
    const valueOf = (i: number) =>
      screen.getAllByRole("textbox", { name: "Valor a comparar" })[i]!;
    add();
    fireEvent.change(valueOf(0), { target: { value: "Fallido" } });
    add();
    const [, secondColumn] = screen.getAllByRole("button", {
      name: "Columna de la condición",
    });
    fireEvent.click(secondColumn!);
    fireEvent.click(screen.getByRole("button", { name: "total" }));
    const [, secondOp] = screen.getAllByRole("button", { name: "Comparación" });
    fireEvent.click(secondOp!);
    fireEvent.click(screen.getByRole("button", { name: "> mayor" }));
    fireEvent.change(valueOf(1), { target: { value: "8" } });
    // All: estado = Fallido and total > 8 — no row.
    expect(screen.getByText("0")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Alguna (o)" }));
    expect(screen.getByText("2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(value).toBe(
      '{{countRows rows where=(anyOf (cond "estado" "eq" "Fallido") (cond "total" "gt" "8"))}}'
    );
  });

  it("removes the condition from its row", () => {
    render(
      <Field
        initial={
          '{{sumRows rows "total" where="estado" op="eq" value="Fallido"}}'
        }
      />
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    expect(screen.getByText("2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar condición" }));
    expect(screen.getByText("17")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Agregar condición/ })
    ).toBeTruthy();
  });

  it("preserves the remaining condition field when an earlier row is removed", () => {
    render(
      <Field
        initial={
          '{{countRows rows where=(allOf (cond "estado" "eq" "Fallido") (cond "total" "gt" "8"))}}'
        }
      />
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    const options = { name: "Valor a comparar" };
    const [, remaining] = screen.getAllByRole("textbox", options);
    const [removeFirst] = screen.getAllByRole("button", {
      name: "Quitar condición",
    });
    fireEvent.click(removeFirst!);

    expect(screen.getByRole("textbox", options)).toBe(remaining);
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("reopens on the field's expression and adds to free text", () => {
    render(<Field initial="Total: " />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    pick("Columna", "estado");
    fireEvent.click(screen.getByRole("button", { name: "Agregar al final" }));
    expect(value).toBe("Total: {{row.estado}}");

    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    // Not one picked expression any more: still adds rather than replaces.
    expect(
      screen.getByRole("button", { name: "Agregar al final" })
    ).toBeTruthy();
  });

  it("reads back an expression it wrote", () => {
    render(<Field initial={'{{formatNumber (avgRows rows "total")}}'} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir el valor desde los datos" })
    );
    expect(
      screen
        .getByRole("radio", { name: "Calcular" })
        .getAttribute("aria-checked")
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Función" }).textContent).toBe(
      "Promedio"
    );
    // Formatted as a number in es-CL.
    expect(screen.getByText("5,667")).toBeTruthy();
  });
});
