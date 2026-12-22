"use client";

import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import AbsoluteModal from "@/features/common/components/absolute-modal/absolute-modal";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { GpsValidationModalProps } from "./gps-validation-modal.types";
import MapComponent from "./map";
import { tr, trDynamic } from "@/features/i18n/tr.service";

// This lists are so the elements to not "show" or to show in a different way are more understandable on the condition of displaying them
const date_values = ["ultimo_last_timestamp", "createdat"];
const no_displayable = ["lng", "lat"];

/** One line of the entity's information. */
interface InfoRow {
  readonly key: string;
  readonly value: unknown;
}

/** A line's value as the modal shows it: dates local, booleans in words. */
function displayValue(
  { key, value }: InfoRow,
  boolWord: (value: boolean) => string
): string {
  if (date_values.includes(key)) {
    return new Date(`${value as string}`).toLocaleString();
  }
  if (typeof value === "string") return value.replace("_", " ");
  if (typeof value === "boolean") return boolWord(value);
  if (typeof value === "number") return `${value}`;
  return "";
}

export default function GpsValidationModal({
  openModal,
  setOpenModal,
  msg,
  entityInfo,
}: GpsValidationModalProps) {
  const onClose = () => {
    setOpenModal(false);
  };

  const word = (key: string) =>
    msg?.cards ? tr(`cards.${key}`, msg) : trDynamic(key, msg ?? {});
  const boolWord = (value: boolean) =>
    trDynamic(String(value), (msg?.cards ?? msg ?? {}) as I18nRecord);

  const rows: InfoRow[] = Object.entries(entityInfo ?? {})
    .filter(
      ([key, value]) =>
        !no_displayable.includes(key) &&
        value !== null &&
        value !== undefined &&
        value !== ""
    )
    .map(([key, value]) => ({ key, value }));

  const columns: BaseTableColumn<InfoRow>[] = [
    {
      key: "field",
      label: trDynamic(
        "gpsFieldColumn",
        (msg?.cards ?? msg ?? {}) as I18nRecord
      ),
      sortable: false,
      value: (row) => word(row.key),
      render: (row) => <strong>{word(row.key)}</strong>,
    },
    {
      key: "value",
      label: trDynamic(
        "gpsValueColumn",
        (msg?.cards ?? msg ?? {}) as I18nRecord
      ),
      sortable: false,
      value: (row) => displayValue(row, boolWord),
    },
  ];

  const title = msg?.cards
    ? ((msg!.cards as I18nRecord).gpsValidation as string)
    : ((msg as I18nRecord).gpsValidation as string);

  return (
    <AbsoluteModal
      selected={openModal}
      setSelected={onClose}
      maxWidth="42rem"
      ariaLabel={title}
      className="w-full rounded-lg border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
    >
      <div className="flex max-h-[85vh] w-full flex-col">
        <div className="flex items-center justify-between border-b border-gray-200 p-5 dark:border-gray-600">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            {title}
          </h2>
        </div>
        <div className="flex-1 overflow-auto px-5 pb-5 pt-4">
          <div className="flex flex-col gap-4">
            {entityInfo?.lat != null && entityInfo?.lng != null ? (
              <MapComponent
                msg={msg}
                pointer={{
                  lat: entityInfo.lat,
                  lng: entityInfo.lng,
                }}
              />
            ) : (
              <div className="w-full h-50 rounded-lg bg-gray-300 dark:bg-gray-700 animate-pulse" />
            )}
            <div className="flex max-h-80 min-h-0 flex-col">
              <BaseTable
                label={title}
                columns={columns}
                rows={rows}
                rowKey={(row) => row.key}
                dictionary={msg ?? {}}
                emptyLabel={title}
                striped
              />
            </div>
          </div>
        </div>
      </div>
    </AbsoluteModal>
  );
}
