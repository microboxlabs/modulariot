import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OptionsFilter } from "./header-filters";

const labels = {
  filter: "Filter by operator",
  clear: "Clear",
  noOptions: "None",
};
const optionLabel = (v: string) =>
  ({ required: "Operators only", none: "No operator" })[v] ?? v;

function show(selected: string[]) {
  const onChange = vi.fn();
  render(
    <OptionsFilter
      label="Operator"
      labels={labels}
      options={["required", "none"]}
      optionLabel={optionLabel}
      selected={selected}
      onChange={onChange}
      single
    />
  );
  return onChange;
}

describe("OptionsFilter, one choice at a time", () => {
  it("reads its choice instead of a count", () => {
    show(["required"]);
    const boton = screen.getByRole("button", { name: "Filter by operator" });
    expect(boton).toHaveTextContent("Operators only");
    expect(boton).not.toHaveTextContent("1");
  });

  it("reads the filter's name with nothing chosen", () => {
    show([]);
    expect(
      screen.getByRole("button", { name: "Filter by operator" })
    ).toHaveTextContent("Operator");
  });

  it("replaces the choice instead of adding to it", () => {
    const onChange = show(["required"]);
    fireEvent.click(screen.getByRole("button", { name: "Filter by operator" }));
    fireEvent.click(screen.getByText("No operator"));
    expect(onChange).toHaveBeenCalledWith(["none"]);
  });
});
