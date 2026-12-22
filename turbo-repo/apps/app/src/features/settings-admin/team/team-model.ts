import type {
  AccessCatalog,
  ApiKey,
  BaseRole,
  CatalogModule,
  CatalogPermission,
  CatalogRole,
  CreatedInvitation,
  CustomRole,
  CustomRoleRequest,
  MyAccess,
  RoleHolders,
  ServiceAccount,
  TeamMember,
} from "./team.types";
import type { InviteLink } from "./invite-links";

export const BASE_ROLES: BaseRole[] = ["OWNER", "ADMIN", "MEMBER"];

/** Permissions every member holds through the Member base role. */
const MEMBER_PERMISSIONS = ["org:read", "members:read"];

/** The permissions each base role gives, as the backend computes them. */
export function basePermissions(
  base: BaseRole,
  permissions: readonly CatalogPermission[]
): Set<string> {
  if (base === "MEMBER") return new Set(MEMBER_PERMISSIONS);
  return new Set(
    permissions
      .filter((p) => !p.explicitOnly)
      .filter((p) => base === "OWNER" || !p.ownerOnly)
      .map((p) => p.key)
  );
}

export interface ModuleGroup<T> {
  module: string;
  items: T[];
}

/** Items grouped by module, in first-seen order. */
export function groupByModule<T extends { module: string }>(
  items: readonly T[]
): ModuleGroup<T>[] {
  const groups: ModuleGroup<T>[] = [];
  for (const item of items) {
    const group = groups.find((g) => g.module === item.module);
    if (group) group.items.push(item);
    else groups.push({ module: item.module, items: [item] });
  }
  return groups;
}

/** The label in the page's language, else Spanish, else the key. */
export function labelOf(
  item: { key: string; label: Record<string, string> } | undefined,
  lang: string,
  fallback = ""
): string {
  if (!item) return fallback;
  return item.label[lang] ?? item.label.es ?? item.key;
}

export interface MatrixColumn {
  key: string;
  label: string;
  base: boolean;
  /** A role the organization defined. */
  custom: boolean;
  /** The module a module role belongs to; none for a base role. */
  module?: string;
  permissions: Set<string>;
}

/** One column per base role, then one per module role. */
export function matrixColumns(
  catalog: AccessCatalog,
  lang: string,
  baseLabels: Record<BaseRole, string>
): MatrixColumn[] {
  const base = BASE_ROLES.map((role) => ({
    key: role,
    label: baseLabels[role],
    base: true,
    custom: false,
    permissions: basePermissions(role, catalog.permissions),
  }));
  const modules = catalog.roles.map((role: CatalogRole) => ({
    key: role.key,
    label: labelOf(role, lang),
    base: false,
    custom: role.custom === true,
    module: role.module,
    permissions: new Set(role.permissions),
  }));
  return [...base, ...modules];
}

/**
 * Splits pasted emails on commas, semicolons, spaces and new lines, lower-cases
 * them and drops duplicates and blanks.
 */
export function parseEmails(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const email = raw.trim().toLowerCase();
    if (email && !out.includes(email)) out.push(email);
  }
  return out;
}

/** One "@", something before it, and a dot inside the domain; no spaces. */
function isEmail(text: string): boolean {
  const at = text.indexOf("@");
  if (at < 1 || at !== text.lastIndexOf("@") || /\s/.test(text)) return false;
  const dot = text.lastIndexOf(".");
  return dot > at + 1 && dot < text.length - 1;
}

export function invalidEmails(emails: readonly string[]): string[] {
  return emails.filter((e) => !isEmail(e));
}

/** The most emails the backend accepts in one invite request. */
export const MAX_INVITES_PER_REQUEST = 20;

/** The emails in requests of at most MAX_INVITES_PER_REQUEST each. */
export function inviteBatches(emails: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < emails.length; i += MAX_INVITES_PER_REQUEST) {
    batches.push(emails.slice(i, i + MAX_INVITES_PER_REQUEST));
  }
  return batches;
}

/** One email the backend refused, and why. */
export interface InviteFailure {
  email: string;
  message: string;
}

export interface InviteOutcome<T> {
  created: T[];
  failures: InviteFailure[];
  /** Emails a failed request saved: pending afterwards, not before. Their links were not returned. */
  alreadyPending: string[];
  /** Emails of a failed request whose pending invitations could not be checked. */
  unchecked: string[];
}

interface InviteAllOptions<T> {
  /** Creates the invitations for these emails. */
  send: (emails: string[]) => Promise<T[]>;
  /** The emails with a pending invitation now. */
  pendingEmails: () => Promise<Set<string>>;
  /** Whether a failed request refused one of its emails, so the others can be sent alone. */
  isRefusal: (error: unknown) => boolean;
  /** False stops before the next request. */
  keepGoing: () => boolean;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Sends the emails in batches. When a batch fails, the backend may have saved
 * it before failing: emails pending now but not before this call are left
 * out. When the request was refused, the rest are sent one by one, so one
 * refused email does not block the others. Any other failure stops, and the
 * unsent emails are reported as failed.
 */
export async function inviteAll<T>(
  emails: readonly string[],
  options: InviteAllOptions<T>
): Promise<InviteOutcome<T>> {
  const outcome: InviteOutcome<T> = {
    created: [],
    failures: [],
    alreadyPending: [],
    unchecked: [],
  };
  // Read first, so an invitation pending before this call is not taken for one it saved.
  const before = await options.pendingEmails().catch(() => null);
  const batches = inviteBatches(emails);
  for (const [index, batch] of batches.entries()) {
    if (!options.keepGoing()) break;
    try {
      outcome.created.push(...(await options.send(batch)));
      continue;
    } catch (e) {
      const unsaved = await notSaved(batch, before, options, outcome);
      if (options.isRefusal(e)) {
        await retryOneByOne(unsaved, options, outcome);
        continue;
      }
      const message = messageOf(e);
      for (const email of [...unsaved, ...batches.slice(index + 1).flat()]) {
        outcome.failures.push({ email, message });
      }
      break;
    }
  }
  return outcome;
}

/**
 * The batch's emails the failed request did not save. Without both lists the
 * whole batch is reported unchecked, because a retry could invite someone twice.
 */
async function notSaved<T>(
  batch: string[],
  before: Set<string> | null,
  { pendingEmails }: InviteAllOptions<T>,
  outcome: InviteOutcome<T>
): Promise<string[]> {
  const now = before && (await pendingEmails().catch(() => null));
  if (!before || !now) {
    outcome.unchecked.push(...batch);
    return [];
  }
  const unsaved: string[] = [];
  for (const email of batch) {
    if (now.has(email) && !before.has(email)) {
      outcome.alreadyPending.push(email);
    } else {
      unsaved.push(email);
    }
  }
  return unsaved;
}

async function retryOneByOne<T>(
  emails: string[],
  { send, keepGoing }: InviteAllOptions<T>,
  outcome: InviteOutcome<T>
) {
  for (const email of emails) {
    if (!keepGoing()) return;
    try {
      outcome.created.push(...(await send([email])));
    } catch (e) {
      outcome.failures.push({ email, message: messageOf(e) });
    }
  }
}

/** The Team page actions the caller holds the permission for. */
export function teamActions(can: (permission: string) => boolean) {
  return {
    canInvite: can("members:invite"),
    canEditInvitationEmail: can("org:update"),
    canUpdate: can("members:update"),
    canRemove: can("members:remove"),
    canManageOwners: can("owners:manage"),
  };
}

/** The base roles a caller without owners:manage may give. */
export const NON_OWNER_ROLES: BaseRole[] = BASE_ROLES.filter(
  (r) => r !== "OWNER"
);

/** The module custom roles are listed under. No module role belongs to it. */
export const CUSTOM_MODULE = "custom";

/** The catalog with the organization's custom roles added after the module roles. */
export function withCustomRoles(
  catalog: AccessCatalog,
  custom: readonly CustomRole[]
): AccessCatalog {
  if (custom.length === 0) return catalog;
  return {
    ...catalog,
    roles: [
      ...catalog.roles.filter((r) => !r.custom),
      ...custom.map((role) => ({
        key: role.key,
        module: CUSTOM_MODULE,
        label: role.label,
        description: role.description,
        permissions: role.permissions,
        custom: true,
      })),
    ],
  };
}

export function customRolesOf(catalog: AccessCatalog): CatalogRole[] {
  return catalog.roles.filter((r) => r.custom);
}

/** Only an Owner or Admin creates, edits or deletes custom roles; the backend checks the same. */
export function canManageCustomRoles(
  access: Pick<MyAccess, "baseRole"> | undefined
): boolean {
  return access?.baseRole === "OWNER" || access?.baseRole === "ADMIN";
}

/**
 * Whether the caller may put the permission in a custom role: they must hold
 * it, except explicit-only ones. One the role already has can always stay.
 */
export function canGivePermission(
  permission: CatalogPermission,
  can: (permission: string) => boolean,
  alreadyInRole: boolean
): boolean {
  return alreadyInRole || permission.explicitOnly || can(permission.key);
}

/**
 * How many members, teams and service accounts hold a custom role, and lose it
 * when it is deleted, as text for the dictionary. M2M clients count as service accounts.
 */
export function holderCounts(holders: RoleHolders | undefined) {
  return {
    members: String(holders?.members ?? 0),
    teams: String(holders?.teams ?? 0),
    serviceAccounts: String(
      (holders?.serviceAccounts ?? 0) + (holders?.clients ?? 0)
    ),
  };
}

export interface CustomRoleForm {
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  permissions: ReadonlySet<string>;
}

/** The form's values as the request the API takes; the English name defaults to the Spanish one. */
export function customRoleRequest(form: CustomRoleForm): CustomRoleRequest {
  const description: Record<string, string> = {};
  if (form.descriptionEs.trim()) description.es = form.descriptionEs.trim();
  if (form.descriptionEn.trim()) description.en = form.descriptionEn.trim();
  return {
    label: {
      es: form.nameEs.trim(),
      en: form.nameEn.trim() || form.nameEs.trim(),
    },
    description,
    permissions: [...form.permissions].sort((a, b) => a.localeCompare(b)),
  };
}

/** Adds or removes a custom role in an editor's selection, where each custom role is its own entry. */
export function toggleCustomRole(
  selection: Record<string, string>,
  roleKey: string,
  selected: boolean
): Record<string, string> {
  return { ...selection, [roleKey]: selected ? roleKey : "" };
}

/** One chosen role per module (or none) flattened to the role keys sent. */
export function selectedRoles(byModule: Record<string, string>): string[] {
  return Object.values(byModule).filter((key) => key !== "");
}

/**
 * The roles a member holds, one per module, for an editor that picks one.
 * Custom roles are not exclusive: each is its own entry, keyed by the role.
 */
export function rolesByModule(
  roles: readonly string[],
  catalog: readonly CatalogRole[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of roles) {
    const role = catalog.find((r) => r.key === key);
    if (role) out[role.custom ? role.key : role.module] = key;
  }
  return out;
}

/** What the invite dialog shows for one created invitation. */
export function inviteLinkOf(
  created: CreatedInvitation,
  origin: string,
  lang: string
): InviteLink {
  return {
    email: created.invitation.email,
    url: inviteLink(origin, lang, created.token),
    delivery: created.delivery ?? null,
  };
}

export function inviteLink(origin: string, lang: string, token: string) {
  return `${origin}/app/${lang}/invite/${encodeURIComponent(token)}`;
}

/** How a key is shown after creation: its public id, the secret elided. */
export function keyDisplay(keyId: string): string {
  return `miot_sk_${keyId}_…`;
}

export type KeyState = "active" | "revoked" | "expired";

export function keyState(key: ApiKey, now: Date): KeyState {
  if (key.revokedAt) return "revoked";
  if (key.expiresAt && new Date(key.expiresAt) <= now) return "expired";
  return "active";
}

/** Each user id as the member's email, else name, else the id itself. */
export function memberLabels(
  userIds: readonly string[],
  members: readonly TeamMember[]
): string[] {
  return userIds.map((id) => {
    const member = members.find((m) => m.userId === id);
    return member?.email ?? member?.name ?? id;
  });
}

function searchText(value: string | null): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Members whose name or email contains the query, sorted by name. Accents and case are ignored. */
export function pickableMembers(
  members: readonly TeamMember[],
  query: string
): TeamMember[] {
  const needle = searchText(query.trim());
  const label = (m: TeamMember) => searchText(m.name ?? m.email ?? m.userId);
  return members
    .filter(
      (m) =>
        !needle ||
        searchText(m.name).includes(needle) ||
        searchText(m.email).includes(needle)
    )
    .sort((a, b) => label(a).localeCompare(label(b)));
}

export const MAX_KEY_DAYS = 365;

/**
 * The key lifetime typed in a form: blank means it never expires (undefined),
 * a whole number from 1 to 365 is kept, anything else is invalid (null).
 */
export function expiryDays(text: string): number | undefined | null {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const days = Number(trimmed);
  return Number.isInteger(days) && days >= 1 && days <= MAX_KEY_DAYS
    ? days
    : null;
}

/**
 * The modules that have roles, in catalog order. A module the catalog does
 * not describe still appears, named by its key.
 */
export function catalogModules(catalog: AccessCatalog): CatalogModule[] {
  const out: CatalogModule[] = [...(catalog.modules ?? [])];
  for (const role of catalog.roles) {
    if (!role.custom && !out.some((m) => m.key === role.module)) {
      out.push({ key: role.module, label: {}, description: {}, ai: false });
    }
  }
  return out;
}

/** A per-language text in the page's language, else Spanish, else empty. */
export function textOf(
  text: Record<string, string> | undefined,
  lang: string
): string {
  if (!text) return "";
  return text[lang] ?? text.es ?? "";
}

/** The permissions a member ends up with from the base role and module roles. */
export function effectivePermissions(
  base: BaseRole,
  roles: readonly string[],
  catalog: AccessCatalog
): Set<string> {
  const out = basePermissions(base, catalog.permissions);
  rolePermissions(roles, catalog).forEach((p) => out.add(p));
  return out;
}

/** The permissions the given module roles grant, without a base role. A team's members get these. */
export function rolePermissions(
  roles: readonly string[],
  catalog: AccessCatalog
): Set<string> {
  const out = new Set<string>();
  for (const key of roles) {
    const role = catalog.roles.find((r) => r.key === key);
    role?.permissions.forEach((p) => out.add(p));
  }
  return out;
}

/** The given permissions grouped by module, in catalog order. */
export function permissionsByModule(
  keys: ReadonlySet<string>,
  catalog: AccessCatalog
): ModuleGroup<CatalogPermission>[] {
  return groupByModule(catalog.permissions.filter((p) => keys.has(p.key)));
}

/** Two role lists hold the same keys, in any order. */
export function sameRoles(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key) => b.includes(key));
}

/** Keys of the account that are neither revoked nor expired. */
export function activeKeyCount(account: ServiceAccount, now: Date): number {
  return account.keys.filter((key) => keyState(key, now) === "active").length;
}

/** The latest use of any of the account's keys, or null when none was used. */
export function lastKeyUse(account: ServiceAccount): string | null {
  const used = account.keys
    .map((key) => key.lastUsedAt)
    .filter((at): at is string => at !== null)
    .sort((a, b) => a.localeCompare(b));
  return used.at(-1) ?? null;
}

/** The modulith's `GpsAccessCatalog.PUBLISHER`: the role the organization's application issues tokens to. */
export const GPS_PUBLISHER_ROLE = "GPS_PUBLISHER";

/** The permission that role gives, which the modulith checks before issuing the token. */
const GPS_TRACK_WRITE = "gps:track.write";

/**
 * The account uses the organization's application (no credential linked) but cannot get a token from it: that
 * application issues tokens only to accounts that may send GPS positions.
 */
export function defaultTokenNeedsGpsRole(
  account: ServiceAccount,
  catalog?: AccessCatalog
): boolean {
  if (account.tokenCredentialRef !== null) return false;
  if (account.roles.includes(GPS_PUBLISHER_ROLE)) return false;
  // Any role that gives the permission will do, such as a custom role.
  return !(
    catalog && rolePermissions(account.roles, catalog).has(GPS_TRACK_WRITE)
  );
}

/** Up to two letters for an avatar: from the name, else the email. */
export function initials(name: string | null, email: string | null): string {
  const source = (name ?? "").trim() || (email ?? "").split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters =
    parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

/** The dictionary key for where a membership came from. */
export function sourceKey(source: string): string {
  if (source === "ALFRESCO") return "sourceALFRESCO";
  if (source === "INVITE") return "sourceINVITE";
  return "sourceNATIVE";
}
