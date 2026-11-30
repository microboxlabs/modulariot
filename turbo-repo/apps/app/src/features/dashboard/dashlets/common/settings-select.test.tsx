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
  it("shows the chosen option, or the placeholder while there is none", () => {
    const { rerender } = render(
      <SettingsSelect
        ariaLabel="Columna"
        value="b"
        options={OPTIONS}
        onChange={() => undefined}
      />
    );
    expect(screen.getByRole("button", { name: "Columna" }).textContent).toBe(
      "Beta"
    );
    rerender(
      <SettingsSelect
        ariaLabel="Columna"
        value=""
        placeholder="Elegir"
        options={OPTIONS}
        onChange={() => undefined}
      />
    );
    expect(screen.getByRole("button", { name: "Columna" }).textContent).toBe(
      "Elegir"
    );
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
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("menuitem")).toBeNull();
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
