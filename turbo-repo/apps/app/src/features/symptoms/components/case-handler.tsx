"use client";

import { Tooltip } from "flowbite-react";
import { HiCheck } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";
import { FormattedDate } from "@/features/common/components/formatted-date";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { initials } from "@/features/settings-admin/team/team-model";
import type { IgnoredInfo } from "@/features/symptoms/model/ignore-hold";
import {
  treatmentAt,
  type CaseTreatment,
  type TreatmentState,
} from "@/features/symptoms/model/treatment-state";
import { operatorFor, STATE_LABEL } from "./treatment-state-cell";

/** "ana.perez@example.com" as "ana.perez": the whole address is in the tooltip. */
function shortName(operator: string): string {
  return operator.split("@")[0] || operator;
}

/** "ana.perez", or "ana.perez +1" when more than one treats the case. */
function handlerName(
  operator: string,
  mine: boolean,
  dict: I18nRecord
): string {
  if (mine) return tr("symptoms.list.handler_you", dict);
  const [first, ...others] = operator.split(", ").map(shortName);
  return others.length > 0 ? `${first} +${others.length}` : first;
}

/**
 * Who is on a case, as a person: their initials, name and what they do. While
 * someone treats it, in amber with a live dot; once treated, in green with a
 * check. Nothing for a case nobody has treated.
 */
export default function CaseHandler({
  state,
  treatment,
  ignored,
  dict,
}: Readonly<{
  state: TreatmentState | null | undefined;
  treatment: CaseTreatment | null | undefined;
  ignored?: IgnoredInfo | null;
  dict: I18nRecord;
}>) {
  if (!state || state === "untreated") return null;
  const operator = operatorFor(state, treatment, ignored);
  // A held case has an open treatment too, the hold, but nobody is on it.
  const live = state === "in_treatment" && !ignored;
  const done = state === "treated";
  const mine = live && !!treatment?.mine;
  const name = operator ? handlerName(operator, mine, dict) : null;
  const label = trDynamic(STATE_LABEL[state], dict);
  const at = ignored?.since ?? treatmentAt(treatment);

  let doing = label;
  if (ignored) doing = tr("symptoms.treatment_outcome_ignore", dict);
  else if (live) doing = tr("symptoms.list.handler_now", dict);

  return (
    <Tooltip
      placement="left"
      content={
        <span className="block whitespace-nowrap text-xs font-normal">
          {operator && <span className="block font-medium">{operator}</span>}
          {doing}
          {at && (
            <>
              {" · "}
              <FormattedDate date={at} format="datetime" />
            </>
          )}
        </span>
      }
    >
      <div data-testid="case-handler" className="flex items-center gap-2">
        <span
          aria-hidden
          className={twMerge(
            "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-200 text-[10px] font-medium text-gray-700 dark:bg-gray-600 dark:text-gray-100",
            live &&
              "bg-amber-100 text-amber-800 ring-1 ring-amber-400 dark:bg-amber-900/50 dark:text-amber-200 dark:ring-amber-500",
            done &&
              "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200"
          )}
        >
          {operator ? initials(null, operator.split(", ")[0]) : "·"}
          {live && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="absolute inset-0 rounded-full bg-amber-400 motion-safe:animate-ping" />
              <span className="relative h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500 dark:border-gray-800" />
            </span>
          )}
          {done && (
            <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-green-600 text-white">
              <HiCheck className="h-2 w-2" />
            </span>
          )}
        </span>
        <span className="flex min-w-0 max-w-28 flex-col leading-tight">
          <span className="truncate text-xs text-gray-900 dark:text-gray-100">
            {name ?? label}
          </span>
          {name && (
            <span
              className={twMerge(
                "truncate text-[11px] font-light text-gray-500 dark:text-gray-400",
                live && "text-amber-700 dark:text-amber-400",
                done && "text-green-700 dark:text-green-400"
              )}
            >
              {doing}
            </span>
          )}
        </span>
      </div>
    </Tooltip>
  );
}
