"use client";

import { memo, useEffect, useRef, useState } from "react";
import { HiChevronDown, HiChevronRight, HiCheck, HiXMark } from "react-icons/hi2";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type { IntrospectedParam } from "../engine/types";

interface SchemaPanelProps {
  params: IntrospectedParam[];
  /** Headers currently present in the (mapped) document. A param is considered
   *  "covered" when its name appears here. */
  mappedHeaders: string[];
  /** The whole dictionary, for the table's own words. */
  dictionary: I18nRecord;
  labels: {
    title: string;
    required: string;
    optional: string;
    colName: string;
    colType: string;
    colConstraints: string;
    present: string;
    missing: string;
    missingSummary: (missing: number, total: number) => string;
    allMappedSummary: (total: number) => string;
  };
}

function describeType(p: IntrospectedParam): string {
  if (p.enum && p.enum.length > 0) {
    return p.enum.length <= 5 ? p.enum.join(" | ") : `enum[${p.enum.length}]`;
  }
  if (p.format === "date-time") return "date-time";
  if (p.type === "integer") return "integer";
  if (p.type === "number") return "number";
  if (p.type === "boolean") return "boolean";
  return p.type || "string";
}

function describeBounds(p: IntrospectedParam): string | null {
  const parts: string[] = [];
  if (typeof p.minimum === "number") parts.push(`≥ ${p.minimum}`);
  if (typeof p.maximum === "number") parts.push(`≤ ${p.maximum}`);
  if (p.pattern) parts.push(`pattern: ${p.pattern}`);
  return parts.length ? parts.join(", ") : null;
}

/**
 * Shows the schema the RPC expects (name, type, required flag, bounds),
 * plus a live check-mark / cross on each row so users can see at a glance
 * which expected fields are already covered by the current mapping and
 * which are still missing. Collapsed by default once everything is mapped;
 * auto-opens while required fields are still missing.
 */
export const SchemaPanel = memo(function SchemaPanel({
  params,
  mappedHeaders,
  dictionary,
  labels,
}: Readonly<SchemaPanelProps>) {
  const presentSet = new Set(mappedHeaders);
  const required = params.filter((p) => p.required);
  const missingRequired = required.filter((p) => !presentSet.has(p.name));
  const autoOpen = missingRequired.length > 0;
  const [open, setOpen] = useState(autoOpen);

  // Re-open the panel only on the transition from "all mapped" (0) to
  // "some missing" (>0). Don't force open while requirements are still
  // missing — that would fight the user if they manually collapse the
  // panel mid-mapping. Using a ref avoids a render-loop and lets us
  // capture the prior count without exposing it as state.
  const prevMissingRef = useRef(missingRequired.length);
  useEffect(() => {
    if (prevMissingRef.current === 0 && missingRequired.length > 0) {
      setOpen(true);
    }
    prevMissingRef.current = missingRequired.length;
  }, [missingRequired.length]);

  const columns: BaseTableColumn<IntrospectedParam>[] = [
    {
      key: "state",
      label: labels.present,
      filter: "options",
      value: (p) => (presentSet.has(p.name) ? labels.present : labels.missing),
      render: (p) =>
        presentSet.has(p.name) ? (
          <HiCheck
            className="inline h-4 w-4 text-green-600 dark:text-green-400"
            aria-label={labels.present}
          />
        ) : (
          <HiXMark
            className={`inline h-4 w-4 ${
              p.required
                ? "text-red-600 dark:text-red-400"
                : "text-gray-400 dark:text-gray-500"
            }`}
            aria-label={labels.missing}
          />
        ),
    },
    {
      key: "name",
      label: labels.colName,
      filter: "search",
      value: (p) => p.name,
      render: (p) => <span className="font-mono">{p.name}</span>,
    },
    {
      key: "type",
      label: labels.colType,
      filter: "options",
      value: (p) => describeType(p),
    },
    {
      key: "required",
      label: `${labels.required} / ${labels.optional}`,
      filter: "options",
      value: (p) => (p.required ? labels.required : labels.optional),
      render: (p) =>
        p.required ? (
          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">
            {labels.required}
          </span>
        ) : (
          <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            {labels.optional}
          </span>
        ),
    },
    {
      key: "constraints",
      label: labels.colConstraints,
      filter: "search",
      value: (p) => describeBounds(p) ?? "—",
    },
  ];

  const total = required.length;
  const summary =
    missingRequired.length === 0
      ? labels.allMappedSummary(total)
      : labels.missingSummary(missingRequired.length, total);

  return (
    <div className="rounded-md border border-gray-200 bg-gray-50 text-xs dark:border-gray-700 dark:bg-gray-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700/60"
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5">
          {open ? (
            <HiChevronDown className="h-4 w-4" />
          ) : (
            <HiChevronRight className="h-4 w-4" />
          )}
          {labels.title}
        </span>
        <span
          className={
            missingRequired.length === 0
              ? "text-green-600 dark:text-green-400"
              : "text-red-600 dark:text-red-400"
          }
        >
          {summary}
        </span>
      </button>
      {open && (
        <div className="max-h-40 overflow-auto border-t border-gray-200 dark:border-gray-700">
          <BaseTable
            bare
            dense
            label={labels.title}
            columns={columns}
            rows={params}
            rowKey={(p) => p.name}
            dictionary={dictionary}
          />
        </div>
      )}
    </div>
  );
});
