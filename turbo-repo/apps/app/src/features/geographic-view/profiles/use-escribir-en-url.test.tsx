import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

// la barra de filtros y el mapa usan el router de Next: este hook no debe
// tocarlo (cada router.replace pedía la página al servidor, 2 a 4 s)
const replace = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => "/app/es/geographic-view",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const { useEscribirEnUrl } = await import("./historic-url-sync");

function escribir() {
  return renderHook(() => useEscribirEnUrl()).result.current;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/app/es/geographic-view");
  replace.mockReset();
  push.mockReset();
});

afterEach(() => vi.restoreAllMocks());

describe("writing the historic params to the URL", () => {
  it("writes them with history.replaceState, never the Next router", () => {
    const spy = vi.spyOn(window.history, "replaceState");
    escribir()({ licensePlate: "AB12" });

    expect(window.location.search).toBe("?licensePlate=AB12");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the path (with its base path) and the other filters", () => {
    window.history.replaceState(
      null,
      "",
      "/app/es/geographic-view?trip=1&symptom_name=speed#mapa"
    );
    escribir()({ licensePlate: "AB12" });

    expect(window.location.pathname).toBe("/app/es/geographic-view");
    expect(window.location.hash).toBe("#mapa");
    const q = new URLSearchParams(window.location.search);
    expect(q.get("trip")).toBe("1");
    expect(q.get("symptom_name")).toBe("speed");
    expect(q.get("licensePlate")).toBe("AB12");
  });

  it("adds up two writes in a row instead of losing the first", () => {
    const escribirUrl = escribir();
    escribirUrl({ licensePlate: "AB12" });
    escribirUrl({
      date_range_from: "2026-12-17 08:00",
      date_range_to: "2026-12-17 14:00",
    });

    const q = new URLSearchParams(window.location.search);
    expect(q.get("licensePlate")).toBe("AB12");
    expect(q.get("date_range_from")).toBe("2026-12-17 08:00");
    expect(q.get("date_range_to")).toBe("2026-12-17 14:00");
  });

  it("removes a param with null or an empty value, and only that one", () => {
    window.history.replaceState(
      null,
      "",
      "/app/es/geographic-view?licensePlate=AB12&date_range_from=x&date_range_to=y&trip=1"
    );
    const escribirUrl = escribir();
    escribirUrl({ date_range_from: null, date_range_to: "" });

    const q = new URLSearchParams(window.location.search);
    expect(q.has("date_range_from")).toBe(false);
    expect(q.has("date_range_to")).toBe(false);
    expect(q.get("licensePlate")).toBe("AB12");
    expect(q.get("trip")).toBe("1");
  });

  it("does nothing when the URL already says that", () => {
    window.history.replaceState(
      null,
      "",
      "/app/es/geographic-view?licensePlate=AB12"
    );
    const spy = vi.spyOn(window.history, "replaceState");
    escribir()({ licensePlate: "AB12", date_range_from: null });

    expect(spy).not.toHaveBeenCalled();
  });

  it("leaves a clean path when the last param goes away", () => {
    window.history.replaceState(
      null,
      "",
      "/app/es/geographic-view?licensePlate=AB12"
    );
    escribir()({ licensePlate: null });

    expect(window.location.pathname + window.location.search).toBe(
      "/app/es/geographic-view"
    );
  });

  it("passes no state, so Next syncs useSearchParams with the new URL", () => {
    // con el estado de Next (__NA) su parche no actualiza useSearchParams
    window.history.replaceState({ __NA: true, tree: [1] }, "", "/x");
    const spy = vi.spyOn(window.history, "replaceState");
    escribir()({ licensePlate: "AB12" });

    expect(spy.mock.calls[0][0]).toBeNull();
  });
});
