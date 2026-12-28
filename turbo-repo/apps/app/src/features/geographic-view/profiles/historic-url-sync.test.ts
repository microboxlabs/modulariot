import { describe, expect, it } from "vitest";
import { historicoDeUrl } from "./historic-url-sync";

describe("historic from the filter bar", () => {
  it("reads the plate and the range the filter bar writes", () => {
    const q = historicoDeUrl(
      new URLSearchParams(
        "licensePlate=ab12&date_range_from=2026-12-17 08:00&date_range_to=2026-12-17 14:00"
      )
    );
    expect(q.placa).toBe("AB12");
    expect(Date.parse(q.desde)).toBe(Date.parse("2026-12-17T08:00:00"));
    expect(Date.parse(q.hasta)).toBe(Date.parse("2026-12-17T14:00:00"));
  });

  it("leaves out what is missing or not a date", () => {
    expect(historicoDeUrl(new URLSearchParams("date_range_from=nope"))).toEqual(
      { placa: "", desde: "", hasta: "" }
    );
  });
});
