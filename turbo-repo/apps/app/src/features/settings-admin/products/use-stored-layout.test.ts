import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { layoutStorageKey, useStoredLayout } from "./use-stored-layout";

afterEach(() => localStorage.clear());

describe("useStoredLayout", () => {
  it("keeps the choice across a reload", () => {
    const first = renderHook(() => useStoredLayout("products", "cards"));
    act(() => first.result.current[1]("list"));
    first.unmount();

    const reloaded = renderHook(() => useStoredLayout("products", "cards"));

    expect(reloaded.result.current[0]).toBe("list");
    expect(localStorage.getItem(layoutStorageKey("products"))).toBe("list");
  });

  it("keeps one choice per list", () => {
    const products = renderHook(() => useStoredLayout("products", "cards"));
    act(() => products.result.current[1]("list"));

    const coupons = renderHook(() => useStoredLayout("coupons", "cards"));
    const subscribers = renderHook(() =>
      useStoredLayout("subscribers", "list")
    );

    expect(coupons.result.current[0]).toBe("cards");
    expect(subscribers.result.current[0]).toBe("list");
  });

  it("ignores a stored value that is not a layout", () => {
    localStorage.setItem(layoutStorageKey("codes"), "grid");

    const { result } = renderHook(() => useStoredLayout("codes", "list"));

    expect(result.current[0]).toBe("list");
  });
});
