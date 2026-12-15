import { describe, expect, it } from "vitest";
import { byCondition } from "./symptom-order";

const row = (id: string, condition: string) => ({ id, condition });

describe("byCondition", () => {
  it("puts code black first and the cases under treatment last", () => {
    const rows = [
      row("a", "under treatment"),
      row("b", "under observation"),
      row("c", "code black"),
      row("d", "critic"),
      row("e", "compromised condition"),
      row("f", "ignore condition"),
    ];
    expect(byCondition(rows).map((r) => r.id)).toEqual([
      "c",
      "d",
      "e",
      "b",
      "f",
      "a",
    ]);
  });

  it("keeps the server's order within a condition", () => {
    const rows = [
      row("1", "critic"),
      row("2", "code black"),
      row("3", "critic"),
      row("4", "code black"),
    ];
    expect(byCondition(rows).map((r) => r.id)).toEqual(["2", "4", "1", "3"]);
  });
});
