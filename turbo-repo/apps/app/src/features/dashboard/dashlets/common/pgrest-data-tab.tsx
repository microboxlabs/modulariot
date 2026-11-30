"use client";

import { useMemo, type ReactNode } from "react";
import { Textarea } from "flowbite-react";
import { PgrestSettingsSection } from "./pgrest-settings-section";
import { PlannerVariableSelector } from "./planner-variable-selector";
import type { usePgrestSettingsState } from "./use-pgrest-settings-state";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { buildPgrestContentLabels } from "./pgrest-settings-helpers";
import type { SimpleDataMode } from "./use-simple-pgrest-settings";
import { DataSourceTab, type DataSourcePanel } from "./data-source-tab";
import { useDashboard } from "../../context/dashboard-context";

const SOURCES: readonly SimpleDataMode[] = ["static", "pgrest", "planner"];

interface DataSourceOption {
  id: string;
  name: string;
}

interface PgrestDataTabProps {
  id: string;
  dataMode: SimpleDataMode;
  onDataModeChange: (mode: SimpleDataMode) => void;
  pgrest: ReturnType<typeof usePgrestSettingsState>;
  dictionary: I18nRecord;
  plannerVariableName?: string;
  onPlannerVariableNameChange?: (name: string) => void;
  onPlannerSchemaDetected?: (keys: string[]) => void;
  dataSourceId?: string;
  onDataSourceIdChange?: (id: string) => void;
  activeProviders?: DataSourceOption[];
  /** A single JSON object or an array of objects, edited here. */
  staticData?: string;
  onStaticDataChange?: (v: string) => void;
  /** The static source's own editor, in place of the JSON object above. */
  staticEditor?: DataSourcePanel;
  /** More sections after the source's, e.g. the data provider variables. */
  children?: ReactNode;
}

type JsonError = "parse" | "shape" | null;

function staticJsonError(staticData: string): JsonError {
  if (!staticData.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(staticData);
  } catch {
    return "parse";
  }
  if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return null;
  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0];
    if (typeof first === "object" && first !== null && !Array.isArray(first)) return null;
  }
  return "shape";
}

/** The JSON object (or rows) a static card shows, with what is wrong with it. */
function StaticDataEditor({
  value,
  onChange,
  dictionary,
}: Readonly<{ value: string; onChange: (v: string) => void; dictionary: I18nRecord }>) {
  const jsonError = useMemo(() => staticJsonError(value), [value]);
  return (
    <>
      <Textarea
        aria-label={tr("dashboard.settings.staticJson", dictionary)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={'{\n  "value": "156",\n  "label": "Orders"\n}'}
        rows={8}
        className="font-mono text-xs! leading-5"
        color={jsonError ? "failure" : "gray"}
      />
      {jsonError && (
        <p className="text-xs text-red-500">
          {jsonError === "shape"
            ? tr("dashboard.settings.invalidJsonShape", dictionary)
            : tr("dashboard.settings.invalidJson", dictionary)}
        </p>
      )}
      {!jsonError && value.trim() && (
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {tr("dashboard.settings.staticDataHelper", dictionary, { example: "{{row.key}}" })}
        </p>
      )}
    </>
  );
}

/** Rows typed by hand (a JSON array), as the static source's editor. */
export function RowsJsonEditor({
  value,
  onChange,
  error,
  label,
}: Readonly<{
  value: string;
  onChange: (json: string) => void;
  error: string | null;
  label: string;
}>) {
  return (
    <>
      <Textarea
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={10}
        className="font-mono text-xs! leading-5"
        color={error ? "failure" : "gray"}
      />
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </>
  );
}

/**
 * Data-provider tab of the dashlets fed by static JSON, PostgREST or a
 * planner variable, as the drawer's sections (see DataSourceTab).
 */
export function PgrestDataTab({
  dataMode,
  onDataModeChange,
  pgrest,
  dictionary,
  plannerVariableName,
  onPlannerVariableNameChange,
  onPlannerSchemaDetected,
  dataSourceId,
  onDataSourceIdChange,
  activeProviders,
  staticData = "",
  onStaticDataChange,
  staticEditor,
  children,
}: Readonly<PgrestDataTabProps>) {
  const { hostAccess } = useDashboard();
  const panels: Partial<Record<SimpleDataMode, DataSourcePanel>> = {};

  if (staticEditor) {
    panels.static = staticEditor;
  } else if (onStaticDataChange) {
    panels.static = {
      title: tr("dashboard.settings.staticJson", dictionary),
      content: (
        <StaticDataEditor value={staticData} onChange={onStaticDataChange} dictionary={dictionary} />
      ),
    };
  }
  // An embedding host owns the data access: no query to set here.
  if (!hostAccess) {
    panels.pgrest = {
      title: tr("dashboard.settings.sectionQuery", dictionary),
      content: (
        <PgrestSettingsSection
          pgrest={pgrest}
          dictionary={dictionary}
          labels={buildPgrestContentLabels(dictionary)}
          dataSourceId={dataSourceId}
          onDataSourceIdChange={onDataSourceIdChange}
          activeProviders={activeProviders}
        />
      ),
    };
  }
  if (onPlannerVariableNameChange) {
    panels.planner = {
      title: tr("dashboard.settings.planner", dictionary),
      content: (
        <PlannerVariableSelector
          label={tr("dashboard.settings.plannerVariable", dictionary)}
          value={plannerVariableName ?? ""}
          onChange={onPlannerVariableNameChange}
          onSchemaDetected={onPlannerSchemaDetected}
        />
      ),
    };
  }

  return (
    <DataSourceTab
      sources={SOURCES}
      value={dataMode}
      onChange={onDataModeChange}
      panels={panels}
      dictionary={dictionary}
    >
      {children}
    </DataSourceTab>
  );
}
