"use client";

import { HiArrowRight } from "react-icons/hi";
import { Button, ButtonGroup, Tooltip } from "flowbite-react";
import BlurrableDropdown from "../blurrable-dropdown";
import { useEffect, useState } from "react";
import type { SelectedOption } from "../../../types/side-info";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { useRuntimeConfig } from "@/features/runtime-config/runtime-config-context";
import { useTreatmentsTemplates } from "../../../../common/providers/client-api.provider";
import { TreatmentsGeneralResponseItem } from "@/app/api/treatments/general/route.type";
import TimelineComponent from "../timeline";
import { FaClock } from "react-icons/fa";
import { TbSortAscendingShapes, TbSortDescendingShapes } from "react-icons/tb";
import { ConditionsAgg } from "../../../types/timeline";
import { AccessAllowed } from "@/features/auth/components/access-allowed";
import { ACCESS_RULES } from "@/features/auth/access/access-rules";
import PrototypeInlineForm from "./prototype-inline-form";
import type { CallCenterReportedStep } from "./call-center/prototype-call-center-flow";
import SymptomForm from "../../blurrable-stepped-menu/symptom-form";
import { isEngineCaseId } from "@/features/symptoms/model/treatment-link";
import {
  isReadOnlyCase,
  otherOperators,
} from "@/features/symptoms/model/treatment-state";
import { tr } from "@/features/i18n/tr.service";
import TreatmentStateCell from "../../treatment-state-cell";

/** Menus the previous full-screen modal still implements. */
const PAST_FORM_OPTIONS = new Set<SelectedOption>([
  "call_driver",
  "contact_via_whatsapp",
  "ignore_condition",
  "invalidate_symptom",
]);

/** Why the case has no treatment forms: it is closed or on hold. */
function ReadOnlyNotice({
  info,
  dict,
}: Readonly<{
  info: NonNullable<TreatmentsGeneralResponseItem["symptom_info"]>;
  dict: I18nRecord;
}>) {
  let message = tr("symptoms.read_only_closed", dict);
  if (info.ignored) {
    message = tr("symptoms.read_only_ignored", dict);
  } else if (info.treatment_state === "treated") {
    message = tr("symptoms.read_only_treated", dict);
  }
  return (
    <output className="flex flex-col gap-1 rounded-md border border-gray-300 bg-gray-50 p-2 text-xs text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white">
      <p>{message}</p>
      <TreatmentStateCell
        state={info.treatment_state}
        treatment={info.treatment}
        ignored={info.ignored}
        dict={dict}
      />
    </output>
  );
}

/** Another operator also treats this open case; the forms stay available. */
function OtherOperatorNotice({
  info,
  dict,
}: Readonly<{
  info: NonNullable<TreatmentsGeneralResponseItem["symptom_info"]>;
  dict: I18nRecord;
}>) {
  const others =
    info.treatment_state === "in_treatment"
      ? otherOperators(info.treatment)
      : [];
  if (!others.length) return null;
  return (
    <output className="mb-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100">
      {tr("symptoms.other_operator_treating", dict, {
        operator: others.join(", "),
      })}
    </output>
  );
}

function useTreatmentFormLock(
  symptomInfo: TreatmentsGeneralResponseItem["symptom_info"] | undefined,
  readOnly: boolean,
  isFormOpen: boolean,
  setIsFormOpen: (open: boolean) => void
) {
  const [ownEpisode, setOwnEpisode] = useState<string | null>(null);
  const episode = symptomInfo?.treatment;
  // The user's own open episode, which a hold makes read-only all the same.
  const own =
    !!episode?.mine && episode.status === "OPEN" && !symptomInfo?.ignored;
  useEffect(() => {
    if (!isFormOpen) setOwnEpisode(null);
    else if (own) setOwnEpisode(`${symptomInfo?.id}:${episode?.id}`);
  }, [isFormOpen, own, symptomInfo?.id, episode?.id]);
  const sameCase = ownEpisode?.startsWith(`${symptomInfo?.id}:`) ?? false;
  const finishingOwnEpisode =
    isFormOpen &&
    !symptomInfo?.ignored &&
    sameCase &&
    (ownEpisode === `${symptomInfo?.id}:${episode?.id}` ||
      !!symptomInfo?.closed_at);
  const formLocked = readOnly && !own && !finishingOwnEpisode;
  useEffect(() => {
    if (formLocked && isFormOpen) setIsFormOpen(false);
  }, [formLocked, isFormOpen, setIsFormOpen]);
  return formLocked;
}

/**
 * PROTOTYPE — inline variant of `features/symptoms/side-info.tsx`.
 *
 * Instead of opening the treatment forms ("Llamar a…", "Otras opciones") in a
 * fixed full-screen blurred modal, the forms render *inside* this panel. The
 * parent (`prototype-general-map.tsx`) grows this panel and shrinks the map when
 * `isFormOpen` flips — the same morph the bento document viewer does.
 */
export default function PrototypeSideInfo({
  dict,
  treatmentData,
  loading,
  error,
  onRetry,
  retrying,
  setSelectedTreatment,
  setSelectedTreatmentIndex,
  isFormOpen,
  setIsFormOpen,
  selectedOption,
  setSelectedOption,
  onCallFlowStepChange,
  onHoverStep,
  pinnedStep,
  onPinStep,
}: Readonly<{
  dict: I18nRecord;
  treatmentData: TreatmentsGeneralResponseItem | null;
  loading: boolean;
  error: Error | null;
  /** asks for the case again after `error` */
  onRetry?: () => void;
  retrying?: boolean;
  setSelectedTreatment: (treatment: TreatmentsGeneralResponseItem) => void;
  setSelectedTreatmentIndex: (treatmentIndex: ConditionsAgg) => void;
  /** the timeline step under the mouse, shown on the map */
  onHoverStep?: (step: ConditionsAgg | null) => void;
  /** the step clicked to keep it on the map (null: none) */
  pinnedStep?: ConditionsAgg | null;
  /** a click on a step: pins it, or unpins it when it is the pinned one */
  onPinStep?: (step: ConditionsAgg) => void;
  isFormOpen: boolean;
  setIsFormOpen: (isFormOpen: boolean) => void;
  selectedOption: SelectedOption;
  setSelectedOption: (option: SelectedOption) => void;
  onCallFlowStepChange?: (step: CallCenterReportedStep | null) => void;
}>) {
  const pastFormsEnabled = useRuntimeConfig()?.SYMPTOMS_PAST_FORMS === "true";
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  // After the case closes, only the user's own open episode may still save.
  const symptomInfo = treatmentData?.symptom_info;
  const readOnly = !!symptomInfo && isReadOnlyCase(symptomInfo);
  const canResume =
    readOnly &&
    !!symptomInfo?.treatment?.mine &&
    symptomInfo.treatment.status === "OPEN" &&
    !symptomInfo.ignored;
  const formLocked = useTreatmentFormLock(
    symptomInfo,
    readOnly,
    isFormOpen,
    setIsFormOpen
  );
  const orderLabel =
    order === "asc"
      ? ((dict.symptoms as I18nRecord).ascending as string)
      : ((dict.symptoms as I18nRecord).descending as string);
  const { treatments_templates } = useTreatmentsTemplates(
    treatmentData?.symptom_info?.id.toString() ?? "1",
    treatmentData?.symptom_info?.name ?? "Bad Sign",
    treatmentData?.symptom_info?.icu_code.toString() ?? "4"
  );

  if (error) {
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-4 p-5 text-center"
      >
        <p className="text-gray-900 dark:text-white">
          {tr("symptoms.case_load_error", dict)}
        </p>
        {onRetry && (
          <Button color="blue" size="sm" disabled={retrying} onClick={onRetry}>
            {tr("symptoms.case_load_retry", dict)}
          </Button>
        )}
      </div>
    );
  }

  const formReady = !!treatments_templates && !loading;
  const engineCase = isEngineCaseId(treatmentData?.symptom_info?.id);
  const showPastModal =
    pastFormsEnabled && PAST_FORM_OPTIONS.has(selectedOption);

  return (
    <div className="relative flex flex-col p-1 h-full overflow-hidden">
      {/* Previous full-screen modal, mounted only while open: it keeps the
          treatment it opened in state, and a reopen would set that saved
          treatment back to pending. */}
      {treatments_templates &&
        !loading &&
        showPastModal &&
        isFormOpen &&
        !formLocked && (
          <SymptomForm
            selectedOption={selectedOption}
            dict={dict}
            isMenuOpen={isFormOpen}
            setIsMenuOpen={setIsFormOpen}
            treatmentData={treatmentData}
            treatments_templates={treatments_templates}
            className={isFormOpen ? "animate-show" : "animate-hide"}
          />
        )}

      {/* Inline morphed form — replaces the timeline + action buttons in place.
          Fades in after the parent's width transition (~500ms) has mostly run. */}
      {isFormOpen && formReady && !showPastModal && !formLocked && (
        <div
          className="absolute inset-0 z-20 animate-fade-in-opacity"
          style={{ animationDelay: "250ms", opacity: 0 }}
        >
          <PrototypeInlineForm
            key={symptomInfo?.id}
            selectedOption={selectedOption}
            setSelectedOption={setSelectedOption}
            dict={dict}
            isMenuOpen={isFormOpen}
            setIsMenuOpen={setIsFormOpen}
            treatmentData={treatmentData}
            treatments_templates={treatments_templates}
            onCallFlowStepChange={onCallFlowStepChange}
          />
        </div>
      )}

      {/* Timeline view — hidden while the inline form is open. The past
          modal overlays the page, so the timeline stays put. "Registrar
          gestión" has no past modal and always opens inline. */}
      {(!isFormOpen || showPastModal || formLocked) && (
        <>
          <div className="flex flex-col flex-1 min-h-0 overflow-y-auto pb-2 gap-1">
            <div className="border border-gray-300 dark:border-gray-700 flex flex-row items-center justify-between gap-2 rounded-md transition-all duration-200">
              <div className="flex flex-row items-center gap-2 pl-2 py-1">
                <div className="text-gray-900 dark:text-white flex items-center justify-center transition-all duration-200 rounded-md w-5 h-5 border-transparent bg-transparent">
                  <FaClock />
                </div>
                <div className="flex flex-col w-full justify-center align-middle">
                  <h1 className="text-md font-bold text-gray-900 dark:text-white">
                    {(dict.symptoms as I18nRecord).timeline as string}
                  </h1>
                </div>
              </div>
              <Tooltip content={orderLabel}>
                <button
                  type="button"
                  aria-label={orderLabel}
                  className="h-6 w-6 p-1 mr-1 hover:bg-gray-100 hover:cursor-pointer dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white flex items-center justify-center transition-all duration-200 rounded-md"
                  onClick={() => setOrder(order === "asc" ? "desc" : "asc")}
                >
                  {order === "asc" ? (
                    <TbSortAscendingShapes
                      className={`h-5 w-5 transition-all duration-200 ${order === "asc" ? "rotate-180" : ""}`}
                    />
                  ) : (
                    <TbSortDescendingShapes
                      className={`h-5 w-5 transition-all duration-200 ${order === "desc" ? "rotate-180" : ""}`}
                    />
                  )}
                </button>
              </Tooltip>
            </div>
            {loading ? (
              <div className="h-20 w-full bg-gray-200 dark:bg-gray-700 animate-pulse rounded-md"></div>
            ) : (
              <TimelineComponent
                dict={dict}
                treatmentData={treatmentData}
                setSelectedTreatment={setSelectedTreatment}
                setSelectedTreatmentIndex={setSelectedTreatmentIndex}
                order={order}
                onHoverStep={onHoverStep}
                pinnedStep={pinnedStep}
                onPinStep={onPinStep}
              />
            )}
          </div>
          <div
            className={`flex shrink-0 flex-col w-full px-4 pt-2 pb-4 ${loading ? "opacity-50" : "opacity-100"}`}
          >
            {readOnly && symptomInfo && (
              <ReadOnlyNotice info={symptomInfo} dict={dict} />
            )}
            {!readOnly && symptomInfo && (
              <OtherOperatorNotice info={symptomInfo} dict={dict} />
            )}
            {canResume && (
              <AccessAllowed rule={ACCESS_RULES.controlTowerCaseTreat}>
                <Button
                  color="blue"
                  onClick={() => {
                    setSelectedOption("call_driver");
                    setIsFormOpen(true);
                  }}
                >
                  {tr("symptoms.continue_treatment", dict)}
                </Button>
              </AccessAllowed>
            )}
            {!readOnly && (
              <AccessAllowed rule={ACCESS_RULES.controlTowerCaseTreat}>
                <ButtonGroup className="w-full">
                  <BlurrableDropdown
                    dict={dict}
                    recordHandling={engineCase}
                    onSelect={(option) => {
                      setSelectedOption(option);
                      setIsFormOpen(true);
                    }}
                  />
                  <Button
                    size="md"
                    color="blue"
                    className="h-10 rounded-l-none w-full whitespace-nowrap"
                    onClick={() => {
                      setSelectedOption("call_driver");
                      setIsFormOpen(true);
                    }}
                  >
                    {(dict.symptoms as I18nRecord).call_driver as string}
                    <HiArrowRight className="ml-2 h-5 w-5 xl:flex lg:hidden" />
                  </Button>
                </ButtonGroup>
              </AccessAllowed>
            )}
          </div>
        </>
      )}
    </div>
  );
}
