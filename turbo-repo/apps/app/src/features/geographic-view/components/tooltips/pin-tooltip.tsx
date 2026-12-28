import { useState } from "react";
import { twMerge } from "tailwind-merge";
import { MdHistory } from "react-icons/md";
import {
  HiChevronRight,
  HiOutlineCheck,
  HiOutlineClipboardCopy,
} from "react-icons/hi";
import { CONTEXT_MENU_ITEM_CLASS } from "@/features/common/components/context-menu";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import ConditionIcon from "@/features/symptoms/components/condition-icon";
import { pin_conditions } from "@/features/geographic-view/types/pin_conditions";
import {
  MapPositionProperties,
  Symptom,
} from "@/features/geographic-view/types/map";
import { FormattedDate } from "@/features/common/components/formatted-date";
import VehicleDescription from "./vehicle-description";
import { offlineLabel } from "@/features/geographic-view/utils/signal-state";
import { engineOffLabel } from "@/features/geographic-view/utils/engine-state";

export default function PinTooltip({
  object,
  dict,
  onLoadHistoric,
}: Readonly<{
  object: MapPositionProperties | undefined;
  dict: I18nRecord;
  /** "Cargar en histórico": abre la vista Histórico con esta patente */
  onLoadHistoric?: (licensePlate: string) => void;
}>) {
  if (!object) {
    return null;
  }

  if (object.properties.cluster) {
    return null;
  }

  const offline = offlineLabel(object.properties.signal, dict);
  const engineOff = engineOffLabel(
    object.properties.engine_off === true,
    !!offline,
    dict
  );

  return (
    <div className="bg-white dark:bg-gray-800 px-3 pb-3 rounded-lg">
      {object?.properties.cluster && (
        <div className="text-sm font-medium text-gray-900 dark:text-white">
          {(dict.symptoms as I18nRecord).cluster as string}:{" "}
          {object?.properties.cluster}
        </div>
      )}

      <div className="text-sm font-medium text-gray-900 dark:text-white">
        {(dict.symptoms as I18nRecord).license_plate as string}:{" "}
        {object?.properties.asset_id}
      </div>
      <VehicleDescription assetId={object.properties.asset_id} dict={dict} />
      {object?.properties.trip_id && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).trip as string}:{" "}
          {object?.properties.trip_id}
        </div>
      )}
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).date_and_time as string}:{" "}
        {/* {object?.properties.timestamp
          ? new Date(object?.properties.timestamp).toLocaleString()
          : ""} */}
        {object?.properties.timestamp ? (
          <FormattedDate
            date={object?.properties.timestamp}
            format="datetime"
          />
        ) : (
          ""
        )}
      </div>
      <hr className="my-2 border-gray-200 dark:border-gray-700" />
      {offline && (
        <div data-signal-offline>
          <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg font-light text-sm">
            <span className="text-gray-600 dark:text-gray-300 font-normal">
              {(dict.geographic_view as I18nRecord).signal_status as string}:
            </span>{" "}
            <span className="font-medium text-gray-700 dark:text-gray-200">
              {offline}
            </span>
          </div>
          <hr className="my-2 border-gray-200 dark:border-gray-700" />
        </div>
      )}
      {engineOff && (
        <div data-engine-off>
          <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg font-light text-sm">
            <span className="font-medium text-gray-700 dark:text-gray-200">
              {engineOff}
            </span>
          </div>
          <hr className="my-2 border-gray-200 dark:border-gray-700" />
        </div>
      )}

      {/* Conditions and symptoms */}
      <div>
        <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg">
          <ConditionIcon
            condition={
              pin_conditions[
                object?.properties
                  .symptoms_condition as unknown as keyof typeof pin_conditions
              ].icon
            }
            dict={dict}
            size="w-6 h-6"
          />
          <div className="text-sm text-gray-600 dark:text-gray-300">
            {
              (dict.symptoms as I18nRecord)[
                pin_conditions[
                  object?.properties
                    .symptoms_condition as unknown as keyof typeof pin_conditions
                ].label
              ] as string
            }
          </div>
        </div>
        {object?.properties.associate_symptoms && (
          <div className="flex flex-wrap flex-col pt-1 text-red-500 dark:text-red-400">
            {object?.properties.associate_symptoms.map(
              (symptom: Symptom, index: number) => (
                <div key={index} className="text-sm indent-2">
                  -{" "}
                  {(() => {
                    const symptomsDict = dict.symptoms as I18nRecord;
                    const types = symptomsDict.types as Record<string, string>;
                    return types[symptom.symptom_name] || symptom.symptom_name;
                  })()}
                </div>
              )
            )}
          </div>
        )}
        <hr className="my-2 border-gray-200 dark:border-gray-700" />
      </div>
      {/* Speed */}
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).speed as string}:{" "}
        <span
          className={`font-bold ${object?.properties.speed_limit && object?.properties.speed > object?.properties.speed_limit ? "text-red-500 dark:text-red-400" : "text-green-500 dark:text-green-400"}`}
        >
          {object?.properties.speed} <span className="font-light">km/h</span>
        </span>
        {object?.properties.speed_limit &&
        object?.properties.speed > object?.properties.speed_limit ? (
          <span className="text-red-500 dark:text-red-400">
            {" - "}
            {object?.properties.speed - object?.properties.speed_limit}km/h{" "}
            {(dict.geographic_view as I18nRecord).over_limit as string}
          </span>
        ) : (
          ""
        )}
      </div>
      {object?.properties.speed_limit && (
        <div
          className={`text-sm text-gray-600 dark:text-gray-300 ${object?.properties.speed_limit ? "block" : "hidden"}`}
        >
          {
            (dict.geographic_view as I18nRecord)[
              object.properties.speed_limit_source
                ? "applied_speed_limit"
                : "speed_limit"
            ] as string
          }
          :{" "}
          <span className="text-green-500 dark:text-green-400">
            {object?.properties.speed_limit}Km/h
            {object.properties.speed_limit_zone
              ? ` · ${object.properties.speed_limit_zone}`
              : ""}
          </span>
        </div>
      )}
      {object?.properties.gps_provider && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).gps_provider as string}:{" "}
          <span className="text-green-500 dark:text-green-400">
            {object?.properties.gps_provider
              .replace(/_/g, " ")
              .replace(/-/g, " ")}
          </span>
        </div>
      )}
      {onLoadHistoric && (
        <PinActions
          licensePlate={String(object.properties.asset_id ?? "")}
          dict={dict}
          onLoadHistoric={onLoadHistoric}
        />
      )}
    </div>
  );
}

/**
 * Fila del menú contextual que se nota clicable sin ser un botón: a todo el
 * ancho, cursor de mano, fondo al pasar el mouse y una flecha al final.
 */
const FILA_ACCION = twMerge(
  CONTEXT_MENU_ITEM_CLASS,
  "group cursor-pointer py-2 font-medium"
);

function Flecha() {
  return (
    <HiChevronRight
      aria-hidden
      className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-600 dark:group-hover:text-gray-200"
    />
  );
}

/**
 * Las acciones del vehículo al pie de la tarjeta, con el aspecto de las filas
 * del menú contextual (lista de dashboards): filas a todo el ancho.
 */
function PinActions({
  licensePlate,
  dict,
  onLoadHistoric,
}: Readonly<{
  licensePlate: string;
  dict: I18nRecord;
  onLoadHistoric: (licensePlate: string) => void;
}>) {
  const [copiada, setCopiada] = useState(false);
  const t = dict.geographic_view as I18nRecord;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(licensePlate);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 1500);
    } catch {
      // sin portapapeles (http, permiso): no hay nada que mostrar
    }
  };
  return (
    // -mx-3 -mb-3: la tarjeta tiene px-3 pb-3; las filas llegan a sus bordes
    <div
      data-pin-actions
      className="-mx-3 -mb-3 mt-2 divide-y divide-gray-200 border-t border-gray-200 dark:divide-gray-700 dark:border-gray-700"
    >
      <button
        type="button"
        data-copy-plate
        className={FILA_ACCION}
        onClick={copiar}
      >
        {copiada ? (
          <HiOutlineCheck className="h-4 w-4 shrink-0 text-green-500" />
        ) : (
          <HiOutlineClipboardCopy className="h-4 w-4 shrink-0" />
        )}
        <span className="flex-1">
          {(copiada ? t.plate_copied : t.copy_plate) as string}
        </span>
        <Flecha />
      </button>
      <button
        type="button"
        data-load-historic
        className={FILA_ACCION}
        onClick={() => onLoadHistoric(licensePlate)}
      >
        <MdHistory className="h-4 w-4 shrink-0" />
        <span className="flex-1">{t.load_in_historic as string}</span>
        <Flecha />
      </button>
    </div>
  );
}
