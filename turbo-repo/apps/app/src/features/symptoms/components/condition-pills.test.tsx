import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import ConditionPills from "./condition-pills";

function show(selected: string[]) {
  const onChange = vi.fn();
  render(
    <ConditionPills
      dict={es}
      selected={selected}
      counts={{ "4": 10, "3": 8 }}
      onChange={onChange}
    />
  );
  const button = (name: RegExp) => screen.getByRole("button", { name });
  return { onChange, button };
}

describe("ConditionPills", () => {
  it("has the levels on at first, with their counts, and not the held cases", () => {
    const { button } = show([]);
    expect(button(/^Código negro: 10$/)).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(button(/^Ignorados/)).toHaveAttribute("aria-pressed", "false");
    expect(button(/^Todas$/)).toHaveAttribute("aria-pressed", "false");
  });

  it("turns one off, and all of them on", () => {
    const { button, onChange } = show([]);
    fireEvent.click(button(/^Código negro/));
    expect(onChange).toHaveBeenLastCalledWith(["3", "2", "1"]);
    fireEvent.click(button(/^Todas$/));
    expect(onChange).toHaveBeenLastCalledWith(["4", "3", "2", "1", "9"]);
  });
});
