"use client";

/**
 * The organization's contact book: the directory of people that Settings ›
 * Libreta de contactos maintains and the call panel searches. Stored by the
 * modulith Control Tower API (`/contacts`), so every operator of the
 * organization sees the same book. Tags are stored on each contact by name;
 * the badge list itself is still per browser (`taxonomy-store.ts`).
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSWRConfig } from "swr";
import type { CallMethod } from "@/features/symptoms/components/map-view/prototype/call-center/call-method";
import {
  contactFacetsKey,
  contactsKey,
  createContact,
  deleteContact,
  fetchAllContacts,
  importContacts,
  updateContact,
  useContactFacets,
  useContactPages,
  useContacts,
  type TowerCallMethod,
  type TowerContact,
  type TowerContactBody,
  type TowerContactFacets,
  type TowerContactImportResult,
  type TowerContactQuery,
} from "@/features/symptoms/control-tower/control-tower-api";
import { displayId } from "./tax-id";
import type { IdType } from "./tax-id";
import { contactReachKey } from "@/features/conversations/conversations-api";
import {
  ensureBadge,
  normalizeLabel,
  readBadges,
  useContactBadges,
  type ContactBadge,
} from "./taxonomy-store";

export interface BookContact {
  id: string;
  name: string;
  /** Derived from `channels` on save: the primary number shown in lists. */
  phone: string;
  role: string;
  /** Derived from `channels` on save: which methods the call flow offers.
   *  Empty means "no restriction" — every method is offered. */
  methods: CallMethod[];
  /** Configured channels only, each with the address to reach the contact on
   *  (a number for phone/WhatsApp, an account email for Teams/Meet). */
  channels?: Partial<Record<CallMethod, string>>;
  /** Free text about the person; the API's `notes`. The table falls back to
   *  `role` when it is empty. */
  description?: string;
  /** The document's number (a Chilean RUT by default); unique in the organization (compared normalized). */
  rut?: string;
  /** What `rut` holds: RUT, DNI, CE, PASAPORTE or OTRO. */
  rutType?: string;
  company?: string;
  /** The company's RUT, as shown (12.345.678-5). */
  companyRut?: string;
  /** What `companyRut` holds: RUT, RUC or OTRO. */
  companyRutType?: string;
  /** Where communication rules send email; not a call method. */
  email?: string;
  position?: string;
  /** Id of the organization member this contact was created from, if any. */
  orgMemberId?: string;
  /** Tag names returned by the API, independent of the local badge IDs. */
  tags?: readonly string[];
  /** Ids of the badges ("descriptors") describing the contact, from
   *  `taxonomy-store.ts` — e.g. [transportista] [turno noche] [santiago]. */
  badgeIds?: string[];
  /** Captured quickly from the call panel; still to be completed. */
  provisional?: boolean;
}

/** A contact the API has not stored yet. `save` creates it and the API
 *  assigns the real id. */
const NEW_ID_PREFIX = "new_";

export function makeContactId(): string {
  return `${NEW_ID_PREFIX}${crypto.randomUUID()}`;
}

const fromApiMethod = (m: TowerCallMethod) => m.toLowerCase() as CallMethod;
const toApiMethod = (m: CallMethod) => m.toUpperCase() as TowerCallMethod;

function badgeIdByName(badges: readonly ContactBadge[]): Map<string, string> {
  return new Map(badges.map((b) => [normalizeLabel(b.name), b.id]));
}

/** The API contact in the book's shape. Badge IDs are available when the local badges exist. */
export function toBookContact(
  c: TowerContact,
  badges: readonly ContactBadge[]
): BookContact {
  const idByName = badgeIdByName(badges);
  const channels: Partial<Record<CallMethod, string>> = {};
  for (const [method, address] of Object.entries(c.channels ?? {})) {
    if (address && method !== "email") channels[method as CallMethod] = address;
  }
  return {
    id: c.id,
    name: c.name,
    phone: c.phone ?? "",
    role: c.role ?? "",
    methods: c.methods.map(fromApiMethod),
    channels,
    description: c.notes ?? undefined,
    rut: c.nationalId
      ? displayId(c.nationalIdType ?? undefined, c.nationalId)
      : undefined,
    rutType: c.nationalIdType ?? undefined,
    company: c.company ?? undefined,
    companyRut: c.companyRut
      ? displayId(c.companyTaxIdType ?? undefined, c.companyRut)
      : undefined,
    companyRutType: c.companyTaxIdType ?? undefined,
    email: c.channels?.email ?? undefined,
    position: c.position ?? undefined,
    orgMemberId: c.memberUserId ?? undefined,
    tags: c.tags ?? undefined,
    badgeIds: (c.tags ?? []).flatMap(
      (name) => idByName.get(normalizeLabel(name)) ?? []
    ),
    provisional: c.provisional,
  };
}

/** The full request body for a book contact. Empty strings clear a field. */
export function toContactBody(
  c: BookContact,
  badges: readonly ContactBadge[]
): TowerContactBody & { name: string } {
  const nameById = new Map(badges.map((b) => [b.id, b.name]));
  return {
    name: c.name,
    role: c.role,
    phone: c.phone,
    methods: c.methods.map(toApiMethod),
    notes: c.description ?? "",
    nationalId: c.rut ?? "",
    nationalIdType: c.rutType ?? "RUT",
    company: c.company ?? "",
    companyRut: c.companyRut ?? "",
    companyTaxIdType: c.companyRut ? (c.companyRutType ?? "RUT") : "",
    position: c.position ?? "",
    channels: { ...c.channels, email: c.email ?? "" },
    tags: (c.badgeIds ?? []).flatMap((id) => nameById.get(id) ?? []),
    memberUserId: c.orgMemberId ?? "",
    provisional: c.provisional ?? false,
  };
}

/** A company a contact can belong to: from the book or one of the organization's carriers. */
export interface CompanyOption {
  name: string;
  /** Normalized RUT, when known. */
  rut?: string;
  taxIdType?: IdType;
  source: "book" | "carrier";
}

/** The companies used in the book, each with the first RUT given for it. */
export function bookCompanies(
  facets: TowerContactFacets | undefined
): CompanyOption[] {
  return (facets?.companies ?? [])
    .map((c) => ({
      name: c.name,
      rut: c.rut ?? undefined,
      taxIdType: (c.taxIdType ?? undefined) as IdType | undefined,
      source: "book" as const,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** A tag rename or delete that some contacts did not get. */
export class TagUpdateError extends Error {
  constructor(
    readonly failed: number,
    readonly updated: number
  ) {
    super(`tag not updated on ${failed} contacts`);
  }
}

const sameTag = (a: string, b: string) =>
  normalizeLabel(a) === normalizeLabel(b);

const NO_TAGS: string[] = [];

/** Tags another operator used may not have a badge in this browser yet. Each name is ensured once per mount, so
 *  renaming or deleting a badge here does not bring the old name back. */
function useEnsuredBadges(tags: readonly string[]) {
  const ensured = useRef(new Set<string>());
  useEffect(() => {
    for (const tag of tags) {
      const key = normalizeLabel(tag);
      if (!key || ensured.current.has(key)) continue;
      ensured.current.add(key);
      ensureBadge(tag);
    }
  }, [tags]);
  return ensured;
}

/** Saving, importing, deleting and retagging; `refresh` reloads what the caller shows. */
function useBookActions(
  refresh: () => Promise<unknown>,
  ensured: { current: Set<string> }
) {
  /** Creates a contact made with `makeContactId`, updates any other.
   *  Resolves with the stored contact; rejects with the API's error. */
  const save = useCallback(
    async (contact: BookContact): Promise<BookContact> => {
      const all = readBadges();
      const body = toContactBody(contact, all);
      const stored = contact.id.startsWith(NEW_ID_PREFIX)
        ? await createContact(body)
        : await updateContact(contact.id, body);
      await refresh();
      return toBookContact(stored, all);
    },
    [refresh]
  );

  /** Creates several contacts in one request (the CSV import). */
  const addMany = useCallback(
    async (added: BookContact[]): Promise<TowerContactImportResult> => {
      const all = readBadges();
      const result = await importContacts(
        added.map((c) => toContactBody(c, all))
      );
      await refresh();
      return result;
    },
    [refresh]
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteContact(id);
      await refresh();
    },
    [refresh]
  );

  /** Rewrites the tag on every contact of the book that has it: `to` null removes it.
   *  Rejects with a {@link TagUpdateError} when some contacts were not
   *  updated; the book is reloaded either way. */
  const retag = useCallback(
    async (from: string, to: string | null) => {
      ensured.current.add(normalizeLabel(from));
      if (to) ensured.current.add(normalizeLabel(to));
      try {
        const affected = await fetchAllContacts({ tag: from });
        const results = await Promise.allSettled(
          affected.map((c) => {
            const kept = (c.tags ?? []).filter((t) => !sameTag(t, from));
            return updateContact(c.id, { tags: to ? [...kept, to] : kept });
          })
        );
        const failed = results.filter((r) => r.status === "rejected").length;
        if (failed > 0)
          throw new TagUpdateError(failed, results.length - failed);
      } finally {
        await refresh();
      }
    },
    [ensured, refresh]
  );

  const renameTag = useCallback(
    (from: string, to: string) => retag(from, to),
    [retag]
  );
  const deleteTag = useCallback((name: string) => retag(name, null), [retag]);

  return { save, addMany, remove, renameTag, deleteTag };
}

/** The whole book in memory, for the call panel. */
export function useContactBook() {
  const { data, error, mutate } = useContacts();
  const { mutate: mutateKey } = useSWRConfig();
  const { badges } = useContactBadges();
  const tags = useMemo(() => (data ?? []).flatMap((c) => c.tags ?? []), [data]);
  const ensured = useEnsuredBadges(tags);
  const refresh = useCallback(
    () =>
      Promise.all([
        mutate(),
        mutateKey(contactFacetsKey),
        mutateKey(contactReachKey),
      ]),
    [mutate, mutateKey]
  );
  const actions = useBookActions(refresh, ensured);

  const contacts = useMemo(
    () => (data ?? []).map((c) => toBookContact(c, badges)),
    [data, badges]
  );
  const hydrated = data !== undefined || error !== undefined;

  return { contacts, hydrated, error: error as Error | undefined, ...actions };
}

/**
 * The book 100 contacts at a time, filtered by the API, for Settings › Libreta de contactos. `loadMore` fetches the
 * next page; `facets` lists the roles, companies, tags and members of the whole book.
 */
export function useContactBookPages(query: TowerContactQuery) {
  const pages = useContactPages(query);
  const facets = useContactFacets();
  const { mutate: mutateKey } = useSWRConfig();
  const { badges } = useContactBadges();
  const ensured = useEnsuredBadges(facets.data?.tags ?? NO_TAGS);
  const { mutate: mutatePages } = pages;
  const { mutate: mutateFacets } = facets;
  const refresh = useCallback(
    () =>
      Promise.all([
        mutatePages(),
        mutateFacets(),
        mutateKey(contactsKey),
        mutateKey(contactReachKey),
      ]),
    [mutatePages, mutateFacets, mutateKey]
  );
  const actions = useBookActions(refresh, ensured);

  const contacts = useMemo(
    () =>
      (pages.data ?? []).flatMap((p) =>
        p.items.map((c) => toBookContact(c, badges))
      ),
    [pages.data, badges]
  );
  const loaded = pages.data?.length ?? 0;
  const hasMore = !pages.error && Boolean(pages.data?.[loaded - 1]?.next);
  const loadingMore = pages.size > loaded && !pages.error;
  const { size, setSize } = pages;
  const loadMore = useCallback(() => {
    if (hasMore && !loadingMore) void setSize(size + 1);
  }, [hasMore, loadingMore, setSize, size]);

  return {
    contacts,
    facets: facets.data,
    hydrated: pages.data !== undefined || pages.error !== undefined,
    error: pages.error as Error | undefined,
    hasMore,
    loadingMore,
    loadMore,
    ...actions,
  };
}
