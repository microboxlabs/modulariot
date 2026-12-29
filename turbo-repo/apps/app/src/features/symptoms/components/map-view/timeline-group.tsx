import { TreatmentsGeneralResponseItem } from "@/app/api/treatments/general/route.type";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import ConditionIcon from "../condition-icon";
import {
  TimelineElement,
  ConditionsAgg,
} from "@/features/symptoms/types/timeline";
import SymptomIcon from "../symtom-icon";
import phoneIcon from "@assets/timeline/phone.svg";
import messageIcon from "@assets/timeline/message-dots.svg";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FormattedDate } from "@/features/common/components/formatted-date";
import TreatmentsTimelineBox from "./treatments-timeline-box";
import { timelineDurationMinutes } from "../../model/timeline-duration";

/*
function formatDate(date: Date, lang: string): string {
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  };

  return new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-US", options)
    .format(date)
    .toUpperCase()
    .replace(".", "")
    .replace(",", "");
}
*/

function TimelineCaseBadges({
  isCurrent,
  closedAt,
  dict,
}: Readonly<{
  isCurrent: boolean;
  closedAt: string | null | undefined;
  dict: I18nRecord;
}>) {
  if (!isCurrent && !closedAt) return null;
  const symptoms = dict.symptoms as I18nRecord;
  return (
    <div className="flex flex-row gap-1">
      {isCurrent && (
        <span className="rounded bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
          {symptoms.timeline_current_case as string}
        </span>
      )}
      {closedAt && (
        <span className="rounded bg-gray-100 px-1.5 text-[10px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">
          {symptoms.timeline_case_closed as string}
        </span>
      )}
    </div>
  );
}

function timelineDurationText(minutes: number): string {
  if (minutes > 86400) return `${Math.floor(minutes / 86400)} d`;
  if (minutes > 1440) return `${Math.floor(minutes / 1440)} h`;
  if (minutes > 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes)} m`;
}

/**
 * A step's background: a stronger amber while pinned on the map, a soft amber for the
 * case's own steps (the card's border already marks the case, so no box
 * each), else only a hover.
 */
function stepTint(pinned: boolean, own: boolean): string {
  if (pinned)
    return "bg-amber-100 hover:bg-amber-200/70 dark:bg-amber-500/25 dark:hover:bg-amber-500/30";
  if (own)
    return "bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20";
  return "hover:bg-gray-50 dark:hover:bg-gray-800";
}

/** Whether two steps are the same one: same symptom, same start. */
export function sameStep(
  a: ConditionsAgg | null | undefined,
  b: ConditionsAgg | null | undefined
): boolean {
  return !!a && !!b && a.symptom_id === b.symptom_id && a.start === b.start;
}

/**
 * The case as one step: from its first step's start to its last step's end
 * (open while any step is), at its highest level.
 */
export function wholeCase(item: TimelineElement): ConditionsAgg | null {
  const steps = (item.conditions_agg ?? []).filter((step) => step.start);
  const first = steps[0];
  if (!first) return null;
  const starts = steps.map((step) => Date.parse(step.start));
  const open = steps.some((step) => !step.end);
  const ends = steps.map((step) => Date.parse(step.end));
  const level = Math.max(...steps.map((step) => Number(step.icu_code) || 0));
  return {
    ...first,
    start: new Date(Math.min(...starts)).toISOString(),
    end: open ? "" : new Date(Math.max(...ends)).toISOString(),
    icu_code: String(level),
    treatments: steps.flatMap((step) => step.treatments),
  };
}

export default function TimelineGroup({
  item,
  dict,
  treatmentData,
  setSelectedTreatment,
  setSelectedTreatmentIndex,
  onHoverStep,
  pinnedStep = null,
  onPinStep,
}: Readonly<{
  item: TimelineElement;
  dict: I18nRecord;
  treatmentData: TreatmentsGeneralResponseItem;
  setSelectedTreatment: (treatment: TreatmentsGeneralResponseItem) => void;
  setSelectedTreatmentIndex: (treatmentIndex: ConditionsAgg) => void;
  /** the step under the mouse (null on leaving it), for the map */
  onHoverStep?: (step: ConditionsAgg | null) => void;
  /** the step clicked to keep it on the map (null: none) */
  pinnedStep?: ConditionsAgg | null;
  /** a click on a step: pins it, or unpins it when it is the pinned one */
  onPinStep?: (step: ConditionsAgg) => void;
}>) {
  const [isExpanded, setIsExpanded] = useState(false);
  const selectedItemRef = useRef<HTMLDivElement>(null);

  // The page's own case: flagged by the server, else the entry holding its symptom id.
  const isCurrent =
    item.current ??
    (item.conditions_agg?.some(
      (subItem) => subItem.symptom_id == treatmentData.symptom_info?.id
    ) ??
      false);

  useEffect(() => {
    if (isCurrent) {
      setIsExpanded(true);
    }
  }, [isCurrent]);

  useEffect(() => {
    if (selectedItemRef.current) {
      setTimeout(() => {
        selectedItemRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 100);
    }
  }, [isExpanded, item.conditions_agg]);

  // Get unique conditions
  const uniqueConditions = new Set(
    item.conditions_agg?.map((subItem) => subItem.icu_condition?.toLowerCase())
  );

  /* const start_hour = new Date(
    item.conditions_agg?.[0]?.start ?? ""
  ).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); */

  // Get the length in minutes
  const length = timelineDurationMinutes(item);
  /* const length = Math.floor(
    (new Date(item.conditions_agg?.[0]?.end ?? "").getTime() -
      new Date(item.conditions_agg?.[0]?.start ?? "").getTime()) /
      60000,
  ); */

  return (
    <div
      data-current={isCurrent ? "true" : undefined}
      className={`bg-white dark:bg-gray-900 rounded-lg shadow-sm transition-colors duration-200 border hover:bg-gray-100 dark:hover:bg-gray-900 hover:border ${
        isCurrent
          ? "border-amber-300 dark:border-amber-500"
          : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      <div
        className="flex flex-col cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {/* Header - Always visible; under the mouse, the whole case shows
            on the map, from its first step to its last */}
        <div
          className="p-2 flex items-center justify-between"
          onMouseEnter={() => onHoverStep?.(wholeCase(item))}
          onMouseLeave={() => onHoverStep?.(null)}
        >
          <div className="flex items-center gap-4">
            <SymptomIcon
              type={item.conditions_agg?.[0]?.type ?? ""}
              size="h-6 w-6"
              dict={dict}
            />
            <div className="flex flex-col gap-[2px]">
              <p className="text-sm font-medium text-gray-900 dark:text-white leading-none">
                {((dict.symptoms as I18nRecord)[
                  item.conditions_agg?.[0]?.type ?? ""
                ] as string) ??
                  item.conditions_agg?.[0]?.type ??
                  ""}
              </p>
              <p className="text-xs font-light text-gray-500 leading-3">
                {/* {start_hour} */}
                <FormattedDate
                  date={item.conditions_agg?.[0]?.start}
                  format="time"
                />{" "}
                | {timelineDurationText(length)}
              </p>
              <TimelineCaseBadges
                isCurrent={isCurrent}
                closedAt={item.closed_at}
                dict={dict}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-2"></div>
          <div className="flex items-center gap-2">
            <div
              className={`flex -space-x-2.5 transition-all duration-[0.5s] ${
                isExpanded ? "animate-hide-flex" : "animate-show-flex"
              }`}
            >
              {Array.from(uniqueConditions).map((condition, index) => (
                <ConditionIcon
                  key={index}
                  condition={condition ?? ""}
                  size="h-6 w-6"
                  dict={dict}
                />
              ))}
            </div>
            <div className="flex flex-row gap-1">
              <span className="bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-xs px-2.5 py-0.5 rounded flex items-center gap-1">
                <Image
                  src={messageIcon}
                  alt="Call driver"
                  width={10}
                  height={10}
                  className="w-4 h-4"
                />
                {item.conditions_agg?.reduce(
                  (acc, subItem) =>
                    acc +
                    (subItem.treatments.length > 0
                      ? subItem.treatments.filter(
                          (treatment) =>
                            treatment.treatment_type.toUpperCase() ===
                              "CORREO ELECTRONICO" ||
                            treatment.treatment_type.toUpperCase() ===
                              "MENSAJE KAUSANA"
                        ).length
                      : 0),
                  0
                )}
              </span>
              <span className="bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-xs px-2.5 py-0.5 rounded flex items-center gap-1">
                <Image
                  src={phoneIcon}
                  alt="Call driver"
                  width={10}
                  height={10}
                  className="w-4 h-4"
                />
                {item.conditions_agg?.reduce(
                  (acc, subItem) =>
                    acc +
                    (subItem.treatments.length > 0
                      ? subItem.treatments.filter(
                          (treatment) =>
                            treatment.treatment_type.toUpperCase() ===
                            "LLAMAR AL CONDUCTOR"
                        ).length
                      : 0),
                  0
                )}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded content — the symptom name already shows in the
          always-visible header above, so it isn't repeated here. Just a
          real timeline running down the left: icon + connecting line, with
          each node's own time, duration and treatments (assigned_to folded
          into the treatments box) to its right. */}
      <div
        className={`border-t border-gray-100 dark:border-gray-800 transition-all duration-200 flex-col ${
          isExpanded
            ? "animate-show-flex-middle"
            : "animate-hide-flex-middle min-h-0"
        }`}
      >
        {isExpanded && item.conditions_agg && item.conditions_agg.length > 0 && (
          <div className="flex flex-col">
            {typeof item.conditions_agg[0].symptom_description === "string" && (
              <>
                <p className="p-2 text-xs font-light text-gray-900 dark:text-gray-200">
                  {((dict.symptoms as I18nRecord)[
                    item.conditions_agg[0].symptom_description
                  ] as string) ?? item.conditions_agg[0].symptom_description}
                </p>
                <div className="h-px bg-gray-200 dark:bg-gray-700" />
              </>
            )}

            {/* steps joined by a thin line in a dimmer shade of the card's
                border, not separated by gaps */}
            <div
              className={`flex flex-col divide-y ${
                isCurrent
                  ? "divide-amber-300/40 dark:divide-amber-500/30"
                  : "divide-gray-200 dark:divide-gray-800"
              }`}
            >
              {item.conditions_agg.map((subItem, subIndex) => {
                const isSelected =
                  subItem.symptom_id == treatmentData.symptom_info?.id;
                const isPinned = sameStep(subItem, pinnedStep);
                const durationMin =
                  subItem.start && subItem.end
                    ? Math.floor(
                        (new Date(subItem.end).getTime() -
                          new Date(subItem.start).getTime()) /
                          60000
                      )
                    : null;
                return (
                  <div
                    key={subIndex}
                    ref={isSelected ? selectedItemRef : null}
                    onClick={() => {
                      setSelectedTreatment(treatmentData);
                      setSelectedTreatmentIndex(subItem);
                      onPinStep?.(subItem);
                    }}
                    aria-pressed={onPinStep ? isPinned : undefined}
                    onMouseEnter={() => onHoverStep?.(subItem)}
                    onMouseLeave={() => onHoverStep?.(null)}
                    className={`flex cursor-pointer flex-col p-2 transition-colors last:rounded-b-lg ${
                      subItem.treatments.length > 0 ? "min-h-10" : ""
                    } ${stepTint(isPinned, isSelected)} ${
                      subItem.is_symptom == 0 ||
                      subItem.type == "EVENTS END" ||
                      subItem.type == "TRIP_START"
                        ? "opacity-50"
                        : ""
                    }`}
                  >
                    {/* Icon and the hour/duration text centered against
                        each other — the icon anchors the vertical position,
                        the text centers on it, regardless of either one's
                        own height. */}
                    <div className="flex flex-row items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                          <ConditionIcon
                            condition={subItem?.icu_condition?.toLowerCase() ?? ""}
                            size="h-5 w-5"
                            dict={dict}
                          />
                        </div>
                        <p
                          className={`text-xs font-medium ${
                            isPinned
                              ? "text-gray-900 dark:text-white"
                              : "text-gray-500 dark:text-gray-400"
                          }`}
                        >
                          <FormattedDate date={subItem.start} format="time" />
                          {durationMin !== null && <> | {durationMin} min</>}
                        </p>
                      </div>
                      {subItem.assigned_to && (
                        <small className="flex shrink-0 items-center rounded-md bg-blue-200 px-2 text-[10px]">
                          {((dict.symptoms as I18nRecord)[
                            subItem.assigned_to
                          ] as string) ?? subItem.assigned_to}
                        </small>
                      )}
                    </div>

                    {/* Second row: the connecting line (under the icon,
                        same column width) and the rest of the content
                        (under the text). A small gap off the icon, then
                        straight down to touch the row's own bottom edge,
                        flowing directly into the next node's icon. Skipped
                        entirely — no line, no padding — when there's no
                        treatment to show, so a bare condition change stays
                        as small as its icon+time row alone. */}
                    {subItem.treatments.length > 0 && (
                      <div className="flex flex-1 flex-row gap-1">
                        <div className="flex w-5 shrink-0 flex-col items-center">
                          <div className="mt-1 w-0.5 grow bg-gray-300 dark:bg-gray-600" />
                        </div>
                        <div className="flex w-full flex-col gap-1 pt-2 pb-2">
                          <TreatmentsTimelineBox
                            dict={dict}
                            treatments={subItem.treatments}
                            seed={`${subItem.symptom_id ?? "symptom"}-${subIndex}`}
                            start={subItem.start}
                            end={subItem.end}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
