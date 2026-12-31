import { afterEach, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { imagenDeIcono, useIconosBadges } from "./place-icon-images";
import { claveChip } from "./place-name-layer";
import type { ItemNombre } from "./place-labels";

const item: ItemNombre = {
  id: "p1",
  name: "Planta",
  color: "#1C64F2",
  icon: "hi2-outline-camera",
  ancla: [-33, -70],
};

afterEach(() => vi.unstubAllGlobals());

it("loads the picked icon and gives its badge a new image", async () => {
  const srcs: string[] = [];
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      set src(v: string) {
        srcs.push(v);
        queueMicrotask(() => this.onload?.());
      }
    }
  );
  const before = claveChip(item);
  const items = [item];
  const { result } = renderHook(() => useIconosBadges(items));
  await waitFor(() => expect(result.current).toBe(1), { timeout: 10_000 });

  expect(decodeURIComponent(srcs[0] ?? "")).toMatch(/<svg.*<path/);
  expect(imagenDeIcono(item.icon)).toBeDefined();
  expect(claveChip(item)).not.toBe(before);
  // no icon picked: the default pin, nothing to load
  expect(imagenDeIcono("")).toBeUndefined();
}, 15_000);
