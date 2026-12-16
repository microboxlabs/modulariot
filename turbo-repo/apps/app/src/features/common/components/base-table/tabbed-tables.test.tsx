import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TabbedTables } from "./tabbed-tables";

describe("TabbedTables", () => {
  it("renders nothing without tabs", () => {
    const { container } = render(<TabbedTables label="Tablas" tabs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows one table at a time, chosen in the selector", () => {
    render(
      <TabbedTables
        label="Tablas"
        tabs={[
          { key: "a", label: "Hitos", table: <p>hitos</p> },
          { key: "b", label: "Cargas", table: <p>cargas</p> },
        ]}
      />
    );
    expect(screen.getByText("hitos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Cargas" }));
    expect(screen.getByRole("tabpanel", { name: "Cargas" })).toHaveTextContent(
      "cargas"
    );
    expect(screen.queryByText("hitos")).toBeNull();
  });
});
