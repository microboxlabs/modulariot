"use client";

import { useState } from "react";
import { Badge, Button } from "flowbite-react";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useTripsPermission } from "../monitors/monitors-api";
import {
  MILESTONE_CONFIRM,
  confirmMilestone,
  rejectMilestone,
  usePendingMilestones,
  type PendingMilestone,
} from "./milestones-api";

function when(iso: string | null, lang: string) {
  return iso
    ? new Date(iso).toLocaleString(lang, {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
}

function pendingKey(p: PendingMilestone) {
  return `${p.milestone.tripId}-${p.milestone.milestone}`;
}

function PendingActions({
  p,
  d,
  busy,
  act,
}: Readonly<{
  p: PendingMilestone;
  d: I18nRecord;
  busy: boolean;
  act: (work: () => Promise<void>) => void;
}>) {
  const m = p.milestone;
  return (
    <div className="flex justify-end gap-2">
      <Button
        size="xs"
        color="blue"
        disabled={busy}
        onClick={() => act(() => confirmMilestone(m))}
      >
        {tr("confirm", d)}
      </Button>
      <Button
        size="xs"
        color="light"
        disabled={busy}
        onClick={() => act(() => rejectMilestone(m, null))}
      >
        {tr("reject", d)}
      </Button>
    </div>
  );
}

function routeOf(p: PendingMilestone) {
  return [p.origin, p.destination].filter(Boolean).join(" → ");
}

function sourceOf({ milestone: { source } }: PendingMilestone) {
  return source === "gps" || source === "eta" ? source : "other";
}

function serviceOf(p: PendingMilestone) {
  return p.serviceCode ?? p.milestone.tripId.slice(0, 8);
}

function pendingColumns({
  canConfirm,
  lang,
  d,
  busy,
  act,
}: Readonly<{
  canConfirm: boolean;
  lang: string;
  d: I18nRecord;
  busy: ReadonlySet<string>;
  act: (key: string, work: () => Promise<void>) => void;
}>): BaseTableColumn<PendingMilestone>[] {
  return [
    {
      key: "service",
      label: tr("service", d),
      filter: "search",
      // The code orders; the search also finds the route.
      value: (p) => serviceOf(p),
      searchText: (p) => `${serviceOf(p)} ${routeOf(p)}`,
      render: (p) => (
        <div>
          <div className="text-sm font-medium text-gray-900 dark:text-white">
            {serviceOf(p)}
          </div>
          {routeOf(p) && <div className="text-gray-500">{routeOf(p)}</div>}
        </div>
      ),
    },
    {
      key: "milestone",
      label: tr("milestone", d),
      filter: "options",
      value: (p) => tr(`names.${p.milestone.milestone}`, d),
    },
    {
      key: "source",
      label: tr("source", d),
      filter: "options",
      value: (p) => tr(`sources.${sourceOf(p)}`, d),
      render: (p) => (
        <Badge color="indigo" className="w-fit">
          {tr(`sources.${sourceOf(p)}`, d)}
        </Badge>
      ),
    },
    {
      key: "detectedAt",
      label: tr("detectedAt", d),
      filter: "date",
      value: (p) => p.milestone.proposedAt,
      render: (p) => (
        <span className="whitespace-nowrap">
          {when(p.milestone.proposedAt, lang)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (p) =>
        canConfirm && (
          <PendingActions
            p={p}
            d={d}
            busy={busy.has(pendingKey(p))}
            act={(work) => act(pendingKey(p), work)}
          />
        ),
    },
  ];
}

/**
 * Departures, arrivals and closures a detection (GPS, ETA) left pending: a
 * person confirms them at the detected time or rejects them as a false positive.
 */
export default function PendingPanel({
  d,
  lang,
  rootDict,
}: Readonly<{
  d: I18nRecord;
  lang: string;
  /** The whole dictionary, for the table's own words. */
  rootDict: I18nRecord;
}>) {
  const { data, error, isLoading } = usePendingMilestones();
  const canConfirm = useTripsPermission(MILESTONE_CONFIRM);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(new Set<string>());
  const act = async (key: string, work: () => Promise<void>) => {
    setBusy((prev) => new Set(prev).add(key));
    setFailure(null);
    try {
      await work();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };
  const pending = data ?? [];

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {tr("title", d)}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("description", d)}
          </p>
        </div>
        {pending.length > 0 && (
          <Badge color="warning" className="self-start">
            {tr("count", d, { count: String(pending.length) })}
          </Badge>
        )}
      </div>

      {(error || failure) && (
        <p className="text-sm text-red-600 dark:text-red-400">
          {failure ?? error?.message}
        </p>
      )}
      {(data !== undefined || isLoading) && (
        <div>
          <BaseTable
            label={tr("title", d)}
            columns={pendingColumns({ canConfirm, lang, d, busy, act })}
            rows={pending}
            rowKey={pendingKey}
            dictionary={rootDict}
            loading={isLoading}
            emptyLabel={tr("empty", d)}
            striped
            dense
          />
        </div>
      )}
    </section>
  );
}
