"use client";

import { Select, TextInput } from "flowbite-react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { PgrestFunctionAutocomplete } from "./pgrest-function-autocomplete";
import { HbParamValueInput } from "./hb-param-value-input";
import { useFilterSuggestions } from "./use-filter-suggestions";
import { useDashboard } from "../../context/dashboard-context";
import type { usePgrestSettingsState } from "./use-pgrest-settings-state";
import { DeleteItemButton } from "./delete-item-button";
import { FieldRow, SETTINGS_WELL_CLASS, SettingsList } from "./settings-layout";

type Pgrest = ReturnType<typeof usePgrestSettingsState>;

interface DataSourceOption {
  id: string;
  name: string;
}

interface PgrestSettingsSectionProps {
  pgrest: Pgrest;
  dictionary: I18nRecord;
  labels: {
    functionName: string;
    httpMethod: string;
    parameters: string;
    key: string;
    value: string;
    addParameter: string;
  };
  dataSourceId?: string;
  onDataSourceIdChange?: (id: string) => void;
  activeProviders?: DataSourceOption[];
}

type Labels = PgrestSettingsSectionProps["labels"];

/** The query's parameters: key and value per row, and a dashed add. */
function ParameterList({
  pg,
  labels,
  dictionary,
}: Readonly<{ pg: Pgrest; labels: Labels; dictionary: I18nRecord }>) {
  const { filters } = useDashboard();
  const filterSuggestions = useFilterSuggestions(filters);
  return (
    <SettingsList
      title={labels.parameters}
      count={pg.pgrestParams.length}
      addLabel={labels.addParameter}
      onAdd={pg.addPgrestParam}
    >
      {pg.pgrestParams.map((param) => (
        <li key={param._id} className="flex items-center gap-2 p-2">
          <TextInput
            sizing="sm"
            className="min-w-0 flex-1"
            placeholder={labels.key}
            aria-label={labels.key}
            value={param.key}
            onChange={(event) =>
              pg.updatePgrestParam(param._id, "key", event.target.value)
            }
          />
          <HbParamValueInput
            className="min-w-0 flex-1"
            placeholder={pg.paramHints[param.key] ?? labels.value}
            value={param.value}
            onChange={(value) =>
              pg.updatePgrestParam(param._id, "value", value)
            }
            filterSuggestions={filterSuggestions}
          />
          <DeleteItemButton
            onClick={() => pg.removePgrestParam(param._id)}
            ariaLabel={tr("dashboard.settings.removeParameter", dictionary)}
          />
        </li>
      ))}
    </SettingsList>
  );
}

/**
 * The PostgREST query of a dashlet's data: provider, function and method as
 * labeled rows, then the parameters as a list. Hidden when the dashboard is
 * embedded and its host owns the data access.
 */
export function PgrestSettingsSection({
  pgrest: pg,
  dictionary,
  labels,
  dataSourceId,
  onDataSourceIdChange,
  activeProviders,
}: Readonly<PgrestSettingsSectionProps>) {
  const { hostAccess } = useDashboard();
  if (hostAccess) return null;
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const error = pg.introspectError || pg.detectError;

  return (
    <>
      {onDataSourceIdChange && (
        <FieldRow label={t("fieldProvider")}>
          <Select
            id="pgrest-data-source-provider"
            sizing="sm"
            aria-label={t("dataSourceProvider")}
            value={dataSourceId ?? ""}
            onChange={(e) => {
              onDataSourceIdChange(e.target.value);
              pg.setPgrestFunctionName("");
            }}
            className="[&>select]:cursor-pointer"
          >
            <option value="">
              {activeProviders?.length === 0
                ? t("noActiveProviders")
                : t("selectProvider")}
            </option>
            {activeProviders?.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name}
              </option>
            ))}
          </Select>
        </FieldRow>
      )}
      <FieldRow label={t("fieldFunction")} htmlFor="pgrest-fn">
        <div className="min-w-0">
          <PgrestFunctionAutocomplete
            id="pgrest-fn"
            value={pg.pgrestFunctionName}
            onChange={pg.setPgrestFunctionName}
            onSelect={pg.handleFunctionSelect}
            dictionary={dictionary}
            loading={pg.introspecting || pg.detecting}
            dataSourceId={dataSourceId}
          />
          {error && (
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      </FieldRow>
      <FieldRow label={t("fieldMethod")}>
        <SegmentedControl
          kind="radio"
          size="sm"
          fill
          label={labels.httpMethod}
          value={pg.pgrestHttpMethod}
          onChange={pg.setPgrestHttpMethod}
          className={SETTINGS_WELL_CLASS}
          options={[
            { key: "POST", label: "POST" },
            { key: "GET", label: "GET" },
          ]}
        />
      </FieldRow>
      <ParameterList pg={pg} labels={labels} dictionary={dictionary} />
    </>
  );
}
