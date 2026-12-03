"use client";

import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  ChartColorRulesEditor,
  type useChartColorSettings,
} from "../chart/value-color-rules";
import {
  CategoryColorsEditor,
  type CategorySource,
  type useCategoryColors,
} from "./category-colors-editor";
import { ExpandableSection } from "./settings-fields";

interface ChartColorsSectionProps {
  isPie: boolean;
  categoryColors: ReturnType<typeof useCategoryColors>;
  colorRules: ReturnType<typeof useChartColorSettings>;
  source: CategorySource;
  dictionary: I18nRecord;
}

export function ChartColorsSection({
  isPie,
  categoryColors,
  colorRules,
  source,
  dictionary,
}: Readonly<ChartColorsSectionProps>) {
  return (
    <ExpandableSection
      title={tr("dashboard.settings.sectionColors", dictionary)}
      defaultOpen={false}
    >
      {isPie && (
        <CategoryColorsEditor
          state={categoryColors}
          source={source}
          dictionary={dictionary}
        />
      )}
      <ChartColorRulesEditor
        rules={colorRules.rules}
        dictionary={dictionary}
        onAdd={colorRules.addRule}
        onRemove={colorRules.removeRule}
        onUpdate={colorRules.updateRule}
        onToggleTarget={colorRules.toggleTarget}
      />
    </ExpandableSection>
  );
}
