"use client";

import { useState } from "react";
import { Alert, Badge, Button, Spinner } from "flowbite-react";
import { HiOutlineCheckCircle } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { useColumnFilterState } from "@/features/common/components/base-table/filtered-cards";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { useTripsPermission } from "@/features/trips/monitors/monitors-api";
import { LOCATION_WRITE } from "@/features/trips/locations/locations-api";
import PlaceLocationModal from "./place-location-modal";
import RejectLocationModal from "./reject-location-modal";
import { reviewNote } from "./review-note";
import { useReviewQueue, type PlacedLocation } from "./review-api";

type Action = { kind: "place" | "reject"; location: PlacedLocation };

function districtLine(l: PlacedLocation) {
  return [l.district, l.districtCode, l.country].filter(Boolean).join(" · ");
}

function reasonOf(l: PlacedLocation, d: I18nRecord): string {
  return l.resolutionNote
    ? reviewNote(l.resolutionNote, d.notes as I18nRecord | undefined)
    : tr("noReason", d);
}

function reviewColumns({
  canEdit,
  d,
  onAction,
}: Readonly<{
  canEdit: boolean;
  d: I18nRecord;
  onAction: (action: Action) => void;
}>): BaseTableColumn<PlacedLocation>[] {
  return [
    {
      key: "location",
      label: tr("location", d),
      filter: "search",
      // The name orders; the search also finds the external code.
      value: (l) => l.name,
      searchText: (l) => `${l.name} ${l.externalCode ?? ""}`,
      render: (l) => (
        <div>
          <div className="text-sm font-medium text-gray-900 dark:text-white">
            {l.name}
          </div>
          <div className="font-mono text-gray-400">{l.externalCode}</div>
        </div>
      ),
    },
    {
      key: "address",
      label: tr("address", d),
      filter: "search",
      value: (l) => l.address,
      searchText: (l) => [l.address, districtLine(l)].filter(Boolean).join(" "),
      render: (l) => (
        <div>
          <div>{l.address ?? "—"}</div>
          <div className="text-gray-400">{districtLine(l)}</div>
        </div>
      ),
    },
    {
      key: "reason",
      label: tr("reason", d),
      filter: "options",
      value: (l) => reasonOf(l, d),
      render: (l) => (
        <Badge color="warning" className="w-fit whitespace-normal">
          {reasonOf(l, d)}
        </Badge>
      ),
    },
    {
      key: "type",
      label: tr("type", d),
      filter: "options",
      value: (l) => trDynamic(l.type, d.types as I18nRecord),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (l) =>
        canEdit && (
          <div className="flex justify-end gap-2">
            <Button
              size="xs"
              color="blue"
              onClick={() => onAction({ kind: "place", location: l })}
            >
              {tr("placeAction", d)}
            </Button>
            <Button
              size="xs"
              color="light"
              onClick={() => onAction({ kind: "reject", location: l })}
            >
              {tr("rejectAction", d)}
            </Button>
          </div>
        ),
    },
  ];
}

/** Locations the resolver could not place, with the reason, to place by hand or reject. */
export default function ReviewQueue({
  state,
  q = "",
  d,
  rootDict,
}: Readonly<{
  state?: ReturnType<typeof useColumnFilterState>;
  q?: string;
  d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  rootDict: I18nRecord;
}>) {
  const { data, error, isLoading } = useReviewQueue();
  const canEdit = useTripsPermission(LOCATION_WRITE);
  const [action, setAction] = useState<Action | null>(null);
  const needle = q.trim().toLowerCase();
  const shown = (data ?? []).filter(
    (l) =>
      !needle ||
      [l.name, l.externalCode, l.address].some((v) =>
        v?.toLowerCase().includes(needle)
      )
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {tr("title", d)}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("description", d)}
          </p>
        </div>
        {data && data.length > 0 && (
          <Badge color="warning" className="shrink-0">
            {tr("count", d, { count: String(data.length) })}
          </Badge>
        )}
      </div>

      {error && (
        <Alert color="failure">
          <span className="text-sm">{error.message}</span>
        </Alert>
      )}
      {isLoading && (
        <div className="flex justify-center py-10">
          <Spinner aria-label={tr("loading", d)} />
        </div>
      )}
      {data?.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-10 text-center dark:border-gray-700">
          <HiOutlineCheckCircle className="h-6 w-6 text-green-500" />
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("empty", d)}
          </p>
        </div>
      )}
      {data && data.length > 0 && (
        <BaseTable
          controlled={state}
          label={tr("title", d)}
          columns={reviewColumns({ canEdit, d, onAction: setAction })}
          rows={shown}
          rowKey={(l) => l.id}
          dictionary={rootDict}
          emptyLabel={tr("noMatches", d)}
          striped
          dense
        />
      )}

      {action?.kind === "place" && (
        <PlaceLocationModal
          location={action.location}
          onClose={() => setAction(null)}
          d={d}
        />
      )}
      {action?.kind === "reject" && (
        <RejectLocationModal
          location={action.location}
          onClose={() => setAction(null)}
          d={d}
        />
      )}
    </section>
  );
}
