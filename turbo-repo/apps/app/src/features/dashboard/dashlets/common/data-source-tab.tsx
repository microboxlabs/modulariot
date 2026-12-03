"use client";

/**
 * The Proveedor de Datos tab of every dashlet: a section with the source as a
 * segmented control (and what the chosen one does), then a section with the
 * chosen source's settings. Each dashlet says which sources it offers and
 * what each one's section holds.
 */
import type { ComponentProps, FC, ReactNode } from "react";
import {
  HiOutlineCalendarDays,
  HiOutlineCircleStack,
  HiOutlineCodeBracket,
  HiOutlineGlobeAlt,
} from "react-icons/hi2";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { SegmentedControl } from "@/features/common/components/segmented-control";
import { ExpandableSection } from "./settings-fields";
import {
  ChoiceField,
  SETTINGS_WELL_CLASS,
  SettingsSections,
} from "./settings-layout";

export type DataSourceKind = "static" | "dynamic" | "pgrest" | "planner";

const SOURCES: Record<
  DataSourceKind,
  { icon: FC<ComponentProps<"svg">>; key: string }
> = {
  static: { icon: HiOutlineCodeBracket, key: "sourceStatic" },
  dynamic: { icon: HiOutlineGlobeAlt, key: "sourceDynamic" },
  pgrest: { icon: HiOutlineCircleStack, key: "sourcePgrest" },
  planner: { icon: HiOutlineCalendarDays, key: "sourcePlanner" },
};

/** What a source's own section holds; no section when absent. */
export interface DataSourcePanel {
  title: string;
  content: ReactNode;
}

interface DataSourceTabProps<M extends DataSourceKind> {
  sources: readonly M[];
  value: M;
  onChange: (source: M) => void;
  panels: Partial<Record<M, DataSourcePanel>>;
  dictionary: I18nRecord;
  /** More sections after the source's, e.g. the data provider variables. */
  children?: ReactNode;
}

export function DataSourceTab<M extends DataSourceKind>({
  sources,
  value,
  onChange,
  panels,
  dictionary,
  children,
}: Readonly<DataSourceTabProps<M>>) {
  const t = (key: string) => tr(`dashboard.settings.${key}`, dictionary);
  const label = t("dataSource");
  const panel = panels[value];
  return (
    <SettingsSections>
      <ExpandableSection title={label}>
        <ChoiceField description={t(`${SOURCES[value].key}Desc`)}>
          <SegmentedControl
            kind="radio"
            size="sm"
            fill
            label={label}
            value={value}
            onChange={onChange}
            className={SETTINGS_WELL_CLASS}
            options={sources.map((source) => ({
              key: source,
              label: t(SOURCES[source].key),
              icon: SOURCES[source].icon,
            }))}
          />
        </ChoiceField>
      </ExpandableSection>
      {panel && (
        <ExpandableSection title={panel.title}>
          {panel.content}
        </ExpandableSection>
      )}
      {children}
    </SettingsSections>
  );
}
