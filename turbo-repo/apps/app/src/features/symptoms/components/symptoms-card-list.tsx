"use client";

import { useRef, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { Badge, Tooltip } from "flowbite-react";
import {
  HiChevronRight,
  HiOutlineMap,
  HiOutlineTruck,
  HiOutlineUser,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";
import { useEndReached } from "@/features/common/components/base-table/use-end-reached";
import { FormattedDate } from "@/features/common/components/formatted-date";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { treatmentHref } from "@/features/symptoms/model/treatment-link";
import ConditionIcon from "./condition-icon";
import IgnoredHoldCell from "./ignored-hold-cell";
import CaseHandler from "./case-handler";
import { TripPlateNow, caseLink, slaBadge } from "./table-item";
import { Conditions, type TableItemType } from "./table-item.type";
import { occurrenceOf } from "../model/local-filters";
import { symptomLabel } from "./symptoms-list-table";

/**
 * The condition's colour, as the light its band gives off: a CSS variable the
 * band, its glow and the light it casts on the card all take.
 */
const ACCENT: Record<string, string> = {
  "code black":
    "[--glow:var(--color-gray-950)] dark:[--glow:var(--color-gray-100)]",
  // The three levels are one red, dark to light as they get less serious,
  // as the condition filter has them.
  critic: "[--glow:var(--color-red-700)]",
  "critical condition": "[--glow:var(--color-red-700)]",
  compromised: "[--glow:var(--color-red-500)]",
  "compromised condition": "[--glow:var(--color-red-500)]",
  "under observation": "[--glow:var(--color-red-300)]",
  observation: "[--glow:var(--color-red-300)]",
  treatment: "[--glow:var(--color-amber-500)]",
  "under treatment": "[--glow:var(--color-amber-500)]",
  stable: "[--glow:var(--color-blue-600)] dark:[--glow:var(--color-blue-500)]",
  "stable condition":
    "[--glow:var(--color-blue-600)] dark:[--glow:var(--color-blue-500)]",
  remission:
    "[--glow:var(--color-teal-600)] dark:[--glow:var(--color-teal-500)]",
  "ignore condition": "[--glow:var(--color-teal-600)]",
};

/** Code black and critical: the condition's colour behind its name too. */
const LOUD_CHIP: Record<string, string> = {
  "code black": "bg-gray-950 text-white dark:bg-gray-100 dark:text-gray-900",
  critic: "bg-red-700 text-white dark:bg-red-700 dark:text-white",
  "critical condition": "bg-red-700 text-white dark:bg-red-700 dark:text-white",
};

/**
 * Código negro outranks every other condition, so it alone is solid and
 * outlined: its icon in a filled disc, black by day and white by night (no
 * other mark on the page is a solid black or white block), and the card
 * framed in the same colour.
 */
const LOUD_ICON: Record<string, string> = {
  "code black": "border-gray-950 bg-gray-950 dark:border-white dark:bg-white",
};
const LOUD_CARD: Record<string, string> = {
  "code black": "border-gray-950 dark:border-gray-100",
};

/**
 * One card per case. On a wide screen its parts line up from card to card in
 * columns: the icon, what happened, the times, what is due, who treats it,
 * and the way in. What is due and who treats it share one line at the
 * card's end, never wrapping, however many a case has.
 */
const CARD_GRID =
  "gap-x-5 pl-4 pr-2 lg:grid lg:grid-cols-[2rem_minmax(0,1fr)_15rem_minmax(0,28rem)_2rem]";

const CARD_CLASS = `relative flex flex-wrap items-center gap-y-2 rounded-lg border border-gray-200 bg-white py-2.5 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700/60 ${CARD_GRID}`;

/**
 * A tooltip's words on one line: next to the card's edge the tooltip has
 * little room, and would wrap word by word.
 */
function TipText({ children }: Readonly<{ children: ReactNode }>) {
  return <span className="whitespace-nowrap">{children}</span>;
}

/** The condition's name, as the cards above the list read it. */
function conditionName(condition: string, dict: I18nRecord): string {
  const key = Conditions[condition]?.dict_name ?? condition;
  const path = `symptoms.${key}`;
  const label = trDynamic(path, dict);
  return label === path ? condition : label;
}

/**
 * The condition's colour as a soft light from the card's left edge, fading
 * into it, a little stronger as the pointer comes over the card. No line of
 * its own: the light is the mark. It is clipped to the card's rounded shape;
 * the card itself is not clipped, so its tooltips and menus are not either.
 */
function ConditionBand({ className }: Readonly<{ className?: string }>) {
  return (
    <span
      aria-hidden
      className={twMerge(
        "pointer-events-none absolute -inset-px overflow-hidden rounded-lg",
        className
      )}
    >
      <span className="absolute inset-y-0 left-0 w-20 bg-[linear-gradient(to_right,color-mix(in_oklab,var(--glow)_16%,transparent),transparent)] opacity-80 transition-opacity duration-300 group-hover:opacity-100 motion-reduce:transition-none dark:bg-[linear-gradient(to_right,color-mix(in_oklab,var(--glow)_24%,transparent),transparent)]" />
    </span>
  );
}

/** A small label over its value, as on the trips board's cards. */
function Fact({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-gray-500 dark:text-gray-400">
        {label}
      </dt>
      <dd className="whitespace-nowrap text-xs font-light text-gray-900 dark:text-gray-100">
        {children}
      </dd>
    </div>
  );
}

/** A plate, trip or driver, with its icon. */
function Detail({
  icon: Icon,
  children,
}: Readonly<{
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
}>) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <Icon
        aria-hidden
        className="h-3.5 w-3.5 shrink-0 text-gray-400 dark:text-gray-500"
      />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** "30 min" or "2 h", as the SLA badge counts. */
function slaTime(minutes: number): string {
  return minutes >= 90
    ? `${Math.round(minutes / 60)} h`
    : `${Math.max(1, Math.round(minutes))} min`;
}

/** Its SLA, its recurrence, its hold, and who treats it; each says what it is. */
function CaseStatus({
  row,
  dict,
}: Readonly<{ row: TableItemType; dict: I18nRecord }>) {
  const sla = slaBadge(row, dict);
  const occurrence = occurrenceOf(row);
  return (
    <div className="relative z-10 flex flex-wrap items-center gap-2 text-xs text-gray-600 lg:flex-nowrap lg:justify-end dark:text-gray-300">
      {row.ignored ? (
        <IgnoredHoldCell info={row.ignored} dict={dict} compact />
      ) : (
        sla && (
          // To the side: above, the filters stuck to the top would cover it.
          <Tooltip
            placement="left"
            content={
              <TipText>
                {tr("symptoms.list.sla_tooltip", dict, {
                  time: slaTime(row.sla_minutes ?? 0),
                })}
              </TipText>
            }
          >
            <Badge
              color={sla.color}
              size="xs"
              className="w-fit whitespace-nowrap"
            >
              {sla.texto}
            </Badge>
          </Tooltip>
        )
      )}
      {occurrence > 1 && (
        <Tooltip
          placement="left"
          content={
            <TipText>
              {tr("symptoms.list.recurrence_tooltip", dict, {
                count: String(occurrence),
              })}
            </TipText>
          }
        >
          <Badge color="purple" size="xs" className="w-fit">
            ×{occurrence}
          </Badge>
        </Tooltip>
      )}
      {row.returnedAfterIgnoreAt && (
        <Badge color="warning" size="xs" className="w-fit">
          {tr("symptoms.returned_after_ignore", dict)}
        </Badge>
      )}
      <CaseHandler
        state={row.treatmentState}
        treatment={row.treatment}
        ignored={row.ignored}
        dict={dict}
      />
    </div>
  );
}

function SymptomCard({
  row,
  dict,
}: Readonly<{ row: TableItemType; dict: I18nRecord }>) {
  const t = (key: string) => tr(`symptoms.${key}`, dict);
  const open = caseLink(
    row,
    treatmentHref(row.id, row.trip, row.licensePlate),
    dict
  );
  const trip = row.tripCode?.trim() || row.trip;

  return (
    <li className={twMerge(`group ${CARD_CLASS}`, LOUD_CARD[row.condition])}>
      <ConditionBand className={ACCENT[row.condition]} />
      <ConditionIcon
        className={LOUD_ICON[row.condition]}
        condition={row.condition}
        size="h-8 w-8"
        dict={dict}
        placement="right"
      />

      {/* What happened, and to which truck, trip and driver. */}
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {/* The whole card opens the case; the controls sit above it. */}
          <Link
            href={open.href}
            aria-label={`${open.label}: ${symptomLabel(row, dict)}`}
            className="truncate text-sm text-gray-900 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-500 dark:text-white"
          >
            {symptomLabel(row, dict)}
          </Link>
          <span
            className={twMerge(
              "rounded-full bg-gray-100 px-1.5 py-px text-[11px] text-gray-700 dark:bg-gray-700 dark:text-gray-200",
              LOUD_CHIP[row.condition]
            )}
          >
            {conditionName(row.condition, dict)}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-light text-gray-500 dark:text-gray-400">
          <Detail icon={HiOutlineTruck}>
            {row.licensePlate}
            <TripPlateNow data={row} dict={dict} />
          </Detail>
          {trip && <Detail icon={HiOutlineMap}>{trip}</Detail>}
          {row.driver && <Detail icon={HiOutlineUser}>{row.driver}</Detail>}
        </div>
      </div>

      {/* How long, and since when. */}
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3">
        <Fact label={t("active_time")}>{row.time || "—"}</Fact>
        <Fact label={t("list.since")}>
          <FormattedDate date={row.date} format="datetime" />
        </Fact>
      </dl>

      <CaseStatus row={row} dict={dict} />

      {/* The way in, at the end of the card. */}
      <div className="relative z-10 ml-auto">
        <Tooltip content={<TipText>{open.label}</TipText>} placement="left">
          <Link
            href={open.href}
            aria-label={open.label}
            className="flex h-8 w-8 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-200 group-hover:text-gray-900 dark:text-gray-500 dark:hover:bg-gray-600 dark:group-hover:text-white"
          >
            <HiChevronRight aria-hidden className="h-5 w-5" />
          </Link>
        </Tooltip>
      </div>
    </li>
  );
}

function CardSkeleton() {
  return (
    <li aria-hidden className={CARD_CLASS}>
      <ConditionBand className="[--glow:var(--color-gray-300)] dark:[--glow:var(--color-gray-600)]" />
      <div className="h-8 w-8 animate-pulse rounded-full bg-gray-200 dark:bg-gray-700" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3.5 w-48 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
        <div className="h-3 w-72 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
      </div>
      <div className="h-6 w-40 animate-pulse rounded bg-gray-200 dark:bg-gray-700" />
    </li>
  );
}

/**
 * The symptoms list as cards, one per case, for a quicker read than a row:
 * what happened and how bad, then the truck, trip and driver, how long it has
 * been open, its SLA, and a chevron into it. It scrolls with the page, under
 * the list's filters, which stay on top; it loads more as it scrolls.
 */
export default function SymptomsCardList({
  dict,
  rows,
  loading,
  loadingMore,
  error,
  onEndReached,
  emptyLabel,
  emptyContent,
}: Readonly<{
  dict: I18nRecord;
  rows: readonly TableItemType[];
  loading: boolean;
  loadingMore: boolean;
  error?: string | null;
  onEndReached: () => void;
  emptyLabel: string;
  /** What shows instead of the label when the fleet is quiet. */
  emptyContent?: ReactNode;
}>) {
  // The page scrolls, not the list: the line is watched in the viewport.
  const viewport = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEndReached(
    viewport,
    end,
    onEndReached,
    loading || loadingMore,
    rows.length
  );

  const empty = !error && !loading && rows.length === 0;
  if (empty && emptyContent) {
    // An illustration fills the space left, and centers in it.
    return <div className="flex flex-1 flex-col">{emptyContent}</div>;
  }
  let message: string | null = null;
  if (error) message = tr("common.table.error", dict, { message: error });
  else if (empty) message = emptyLabel;

  return (
    <div className="flex flex-1 flex-col">
      {message ? (
        <p
          role={error ? "alert" : undefined}
          className={twMerge(
            "px-4 py-10 text-center text-sm text-gray-500 dark:text-gray-400",
            error && "text-red-600 dark:text-red-400"
          )}
        >
          {message}
        </p>
      ) : (
        <ul
          aria-label={tr("symptoms.active_symptoms", dict)}
          aria-busy={loading}
          className="flex flex-col gap-1.5"
        >
          {loading
            ? [0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)
            : rows.map((row) => (
                <SymptomCard key={row.id} row={row} dict={dict} />
              ))}
          {loadingMore && [0, 1].map((i) => <CardSkeleton key={`more-${i}`} />)}
        </ul>
      )}
      {!message && !loading && <div ref={end} aria-hidden className="h-px" />}
    </div>
  );
}
