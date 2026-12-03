import { expect, it } from "vitest";
import { buildMixedChartOption, type MixedChartOptions } from "./mixed";
const config: MixedChartOptions = {
  chartFamily: "cartesian",
  xAxisColumn: "name",
  representations: [
    { type: "bar", columnKey: "cost", label: "Cost", showLabels: true },
    {
      type: "line",
      columnKey: "count",
      label: "Count",
      yAxisIndex: 1,
      smooth: true,
    },
  ],
  xAxisLabel: "Service",
  yAxisLabel: "USD",
  yAxisLabelRight: "Count",
  dualYAxis: true,
  showLegend: true,
  colorPalette: "default",
  customColors: [],
  horizontal: false,
};
it("preserves mixed series, dual axes, null gaps and per-series controls", () => {
  const option = buildMixedChartOption(config, [
    { name: "A", cost: "5", count: "2" },
    { name: "B", cost: "bad", count: "3" },
  ]);
  expect(option.yAxis).toMatchObject([
    { name: "USD" },
    { name: "Count", position: "right", splitLine: { show: false } },
  ]);
  expect(option.series).toMatchObject([
    {
      type: "bar",
      yAxisIndex: 0,
      data: [5, null],
      label: { show: true, position: "top" },
    },
    { type: "line", yAxisIndex: 1, smooth: true, data: [2, 3] },
  ]);
});
it("keeps scatter on category axes and preserves row indices plus color precedence", () => {
  const option = buildMixedChartOption(
    {
      ...config,
      horizontal: true,
      customColors: ["#123456"],
      representations: [
        { type: "scatter", columnKey: "cost", label: "Cost", color: "#abcdef" },
      ],
    },
    [
      { name: "A", cost: "bad" },
      { name: "B", cost: "4" },
    ],
    false,
    undefined,
    600,
    { colorForValue: () => "#ff0000" },
  );
  expect(option.xAxis).toMatchObject({ type: "category", data: ["A", "B"] });
  expect(option.series).toMatchObject([
    {
      itemStyle: { color: "#123456" },
      data: [{ value: [1, 4, 1], itemStyle: { color: "#ff0000" } }],
    },
  ]);
});
it("supports horizontal bars and shares pie/gauge empty-state translations", () => {
  expect(
    buildMixedChartOption({ ...config, horizontal: true }, [
      { name: "A", cost: "1", count: "2" },
    ]).yAxis,
  ).toMatchObject({ type: "category", inverse: true });
  for (const chartFamily of ["pie", "gauge"] as const) {
    expect(
      buildMixedChartOption(
        { ...config, chartFamily },
        [{ name: "A", cost: "bad" }],
        false,
        "Sin datos",
      ).graphic,
    ).toMatchObject({ style: { text: "Sin datos" } });
  }
});

it("places the legend on its side and makes room for it", () => {
  const rows = [{ name: "A", cost: "5", count: "2" }];
  const bottom = buildMixedChartOption(config, rows);
  expect(bottom.legend).toMatchObject({ bottom: 0, left: "center" });

  const top = buildMixedChartOption(
    { ...config, legendPosition: "top", legendAlign: "end" },
    rows,
  );
  expect(top.legend).toMatchObject({
    top: 0,
    left: "right",
    orient: "horizontal",
  });
  expect(top.grid).toMatchObject({ top: 64 });

  const right = buildMixedChartOption(
    {
      ...config,
      legendPosition: "right",
      legendAlign: "start",
      representations: [
        {
          type: "bar",
          columnKey: "cost",
          label: "A long legend label for a narrow chart",
        },
      ],
    },
    rows,
    false,
    undefined,
    240,
  );
  expect(right.legend).toMatchObject({
    right: 0,
    top: "top",
    orient: "vertical",
    textStyle: { width: 40, overflow: "truncate" },
  });
  expect(right.grid).toMatchObject({ right: 88 });
});

it("reserves a separate area for a side legend on a narrow pie chart", () => {
  const option = buildMixedChartOption(
    {
      ...config,
      chartFamily: "pie",
      legendPosition: "left",
      legendAlign: "center",
    },
    [{ name: "A long legend label for a narrow chart", cost: "5" }],
    false,
    undefined,
    240,
  );
  expect(option.legend).toMatchObject({
    left: 0,
    top: "middle",
    orient: "vertical",
    textStyle: { width: 40, overflow: "truncate" },
  });
  expect(option.series).toMatchObject([
    { type: "pie", left: 80, center: ["50%", "50%"] },
  ]);
});
