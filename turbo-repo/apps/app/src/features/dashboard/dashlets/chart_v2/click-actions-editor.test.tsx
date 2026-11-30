// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ClickActionsEditor } from "./click-actions-editor";

const dictionary = es as unknown as I18nRecord;
const items = [
  {
    _id: "a",
    method: "goto" as const,
    name: "Ver casos",
    link: "/d?e={{row.estado}}",
    target: "_self" as const,
  },
  {
    _id: "b",
    method: "goto" as const,
    name: "Buscar",
    link: "https://x.com",
    target: "_blank" as const,
  },
];

function renderEditor() {
  const handlers = {
    onAdd: vi.fn(),
    onUpdate: vi.fn(),
    onRemove: vi.fn(),
    onMakePrimary: vi.fn(),
  };
  render(
    <ClickActionsEditor items={items} dictionary={dictionary} {...handlers} />
  );
  return handlers;
}

describe("ClickActionsEditor", () => {
  afterEach(cleanup);

  it("marks the first action as the click's and can promote another", () => {
    const handlers = renderEditor();
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first!).getByText("Clic")).toBeTruthy();
    expect(
      within(first!).queryByRole("button", { name: "Usar al hacer clic" })
    ).toBeNull();
    expect(within(second!).getByText("Clic derecho")).toBeTruthy();
    fireEvent.click(
      within(second!).getByRole("button", { name: "Usar al hacer clic" })
    );
    expect(handlers.onMakePrimary).toHaveBeenCalledWith("b");
  });

  it("edits where an action opens and adds or removes actions", () => {
    const handlers = renderEditor();
    const [first] = screen.getAllByRole("listitem");
    fireEvent.click(
      within(first!).getByRole("radio", { name: "Nueva pestaña" })
    );
    expect(handlers.onUpdate).toHaveBeenCalledWith("a", { target: "_blank" });
    fireEvent.click(
      within(first!).getByRole("button", { name: "Eliminar acción" })
    );
    expect(handlers.onRemove).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: /Agregar acción/ }));
    expect(handlers.onAdd).toHaveBeenCalled();
  });
});
