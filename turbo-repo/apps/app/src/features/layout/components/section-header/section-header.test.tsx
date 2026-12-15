import React, { type PropsWithChildren } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SectionHeader } from "./section-header";
import { HeaderPageActionsOutlet } from "../unified-header/header-actions";
import {
  HeaderPageActionsProvider,
  useHeaderCrumbSlot,
} from "../unified-header/header-page-actions-context";

const actions = <button type="button">switch view</button>;

/** The header's breadcrumb area: page-defined slot, else the route trail. */
function CrumbArea() {
  const { setOutlet, overridden } = useHeaderCrumbSlot();
  return (
    <div data-testid="header-crumbs">
      <div ref={setOutlet} />
      {!overridden && <span>route trail</span>}
    </div>
  );
}

function UnifiedHeaderStub({ children }: Readonly<PropsWithChildren>) {
  return (
    <HeaderPageActionsProvider>
      <CrumbArea />
      <HeaderPageActionsOutlet />
      {children}
    </HeaderPageActionsProvider>
  );
}

describe("SectionHeader", () => {
  it("renders the classic strip when there is no unified header", () => {
    render(
      <SectionHeader path={[{ label: "crumbs" }]} headerActions={actions} />
    );

    expect(screen.getByText("crumbs")).toBeTruthy();
    const button = screen.getByRole("button", { name: "switch view" });
    expect(button.closest(".lg\\:hidden")).toBeNull();
  });

  it("puts its breadcrumb in the header, replacing the route trail", () => {
    render(
      <UnifiedHeaderStub>
        <SectionHeader path={[{ label: "Dashboards" }, { label: "Ventas" }]} />
      </UnifiedHeaderStub>
    );

    const crumbs = screen.getByTestId("header-crumbs");
    expect(within(crumbs).getByText("Ventas")).toBeTruthy();
    expect(screen.queryByText("route trail")).toBeNull();
  });

  it("restores the route trail when the page unmounts", () => {
    const { rerender } = render(
      <UnifiedHeaderStub>
        <SectionHeader path={[{ label: "page trail" }]} />
      </UnifiedHeaderStub>
    );
    rerender(<UnifiedHeaderStub />);

    expect(screen.getByText("route trail")).toBeTruthy();
    expect(screen.queryByText("page trail")).toBeNull();
  });

  it("moves its controls into the header, once", () => {
    render(
      <UnifiedHeaderStub>
        <SectionHeader
          path={[{ label: "crumbs" }]}
          rightContent={<button type="button">edit</button>}
        />
      </UnifiedHeaderStub>
    );

    const outlet = screen.getByTestId("header-page-actions");
    expect(within(outlet).getByRole("button", { name: "edit" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "edit" })).toHaveLength(1);
  });
});
