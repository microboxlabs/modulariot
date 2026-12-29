import { I18nRecord } from "@/features/i18n/i18n.service.types";
import ConditionIcon from "@/features/symptoms/components/condition-icon";
import { pin_conditions } from "@/features/geographic-view/types/pin_conditions";
import { DescriptionProps } from "@/app/api/treatments/location/route.type";
import { FormattedDate } from "@/features/common/components/formatted-date";
import PulseSourceIndicator from "../pulse-source-indicator";
import {
  getSignalDescription,
  hasAppSignalDetail,
} from "../../utils/pulse-source";
import { LATE_FRAME_S } from "@/features/geographic-view/utils/frame-delays";

/** A delay in seconds as "45 s", "12 min" or "2 h 5 min". */
export function formatDelay(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest
    ? `${Math.floor(minutes / 60)} h ${rest} min`
    : `${minutes / 60} h`;
}
/**
 * The symptom's title: the legacy key `dict.symptoms[NAME]` when there is one,
 * else the name itself, as the evaluator's symptoms ("Pérdida de señal") are
 * named by their organization.
 */
export function symptomTitle(name: string, dict: I18nRecord): string {
  const symptoms = dict.symptoms as I18nRecord | undefined;
  const translated = symptoms?.[name.toUpperCase()];
  return typeof translated === "string" && translated ? translated : name;
}

/**
 * "Límite de velocidad: 50 km/h · Tramo norte". The GPS database's cases keep
 * their label ("Exceso de límite de velocidad"); the engine's, which send the
 * limit's source, are labeled for what the number is.
 */
export function SpeedLimitLine({
  limit,
  zone,
  engine,
  dict,
}: Readonly<{
  limit: number;
  zone?: string | null;
  engine: boolean;
  dict: I18nRecord;
}>) {
  const labels = dict.geographic_view as I18nRecord;
  return (
    <div className="text-sm text-gray-600 dark:text-gray-300" data-speed-limit>
      {(engine ? labels.applied_speed_limit : labels.speed_limit) as string}:{" "}
      <span className="font-light">
        {limit} km/h
        {zone ? ` · ${zone}` : ""}
      </span>
    </div>
  );
}

/** " - 34km/h por encima del límite" when the speed is over the limit. */
function OverLimit({
  speed,
  limit,
  dict,
}: Readonly<{
  speed: number;
  limit: number | null | undefined;
  dict: I18nRecord;
}>) {
  if (!limit || speed <= limit) return null;
  return (
    <span className="text-red-500 dark:text-red-400">
      {" - "}
      {speed - limit}
      km/h {(dict.geographic_view as I18nRecord).over_limit as string}
    </span>
  );
}

export type PulseListType = {
  elements: number[];
  description: DescriptionProps;
  appCount: number;
  gpsCount: number;
};

export type PulseType = {
  properties: {
    icu_code: number; // 1, 2, 3, 4
    asset_id: string;
    rotation: number;
    latitude: number;
    longitude: number;
    speed: number;
    timestamp: string;
    signal_description?: string | null;
    signal_detail?: "app" | "gps" | "unknown" | null;
    /** The symptom whose interval holds this frame, if any. */
    symptom_name?: string | null;
    /** That symptom's level at the frame's time. The popup shows it; the dot keeps its own color. */
    symptom_level?: number | null;
    /** Seconds between the GPS time and the arrival, or null if unknown. */
    delay_s?: number | null;
    /** "Sin señal · hace N min" when this is the newest frame of an offline vehicle. */
    signal_label?: string | null;
    /** "Motor apagado" when this is the newest frame and it reports the engine off. */
    engine_label?: string | null;
    /** The limit a speed case's change at this frame compared the speed with, in km/h. */
    speed_limit?: number | null;
    /** The organization's own zone that limit comes from, when named. */
    speed_limit_zone?: string | null;
  };
};

type PinLevel = keyof typeof pin_conditions;

/** The level the popup shows: the symptom's level at the frame when known, else the dot's own code. */
export function pulseLevel(p: PulseType["properties"]): PinLevel {
  return String(p.symptom_level ?? p.icu_code ?? 0) as PinLevel;
}

function PulseListCard({
  object,
  dict,
}: Readonly<{ object: PulseListType; dict: I18nRecord }>) {
  return (
    <div className="bg-white dark:bg-gray-800 px-3 pb-3 rounded-lg">
      {object.description.symptom_name != undefined && (
        <div className="text-m text-gray-600 dark:text-gray-300 font-light">
          {symptomTitle(object.description.symptom_name, dict)}
        </div>
      )}
      {object.description.zone_names != undefined && (
        <div className="text-sm font-light text-gray-500 dark:text-gray-400">
          {object.description.zone_names}
        </div>
      )}
      {(object.description.first_signal_timestamp ||
        object.description.last_signal_timestamp ||
        object.description.signal_lag ||
        object.description.accumulated_drive_time ||
        object.description.accumulated_detention_time ||
        object.description.accumulated_resting_time) && (
        <hr className="my-2 border-gray-200 dark:border-gray-700" />
      )}
      {object.description.first_signal_timestamp != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .first_signal_timestamp as string
          }
          :{" "}
          <span className="font-light">
            <FormattedDate
              date={object.description.first_signal_timestamp}
              format="datetime"
            />
            {/* {new Date(
              object.description.first_signal_timestamp
            ).toLocaleString()} */}
          </span>
        </div>
      )}
      {object.description.last_signal_timestamp != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).last_signal_timestamp as string}
          :{" "}
          <span className="font-light">
            <FormattedDate
              date={object.description.last_signal_timestamp}
              format="datetime"
            />
            {/* {new Date(
              object.description.last_signal_timestamp
            ).toLocaleString()} */}
          </span>
        </div>
      )}
      {object.description.signal_lag != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).signal_lag as string}:{" "}
          <span className="font-light">{object.description.signal_lag}</span>
        </div>
      )}
      {object.description.accumulated_drive_time != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .accumulated_drive_time as string
          }
          :{" "}
          <span className="font-light">
            {object.description.accumulated_drive_time}
          </span>
        </div>
      )}
      {object.description.accumulated_detention_time != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .accumulated_detention_time as string
          }
          :{" "}
          <span className="font-light">
            {object.description.accumulated_detention_time}
          </span>
        </div>
      )}
      {object.description.accumulated_resting_time != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .accumulated_resting_time as string
          }
          :{" "}
          <span className="font-light">
            {object.description.accumulated_resting_time}
          </span>
        </div>
      )}
      {object.description.median_report_interval != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .median_report_interval as string
          }
          :{" "}
          <span className="font-light">
            {object.description.median_report_interval}
          </span>
        </div>
      )}
      {object.description.accumulated_time != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).accumulated_time as string}:{" "}
          <span className="font-light">
            {object.description.accumulated_time}
          </span>
        </div>
      )}
      {(object.description.speed_limit ||
        object.description.speed ||
        object.description.signal_lag ||
        object.description.last_reported_speed ||
        object.description.last_reported_engine_status) && (
        <hr className="my-2 border-gray-200 dark:border-gray-700" />
      )}
      {object.description.speed != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).speed as string}:{" "}
          <span className="font-light">{object.description.speed} km/h</span>
          <OverLimit
            speed={object.description.speed}
            limit={object.description.speed_limit}
            dict={dict}
          />
        </div>
      )}
      {object.description.speed_limit != undefined && (
        <SpeedLimitLine
          limit={object.description.speed_limit}
          zone={object.description.speed_limit_zone}
          engine={object.description.speed_limit_source != undefined}
          dict={dict}
        />
      )}
      {object.description.last_reported_speed != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).last_reported_speed as string}:{" "}
          <span className="font-light text-gray-600 dark:text-gray-300">
            {object.description.last_reported_speed} km/h
          </span>
        </div>
      )}
      {object.description.last_reported_engine_status != undefined && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {
            (dict.geographic_view as I18nRecord)
              .last_reported_engine_status as string
          }
          :{" "}
          <span className="font-light">
            {object.description.last_reported_engine_status ? (
              <span className="text-green-500 dark:text-green-400">
                {(dict.geographic_view as I18nRecord).on as string}
              </span>
            ) : (
              <span className="text-red-500 dark:text-red-400">
                {(dict.geographic_view as I18nRecord).off as string}
              </span>
            )}
          </span>
        </div>
      )}
      <hr className="my-2 border-gray-200 dark:border-gray-700" />
      <div className="text-sm text-gray-600 dark:text-gray-300">
        <span className="font-light">
          {(dict.symptoms as I18nRecord).pulses_selected as string}:{" "}
          {object.elements.length}
        </span>
      </div>
      <PulseSourceIndicator
        appCount={object.appCount}
        gpsCount={object.gpsCount}
        dict={dict}
      />
    </div>
  );
}

function SinglePulseCard({
  object,
  dict,
}: Readonly<{ object: PulseType; dict: I18nRecord }>) {
  const level = pulseLevel(object.properties);
  return (
    <div className="bg-white dark:bg-gray-800 px-3 pb-3 rounded-lg">
      <div className="text-sm font-medium text-gray-900 dark:text-white">
        {(dict.symptoms as I18nRecord).license_plate as string}:{" "}
        {object?.properties.asset_id}
      </div>
      <hr className="my-2 border-gray-200 dark:border-gray-700" />
      {object.properties.signal_label && (
        <div data-signal-offline>
          <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg text-sm">
            <span className="text-gray-600 dark:text-gray-300">
              {(dict.geographic_view as I18nRecord).signal_status as string}:
            </span>
            <span className="font-medium text-gray-700 dark:text-gray-200">
              {object.properties.signal_label}
            </span>
          </div>
          <hr className="my-2 border-gray-200 dark:border-gray-700" />
        </div>
      )}
      {!object.properties.signal_label && object.properties.engine_label && (
        <div data-engine-off>
          <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg text-sm">
            <span className="font-medium text-gray-700 dark:text-gray-200">
              {object.properties.engine_label}
            </span>
          </div>
          <hr className="my-2 border-gray-200 dark:border-gray-700" />
        </div>
      )}
      {level !== "0" && pin_conditions[level] !== undefined ? (
        <div>
          {object.properties.symptom_name && (
            <div className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-200">
              {symptomTitle(object.properties.symptom_name, dict)}
            </div>
          )}
          <div className="flex items-center gap-2 bg-gray-200 dark:bg-gray-700 p-1 rounded-lg">
            <ConditionIcon
              condition={pin_conditions[level].icon}
              dict={dict}
              size="w-6 h-6"
            />
            <div className="text-sm text-gray-600 dark:text-gray-300">
              {
                (dict.symptoms as I18nRecord)[
                  pin_conditions[level].label as string
                ] as string
              }
            </div>
          </div>
          {/*
          
          <div className="flex flex-wrap gap-2 pt-1 text-red-500 dark:text-red-400">
            {object?.properties.associate_symptoms.map((symptom: Symptom) => (
              <div key={symptom.symptom_id} className="text-sm indent-2">
                {symptom.symptom_name}
              </div>
            ))}
          </div>

          */}
          <hr className="my-2 border-gray-200 dark:border-gray-700" />
        </div>
      ) : null}
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).date_and_time as string}:{" "}
        {/*  {object?.properties.timestamp
          ? new Date(object?.properties.timestamp).toLocaleString()
          : ""} */}
        {object?.properties.timestamp && (
          <FormattedDate
            date={object?.properties.timestamp}
            format="datetime"
          />
        )}
      </div>
      {typeof object.properties.delay_s === "number" && (
        <div className="text-sm text-gray-600 dark:text-gray-300">
          {(dict.geographic_view as I18nRecord).arrival_delay as string}:{" "}
          <span
            className={`font-light ${object.properties.delay_s >= LATE_FRAME_S ? "font-medium text-gray-700 dark:text-gray-200" : ""}`}
          >
            {formatDelay(object.properties.delay_s)}
          </span>
        </div>
      )}
      <hr className="my-2 border-gray-200 dark:border-gray-700" />
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).speed as string}:{" "}
        <span className="font-light">{object?.properties.speed} km/h</span>
        <OverLimit
          speed={object.properties.speed}
          limit={object.properties.speed_limit}
          dict={dict}
        />
      </div>
      {object.properties.speed_limit != undefined && (
        <SpeedLimitLine
          limit={object.properties.speed_limit}
          zone={object.properties.speed_limit_zone}
          engine
          dict={dict}
        />
      )}
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).latitude as string}:{" "}
        <span className="font-light">{object?.properties.latitude}</span>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).longitude as string}:{" "}
        <span className="font-light">{object?.properties.longitude}</span>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {(dict.geographic_view as I18nRecord).signal_description as string}:{" "}
        <span className="font-light">
          {getSignalDescription(object.properties) || "—"}
        </span>
      </div>
      <PulseSourceIndicator
        appCount={hasAppSignalDetail(object.properties) ? 1 : 0}
        gpsCount={0}
        dict={dict}
      />
      <hr className="my-2 border-gray-200 dark:border-gray-700" />
    </div>
  );
}

export default function PulseTooltip({
  object,
  dict,
  children,
}: {
  object: PulseType | PulseListType | undefined;
  dict: I18nRecord;
  /** more about a list of pulses, under it (e.g. the symptoms in that time) */
  children?: React.ReactNode;
}) {
  if (!object) {
    return null;
  }

  if ("elements" in object && object.elements.length === 0) {
    return null;
  }

  if ("elements" in object) {
    return (
      <>
        <PulseListCard object={object} dict={dict} />
        {children}
      </>
    );
  }

  if ("asset_id" in object.properties) {
    return <SinglePulseCard object={object} dict={dict} />;
  }

  return null;
}
