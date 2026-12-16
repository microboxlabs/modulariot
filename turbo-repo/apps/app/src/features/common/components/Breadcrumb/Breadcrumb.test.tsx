import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Breadcrumb, type Crumb } from "./Breadcrumb";

const dict = { dashboardServer: "Dashboards", ops: "Translated" };

describe("Breadcrumb", () => {
  it("translates string levels and leaves them as text", () => {
    render(<Breadcrumb path={["dashboardServer", "Fleet"]} dict={dict} />);
    expect(screen.getByText("Dashboards").closest("a")).toBeNull();
    expect(screen.getByText("Fleet").closest("[aria-current]")).not.toBeNull();
  });

  it("shows a level's own label as it is, even when it is also a key", () => {
    render(
      <Breadcrumb path={["dashboardServer", { label: "ops" }]} dict={dict} />
    );
    expect(screen.getByText("ops")).toBeInTheDocument();
  });

  it("links the levels that lead somewhere, but never the last one", () => {
    render(
      <Breadcrumb
        path={[
          { label: "Dashboards", href: "/es/dashboards" },
          { label: "Ops", href: "/es/dashboards?folder=ops" },
          { label: "Fleet", href: "/nope" },
        ]}
      />
    );
    expect(screen.getByRole("link", { name: "Dashboards" })).toHaveAttribute(
      "href",
      "/es/dashboards"
    );
    expect(screen.getByRole("link", { name: "Ops" })).toHaveAttribute(
      "href",
      "/es/dashboards?folder=ops"
    );
    expect(screen.queryByRole("link", { name: "Fleet" })).toBeNull();
  });

  it("opens a level in place, and takes items dropped on it", () => {
    const onOpen = vi.fn();
    const drop = { isTarget: false, onOver: vi.fn(), onDrop: vi.fn() };
    render(
      <Breadcrumb
        label="Folder path"
        path={[{ label: "Dashboards", onOpen, drop }, { label: "Ops" }]}
      />
    );
    expect(
      screen.getByRole("navigation", { name: "Folder path" })
    ).toBeVisible();
    const root = screen.getByRole("button", { name: "Dashboards" });
    fireEvent.click(root);
    expect(onOpen).toHaveBeenCalledOnce();
    fireEvent.dragOver(root, { dataTransfer: {} });
    fireEvent.drop(root, { dataTransfer: {} });
    expect(drop.onOver).toHaveBeenCalledOnce();
    expect(drop.onDrop).toHaveBeenCalledOnce();
  });

  describe("with a long trail", () => {
    const trail = (extra: Partial<Crumb> = {}) => [
      { label: "One" },
      { label: "Two", ...extra },
      { label: "Three" },
      { label: "Four" },
      { label: "Five" },
    ];

    it("keeps the middle levels in a menu", () => {
      const onOpen = vi.fn();
      render(<Breadcrumb path={trail({ onOpen })} />);
      expect(screen.queryByText("Two")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Two / Three" }));
      fireEvent.click(screen.getByRole("button", { name: "Two" }));
      expect(onOpen).toHaveBeenCalledOnce();
      expect(screen.queryByText("Two")).toBeNull();
    });

    it("returns focus to the trigger when Escape closes the menu", () => {
      render(<Breadcrumb path={trail({ href: "/es/two" })} />);
      const menu = screen.getByRole("button", { name: "Two / Three" });
      fireEvent.click(menu);
      const link = screen.getByRole("link", { name: "Two" });
      link.focus();
      expect(link).toHaveFocus();
      fireEvent.keyDown(link, { key: "Escape" });
      expect(screen.queryByRole("link", { name: "Two" })).toBeNull();
      expect(menu).toHaveFocus();
    });

    it("opens the menu while items are dragged over it, until the drag ends", () => {
      const drop = { isTarget: false, onOver: vi.fn(), onDrop: vi.fn() };
      const { rerender } = render(
        <Breadcrumb path={trail({ onOpen: vi.fn(), drop })} />
      );
      fireEvent.dragEnter(screen.getByRole("button", { name: "Two / Three" }));
      fireEvent.drop(screen.getByRole("button", { name: "Two" }), {
        dataTransfer: {},
      });
      expect(drop.onDrop).toHaveBeenCalledOnce();
      rerender(<Breadcrumb path={trail({ onOpen: vi.fn() })} />);
      expect(screen.queryByText("Two")).toBeNull();
    });
  });

  it("renames the current level in place", () => {
    const onRename = vi.fn();
    render(
      <Breadcrumb
        path={["dashboardServer", { label: "Fleet", onRename }]}
        dict={{ ...dict, renameDashboard: "Rename" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Rename" });
    fireEvent.change(input, { target: { value: " Fleet 2 " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).toHaveBeenCalledExactlyOnceWith("Fleet 2");
  });

  describe("on a narrow screen", () => {
    afterEach(() => vi.unstubAllGlobals());
    const narrow = () =>
      vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));

    it("keeps the current page and puts the levels above it in the menu", () => {
      narrow();
      render(
        <Breadcrumb
          path={[{ label: "Flota", href: "/es/fleet" }, { label: "AB-12" }]}
        />
      );
      expect(screen.getByText("AB-12")).toBeVisible();
      expect(screen.queryByRole("link")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Flota" }));
      expect(screen.getByRole("link", { name: "Flota" })).toBeVisible();
    });

    it("shows the level above as plain text when nothing above leads anywhere", () => {
      narrow();
      render(
        <Breadcrumb path={[{ label: "Viajes" }, { label: "Despachos" }]} />
      );
      expect(screen.getByText("Despachos")).toBeVisible();
      expect(screen.getByText("Viajes")).toBeVisible();
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows only the nearest level above, with all of them in its menu", () => {
      narrow();
      const onRename = vi.fn();
      render(
        <Breadcrumb
          path={[
            { label: "Dashboards", href: "/es/dashboards" },
            { label: "Operaciones", onOpen: vi.fn() },
            { label: "Resumen", onRename },
          ]}
        />
      );
      expect(screen.queryByText("Dashboards")).toBeNull();
      fireEvent.click(screen.getByText("Operaciones"));
      expect(screen.getByRole("link", { name: "Dashboards" })).toBeVisible();
      fireEvent.click(screen.getByText("Resumen"));
      const input = screen.getByRole("textbox");
      fireEvent.change(input, { target: { value: "Semana" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(onRename).toHaveBeenCalledWith("Semana");
    });
  });
});
