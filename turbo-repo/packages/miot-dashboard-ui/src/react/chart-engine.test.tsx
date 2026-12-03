// @vitest-environment jsdom
import { startTransition, StrictMode, Suspense, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChartEngineView, type ChartPointEvent } from "./chart-engine";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const makeEngine = () => ({
  update: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  hideTooltip: vi.fn(),
});
it("updates in place, observes resize and disposes on replacement/unmount", () => {
  let resize = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        resize = fn;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const first = makeEngine(),
    second = makeEngine();
  const createFirst = vi.fn(() => first),
    createSecond = vi.fn(() => second);
  const view = render(
    <ChartEngineView
      createEngine={createFirst}
      option={{ value: 1 }}
      ariaLabel="Costs"
    />,
  );
  view.rerender(
    <ChartEngineView
      createEngine={createFirst}
      option={{ value: 2 }}
      ariaLabel="Costs"
    />,
  );
  expect(createFirst).toHaveBeenCalledOnce();
  expect(first.update).toHaveBeenLastCalledWith({ value: 2 });
  resize();
  expect(first.resize).toHaveBeenCalledOnce();
  expect(screen.getByText("Costs").className).toBe("miot-sr-only");
  fireEvent.pointerLeave(
    view.container.querySelector(".miot-chart-engine") as Element,
  );
  expect(first.hideTooltip).toHaveBeenCalledOnce();
  const oldResize = resize;
  view.rerender(
    <ChartEngineView
      createEngine={createSecond}
      option={{ value: 3 }}
      ariaLabel="Costs"
    />,
  );
  expect(first.dispose).toHaveBeenCalledOnce();
  oldResize();
  expect(first.resize).toHaveBeenCalledOnce();
  expect(second.update).toHaveBeenCalledExactlyOnceWith({ value: 3 });
  view.unmount();
  resize();
  expect(second.dispose).toHaveBeenCalledOnce();
  expect(second.resize).not.toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalledTimes(2);
});
it("handles Strict Mode replay and cleans up fallback resize listeners", () => {
  vi.stubGlobal("ResizeObserver", undefined);
  const engines: ReturnType<typeof makeEngine>[] = [];
  const createEngine = () => {
    const engine = makeEngine();
    engines.push(engine);
    return engine;
  };
  const view = render(
    <StrictMode>
      <ChartEngineView
        createEngine={createEngine}
        option="ready"
        ariaLabel="Chart"
      />
    </StrictMode>,
  );
  expect(engines).toHaveLength(2);
  expect(engines[0]!.dispose).toHaveBeenCalledOnce();
  fireEvent(window, new Event("resize"));
  expect(engines[0]!.resize).not.toHaveBeenCalled();
  expect(engines[1]!.resize).toHaveBeenCalledOnce();
  view.unmount();
  fireEvent(window, new Event("resize"));
  expect(engines[1]!.dispose).toHaveBeenCalledOnce();
  expect(engines[1]!.resize).toHaveBeenCalledOnce();
});

it("forwards point events to the latest handler and unsubscribes on dispose", () => {
  let emit: (event: ChartPointEvent) => void = () => {};
  const unsubscribe = vi.fn();
  const engine = {
    ...makeEngine(),
    onPoint: vi.fn((listener: (event: ChartPointEvent) => void) => {
      emit = listener;
      return unsubscribe;
    }),
  };
  const create = () => engine;
  const first = vi.fn();
  const second = vi.fn();
  const view = render(
    <ChartEngineView
      createEngine={create}
      option={{}}
      ariaLabel=""
      onPoint={first}
    />,
  );
  view.rerender(
    <ChartEngineView
      createEngine={create}
      option={{}}
      ariaLabel=""
      onPoint={second}
    />,
  );
  const event: ChartPointEvent = {
    kind: "click",
    rowIndex: 2,
    clientX: 1,
    clientY: 1,
    newTab: false,
  };
  emit(event);
  expect(engine.onPoint).toHaveBeenCalledOnce();
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledWith(event);
  view.unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it("keeps the displayed point handler during a suspended update", () => {
  let emit: (event: ChartPointEvent) => void = () => {};
  const engine = {
    ...makeEngine(),
    onPoint(listener: typeof emit) {
      emit = listener;
      return () => {};
    },
  };
  const create = () => engine;
  const current = vi.fn();
  const pending = vi.fn();
  const suspend = vi.fn(() => {
    throw new Promise<never>(() => {});
  });
  function Pending() {
    suspend();
    return null;
  }
  function Fixture() {
    const [updating, setUpdating] = useState(false);
    return (
      <>
        <button
          type="button"
          onClick={() => startTransition(() => setUpdating(true))}
        >
          Update chart
        </button>
        <Suspense fallback={null}>
          <ChartEngineView
            createEngine={create}
            option={updating ? "pending rows" : "current rows"}
            ariaLabel=""
            onPoint={updating ? pending : current}
          />
          {updating && <Pending />}
        </Suspense>
      </>
    );
  }

  render(<Fixture />);
  fireEvent.click(screen.getByRole("button", { name: "Update chart" }));
  expect(suspend).toHaveBeenCalled();
  const event: ChartPointEvent = {
    kind: "click",
    rowIndex: 0,
    clientX: 1,
    clientY: 1,
    newTab: false,
  };
  emit(event);
  expect(engine.update).toHaveBeenCalledExactlyOnceWith("current rows");
  expect(current).toHaveBeenCalledWith(event);
  expect(pending).not.toHaveBeenCalled();
});
