import { describe, expect, it } from "vitest";
import { TEMPLATE_FUNCTIONS, templateFunctionsOf } from "./catalog";
import { dashboardHelpers } from "./helpers";

describe("template function catalog", () => {
  it("describes exactly the registered helpers", () => {
    expect(TEMPLATE_FUNCTIONS.map((fn) => fn.name).sort()).toEqual(
      Object.keys(dashboardHelpers).sort(),
    );
  });

  it("lists a group's functions", () => {
    expect(templateFunctionsOf("rows").map((fn) => fn.name)).toEqual([
      "sumRows",
      "avgRows",
      "minRows",
      "maxRows",
      "countRows",
      "pickRow",
    ]);
  });
});
