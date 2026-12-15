"use client";

import Image from "next/image";
import { twMerge } from "tailwind-merge";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  CONDITION_CODES,
  conditionsOn,
  parseConditions,
  toggleCondition,
} from "../model/condition-filter";
import { Conditions } from "./table-item.type";

type ConditionCode = (typeof CONDITION_CODES)[number];

const CONDITION_OF: Record<ConditionCode, string> = {
  "4": "code black",
  "3": "critic",
  "2": "compromised",
  "1": "observation",
  "9": "ignore condition",
};

/**
 * A button that is on, by its neighbours: alone, a pill; beside others that
 * are on, one block with them, round only at its ends, as the geographic
 * view's layers. The radius is a length, not "full", so it can move.
 */
function shapeOf(before: boolean, after: boolean): string {
  if (before && after) return "rounded-none";
  if (before) return "rounded-none rounded-r-[1.125rem]";
  if (after) return "rounded-none rounded-l-[1.125rem]";
  return "rounded-[1.125rem]";
}

/** Each condition's own colour, for its top and bottom lines while it is on. */
const ON: Record<ConditionCode, { fill: string; ground?: string }> = {
  // Code black is black: its words and lines are white on it.
  "4": { fill: "var(--on-4)", ground: "var(--color-black)" },
  "3": { fill: "var(--on-3)" },
  "2": { fill: "var(--on-2)" },
  "1": { fill: "var(--on-1)" },
  "9": { fill: "var(--on-9)" },
};

/**
 * The conditions' colours, the cards' too: code black alone, black by day and
 * white by night; the three levels one red, from dark to light as they get
 * less serious; the held cases teal, apart from them.
 */
const PALETTE = [
  "[--on-4:var(--color-white)]",
  "[--on-3:var(--color-red-700)]",
  "[--on-2:var(--color-red-500)]",
  "[--on-1:var(--color-red-300)]",
  "[--on-9:var(--color-teal-600)]",
  "[--on-all:var(--color-blue-600)] dark:[--on-all:var(--color-blue-700)]",
].join(" ");
const ALL_ON_COLOR = "var(--on-all)";

const EASE = "duration-300 ease-in-out motion-reduce:transition-none";

/**
 * Where a button meets a neighbour that is on too, the two colours ramp into
 * each other across the seam, appearing and going as the neighbour does.
 * Each side draws its half of one eased ramp, mixed in OKLab, so the colour
 * leaves one button and reaches the next without a band or an edge.
 */
const RAMP_STOPS = [
  // How much of the neighbour's colour, from the seam out: the first half of
  // a smoothstep, read backwards.
  [50, 0],
  [31.6, 25],
  [15.6, 50],
  [4.3, 75],
  [0, 100],
] as const;

function Ramp({
  side,
  own,
  other,
  shown,
}: Readonly<{
  side: "left" | "right";
  own: string;
  other: string;
  shown: boolean;
}>) {
  const stops = RAMP_STOPS.map(
    ([mix, at]) => `color-mix(in oklab, ${other} ${mix}%, ${own}) ${at}%`
  ).join(", ");
  return (
    <span
      className={twMerge(
        "absolute inset-y-0 w-12 transition-opacity",
        EASE,
        side === "left" ? "left-0" : "right-0",
        shown ? "opacity-100" : "opacity-0"
      )}
      style={{
        backgroundImage: `linear-gradient(in oklab to ${side === "left" ? "right" : "left"}, ${stops})`,
      }}
    />
  );
}

/** One line, along the top or the bottom of a button, with its ramps. */
function Line({
  at,
  color,
  before,
  after,
}: Readonly<{
  at: "top-0" | "bottom-0";
  color: string;
  before?: { color: string; on: boolean };
  after?: { color: string; on: boolean };
}>) {
  return (
    <>
      {/* The line itself never changes: it stops where the end caps' curves
          begin. Only the ramps and the caps fade, so nothing snaps. */}
      <span
        className={twMerge("absolute inset-x-[1.125rem] h-[1.5px]", at)}
        style={{ backgroundColor: color }}
      />
      {before && (
        <span className={twMerge("absolute left-0 h-[1.5px] w-12", at)}>
          <Ramp
            side="left"
            own={color}
            other={before.color}
            shown={before.on}
          />
        </span>
      )}
      {after && (
        <span className={twMerge("absolute right-0 h-[1.5px] w-12", at)}>
          <Ramp side="right" own={color} other={after.color} shown={after.on} />
        </span>
      )}
    </>
  );
}

/** A fixed half-pill end of the block; it fades, it never changes shape. */
function Cap({
  side,
  color,
  shown,
}: Readonly<{ side: "left" | "right"; color: string; shown: boolean }>) {
  return (
    <span
      className={twMerge(
        "absolute inset-y-0 w-[1.125rem] border-[1.5px] border-solid transition-opacity",
        EASE,
        side === "left"
          ? "left-0 rounded-l-[1.125rem] border-r-0"
          : "right-0 rounded-r-[1.125rem] border-l-0",
        shown ? "opacity-100" : "opacity-0"
      )}
      style={{ borderColor: color }}
    />
  );
}

/** How far a ground's colour takes to fade out into a neighbour. */
const GROUND_FADE = "4rem";

/**
 * The alpha of the ground's colour across the button, eased as the ramps
 * are: whole, then fading out toward each side that a neighbour is on at.
 */
function groundMask(before: boolean, after: boolean): string {
  const ease = [1, 0.84, 0.5, 0.16, 0];
  const out = ease
    .map(
      (alpha, i) =>
        `rgb(0 0 0 / ${alpha}) calc(100% - ${GROUND_FADE} * ${1 - i / 4})`
    )
    .join(", ");
  const into = [...ease]
    .reverse()
    .map((alpha, i) => `rgb(0 0 0 / ${alpha}) calc(${GROUND_FADE} * ${i / 4})`)
    .join(", ");
  const stops = [before ? into : "#000 0%", after ? out : "#000 100%"].join(
    ", "
  );
  return `linear-gradient(to right, ${stops})`;
}

/**
 * A button's own colour, over all of it: whole at its free ends, and fading
 * out, as the ramps do, where a neighbour that is on joins it.
 */
function Ground({
  color,
  before,
  after,
}: Readonly<{ color: string; before: boolean; after: boolean }>) {
  const joined = before || after;
  const mask = groundMask(before, after);
  return (
    <>
      <span
        className={twMerge(
          "absolute inset-0 transition-opacity",
          EASE,
          joined ? "opacity-0" : "opacity-100"
        )}
        style={{ backgroundColor: color }}
      />
      <span
        className={twMerge(
          "absolute inset-0 transition-opacity",
          EASE,
          joined ? "opacity-100" : "opacity-0"
        )}
        style={{
          backgroundColor: color,
          maskImage: mask,
          WebkitMaskImage: mask,
        }}
      />
    </>
  );
}

/**
 * The colour of a button that is on: a line along its top and another along
 * its bottom, which fade in as the button turns on and out as it turns off,
 * ramping into the colours of the buttons on beside it at their seams.
 */
function Fill({
  on,
  color,
  before,
  after,
  ground,
}: Readonly<{
  on: boolean;
  color: string;
  /** A colour that fills the whole button, under its lines. */
  ground?: string;
  before?: { color: string; on: boolean };
  after?: { color: string; on: boolean };
}>) {
  const free = (side?: { on: boolean }) => !side?.on;
  return (
    <span
      aria-hidden
      className={twMerge(
        "pointer-events-none absolute inset-0 transition-opacity",
        EASE,
        on ? "opacity-100" : "opacity-0"
      )}
    >
      {ground && (
        <Ground
          color={ground}
          before={before?.on ?? false}
          after={after?.on ?? false}
        />
      )}
      <Cap side="left" color={color} shown={free(before)} />
      <Cap side="right" color={color} shown={free(after)} />
      <Line at="top-0" color={color} before={before} after={after} />
      <Line at="bottom-0" color={color} before={before} after={after} />
    </span>
  );
}

const BUTTON_CLASS =
  "relative isolate flex h-9 min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden rounded-[1.125rem] px-3 text-sm transition-[color,border-radius] duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 motion-reduce:transition-none dark:focus-visible:ring-blue-800";
const ON_CLASS = "text-gray-900 dark:text-white";
/** On a ground of its own that is dark in both themes: white words. */
const ON_ON_GROUND_CLASS = "text-white";
const OFF_CLASS =
  "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white";

/**
 * How many cases a condition has, the number the bar is read for: a gray
 * badge of its own, as tall as the icon beside it, darker while on.
 */
const COUNT_CLASS =
  "relative flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums transition-colors duration-300 ease-in-out motion-reduce:transition-none";
const COUNT_ON_GROUND = "bg-white/20 text-white";
const COUNT_ON = "bg-gray-200 text-gray-900 dark:bg-gray-600 dark:text-white";
const COUNT_OFF =
  "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400";

/**
 * The condition filter across the whole width, over the other filters: one
 * bar of buttons that turn each condition on and off, with its icon and how
 * many cases it has. On, a button gets a line of its condition's colour along
 * its top and bottom, fading in and out; those on side by side join. "Todas"
 * turns them all on, the cases on hold too.
 */
export default function ConditionPills({
  dict,
  selected,
  counts,
  onChange,
  withAll = true,
}: Readonly<{
  dict: I18nRecord;
  /** The conditions chosen; none for the list as it comes. */
  selected: readonly string[];
  /** The cases of each condition, by code, once they are known. */
  counts: Readonly<Partial<Record<ConditionCode, number>>>;
  onChange: (next: string[]) => void;
  /** "Todas" before them; left out where the bar sits in the filters. */
  withAll?: boolean;
}>) {
  const on = conditionsOn(selected);
  const isOn = (index: number) => on.includes(CONDITION_CODES[index] ?? "");
  const allOn = CONDITION_CODES.every((code) => on.includes(code));
  return (
    <div
      role="group"
      aria-label={tr("symptoms.condition", dict)}
      className={`${PALETTE} flex overflow-hidden rounded-[1.25rem] border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/40`}
    >
      {withAll && (
        <button
          type="button"
          aria-pressed={allOn}
          onClick={() =>
            onChange(allOn ? [] : parseConditions(CONDITION_CODES.join()))
          }
          className={twMerge(
            BUTTON_CLASS,
            // Outside the conditions' scale: apart from them, never joined.
            "mr-1 flex-none px-4",
            allOn ? ON_CLASS : OFF_CLASS
          )}
        >
          <Fill on={allOn} color={ALL_ON_COLOR} />
          <span className="relative">
            {tr("symptoms.list.conditions_all", dict)}
          </span>
        </button>
      )}
      {CONDITION_CODES.map((code, index) => {
        const active = isOn(index);
        const condition = Conditions[CONDITION_OF[code]];
        const name = tr(`searchbar.icu_code_${code}`, dict);
        const count = counts[code];
        const before = index > 0 && isOn(index - 1);
        return (
          <button
            key={code}
            type="button"
            aria-pressed={active}
            aria-label={count === undefined ? name : `${name}: ${count}`}
            title={name}
            onClick={() => onChange(toggleCondition(selected, code))}
            className={twMerge(
              BUTTON_CLASS,
              active
                ? ON[code].ground
                  ? ON_ON_GROUND_CLASS
                  : ON_CLASS
                : OFF_CLASS,
              active && shapeOf(before, isOn(index + 1))
            )}
          >
            <Fill
              on={active}
              color={ON[code].fill}
              ground={ON[code].ground}
              before={
                index > 0
                  ? { color: ON[CONDITION_CODES[index - 1]].fill, on: before }
                  : undefined
              }
              after={
                index + 1 < CONDITION_CODES.length
                  ? {
                      color: ON[CONDITION_CODES[index + 1]].fill,
                      on: isOn(index + 1),
                    }
                  : undefined
              }
            />
            <span
              className={twMerge(
                "relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border transition-opacity duration-300 ease-in-out motion-reduce:transition-none",
                condition.innerColor,
                condition.color,
                !active && "opacity-60"
              )}
            >
              <Image src={condition.icon} alt="" width={24} height={24} />
            </span>
            <span className="relative hidden truncate md:block">{name}</span>
            {count !== undefined && (
              <span
                className={twMerge(
                  COUNT_CLASS,
                  active
                    ? ON[code].ground
                      ? COUNT_ON_GROUND
                      : COUNT_ON
                    : COUNT_OFF
                )}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
