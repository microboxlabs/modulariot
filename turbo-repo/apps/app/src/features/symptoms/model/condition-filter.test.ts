import { describe, expect, it } from "vitest";
import {
  conditionRequests,
  matchesCondition,
  parseConditions,
  toggleCondition,
} from "./condition-filter";

describe("the condition filter", () => {
  it("reads every level without the cases on hold as nothing chosen", () => {
    expect(parseConditions(null)).toEqual([]);
    expect(parseConditions("1,2,3,4")).toEqual([]);
    expect(parseConditions("9,3")).toEqual(["3", "9"]);
    expect(parseConditions("6")).toEqual(["6"]);
  });

  it("turns one on and off from every level", () => {
    expect(toggleCondition([], "4")).toEqual(["3", "2", "1"]);
    expect(toggleCondition(["3", "2", "1"], "4")).toEqual([]);
    expect(toggleCondition([], "9")).toEqual(["4", "3", "2", "1", "9"]);
    // The last one off: every level again.
    expect(toggleCondition(["3"], "3")).toEqual([]);
  });

  it("only includes held cases in selected levels when requested", () => {
    const row = { icu_code: "3", ignored: {} };
    expect(matchesCondition(row, conditionRequests(["3", "4"]))).toBe(false);
    expect(matchesCondition(row, conditionRequests(["3", "4", "9"]))).toBe(
      true
    );
  });

  it.each([
    [[], { levels: "", held: false, keep: null }],
    [["3"], { levels: "3", held: false, keep: null }],
    [["9"], { levels: null, held: true, keep: null }],
    [["4", "3"], { levels: "", held: false, keep: ["4", "3"] }],
    [["3", "9"], { levels: "3", held: true, keep: null }],
    [["4", "3", "2", "1", "9"], { levels: "", held: true, keep: null }],
  ])("asks the server for %j one condition at a time", (selected, expected) => {
    expect(conditionRequests(selected)).toEqual(expected);
  });
});
