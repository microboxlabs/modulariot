"use client";

import { useMemo } from "react";
import { Code } from "flowbite-react-icons/outline";
import { HiPencil, HiTrash } from "react-icons/hi";
import { BrandLogo } from "@/features/common/components/brand-logo";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import FilteredCards, {
  useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import {
  schemaLeafPaths,
  type IntegrationTemplate,
} from "../integration-config.types";
import {
  CARD,
  CARD_BUTTON,
  EmptyRow,
  RowMenu,
  SUBLINE,
} from "./integration-row";

interface TemplatesListProps {
  readonly templates: readonly IntegrationTemplate[];
  /** How many connections instance each template — its delete guard, made visible. */
  readonly instanceCount: (templateId: string) => number;
  readonly onOpen: (template: IntegrationTemplate) => void;
  readonly onDelete: (template: IntegrationTemplate) => void;
  readonly emptyMessage: string;
  readonly layout: CatalogLayout;
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
}

/**
 * Templates — the types — as cards or as a table: the contract each forces (method,
 * path, fields to map) and how many connections already copied it.
 */
export function TemplatesList({
  templates,
  instanceCount,
  onOpen,
  onDelete,
  emptyMessage,
  layout,
  dict,
  rootDict,
}: TemplatesListProps) {
  // The filters and the order are the same in both views.
  const state = useColumnFilterState();
  const columns = useMemo(() => templateColumns(dict), [dict]);

  const items = templates.map((template) => ({
    template,
    instances: instanceCount(template.id),
    fields: schemaLeafPaths(template.requestSchema).length,
    onOpen: () => onOpen(template),
    onDelete: () => onDelete(template),
  }));

  if (layout === "list") {
    return (
      <BaseTable
        label={tr("sections.templates", dict)}
        columns={columns}
        rows={items}
        rowKey={(item) => item.template.id}
        dictionary={rootDict}
        emptyLabel={emptyMessage}
        controlled={state}
      />
    );
  }

  // The table keeps its columns with nothing to show; the cards say so alone.
  if (items.length === 0) return <EmptyRow message={emptyMessage} />;

  return (
    <FilteredCards
      label={tr("sections.templates", dict)}
      columns={columns}
      rows={items}
      dictionary={rootDict}
      state={state}
      noMatches={<EmptyRow message={tr("filters.noMatches", dict)} />}
    >
      {(shown) => (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((item) => (
            <TemplateCard key={item.template.id} item={item} dict={dict} />
          ))}
        </div>
      )}
    </FilteredCards>
  );
}

/** A template as a card: its type, the contract it forces and how many connections copied it. */
function TemplateCard({
  item,
  dict,
}: Readonly<{ item: TemplateItem; dict: I18nRecord }>) {
  return (
    <div className={CARD}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <BrandLogo icon={Code} alt={item.template.providerType} size={40} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={item.onOpen} className={CARD_BUTTON}>
            {item.template.name}
          </button>
          <div className={SUBLINE}>{item.template.providerType}</div>
        </div>
        <div className="relative shrink-0">
          <TemplateMenu {...item} dict={dict} />
        </div>
      </div>
      <p className="mt-3 truncate px-4 font-mono text-xs text-gray-600 dark:text-gray-300">
        {item.template.method} {item.template.path}
      </p>
      <div className="min-h-3 flex-1" />
      <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-700/60 dark:text-gray-400">
        <span>
          {tr("templates.fields", dict, { count: String(item.fields) })}
        </span>
        <span>·</span>
        <span>
          {tr("templates.instanceCount", dict, {
            count: String(item.instances),
          })}
        </span>
      </div>
    </div>
  );
}

type TemplateItem = Readonly<{
  template: IntegrationTemplate;
  instances: number;
  fields: number;
  onOpen: () => void;
  onDelete: () => void;
}>;

/** The table's columns: found by name, ordered by any of them. */
function templateColumns(dict: I18nRecord): BaseTableColumn<TemplateItem>[] {
  return [
    {
      key: "name",
      label: tr("list.colTemplate", dict),
      value: (item) => item.template.name,
      filter: "search",
      render: (item) => (
        <div className="flex items-center gap-3">
          <BrandLogo icon={Code} alt={item.template.providerType} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={item.onOpen}
              className="block max-w-full cursor-pointer truncate text-left text-gray-900 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-400"
            >
              {item.template.name}
            </button>
            <div className={SUBLINE}>{item.template.providerType}</div>
          </div>
        </div>
      ),
    },
    {
      key: "operation",
      label: tr("list.colOperation", dict),
      filter: "search",
      value: (item) => `${item.template.method} ${item.template.path}`,
      render: (item) => (
        <span className="font-mono text-xs">
          {item.template.method} {item.template.path}
        </span>
      ),
    },
    {
      key: "fields",
      label: tr("list.colFields", dict),
      filter: "options",
      value: (item) => item.fields,
    },
    {
      key: "connections",
      label: tr("list.colConnections", dict),
      filter: "options",
      value: (item) => item.instances,
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (item) => (
        <div className="flex justify-end">
          <TemplateMenu {...item} dict={dict} />
        </div>
      ),
    },
  ];
}

function TemplateMenu({
  onOpen,
  onDelete,
  dict,
}: Readonly<{ onOpen: () => void; onDelete: () => void; dict: I18nRecord }>) {
  return (
    <RowMenu
      dict={dict}
      items={[
        { label: tr("common.edit", dict), icon: HiPencil, onClick: onOpen },
        { label: tr("common.delete", dict), icon: HiTrash, onClick: onDelete },
      ]}
    />
  );
}
