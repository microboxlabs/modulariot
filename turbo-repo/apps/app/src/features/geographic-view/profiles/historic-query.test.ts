import { describe, expect, it } from "vitest";
import { historicoListo } from "./geographic-profile-context";

describe("historicoListo", () => {
  it("needs a license plate and both ends of the range", () => {
    expect(historicoListo({ placa: "", desde: "a", hasta: "b" })).toBe(false);
    expect(historicoListo({ placa: "  ", desde: "a", hasta: "b" })).toBe(false);
    expect(historicoListo({ placa: "AB12", desde: "", hasta: "b" })).toBe(
      false
    );
    expect(historicoListo({ placa: "AB12", desde: "a", hasta: "b" })).toBe(
      true
    );
  });
});
