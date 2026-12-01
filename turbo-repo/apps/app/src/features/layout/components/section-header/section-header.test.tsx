import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SectionHeader } from "./section-header";
import { HeaderPageActionsOutlet } from "../unified-header/header-actions";
import { HeaderPageActionsProvider } from "../unified-header/header-page-actions-context";

const actions = <button type="button">switch view</button>;

describe("SectionHeader headerActions", () => {
  it("renders actions inline when there is no unified header", () => {
    render(<SectionHeader headerActions={actions} />);

    const button = screen.getByRole("button", { name: "switch view" });
    expect(button.parentElement?.className).not.toContain("lg:hidden");
  });

  it("portals actions into the header and keeps an inline copy for small screens", () => {
    render(
      <HeaderPageActionsProvider>
        <HeaderPageActionsOutlet />
        <SectionHeader headerActions={actions} />
      </HeaderPageActionsProvider>
    );

    const outlet = screen.getByTestId("header-page-actions");
    expect(
      within(outlet).getByRole("button", { name: "switch view" })
    ).toBeTruthy();

    const copies = screen.getAllByRole("button", { name: "switch view" });
    expect(copies).toHaveLength(2);
    const inline = copies.find((el) => !outlet.contains(el));
    expect(inline?.parentElement?.className).toContain("lg:hidden");
  });
});
