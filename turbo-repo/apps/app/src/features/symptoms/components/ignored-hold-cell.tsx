"use client";

import { Badge, Button } from "flowbite-react";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { ShowNotification } from "@/features/notifications/notification";
import { isPrototypeApiDisabled } from "./map-view/prototype/prototype-api-guard";
import {
  revalidateCase,
  resumeTreatment,
} from "@/features/symptoms/control-tower/control-tower-api";
import {
  formatLeft,
  secondsLeft,
  type IgnoredInfo,
} from "@/features/symptoms/model/ignore-hold";

/** "Ignorado · quedan 4 min" or "… hasta que termine el viaje". */
export function ignoredLabel(info: IgnoredInfo, dict: I18nRecord): string {
  const t = (k: string) => (dict.symptoms as I18nRecord)[k] as string;
  const left = secondsLeft(info);
  return left === null
    ? `${t("ignored_badge")} · ${t("ignore_until_trip_end")}`
    : `${t("ignored_badge")} · ${t("ignored_left")} ${formatLeft(left)}`;
}

/**
 * A held case's time left and its "Reanudar" button, which ends the hold now:
 * the case is checked as when the time runs out. The symptom lists and the
 * treatment page refresh.
 */
export default function IgnoredHoldCell({
  info,
  dict,
  compact = false,
}: Readonly<{
  info: IgnoredInfo;
  dict: I18nRecord;
  /** At the size of the badges beside it, as on the cards. */
  compact?: boolean;
}>) {
  const t = (k: string) => (dict.symptoms as I18nRecord)[k] as string;
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);

  const resume = async () => {
    if (busy || isPrototypeApiDisabled()) return;
    setBusy(true);
    try {
      const resumed = await resumeTreatment(info.treatment_id);
      await revalidateCase(resumed.symptomId, mutate);
      ShowNotification({ type: "success", message: t("resume_done") });
    } catch {
      ShowNotification({ type: "error", message: t("resume_error") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Badge
        color="gray"
        size={compact ? "xs" : undefined}
        className="w-fit whitespace-nowrap"
      >
        {ignoredLabel(info, dict)}
      </Badge>
      <Button
        size="xs"
        color="light"
        className={
          compact ? "!text-xs [&>span]:!px-2 [&>span]:!py-0.5" : "!text-xs"
        }
        disabled={busy || isPrototypeApiDisabled()}
        onClick={resume}
      >
        {t("resume")}
      </Button>
    </div>
  );
}
