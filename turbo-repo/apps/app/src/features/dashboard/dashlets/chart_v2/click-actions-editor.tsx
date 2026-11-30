"use client";

/**
 * Chart v2's drill-down settings: the actions a click on one of its points
 * runs, laid out as its series list. Each action is a name, a link (a
 * template filled from the clicked point) and where it opens. The first one
 * is the click's; the others are listed on right-click.
 */
import { TextInput } from "flowbite-react";
import { HiArrowUp } from "react-icons/hi2";
import type { RowActionItemWithId } from "@microboxlabs/miot-dashboard-ui/core";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { trDynamic } from "@/features/i18n/tr.service";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { HbInlineInput, HelpTooltip } from "../common/settings-fields";
import { DeleteItemButton } from "../common/delete-item-button";
import {
  FieldRow,
  SETTINGS_WELL_CLASS as WELL_CLASS,
  SettingsList,
} from "../common/settings-layout";

const KEY = "dashboard.dashlets.chart_v2";

type Patch = Partial<Pick<RowActionItemWithId, "name" | "link" | "target">>;

interface ClickActionsEditorProps {
  items: readonly RowActionItemWithId[];
  schemaSuggestions?: string[];
  dictionary: I18nRecord;
  onAdd: () => void;
  onUpdate: (id: string, patch: Patch) => void;
  onRemove: (id: string) => void;
  /** Make this action the click's (move it first). */
  onMakePrimary: (id: string) => void;
}

export function ClickActionsEditor({
  items,
  schemaSuggestions,
  dictionary,
  onAdd,
  onUpdate,
  onRemove,
  onMakePrimary,
}: Readonly<ClickActionsEditorProps>) {
  const t = (key: string) => trDynamic(`${KEY}.${key}`, dictionary);
  return (
    <div className="space-y-1.5">
      <SettingsList
        title={t("clickActions")}
        count={items.length}
        addLabel={t("addClickAction")}
        onAdd={onAdd}
        help={<HelpTooltip content={t("clickActionsHint")} label={t("clickActions")} />}
      >
        {items.map((item, index) => {
          const primary = index === 0;
          return (
            <li key={item._id} className="space-y-2.5 p-3">
              <div className="flex items-center gap-2">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[0.625rem] font-semibold uppercase ${
                    primary
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                      : "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
                  }`}
                >
                  {primary ? t("clickPrimary") : t("clickSecondary")}
                </span>
                <TextInput
                  sizing="sm"
                  value={item.name}
                  onChange={(event) =>
                    onUpdate(item._id, { name: event.target.value })
                  }
                  placeholder={t("clickActionNamePlaceholder")}
                  aria-label={t("clickActionName")}
                  className="min-w-0 flex-1"
                />
                {!primary && (
                  <button
                    type="button"
                    onClick={() => onMakePrimary(item._id)}
                    aria-label={t("makePrimary")}
                    title={t("makePrimary")}
                    className="shrink-0 cursor-pointer rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-gray-200"
                  >
                    <HiArrowUp className="h-3.5 w-3.5" />
                  </button>
                )}
                <DeleteItemButton
                  onClick={() => onRemove(item._id)}
                  ariaLabel={t("removeClickAction")}
                />
              </div>
              <FieldRow label={t("clickActionLink")}>
                <HbInlineInput
                  value={item.link}
                  onChange={(link) => onUpdate(item._id, { link })}
                  placeholder="/app/es/dashboards/detalle?estado={{row.estado}}"
                  aria-label={t("clickActionLink")}
                  schemaSuggestions={schemaSuggestions}
                />
              </FieldRow>
              <FieldRow label={t("clickActionOpen")}>
                <SegmentedControl
                  kind="radio"
                  size="sm"
                  fill
                  label={t("clickActionOpen")}
                  value={item.target}
                  onChange={(target) => onUpdate(item._id, { target })}
                  className={WELL_CLASS}
                  options={[
                    { key: "_self", label: t("sameTab") },
                    { key: "_blank", label: t("newTab") },
                  ]}
                />
              </FieldRow>
            </li>
          );
        })}
      </SettingsList>
    </div>
  );
}
