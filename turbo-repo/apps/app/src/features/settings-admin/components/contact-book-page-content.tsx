"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Spinner } from "flowbite-react";
import { HiOutlineBookOpen, HiOutlineUpload, HiPlus } from "react-icons/hi";
import { isFiltering } from "@/features/common/components/base-table/visible-rows";
import FilteredCards, {
  useColumnFilterState,
} from "@/features/common/components/base-table/filtered-cards";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import { FilterChip } from "@/features/symptoms/maintainer/ui/filter-chip";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { ShowNotification } from "@/features/notifications/notification";
import {
  ControlTowerError,
  controlTowerRequest,
  useContacts,
  type TowerContact,
  type TowerContactQuery,
} from "@/features/symptoms/control-tower/control-tower-api";
import { useContactReach } from "@/features/conversations/conversations-api";
import { ruleHref } from "@/features/conversations/rules-tab";
import ContactFormModal from "../contact-book/contact-form-modal";
import ContactTable, {
  contactColumns,
  ContactCard,
  type ContactTableLabels,
} from "../contact-book/contact-table";
import ImportContactsModal from "../contact-book/import-contacts-modal";
import {
  bookCompanies,
  toBookContact,
  useContactBookPages,
  type BookContact,
} from "../contact-book/store";
import { ensureBadge, useContactBadges } from "../contact-book/taxonomy-store";
import { useLoadMore } from "../contact-book/use-load-more";

type ContactFilters = Record<"kind" | "role" | "company" | "tag", string>;
const NO_FILTERS: ContactFilters = { kind: "", role: "", company: "", tag: "" };
const NO_VALUES: string[] = [];

interface ContactBookPageContentProps {
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

function contactTableLabels(d: I18nRecord): ContactTableLabels {
  return {
    columns: {
      name: tr("colName", d),
      nameOrRut: tr("colNameOrRut", d),
      role: tr("colRole", d),
      company: tr("colCompany", d),
      companyOrRut: tr("colCompanyOrRut", d),
      badges: tr("colBadges", d),
      methods: tr("colMethods", d),
      actions: tr("colActions", d),
    },
    methodLabels: {
      phone: tr("methodPhone", d),
      whatsapp: tr("methodWhatsapp", d),
      meet: tr("methodMeet", d),
      teams: tr("methodTeams", d),
      email: tr("methodEmail", d),
    },
    copied: tr("copied", d),
    notConnected: tr("methodNotConnected", d),
    clickToCopy: tr("clickToCopy", d),
    edit: tr("edit", d),
    remove: tr("removeContact", d),
    card: {
      member: tr("cardMember", d),
      external: tr("cardExternal", d),
      provisional: tr("cardProvisional", d),
      unreachable: tr("cardUnreachable", d),
      rut: tr("cardRut", d),
      reaches: tr("cardReaches", d),
      reachesNone: tr("cardReachesNone", d),
      dependsOnEvent: tr("cardDependsOnEvent", d),
    },
  };
}

/**
 * Settings › Libreta de contactos.
 *
 * The organization's directory of people, stored by the Control Tower API
 * and shared by every operator. Contacts created here (or from the call
 * panel's "Llamar y guardar en la libreta") can be picked in "who to call".
 * The API filters the book and sends it 100 contacts at a time; the next 100 load as the list is scrolled.
 */
export default function ContactBookPageContent({
  dict,
  rootDict,
  lang,
}: ContactBookPageContentProps) {
  const d = dict?.contactBook as I18nRecord;
  const breadcrumbDict = dict?.breadcrumb as I18nRecord;
  const [filters, setFilters] = useState<ContactFilters>(NO_FILTERS);
  const member = tr("cardMember", d);
  const external = tr("cardExternal", d);
  const [layout, setLayout] = useState<CatalogLayout>("cards");
  // The cards and the table filter the contacts loaded from their headers, so
  // only the kind, which has no column, narrows from the bar.
  const columnFilters = useColumnFilterState();
  const query = useMemo<TowerContactQuery>(() => {
    let kind: TowerContactQuery["kind"];
    if (filters.kind === member) kind = "member";
    else if (filters.kind === external) kind = "external";
    return { q: "", kind, role: "", company: "", tag: "" };
  }, [filters.kind, member, external]);
  const {
    contacts,
    facets,
    hydrated,
    error,
    hasMore,
    loadingMore,
    loadMore,
    save,
    addMany,
    remove,
    renameTag,
    deleteTag,
  } = useContactBookPages(query);
  const filtering = isFiltering(columnFilters.filters);
  const sentinelRef = useLoadMore(
    loadMore,
    !filtering && hasMore && !loadingMore
  );
  // Multiple roles and partial RUTs cannot be expressed in the API query.
  useEffect(() => {
    if (filtering && hasMore && !loadingMore) loadMore();
  }, [filtering, hasMore, loadingMore, loadMore]);
  let noMatches = hasMore ? tr("loadingMore", d) : tr("emptyFiltered", d);
  if (error) noMatches = tr("loadError", d);
  const { badges } = useContactBadges();
  const { data: reach } = useContactReach();
  const organizations = useMemo(() => bookCompanies(facets), [facets]);
  const [editing, setEditing] = useState<BookContact | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // The CSV preview flags documents already in the book, so the import reads the whole book.
  const { data: wholeBook } = useContacts(importOpen);

  const manualFormOpened = useRef(false);
  const openCreate = () => {
    manualFormOpened.current = true;
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (contact: BookContact) => {
    manualFormOpened.current = true;
    setEditing(contact);
    setModalOpen(true);
  };

  // `?edit=<contact id>` opens that contact, for links such as the call panel's "Sin canales registrados".
  const [editId] = useState(() =>
    globalThis.window === undefined
      ? null
      : new URLSearchParams(window.location.search).get("edit")
  );
  const editLoadError = tr("editLoadError", d);
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    controlTowerRequest<TowerContact>(`/contacts/${encodeURIComponent(editId)}`)
      .then((c) => {
        if (cancelled || manualFormOpened.current) return;
        setEditing(toBookContact(c, (c.tags ?? []).map(ensureBadge)));
        setModalOpen(true);
      })
      .catch(() => {
        if (!cancelled && !manualFormOpened.current)
          ShowNotification({ type: "error", message: editLoadError });
      });
    return () => {
      cancelled = true;
    };
  }, [editId, editLoadError]);

  const saveContact = async (contact: BookContact) => {
    try {
      await save(contact);
    } catch (e) {
      const conflict = e instanceof ControlTowerError && e.status === 409;
      let message = tr("saveError", d);
      if (conflict)
        message = e.message.includes("member")
          ? tr("duplicateMember", d)
          : tr("duplicateRut", d);
      ShowNotification({ type: "error", message });
      throw e;
    }
  };

  const removeContact = (id: string) => {
    remove(id).catch((e: unknown) => {
      const forbidden = e instanceof ControlTowerError && e.status === 403;
      ShowNotification({
        type: "error",
        message: forbidden ? tr("removeError", d) : tr("removeFailed", d),
      });
    });
  };

  const roles = facets?.roles ?? NO_VALUES;
  const filterRoles = facets?.roles ?? contacts.map((contact) => contact.role);
  const labels = contactTableLabels(d);
  const badgesById = new Map(badges.map((b) => [b.id, b]));
  const emptyBook = facets?.total === 0;

  return (
    <SettingsPageShell
      breadcrumbDict={breadcrumbDict}
      lang={lang}
      path={["user", "settings", "contactBook"]}
      icon={HiOutlineBookOpen}
      title={tr("title", d)}
      description={tr("description", d)}
      filters={
        <FilterChip
          label={tr("filterKind", d)}
          value={filters.kind}
          options={[member, external]}
          allLabel={tr("filterAll", d)}
          onChange={(v) => setFilters({ ...filters, kind: v })}
        />
      }
      actions={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <LayoutToggle
            layout={layout}
            labels={{ cards: tr("viewCards", d), list: tr("viewList", d) }}
            onLayout={setLayout}
          />
          <Button size="sm" color="light" onClick={() => setImportOpen(true)}>
            <HiOutlineUpload className="mr-1 h-4 w-4" />
            {tr("importContacts", d)}
          </Button>
          <Button size="sm" color="blue" onClick={openCreate}>
            <HiPlus className="mr-1 h-4 w-4" />
            {tr("newContact", d)}
          </Button>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
        {hydrated && contacts.length === 0 && (error || emptyBook) && (
          <p className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400">
            {error ? tr("loadError", d) : tr("empty", d)}
          </p>
        )}
        {hydrated && !error && !emptyBook && contacts.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
            {tr("emptyFiltered", d)}
          </p>
        )}
        {contacts.length > 0 && layout === "cards" && (
          <FilteredCards
            label={tr("title", d)}
            columns={contactColumns({
              labels,
              onEdit: openEdit,
              onRemove: removeContact,
              badgesById,
              roles: filterRoles,
            })}
            rows={contacts}
            dictionary={rootDict}
            state={columnFilters}
            noMatches={
              <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                {noMatches}
              </p>
            }
          >
            {(shown) => (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {shown.map((c) => (
                  <ContactCard
                    key={c.id}
                    contact={c}
                    labels={labels}
                    onEdit={openEdit}
                    onRemove={removeContact}
                    badgesById={badgesById}
                    reach={reach ? (reach[c.id] ?? []) : undefined}
                    ruleHref={(id) => ruleHref(lang, id)}
                  />
                ))}
              </div>
            )}
          </FilteredCards>
        )}
        {contacts.length > 0 && layout === "list" && (
          <ContactTable
            contacts={contacts}
            roles={filterRoles}
            badges={badges}
            labels={labels}
            onEdit={openEdit}
            onRemove={removeContact}
            dictionary={rootDict}
            label={tr("title", d)}
            noMatchesLabel={noMatches}
            controlled={columnFilters}
          />
        )}
        {hasMore && <div ref={sentinelRef} className="h-8" aria-hidden />}
        {loadingMore && (
          <div className="flex justify-center py-3">
            <Spinner size="sm" aria-label={tr("loadingMore", d)} />
          </div>
        )}
      </div>

      <ContactFormModal
        show={modalOpen}
        onClose={() => setModalOpen(false)}
        editing={editing}
        onSave={saveContact}
        onRenameTag={renameTag}
        onDeleteTag={deleteTag}
        organizations={organizations}
        roles={roles}
        takenMemberIds={
          new Set(
            (facets?.members ?? []).flatMap((m) =>
              m.contactId === editing?.id ? [] : [m.memberUserId]
            )
          )
        }
        dict={dict}
      />
      <ImportContactsModal
        show={importOpen}
        onClose={() => setImportOpen(false)}
        contacts={(wholeBook ?? []).map((c) => toBookContact(c, badges))}
        onImport={addMany}
        dict={dict}
        rootDict={rootDict}
      />
    </SettingsPageShell>
  );
}
