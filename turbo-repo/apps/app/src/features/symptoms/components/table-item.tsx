"use client";

import { Button } from "flowbite-react";
import { continueTreatmentHref } from "@/features/symptoms/model/treatment-link";
import type { TableItemType } from "./table-item.type";
import { HiArrowRight } from "react-icons/hi";
import Link from "next/link";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import TreatmentStateCell from "./treatment-state-cell";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  caseActionOf,
  otherOperators,
  type CaseAction,
} from "@/features/symptoms/model/treatment-state";

/** Cell content that opens the case's treatment, as the "Tratar" button does. */
export const ROW_LINK =
  "-m-1 flex w-fit items-center gap-2 rounded-md p-1 cursor-pointer hover:bg-black/5 hover:underline dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

/** The trip's current plate under the case's, when the truck was replaced after the case opened. */
export function TripPlateNow({
  data,
  dict,
}: Readonly<{ data: TableItemType; dict: I18nRecord }>) {
  if (!data.tripPlateNow) return null;
  return (
    <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-400">
      {tr("symptoms.trip_plate_now", dict, { plate: data.tripPlateNow })}
    </span>
  );
}

const ACTION_LABEL = {
  treat: "symptoms.diagnose",
  continue: "symptoms.continue_treatment",
  view_treatment: "symptoms.view_treatment",
  view_case: "symptoms.view_case",
} as const;

/**
 * What opening a case does for this user, and where it goes: treat it,
 * continue their own treatment, or see the treatment or the case.
 */
export function caseLink(
  data: TableItemType,
  href: string,
  dict: I18nRecord
): { action: CaseAction; label: string; href: string } {
  // A held case has an open treatment, the hold: it is resumed, not continued.
  const action: CaseAction = data.ignored
    ? "view_treatment"
    : caseActionOf(data.treatmentState, data.treatment, !!data.endDate);
  return {
    action,
    label: trDynamic(ACTION_LABEL[action], dict),
    href: action === "continue" ? continueTreatmentHref(href) : href,
  };
}

/**
 * The treatment column: the "Tratar" button for an open case nobody treats;
 * otherwise the treatment state, as a link that continues the user's own open
 * treatment or shows the case. A case another operator treats says who.
 */
export function TreatmentColumn({
  data,
  href,
  dict,
}: Readonly<{ data: TableItemType; href: string; dict: I18nRecord }>) {
  // A held case has an open treatment, the hold: it is resumed, not continued.
  const action: CaseAction = data.ignored
    ? "view_treatment"
    : caseActionOf(data.treatmentState, data.treatment, !!data.endDate);
  const label = trDynamic(ACTION_LABEL[action], dict);

  const treatButton = (
    <Button
      as={Link}
      className="h-8 w-fit flex justify-center items-center !text-xs"
      color="blue"
      href={href}
    >
      <div className="flex items-center gap-2">
        <p>{label}</p>
        <HiArrowRight className="w-4 h-4" />
      </div>
    </Button>
  );
  const untreated = !data.treatmentState || data.treatmentState === "untreated";
  if (action === "treat" && untreated) return treatButton;
  if (action === "treat") {
    // Treated before, or treated by another operator: the state, and a new treatment.
    return (
      <div className="flex items-center gap-3">
        <TreatmentStateCell
          state={data.treatmentState}
          treatment={data.treatment}
          ignored={data.ignored}
          dict={dict}
          compact
        />
        {treatButton}
      </div>
    );
  }

  const others =
    data.treatmentState === "in_treatment" && !data.ignored
      ? otherOperators(data.treatment)
      : [];
  return (
    <Link
      className={ROW_LINK}
      href={action === "continue" ? continueTreatmentHref(href) : href}
      aria-label={label}
      title={
        others.length
          ? tr("symptoms.treating_by_other", dict, {
              operator: others.join(", "),
            })
          : label
      }
    >
      <TreatmentStateCell
        state={data.treatmentState}
        treatment={data.treatment}
        ignored={data.ignored}
        dict={dict}
        compact
      />
    </Link>
  );
}

export function slaBadge(data: TableItemType, dict: I18nRecord) {
  const slaMin = data.sla_minutes;
  // A badge, not plain colored text: the row itself is already tinted by
  // condition (`Conditions[...].bgColor` below), and a saturated row color —
  // red especially — could wash out same-colored text with no background of
  // its own to stand on.
  let slaCell: {
    texto: string;
    color: "warning" | "success" | "failure";
  } | null = null;
  if (slaMin != null) {
    // The server's SLA start: the case reached its level, or came back from a hold.
    const slaStart = data.slaSince ?? data.returnedAfterIgnoreAt ?? data.date;
    const transc = (Date.now() - new Date(slaStart).getTime()) / 60000;
    const resto = slaMin - transc;
    const fmt = (m: number) =>
      m >= 90 ? `${Math.round(m / 60)} h` : `${Math.max(1, Math.round(m))} min`;
    slaCell =
      resto >= 0
        ? {
            texto: `⏱ ${(dict.symptoms as I18nRecord).sla_left as string} ${fmt(resto)}`,
            color: resto <= slaMin * 0.3 ? "warning" : "success",
          }
        : {
            texto: `⏱ ${(dict.symptoms as I18nRecord).sla_overdue as string} ${fmt(-resto)}`,
            color: "failure",
          };
  }

  return slaCell;
}
