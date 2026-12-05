import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../data/json-client";
import InlineText, { DOUBLE_CLICK_MS, LONG_PRESS_MS } from "./inline-text";

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function renderText(props: Partial<Parameters<typeof InlineText>[0]> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onActivate = vi.fn();
  render(
    <InlineText
      value="Trama"
      placeholder="trama"
      label="Edit name"
      errorText="The product could not be saved."
      required
      maxLength={80}
      textClassName="text-base"
      onSave={onSave}
      onActivate={onActivate}
      {...props}
    />
  );
  return { onSave, onActivate };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  toast.error.mockReset();
});

describe("InlineText", () => {
  it("saves on Enter after the pencil starts editing", async () => {
    const { onSave } = renderText();

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(input, { target: { value: " Trama Pro " } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });

    expect(onSave).toHaveBeenCalledWith("Trama Pro");
    expect(screen.getByRole("button", { name: "Edit name" })).toHaveFocus();
  });

  it("cancels on Escape without saving, and saves on leaving the field", async () => {
    const { onSave } = renderText();

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    let input = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(input, { target: { value: "Other" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Trama")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    input = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(input, { target: { value: "Other" } });
    await act(async () => {
      fireEvent.blur(input);
    });

    expect(onSave).toHaveBeenCalledWith("Other");
  });

  it("does not save an empty required value", async () => {
    const { onSave } = renderText();

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(input, { target: { value: "  " } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Trama")).toBeInTheDocument();
  });

  it("edits on double click and opens on a single click", () => {
    const { onActivate } = renderText();
    const text = screen.getByText("Trama");

    fireEvent.click(text, { detail: 1 });
    fireEvent.click(text, { detail: 2 });
    fireEvent.doubleClick(text);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_MS));

    expect(onActivate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("textbox", { name: "Edit name" })
    ).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    fireEvent.click(screen.getByText("Trama"), { detail: 1 });
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_MS));

    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("edits on a long press by touch without opening", () => {
    const { onActivate } = renderText();
    const text = screen.getByText("Trama");

    fireEvent.pointerDown(text, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));

    expect(
      screen.getByRole("textbox", { name: "Edit name" })
    ).toBeInTheDocument();
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("puts the old value back and shows the refusal when saving fails", async () => {
    const onSave = vi.fn().mockRejectedValue(
      new ApiError({
        status: 400,
        url: "/x",
        message: "name is required",
        code: "invalid_request",
      })
    );
    renderText({ onSave });

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(input, { target: { value: "Other" } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });

    expect(screen.getByText("Trama")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith(
      "name is required (invalid_request)"
    );
  });

  it("adds a line with Shift+Enter in a multiline field", () => {
    const { onSave } = renderText({ multiline: true, required: false });

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    expect(
      fireEvent.keyDown(screen.getByRole("textbox"), {
        key: "Enter",
        shiftKey: true,
      })
    ).toBe(true);

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
