"use client";

import type { SymptomsView } from "./model/symptoms-version";
import { HiOutlineClipboardDocumentList } from "react-icons/hi2";
import { useState } from "react";
import SymptomsCards from "./cards";
import SymptomsTable from "./table";
import PastHeading from "./past-list";
import UserStateCounter from "./components/user-counter";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import HeaderIconTile from "@/features/common/components/header-icon-tile";

/**
 * The page's title, as on the other list pages (the dashboards' list): the
 * icon, the title and what the page is for.
 */
function SymptomsTitle({ dict }: Readonly<{ dict: I18nRecord }>) {
  return (
    <div className="flex min-w-0 items-center gap-4 px-5 pt-4 pb-3">
      <HeaderIconTile icon={HiOutlineClipboardDocumentList} />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
          {tr("symptoms.symptoms", dict)}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {tr("symptoms.list.description", dict)}
        </p>
      </div>
      {/* Who of the operators is in, and who is treating a case. */}
      <div className="ml-auto shrink-0">
        <UserStateCounter dict={dict} />
      </div>
    </div>
  );
}

/**
 * The symptoms page, in the deployment's view (`SYMPTOMS_PAST_LIST`): the
 * table is the page as it was, its cards and its paged list; anything else is
 * the cards, which scroll the whole page from the edge of the screen.
 */
export default function ClientSymptoms({
  dict,
  view,
}: Readonly<{ dict: I18nRecord; view: SymptomsView }>) {
  return view === "table" ? (
    <PastList dict={dict} />
  ) : (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-screen-2xl flex-1 flex-col">
        <SymptomsTitle dict={dict} />
        <SymptomsTable dict={dict} view="cards" />
      </div>
    </div>
  );
}

/** The page as it was: the cards, which the list's button folds away. */
function PastList({ dict }: Readonly<{ dict: I18nRecord }>) {
  const [showCards, setShowCards] = useState(true);
  return (
    <div className="mx-auto flex h-full w-full max-w-screen-2xl flex-col gap-0 overflow-visible">
      <SymptomsCards showCards={showCards} dict={dict} withTitle />
      <SymptomsTable
        dict={dict}
        view="table"
        heading={
          <PastHeading
            setShowCards={setShowCards}
            showCards={showCards}
            dict={dict}
          />
        }
      />
    </div>
  );
}
