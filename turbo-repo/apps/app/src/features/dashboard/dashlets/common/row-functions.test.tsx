import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { HbInlineInput } from "./settings-fields";
import { rowFunctionSnippet } from "./row-functions";

afterEach(cleanup);
beforeAll(() => {
  // jsdom has no layout; the dropdown scrolls its active item into view.
  Element.prototype.scrollIntoView = () => undefined;
});

describe("rowFunctionSnippet", () => {
  it("writes each function with the column selected to type over", () => {
    expect(rowFunctionSnippet("sumRows", "total")).toEqual({
      text: '{{sumRows rows "total"}}',
      select: [16, 21],
    });
    expect(rowFunctionSnippet("countRows", "total")).toEqual({
      text: "{{countRows rows}}",
    });
    expect(rowFunctionSnippet("pickRow", "estado").text).toBe(
      '{{pickRow rows "estado" "value" "estado"}}'
    );
  });

  it("escapes double quotes and selects the escaped column name", () => {
    const { text, select } = rowFunctionSnippet("sumRows", 'Precio "USD"');
    const escaped = String.raw`Precio \"USD\"`;
    expect(text).toBe(`{{sumRows rows "${escaped}"}}`);
    expect(text.slice(...select!)).toBe(escaped);
  });
});

function Field() {
  const [value, setValue] = useState("");
  return (
    <HbInlineInput
      aria-label="Valor"
      value={value}
      onChange={setValue}
      schemaSuggestions={["total", "estado"]}
    />
  );
}

describe("{{ autocomplete", () => {
  it("offers the row functions and inserts a whole expression", () => {
    render(<Field />);
    const input = screen.getByRole("textbox", { name: "Valor" });
    fireEvent.change(input, { target: { value: "{{", selectionStart: 2 } });
    fireEvent.click(screen.getByText("rows"));
    fireEvent.click(screen.getByText('{{sumRows rows "total"}}'));
    expect((input as HTMLInputElement).value).toBe('{{sumRows rows "total"}}');
  });
});
