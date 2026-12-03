import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsSelect } from "./settings-select";

afterEach(cleanup);

const OPTIONS = [
  { value: "a", label: "Alfa" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma", disabled: true },
];

describe("SettingsSelect", () => {
  it("exposes the chosen value and uses the empty choice when the saved value is missing", () => {
    const options = [{ value: "", label: "Elegir" }, ...OPTIONS];
    const { rerender } = render(
      <SettingsSelect
        ariaLabel="Columna"
        value="b"
        options={options}
        onChange={() => undefined}
      />
    );
    expect(
      screen.getByRole("button", { name: "Columna" })
    ).toHaveAccessibleDescription("Beta");
    rerender(
      <SettingsSelect
        ariaLabel="Columna"
        value="missing"
        options={options}
        onChange={() => undefined}
      />
    );
    expect(
      screen.getByRole("button", { name: "Columna" })
    ).toHaveAccessibleDescription("Elegir");
  });

  it("opens a menu of the options and picks one", () => {
    const onChange = vi.fn();
    render(
      <SettingsSelect
        ariaLabel="Columna"
        value="a"
        options={OPTIONS}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Columna" }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Alfa",
      "Beta",
      "Gamma",
    ]);
    expect(items[2]!.querySelector("button")!.disabled).toBe(true);
    expect(
      screen.getByRole("button", { name: "Alfa", current: true })
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Beta", current: false })
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("closes without a change when reselecting the current option", () => {
    const onChange = vi.fn();
    render(
      <SettingsSelect
        ariaLabel="Proveedor"
        value="a"
        options={OPTIONS}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Proveedor" }));
    fireEvent.click(screen.getByRole("button", { name: "Alfa" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("can be named by a label", () => {
    render(
      <>
        <label htmlFor="col">Columna X</label>
        <SettingsSelect
          id="col"
          value="a"
          options={OPTIONS}
          onChange={() => undefined}
        />
      </>
    );
    expect(screen.getByRole("button", { name: "Columna X" })).toBeTruthy();
  });
});
