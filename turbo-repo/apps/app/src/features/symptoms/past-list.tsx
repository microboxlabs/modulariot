"use client";

import { Button } from "flowbite-react";
import { FiMaximize, FiMinimize } from "react-icons/fi";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import UserStateCounter from "./components/user-counter";
import { useSearchParams, useRouter } from "next/navigation";
import { tr } from "../i18n/tr.service";

/**
 * The table's heading, as the page had it (`SYMPTOMS_PAST_LIST`): "Síntomas
 * activos" with its live button, the operators' counter and the button that
 * folds the cards away.
 */
export default function PastHeading({
  setShowCards,
  showCards,
  dict,
}: Readonly<{
  setShowCards: (showCards: boolean) => void;
  showCards: boolean;
  dict: I18nRecord;
}>) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const date_from = searchParams.get("date_from");
  const date_to = searchParams.get("date_to");
  const historic = Boolean(date_from && date_to);

  const backToLive = () => {
    // Back to the live list: the dates go.
    const params = new URLSearchParams(searchParams.toString());
    params.delete("date_from");
    params.delete("date_to");
    router.push(`?${params.toString()}`);
  };

  return (
    <div className="flex items-center justify-between overflow-visible">
      <h1 className="flex flex-row items-center gap-2 text-lg font-bold tracking-tight text-gray-900 dark:text-white">
        {historic
          ? tr("symptoms.historic_symptoms", dict)
          : tr("symptoms.active_symptoms", dict)}
        <Button
          color="alternative"
          onClick={backToLive}
          disabled={!historic}
          className="h-fit border-transparent bg-transparent p-1 text-sm opacity-100 ring-0 transition-all duration-200 hover:bg-gray-200 focus:ring-0 active:ring active:ring-gray-500 dark:border-transparent dark:bg-transparent dark:hover:bg-gray-700 dark:active:ring-gray-500"
        >
          <span
            className={`flex flex-row items-center gap-1 text-sm font-light ${historic ? "text-gray-500" : "text-red-500"}`}
          >
            <div
              className={`h-3 w-3 rounded-full ${historic ? "bg-gray-500" : "bg-red-500"}`}
            />
            {tr("symptoms.live", dict)}
          </span>
        </Button>
      </h1>
      <div className="flex gap-2">
        <UserStateCounter dict={dict} />
        <Button
          onClick={() => setShowCards(!showCards)}
          color="alternative"
          className="h-10 w-10 p-0"
        >
          {showCards ? (
            <FiMaximize className="h-5 w-5" />
          ) : (
            <FiMinimize className="h-5 w-5" />
          )}
        </Button>
      </div>
    </div>
  );
}
