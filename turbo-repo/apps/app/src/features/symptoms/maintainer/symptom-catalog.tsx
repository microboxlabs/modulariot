"use client";

import { useMemo, useState, type SVGProps } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  HiOutlineChartBar,
  HiOutlineClipboardList,
  HiOutlinePhone,
  HiOutlineUserGroup,
} from "react-icons/hi";
import BaseTable from "@/features/common/components/base-table/base-table";
import FilteredCards, {
  useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import SectionMenu, {
  type SectionMenuEntry,
} from "@/features/common/components/section-menu";
import { confirmNavigation } from "@/features/common/hooks/use-unsaved-navigation";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { useOrgScopes } from "@/features/layout/components/secured-navbar/org-switcher/use-org-scopes";
import { useIsPlatformOwner } from "@/features/settings-admin/platform/use-platform-membership";
import {
  OrgTelephonyChoice,
  OrgTelephonyUsage,
} from "@/features/telephony/org-telephony-choice";
import { channelGroupLabel, SymptomCard, symptomColumns } from "./catalog-card";
import {
  type CatalogFilterKey,
  CHANNEL_GROUPS,
  channelGroups,
  reachableLevels,
  whoActsKind,
} from "./catalog-derive";
import { levelName } from "./catalog-format";
import CatalogStats from "./catalog-stats";
import CreateSymptomModal from "./create-symptom-modal";
import TeamSettings from "./team-settings";
import {
  importEngineRules,
  refreshSymptoms,
  useSymptomDefinitions,
  useSymptomFamilies,
  useControlTowerAccess,
  useSymptomStats,
  type SymptomSummary,
} from "./maintainer-api";
import { familyLabel, stateLabel } from "./symptom-labels";
import { isTemplateScope, useSymptomScope } from "./symptom-scope";
import { MUTED } from "./ui/card";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import { FilterChip } from "./ui/filter-chip";
import { STATES } from "./ui/state";

type Filters = Record<CatalogFilterKey, string>;

const EMPTY: Filters = {
  family: "",
  state: "",
  level: "",
  who: "",
  channel: "",
  draft: "",
};

function passes(
  s: SymptomSummary,
  f: Filters,
  d: I18nRecord,
  family: (value: string | null) => string
) {
  const spec = s.current?.spec ?? null;
  if (f.draft && !s.hasDraft) return false;
  if (f.family && family(s.definition.family) !== f.family) return false;
  if (f.state && stateLabel(s.definition.state, d) !== f.state) return false;
  if (
    f.level &&
    !reachableLevels(spec).some((icu) => levelName(icu, d) === f.level)
  )
    return false;
  if (f.who) {
    const wanted = f.who === tr("whoOperator", d) ? "operator" : "notices";
    if (whoActsKind(spec) !== wanted) return false;
  }
  if (
    f.channel &&
    !channelGroups(spec).some((g) => channelGroupLabel(g, d) === f.channel)
  )
    return false;
  return true;
}

export type SymptomsSection = "catalog" | "team" | "telephony" | "usage";
const SECTIONS: readonly SymptomsSection[] = [
  "catalog",
  "team",
  "telephony",
  "usage",
];

/** The section in `?section=`; Síntomas when absent or unknown. */
export function symptomsSectionOf(params: URLSearchParams): SymptomsSection {
  const value = params.get("section");
  return SECTIONS.find((s) => s === value) ?? "catalog";
}

/** The scales of the page header. */
function SymptomsIcon(props: Readonly<SVGProps<SVGSVGElement>>) {
  return (
    <svg
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      {...props}
    >
      <path d="M12 3v18M5 7h14M7 7l-3 7a3 3 0 0 0 6 0L7 7Zm10 0-3 7a3 3 0 0 0 6 0l-3-7Z" />
    </svg>
  );
}

const SECTION_ICONS: Record<
  SymptomsSection,
  SectionMenuEntry<SymptomsSection>["icon"]
> = {
  catalog: HiOutlineClipboardList,
  team: HiOutlineUserGroup,
  telephony: HiOutlinePhone,
  usage: HiOutlineChartBar,
};

/**
 * Settings › Síntomas, laid out like Viajes: a menu of sections beside the chosen one.
 * Catálogo: every symptom of the organization, with its levels, who acts and how much
 * it fires. Torre de Control: the operator team, the organization's telephony line and
 * the month's telephony usage, each shown only to who can use it. Under the platform
 * scope, only the symptom templates: no state, stats, engine import or Torre de Control.
 */
export default function SymptomCatalog({
  dict,
  rootDict,
  lang,
  harnessEnabled,
}: Readonly<{
  dict: I18nRecord;
  rootDict: I18nRecord;
  lang: string;
  harnessEnabled: boolean;
}>) {
  const d = dict?.symptomCatalog as I18nRecord;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const scope = useSymptomScope();
  const template = isTemplateScope(scope);
  const { data, error, isLoading } = useSymptomDefinitions();
  const { data: stats } = useSymptomStats(!template);
  const { data: families } = useSymptomFamilies();
  const { canMaintain, can } = useControlTowerAccess();
  const { isPlatformOwner } = useIsPlatformOwner();
  const { activeOrg } = useOrgScopes();
  const isOwner = template ? isPlatformOwner : canMaintain;
  // Who may use each section: the same checks as the API behind it.
  const allowed: Record<SymptomsSection, boolean> = {
    catalog: true,
    team: !template && can("controltower:settings.update"),
    telephony: !template && can("controltower:settings.update"),
    usage:
      !template &&
      (isPlatformOwner ||
        activeOrg?.role === "OWNER" ||
        activeOrg?.role === "PLATFORM_OWNER"),
  };
  const asked = symptomsSectionOf(params);
  const section = allowed[asked] ? asked : "catalog";
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [layout, setLayout] = useState<CatalogLayout>("cards");
  // The cards and the table filter from the same headers, and share them.
  const columnFilters = useColumnFilterState();
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);

  const all = useMemo(() => data ?? [], [data]);
  const family = (value: string | null) => familyLabel(value, families, lang);
  const shown = all.filter((s) => passes(s, filters, d, family));
  const noneYet = template ? tr("templatesEmpty", d) : tr("empty", d);
  const weekOf = useMemo(() => {
    const byId = new Map(
      (stats?.symptoms ?? []).map((x) => [x.definitionId, x.week])
    );
    // No entry: the engine credited no cases to this symptom.
    return (id: string) => byId.get(id) ?? null;
  }, [stats]);
  const open = (id: string) => router.push(`/${lang}${scope.pages}/${id}`);
  const columns = symptomColumns({
    template,
    familyOf: family,
    weekOf,
    lang,
    d,
    rootDict,
    onOpen: open,
  });

  const filterDefs: {
    key: CatalogFilterKey;
    label: string;
    options: string[];
  }[] = [
    {
      key: "family",
      label: tr("filterFamily", d),
      options: [
        ...new Set(all.map((s) => family(s.definition.family)).filter(Boolean)),
      ],
    },
    ...(template
      ? []
      : [
          {
            key: "state" as const,
            label: tr("filterState", d),
            options: [...STATES].reverse().map((s) => stateLabel(s, d)),
          },
        ]),
    {
      key: "level",
      label: tr("filterLevel", d),
      options: [1, 2, 3, 4].map((icu) => levelName(icu, d)),
    },
    {
      key: "who",
      label: tr("filterWho", d),
      options: [tr("whoOperator", d), tr("onlyNotices", d)],
    },
    {
      key: "channel",
      label: tr("filterChannel", d),
      options: CHANNEL_GROUPS.map((g) => channelGroupLabel(g, d)),
    },
  ];
  // Not in the prototype's bar: the Cambios card sets it, and the chip shows so it can be cleared.
  if (filters.draft) {
    filterDefs.push({
      key: "draft",
      label: tr("draft", d),
      options: [tr("withDraft", d)],
    });
  }

  const onSection = (next: SymptomsSection) => {
    if (next === section || !confirmNavigation()) return;
    const query = new URLSearchParams(params.toString());
    if (next === "catalog") query.delete("section");
    else query.set("section", next);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const md = d?.menu as I18nRecord;
  const sections: SectionMenuEntry<SymptomsSection>[] = SECTIONS.filter(
    (id) => allowed[id]
  ).map((id) => ({
    id,
    label: tr(`sections.${id}.label`, md),
    description: tr(`sections.${id}.description`, md),
    icon: SECTION_ICONS[id],
    group: id === "catalog" ? tr("groups.catalog", md) : tr("groups.tower", md),
  }));
  const telephonyDict = (dict?.telephony as I18nRecord) ?? {};

  const runImport = async () => {
    setImporting(true);
    try {
      const r = await importEngineRules();
      await refreshSymptoms();
      setImportNote(
        tr("importDone", d, {
          created: String(r.created.length),
          skipped: String(r.skipped),
        })
      );
    } catch (e) {
      setImportNote(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  return (
    <SettingsPageShell
      breadcrumbDict={dict?.breadcrumb as I18nRecord}
      lang={lang}
      path={["user", "settings", "symptomCatalog"]}
      icon={SymptomsIcon}
      title={template ? tr("templatesTitle", d) : tr("title", d)}
      description={
        template ? tr("templatesDescription", d) : tr("description", d)
      }
      filters={
        section === "catalog" &&
        filterDefs
          // The cards and the table filter from their headers: the bar keeps
          // what has no column, and whatever a card above has set, to clear it.
          .filter((f) => f.key === "channel" || filters[f.key])
          .map((f) => (
            <FilterChip
              key={f.key}
              label={f.label}
              value={filters[f.key]}
              options={f.options}
              allLabel={tr("filterAll", d)}
              onChange={(v) => setFilters({ ...filters, [f.key]: v })}
            />
          ))
      }
      actions={
        section === "catalog" && (
          <div className="flex shrink-0 items-center gap-2">
            <LayoutToggle
              layout={layout}
              labels={{ cards: tr("viewCards", d), list: tr("viewList", d) }}
              onLayout={setLayout}
            />
            {isOwner && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                ＋ {template ? tr("newTemplate", d) : tr("newSymptom", d)}
              </button>
            )}
          </div>
        )
      }
    >
      {/* Below md the menu and the detail stack and scroll together; from md only the detail scrolls. */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 max-md:overflow-y-auto md:grid-cols-[320px_1fr]">
        <SectionMenu
          title={tr("title", md)}
          sections={sections}
          selected={section}
          onSelect={onSection}
        />
        <div className="-m-1 flex min-h-0 flex-col gap-4 p-1 md:overflow-y-auto">
          {section === "team" && <TeamSettings d={d} lang={lang} />}
          {section === "telephony" && (
            <OrgTelephonyChoice dict={telephonyDict.choice as I18nRecord} />
          )}
          {section === "usage" && (
            <OrgTelephonyUsage
              dict={telephonyDict.usage as I18nRecord}
              rootDict={rootDict}
              orgSlug={activeOrg?.slug ?? null}
              lang={lang}
            />
          )}
          {section === "catalog" && (
            <>
              {!template && (
                <CatalogStats
                  loading={isLoading}
                  all={all}
                  stats={stats}
                  lang={lang}
                  d={d}
                  onFilter={(key, value) =>
                    setFilters({ ...filters, [key]: value })
                  }
                  onOpen={open}
                />
              )}

              <p
                role="status"
                aria-live="polite"
                className="text-sm text-gray-600 dark:text-gray-300"
              >
                {importNote}
              </p>
              {error && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {tr("loadFailed", d)}
                </p>
              )}
              {layout === "cards" &&
                !isLoading &&
                !error &&
                all.length === 0 && (
                  <p className={`py-10 text-center text-sm ${MUTED}`}>
                    {noneYet}
                  </p>
                )}

              {layout === "cards" && all.length > 0 && (
                <FilteredCards
                  label={template ? tr("templatesTitle", d) : tr("title", d)}
                  columns={columns}
                  rows={shown}
                  dictionary={rootDict}
                  state={columnFilters}
                  noMatches={
                    <p className={`py-10 text-center text-sm ${MUTED}`}>
                      {tr("emptyFiltered", d)}
                    </p>
                  }
                >
                  {(cards) => (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                      {cards.map((s) => (
                        <SymptomCard
                          key={s.definition.id}
                          s={s}
                          family={family(s.definition.family)}
                          week={weekOf(s.definition.id)}
                          lang={lang}
                          d={d}
                          rootDict={rootDict}
                          onOpen={() => open(s.definition.id)}
                        />
                      ))}
                    </div>
                  )}
                </FilteredCards>
              )}

              {layout === "list" && (
                <div>
                  <BaseTable
                    label={template ? tr("templatesTitle", d) : tr("title", d)}
                    columns={columns}
                    rows={shown}
                    rowKey={(s) => s.definition.id}
                    dictionary={rootDict}
                    loading={isLoading}
                    emptyLabel={
                      all.length === 0 ? noneYet : tr("emptyFiltered", d)
                    }
                    striped
                    dense
                    controlled={columnFilters}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <CreateSymptomModal
        open={creating}
        d={d}
        rootDict={rootDict}
        lang={lang}
        harnessEnabled={harnessEnabled}
        blankOnly={template}
        importing={importing}
        onImport={() => {
          setCreating(false);
          void runImport();
        }}
        onClose={() => setCreating(false)}
        onCreated={(created) => {
          setCreating(false);
          open(created.definition.id);
        }}
      />
    </SettingsPageShell>
  );
}
