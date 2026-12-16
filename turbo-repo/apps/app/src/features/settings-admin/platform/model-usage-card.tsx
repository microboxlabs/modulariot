"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Select, Spinner } from "flowbite-react";
import { HiOutlineChartBar } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { monthPeriod } from "./model-provider-form";
import { useModelUsage } from "./use-model-providers";
import type { ModelUsageTotal } from "./platform.types";

interface ModelUsageCardProps {
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/** Tokens and cost per organization and model, for this month or the last. */
export default function ModelUsageCard({
  dict,
  rootDict,
  lang,
}: ModelUsageCardProps) {
  const [offset, setOffset] = useState(0);
  const { from, to } = useMemo(() => monthPeriod(offset), [offset]);
  const { totals, isLoading, error } = useModelUsage(from, to);

  const numbers = new Intl.NumberFormat(lang);
  const money = new Intl.NumberFormat(lang, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  });
  const totalCost = totals.reduce((sum, t) => sum + (t.costUsd ?? 0), 0);
  const unpriced = totals.reduce((sum, t) => sum + t.unpricedRuns, 0);

  const columns: BaseTableColumn<ModelUsageTotal>[] = [
    {
      key: "organization",
      label: tr("columns.organization", dict),
      filter: "options",
      value: (t) => t.organization ?? tr("noOrganization", dict),
    },
    {
      key: "model",
      label: tr("columns.model", dict),
      filter: "options",
      value: (t) => `${t.provider}:${t.model}`,
      render: (t) => (
        <span className="font-mono">
          {t.provider}:{t.model}
        </span>
      ),
    },
    {
      key: "runs",
      label: tr("columns.runs", dict),
      value: (t) => t.runs,
      render: (t) => numbers.format(t.runs),
    },
    {
      key: "input",
      label: tr("columns.input", dict),
      value: (t) => t.inputTokens + t.cacheReadTokens + t.cacheWriteTokens,
      render: (t) =>
        numbers.format(t.inputTokens + t.cacheReadTokens + t.cacheWriteTokens),
    },
    {
      key: "output",
      label: tr("columns.output", dict),
      value: (t) => t.outputTokens,
      render: (t) => numbers.format(t.outputTokens),
    },
    {
      key: "cost",
      label: tr("columns.cost", dict),
      value: (t) => t.costUsd,
      render: (t) => (t.costUsd == null ? "—" : money.format(t.costUsd)),
    },
  ];

  function renderBody(): ReactNode {
    if (isLoading) return <Spinner size="sm" />;
    if (error) {
      return (
        <p className="text-sm text-red-600 dark:text-red-400">
          {tr("loadError", dict)}
        </p>
      );
    }
    return (
      <>
        <BaseTable
          label={tr("title", dict)}
          columns={columns}
          rows={totals}
          rowKey={(t) => `${t.organization ?? ""}/${t.provider}/${t.model}`}
          dictionary={rootDict}
          emptyLabel={tr("empty", dict)}
          dense
        />
        {totals.length > 0 && (
          <p className="mt-2 text-right text-xs font-semibold text-gray-900 dark:text-white">
            {tr("total", dict)}: {money.format(totalCost)}
          </p>
        )}
        {unpriced > 0 && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            {tr("unpriced", dict, { count: String(unpriced) })}
          </p>
        )}
      </>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex flex-wrap items-center gap-2">
        <HiOutlineChartBar className="h-5 w-5 text-blue-500" />
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {tr("title", dict)}
        </h3>
        <Select
          sizing="sm"
          className="ml-auto"
          aria-label={tr("period", dict)}
          value={String(offset)}
          onChange={(e) => setOffset(Number(e.target.value))}
        >
          <option value="0">{tr("thisMonth", dict)}</option>
          <option value="-1">{tr("lastMonth", dict)}</option>
        </Select>
      </div>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {tr("description", dict)}
      </p>
      <div className="mt-3">{renderBody()}</div>
    </div>
  );
}
