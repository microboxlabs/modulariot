"use client";

import { TextInput } from "flowbite-react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import type { UseDataProviderReturn } from "./use-data-provider";
import { DeleteItemButton } from "./delete-item-button";
import { ExpandableSection } from "./settings-fields";
import { SETTINGS_LABEL_CLASS, SettingsList } from "./settings-layout";

interface DataProviderEntriesProps {
  dataProvider: UseDataProviderReturn;
  dictionary: I18nRecord;
}

/**
 * The dashlet's own variables (`{{data_provider.key}}`), as a section of the
 * data tab: the hint, then a list of key and value with a dashed add.
 */
export function DataProviderEntries({
  dataProvider,
  dictionary,
}: Readonly<DataProviderEntriesProps>) {
  const keyLabel = tr("dashboard.settings.key", dictionary);
  const valueLabel = tr("common.value", dictionary);
  return (
    <ExpandableSection
      title={tr("dashboard.settings.sectionVariables", dictionary)}
    >
      <p className={SETTINGS_LABEL_CLASS}>
        {tr("dashboard.settings.defineVariablesHint", dictionary, {
          code: "{{data_provider.key}}",
        })}
      </p>
      <SettingsList
        title={tr("dashboard.settings.sectionVariables", dictionary)}
        count={dataProvider.dataProvider.length}
        addLabel={tr("dashboard.settings.addEntry", dictionary)}
        onAdd={dataProvider.addEntry}
      >
        {dataProvider.dataProvider.map((entry, i) => (
          <li key={entry._id} className="flex items-center gap-2 p-2">
            <TextInput
              value={entry.key}
              onChange={(e) =>
                dataProvider.updateEntry(i, "key", e.target.value)
              }
              placeholder={keyLabel}
              aria-label={keyLabel}
              sizing="sm"
              className="min-w-0 flex-1"
            />
            <TextInput
              value={entry.value}
              onChange={(e) =>
                dataProvider.updateEntry(i, "value", e.target.value)
              }
              placeholder={valueLabel}
              aria-label={valueLabel}
              sizing="sm"
              className="min-w-0 flex-1"
            />
            <DeleteItemButton
              onClick={() => dataProvider.removeEntry(i)}
              ariaLabel={`Remove entry ${entry.key || i + 1}`}
            />
          </li>
        ))}
      </SettingsList>
    </ExpandableSection>
  );
}
