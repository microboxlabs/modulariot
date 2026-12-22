"use client";

import { useEffect, useRef, useState } from "react";
import { HiChevronDown } from "react-icons/hi";
import { pin_conditions } from "@/features/geographic-view/types/pin_conditions";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  useTowerOperators,
  type TowerOperator,
  type TowerOperatorState,
} from "../control-tower/control-tower-api";
import ConditionIcon from "./condition-icon";

const ORDER: Record<TowerOperatorState, number> = {
  FREE: 0,
  TREATING: 1,
  INACTIVE: 2,
  OFFLINE: 3,
};

/** Each state's colours, in day and in night. */
const AVATAR: Record<TowerOperatorState, string> = {
  FREE: "bg-green-100 text-green-700 ring-green-500 dark:bg-green-950 dark:text-green-300 dark:ring-green-600",
  TREATING:
    "bg-amber-100 text-amber-700 ring-amber-500 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-600",
  INACTIVE:
    "bg-red-100 text-red-700 ring-red-500 dark:bg-red-950 dark:text-red-300 dark:ring-red-600",
  OFFLINE:
    "bg-gray-100 text-gray-500 ring-gray-400 dark:bg-gray-700 dark:text-gray-400 dark:ring-gray-500",
};
const DOT: Record<TowerOperatorState, string> = {
  FREE: "bg-green-500 dark:bg-green-400",
  TREATING: "bg-amber-500 dark:bg-amber-400",
  INACTIVE: "bg-red-500 dark:bg-red-400",
  OFFLINE: "bg-gray-400 dark:bg-gray-500",
};
const LABEL: Record<TowerOperatorState, string> = {
  FREE: "symptoms.list.operators.free",
  TREATING: "symptoms.list.operators.treating",
  INACTIVE: "symptoms.list.operators.inactive",
  OFFLINE: "symptoms.list.operators.offline",
};

/** "1h 5m", "3m 20s": how long since a moment. */
export function elapsed(timestamp: string, now = Date.now()): string {
  const ms = Math.max(0, now - new Date(timestamp).getTime());
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (hours === 0 && (seconds > 0 || parts.length === 0)) {
    parts.push(`${seconds}s`);
  }
  return parts.join(" ");
}

/** "AP" for "Ana Pérez", or for ana.perez@… when the name is not known. */
export function initials({ name, email }: TowerOperator): string {
  const words = (name?.trim() || email).split("@")[0].split(/[\s._-]+/);
  return words
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/** When the operator's state began, as far as it is known. */
export function stateSince(operator: TowerOperator): string | null {
  if (operator.state === "OFFLINE") return operator.lastSeenAt;
  return operator.state === "TREATING" ? operator.startedAt : operator.endedAt;
}

function Avatar({
  operator,
  className = "",
}: Readonly<{ operator: TowerOperator; className?: string }>) {
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-2 ${AVATAR[operator.state]} ${className}`}
    >
      {initials(operator)}
    </span>
  );
}

/** One operator in the list: who, their state, since when, and their case. */
function OperatorRow({
  operator,
  dict,
}: Readonly<{ operator: TowerOperator; dict: I18nRecord }>) {
  const { state, level, tripId } = operator;
  const since = stateSince(operator);
  const condition =
    pin_conditions[String(level) as keyof typeof pin_conditions];
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <Avatar operator={operator} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-gray-900 dark:text-white">
          {operator.name || operator.email}
        </p>
        <p className="flex items-center gap-1.5 whitespace-nowrap text-xs font-light text-gray-500 dark:text-gray-400">
          <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[state]}`} />
          {trDynamic(LABEL[state], dict)}
          {since &&
            ` ${tr("symptoms.list.operators.ago", dict, {
              time: elapsed(since),
            })}`}
        </p>
      </div>
      {state === "TREATING" && (
        // The case being treated: its condition and the trip it is on.
        <div className="flex shrink-0 items-center gap-2 text-xs font-light text-gray-600 dark:text-gray-300">
          {condition && (
            <ConditionIcon
              condition={condition.icon}
              dict={dict}
              size="w-5 h-5"
            />
          )}
          <span className="flex flex-col leading-tight">
            <span className="text-[10px] uppercase tracking-wide text-gray-400">
              {tr("symptoms.trip", dict)}
            </span>
            {tripId || tr("symptoms.list.operators.noTrip", dict)}
          </span>
        </div>
      )}
    </li>
  );
}

/**
 * Who of the operators is in: a summary (the first faces and how many are
 * online) that opens a card listing every operator with their state.
 */
export default function UserStateCounter({
  dict,
}: Readonly<{ dict: I18nRecord }>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data, error } = useTowerOperators();

  // A click outside or Escape closes the card.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (error || !data?.length) return null;
  const operators = [...data].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  const online = operators.filter((o) => o.state !== "OFFLINE").length;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={tr("symptoms.list.operators.open", dict)}
        className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white py-1.5 pr-2.5 pl-3 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700"
      >
        <span className="flex -space-x-2">
          {operators.slice(0, 3).map((operator) => (
            <Avatar
              key={operator.email}
              operator={operator}
              className="ring-offset-2 ring-offset-white dark:ring-offset-gray-800"
            />
          ))}
        </span>
        <span className="text-left leading-tight">
          <span className="block text-sm font-medium text-gray-900 dark:text-white">
            {operators.length === 1
              ? tr("symptoms.list.operators.summaryOne", dict)
              : tr("symptoms.list.operators.summary", dict, {
                  count: String(operators.length),
                })}
          </span>
          <span className="block text-xs font-light text-gray-500 dark:text-gray-400">
            {tr("symptoms.list.operators.online", dict, {
              count: String(online),
            })}
          </span>
        </span>
        <HiChevronDown
          className={`h-4 w-4 text-gray-500 transition-transform dark:text-gray-400 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-[26rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-600 dark:bg-gray-700">
          <p className="border-b border-gray-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:border-gray-600 dark:text-gray-300">
            {tr("symptoms.list.operators.title", dict)}
          </p>
          <ul className="max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-600/60">
            {operators.map((operator) => (
              <OperatorRow
                key={operator.email}
                operator={operator}
                dict={dict}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
