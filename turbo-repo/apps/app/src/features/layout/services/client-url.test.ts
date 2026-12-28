import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reemplazarQuery } from "./client-url";

beforeEach(() => window.history.replaceState(null, "", "/app/es/mapa"));
afterEach(() => vi.restoreAllMocks());

describe("reemplazarQuery", () => {
  it("sets the query on the current path, keeping base path and hash", () => {
    window.history.replaceState(null, "", "/app/es/mapa?old=1#zona");
    expect(reemplazarQuery(new URLSearchParams("a=1&b=2"))).toBe(true);

    expect(window.location.pathname).toBe("/app/es/mapa");
    expect(window.location.search).toBe("?a=1&b=2");
    expect(window.location.hash).toBe("#zona");
  });

  it("leaves a clean path for an empty query", () => {
    window.history.replaceState(null, "", "/app/es/mapa?a=1");
    reemplazarQuery(new URLSearchParams());

    expect(window.location.pathname + window.location.search).toBe(
      "/app/es/mapa"
    );
  });

  it("does nothing when the query is already that one", () => {
    window.history.replaceState(null, "", "/app/es/mapa?a=1");
    const spy = vi.spyOn(window.history, "replaceState");

    expect(reemplazarQuery(new URLSearchParams("a=1"))).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("passes no state, so Next syncs useSearchParams", () => {
    window.history.replaceState({ __NA: true }, "", "/app/es/mapa");
    const spy = vi.spyOn(window.history, "replaceState");
    reemplazarQuery(new URLSearchParams("a=1"));

    expect(spy.mock.calls[0][0]).toBeNull();
  });
});
