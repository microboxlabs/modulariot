import Image from "next/image";
import alarmImage from "@assets/images/alarm.gif";
import noAlarmImage from "@assets/images/no_alarm.gif";
import maskImage from "@assets/images/mask.gif";
import hospitalImage from "@assets/images/hospital.svg";
import patchImage from "@assets/images/patch.gif";
import ConditionIcon from "./components/condition-icon";
import StatusCard from "./components/card/status-card";
import CardSkeleton from "./components/card/card-skeleton";
import CustomCard from "./components/card/custom-card";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import icuConditions from "./model/icu_condition.json";
import { useSymptomCounts } from "../common/providers/client-api.provider";
import { useSymptomTableQuery } from "./hooks/use-symptom-names";

/** The vehicles on a trip in the whole fleet, beside the page's title. */
export function FleetTripCount({
  count,
  unavailable,
  dict,
}: Readonly<{
  count: number | undefined;
  unavailable: boolean;
  dict: I18nRecord;
}>) {
  if (count !== undefined) {
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
        {trDynamic("symptoms.vehicles_on_trip", dict, { count: String(count) })}
      </span>
    );
  }
  if (unavailable) {
    return (
      <output className="text-xs text-amber-700 dark:text-amber-400">
        {trDynamic("symptoms.vehicles_on_trip_unavailable", dict)}
      </output>
    );
  }
  return null;
}

/** The page's title with the fleet's vehicles on a trip, over the cards. */
function CardsHeading({
  dict,
  showCards,
}: Readonly<{ dict: I18nRecord; showCards: boolean }>) {
  // The vehicles on a trip in the whole fleet, whatever the filters select.
  const { counts, error } = useSymptomCounts({ operator: "all" }, showCards);
  return (
    <div className="flex h-10 w-full flex-row items-center gap-3 px-5">
      <h1 className="text-xl font-bold leading-tight tracking-tight text-gray-900 dark:text-white">
        {(dict.symptoms as I18nRecord).symptoms as string}
      </h1>
      <FleetTripCount
        count={counts?.vehiclesOnTrip}
        unavailable={!!error}
        dict={dict}
      />
    </div>
  );
}

export default function SymptomsCards({
  showCards,
  dict,
  withTitle = false,
}: {
  showCards: boolean;
  dict: I18nRecord;
  /** The title and the fleet's trip count over the cards. */
  withTitle?: boolean;
}) {
  const query = useSymptomTableQuery(1, 13);
  const { date_range } = query;
  // The cards count every case, whatever the operator filter selects.
  const { counts, loading, error } = useSymptomCounts(
    { ...query, operator: "all" },
    showCards
  );

  // Handle loading and error states
  if (loading) {
    return <CardSkeleton dict={dict} />;
  }

  if (error) {
    //Todo: Show error message
  }

  // The list's filters, except the operator filter, and its count buckets.
  const {
    codeBlack = 0,
    critic = 0,
    treatment = 0,
    observation = 0,
    stable = 0,
    //remission = 0,
    compromised = 0,
  } = counts?.conditions ?? {};
  const ignored = counts?.ignored ?? 0;
  const inTreatment =
    query.treatment && query.treatment !== "in_treatment"
      ? 0
      : (counts?.treatmentStates?.in_treatment ?? treatment);

  return (
    <div
      className={`relative w-full flex flex-col transition-all duration-300 ease-in-out
      ${showCards ? "max-h-[1000px] overflow-visible" : "max-h-0 overflow-hidden"}
      `}
    >
      {withTitle && <CardsHeading dict={dict} showCards={showCards} />}
      <div className="relative pb-3 px-5 pt-2 flex flex-row md:flex-row gap-4 overflow-x-auto">
        <CustomCard
          className={`${showCards && (codeBlack > 0 || critic > 0) && !date_range.from && !date_range.to ? "animate-shadow-toggle" : ""}`}
        >
          <div className="flex items-center gap-2">
            <div className="h-[35px] w-[35px]">
              {codeBlack > 0 ? (
                <Image
                  className="w-[35px] h-[35px]"
                  src={alarmImage}
                  alt="Síntomas Urgentes"
                  width={35}
                  height={35}
                />
              ) : (
                <Image
                  className="w-[35px] h-[35px]"
                  src={noAlarmImage}
                  alt="Síntomas Urgentes"
                  width={35}
                  height={35}
                />
              )}
            </div>
            <h5 className="tracking-tight text-gray-900 dark:text-white hidden lg:block text-nowrap leading-tight text-base font-semibold">
              {(dict.symptoms as I18nRecord).urgent_symptoms as string}
            </h5>
          </div>
          <div className="flex gap-3 w-full">
            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon
                  condition="code black"
                  size="h-7 w-7"
                  dict={dict}
                />
              }
              title={(dict.symptoms as I18nRecord).code_black as string}
              icu_condition={icuConditions.code_black}
              count={codeBlack.toString().padStart(2, "0")}
            />
          </div>
        </CustomCard>
        <CustomCard>
          <div className="flex items-center gap-2">
            <div className="h-[35px] w-[35px]">
              <Image
                className="w-[35px] h-[35px]"
                src={hospitalImage}
                alt="Síntomas críticos"
                width={35}
                height={35}
              />
            </div>
            <h5 className="tracking-tight text-gray-900 dark:text-white hidden lg:block text-nowrap leading-tight text-base font-semibold">
              {(dict.symptoms as I18nRecord).critical_symptoms as string}
            </h5>
          </div>
          <div className="flex gap-3">
            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon condition="critic" size="h-7 w-7" dict={dict} />
              }
              title={(dict.symptoms as I18nRecord).critical_condition as string}
              icu_condition={icuConditions.critical_condition}
              count={critic.toString().padStart(2, "0")}
              variant="critical"
            />

            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon
                  condition="compromised"
                  size="h-7 w-7"
                  dict={dict}
                />
              }
              title={
                (dict.symptoms as I18nRecord).compromised_condition as string
              }
              icu_condition={icuConditions.compromised_condition}
              count={compromised.toString().padStart(2, "0")}
              variant="critical"
            />
          </div>
        </CustomCard>
        <CustomCard>
          <div className="flex items-center gap-2">
            <div className="h-[35px] w-[35px]">
              <Image
                className="w-[35px] h-[35px]"
                src={maskImage}
                alt="Síntomas Siendo tratados"
                width={35}
                height={35}
              />
            </div>
            <h5 className="tracking-tight text-gray-900 dark:text-white hidden lg:block text-nowrap leading-tight text-base font-semibold">
              {(dict.symptoms as I18nRecord).under_treatment as string}
            </h5>
          </div>
          <div className="flex gap-3">
            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon
                  condition="under observation"
                  size="h-7 w-7"
                  dict={dict}
                />
              }
              title={(dict.symptoms as I18nRecord).in_observation as string}
              icu_condition={icuConditions.under_observation}
              count={observation.toString().padStart(2, "0")}
            />
            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon
                  condition="treatment"
                  size="h-7 w-7"
                  dict={dict}
                />
              }
              title={(dict.symptoms as I18nRecord).in_treatment as string}
              icu_condition={icuConditions.under_treatment}
              treatmentState="in_treatment"
              count={inTreatment.toString().padStart(2, "0")}
            />
            <StatusCard
              dict={dict}
              icon={
                <ConditionIcon
                  condition="ignore condition"
                  size="h-7 w-7"
                  dict={dict}
                />
              }
              title={(dict.symptoms as I18nRecord).ignored as string}
              icu_condition={icuConditions.ignored}
              count={ignored.toString().padStart(2, "0")}
            />
          </div>
        </CustomCard>
      </div>
    </div>
  );
}
