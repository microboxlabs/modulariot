"use client";

import Link from "next/link";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { TAG } from "@/features/symptoms/maintainer/catalog-card";
import { ago } from "@/features/symptoms/maintainer/catalog-format";
import { MUTED } from "@/features/symptoms/maintainer/ui/card";
import FilteredCards, {
  useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import ChannelIcon from "./channel-icon";
import type { CatalogLayout } from "@/features/common/components/layout-toggle";
import { useConversationTemplates } from "./conversations-api";
import type { ConversationTemplate } from "./conversations-types";
import { channelLabel } from "./rule-model";

/** Comunicaciones › Plantillas, in the platform scope. */
export const PLATFORM_TEMPLATES_PAGE =
  "/users/settings/communications?section=templates";

/** The creation segment. Keys start with a letter or digit, so no stored template takes it. */
export const NEW_TEMPLATE = "_new";

export const platformTemplateHref = (lang: string, key: string) =>
  `/${lang}/users/settings/communications/templates/${encodeURIComponent(key)}`;

export const TEMPLATE_CHANNELS = ["whatsapp", "email"] as const;

/** The channels a template has a version for. */
function channelsOf(t: ConversationTemplate) {
  return [
    ...TEMPLATE_CHANNELS.filter((c) => t[c] != null),
    ...(t.teams ? (["teams"] as const) : []),
  ];
}

/** Whose the template is, for a tag: the organization's own or the platform's. */
function ownerText(t: ConversationTemplate, d: I18nRecord) {
  return t.owner === "organization"
    ? tr("tplOwnerOrganization", d)
    : tr("tplOwnerPlatform", d);
}

function usedByText(t: ConversationTemplate, d: I18nRecord) {
  return tr("usedByCount", d, { n: String(t.usedBy?.length ?? 0) });
}

function versionText(t: ConversationTemplate) {
  return t.version ? `v${t.version}` : "";
}

/** The round badge where a symptom card has its icon. */
function TemplateIconCircle() {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
      <svg
        aria-hidden
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        viewBox="0 0 24 24"
      >
        <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />
      </svg>
    </span>
  );
}

const CARD =
  "flex flex-col rounded-lg border border-gray-200 bg-white text-left dark:border-gray-700 dark:bg-gray-800";

/** The names of the rules that use the template, when there are some. */
function usedByNames(t: ConversationTemplate) {
  return (t.usedBy ?? []).map((u) => u.name).join(", ");
}

/**
 * A template laid out like a symptom card: name and key, text, channels, and the version at the foot. It opens
 * the editor, except in an organization, where the catalog is read-only.
 */
export function TemplateCard({
  t,
  lang,
  d,
  readOnly = false,
}: Readonly<{
  t: ConversationTemplate;
  lang: string;
  d: I18nRecord;
  readOnly?: boolean;
}>) {
  const channels = channelsOf(t);
  const body = (
    <>
      <div className="flex w-full items-start gap-3 px-4 pt-4">
        <TemplateIconCircle />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-gray-900 dark:text-white">
            {t.name}
          </div>
          <div className={`truncate font-mono text-xs ${MUTED}`}>{t.key}</div>
        </div>
      </div>
      <p className="mt-3 line-clamp-2 h-8 px-4 text-xs text-gray-600 dark:text-gray-300">
        {t.baseText || "—"}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-4 text-xs">
        {channels.map((c) => (
          <span key={c} className={TAG}>
            {channelLabel(c, d)}
          </span>
        ))}
        <span className={TAG} title={usedByNames(t) || undefined}>
          {usedByText(t, d)}
        </span>
        <span className={TAG}>{ownerText(t, d)}</span>
      </div>
      {/* Keeps the footers of a row of cards on one line. */}
      <div className="min-h-3 flex-1" />
      <div
        className={`flex w-full items-center gap-2 border-t border-gray-100 px-4 py-2.5 text-xs dark:border-gray-700/60 ${MUTED}`}
      >
        <span className="font-mono">{versionText(t)}</span>
        {t.updatedAt && <span>· {ago(t.updatedAt, lang)}</span>}
        <span className="ml-auto flex items-center gap-1">
          {channels.map((c) => (
            <ChannelIcon
              key={c}
              channel={c}
              label={channelLabel(c, d)}
              size={6}
            />
          ))}
        </span>
      </div>
    </>
  );
  if (readOnly) return <div className={CARD}>{body}</div>;
  return (
    <Link
      href={platformTemplateHref(lang, t.key)}
      className={`${CARD} transition hover:border-blue-400 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:border-blue-500`}
    >
      {body}
    </Link>
  );
}

function templateColumns({
  lang,
  d,
  readOnly = false,
}: Readonly<{
  lang: string;
  d: I18nRecord;
  readOnly?: boolean;
}>): BaseTableColumn<ConversationTemplate>[] {
  return [
    {
      key: "template",
      label: tr("colTemplate", d),
      filter: "search",
      // The name orders; the search also finds the key and whose it is.
      value: (t) => t.name,
      searchText: (t) => `${t.name} ${t.key} ${ownerText(t, d)}`,
      render: (t) => (
        <div className="min-w-0">
          {readOnly ? (
            <span className="text-sm font-medium text-gray-900 dark:text-white">
              {t.name}
            </span>
          ) : (
            <Link
              href={platformTemplateHref(lang, t.key)}
              className="text-sm font-medium text-gray-900 hover:underline dark:text-white"
            >
              {t.name}
            </Link>
          )}
          <div className={`font-mono text-xs ${MUTED}`}>
            {t.key} · {ownerText(t, d)}
          </div>
        </div>
      ),
    },
    {
      key: "channels",
      label: tr("colChannels", d),
      filter: "options",
      sortable: false,
      value: (t) =>
        channelsOf(t)
          .map((c) => channelLabel(c, d))
          .join(", "),
      values: (t) => channelsOf(t).map((c) => channelLabel(c, d)),
      render: (t) => (
        <span className="flex items-center gap-1">
          {channelsOf(t).map((c) => (
            <ChannelIcon
              key={c}
              channel={c}
              label={channelLabel(c, d)}
              size={6}
            />
          ))}
        </span>
      ),
    },
    {
      key: "used_by",
      label: tr("usedBy", d),
      filter: "search",
      // How many rules use it orders; the search finds them by name.
      value: (t) => `${t.usedBy?.length ?? 0} ${usedByNames(t)}`,
      render: (t) => (
        <div>
          <div className="whitespace-nowrap">{usedByText(t, d)}</div>
          {usedByNames(t) && (
            <div className={`text-xs ${MUTED}`}>{usedByNames(t)}</div>
          )}
        </div>
      ),
    },
    {
      key: "version",
      label: tr("colVersion", d),
      filter: "options",
      value: (t) => versionText(t),
      render: (t) => (
        <span className={`whitespace-nowrap font-mono ${MUTED}`}>
          {versionText(t)}
        </span>
      ),
    },
  ];
}

/**
 * Comunicaciones › Plantillas: the templates rules send, as cards or a table. The platform scope edits the
 * platform's and counts every organization's rules. An organization edits its own and reads the platform's, each
 * with its rules that use it.
 */
export default function MessageTemplatesPanel({
  layout,
  lang,
  d,
  columnState,
  rootDict,
}: Readonly<{
  layout: CatalogLayout;
  lang: string;
  d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  rootDict: I18nRecord;
  columnState?: ReturnType<typeof useColumnFilterState>;
}>) {
  // Every template opens its page; one the caller cannot change opens read-only there.
  const { data, error, isLoading } = useConversationTemplates();
  const all = data ?? [];
  const localState = useColumnFilterState();
  const state = columnState ?? localState;
  const columns = templateColumns({ lang, d });
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {tr("loadFailed", d)}
        </p>
      )}
      {isLoading && <p className={`text-sm ${MUTED}`}>{tr("loading", d)}</p>}
      {data && all.length === 0 && layout === "cards" && (
        <p className={`py-10 text-center text-sm ${MUTED}`}>
          {tr("noTemplates", d)}
        </p>
      )}
      {all.length > 0 && layout === "cards" && (
        <FilteredCards
          label={tr("templatesTitle", d)}
          columns={columns}
          rows={all}
          dictionary={rootDict}
          state={state}
          noMatches={
            <p className={`py-10 text-center text-sm ${MUTED}`}>
              {tr("templatesEmptyFiltered", d)}
            </p>
          }
        >
          {(shown) => (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {shown.map((t) => (
                <TemplateCard key={t.key} t={t} lang={lang} d={d} />
              ))}
            </div>
          )}
        </FilteredCards>
      )}
      {data && layout === "list" && (
        <BaseTable
          label={tr("templatesTitle", d)}
          columns={columns}
          rows={all}
          rowKey={(t) => t.key}
          dictionary={rootDict}
          emptyLabel={
            all.length === 0
              ? tr("noTemplates", d)
              : tr("templatesEmptyFiltered", d)
          }
          striped
          dense
          controlled={state}
        />
      )}
    </>
  );
}
