"use client";

import {
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  type SVGProps,
} from "react";
import Link from "next/link";
import {
  HiCheck,
  HiExclamation,
  HiOutlineClipboardCopy,
  HiOutlineIdentification,
  HiOutlineMail,
  HiOutlineOfficeBuilding,
  HiOutlinePhone,
  HiDotsVertical,
  HiOutlinePencil,
  HiOutlineTrash,
} from "react-icons/hi";
import { Phone } from "flowbite-react-icons/solid";
import { SiGooglemeet } from "react-icons/si";
import {
  BrandLogo,
  type LogoKeyline,
} from "@/features/common/components/brand-logo";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import KebabMenu from "@/features/common/components/kebab-menu";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { channelLogo } from "@/features/conversations/channel-icon";
import type { ContactReachRule } from "@/features/conversations/conversations-api";
import InitialIdentifier from "@/features/common/components/user-related/initial-identifier";
import { ShowNotification } from "@/features/notifications/notification";
import {
  ALL_CALL_METHODS,
  type CallMethod,
} from "@/features/symptoms/components/map-view/prototype/call-center/call-method";
import { formatChileanPhone } from "@/features/symptoms/components/map-view/prototype/call-center/format-chilean-phone";
import type { BookContact } from "./store";
import { BADGE_CLASS } from "./contact-badges-section";
import { groupThousands } from "./contact-duplicates";
import HoverTooltip from "./hover-tooltip";
import type { ContactBadge } from "./taxonomy-store";

/** The call methods and the email the communication rules write to. */
type ContactMethod = CallMethod | "email";

/** The channel logos of Comunicaciones, and Flowbite's phone; Meet has no Flowbite mark. WhatsApp's is round. */
const METHOD_LOGOS: Record<
  ContactMethod,
  {
    icon: ComponentType<SVGProps<SVGSVGElement>>;
    keyline: LogoKeyline;
  }
> = {
  phone: { icon: Phone, keyline: "square" },
  whatsapp: { icon: channelLogo("whatsapp"), keyline: "circle" },
  meet: { icon: SiGooglemeet, keyline: "square" },
  teams: { icon: channelLogo("teams"), keyline: "square" },
  email: { icon: channelLogo("email"), keyline: "square" },
};

/** A method's logo on the credentials' keylines: every mark in the same box, a round one drawn larger. */
function MethodLogo({
  method,
  label,
  size,
}: Readonly<{ method: ContactMethod; label: string; size: number }>) {
  const { icon, keyline } = METHOD_LOGOS[method];
  // The button or tooltip around it already names the method.
  return (
    <span aria-hidden className="inline-flex">
      <BrandLogo icon={icon} keyline={keyline} alt={label} size={size} />
    </span>
  );
}

const TABLE_METHODS: ContactMethod[] = [...ALL_CALL_METHODS, "email"];

export interface ContactTableLabels {
  columns: {
    name: string;
    /** The name column's header, whose search also finds the RUT. */
    nameOrRut: string;
    role: string;
    company: string;
    /** The company column's header, whose search also finds its RUT. */
    companyOrRut: string;
    badges: string;
    methods: string;
    actions: string;
  };
  methodLabels: Record<ContactMethod, string>;
  copied: string;
  notConnected: string;
  clickToCopy: string;
  edit: string;
  remove: string;
  card: {
    member: string;
    external: string;
    provisional: string;
    unreachable: string;
    rut: string;
    reaches: string;
    reachesNone: string;
    dependsOnEvent: string;
  };
}

/** The address a contact is reached on for `method`, or "" when that method
 *  isn't configured. Contacts saved before `channels` existed fall back to
 *  the legacy `phone` for phone/WhatsApp. */
export function contactMethodValue(
  contact: BookContact,
  method: ContactMethod
): string {
  if (method === "email") return contact.email ?? "";
  const value = contact.channels?.[method];
  if (value) return value;
  if (!contact.methods.includes(method)) return "";
  return method === "phone" || method === "whatsapp" ? contact.phone : "";
}

function displayValue(method: ContactMethod, value: string): string {
  return method === "phone" || method === "whatsapp"
    ? formatChileanPhone(value)
    : value;
}

const CONNECTED_ICON_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-500 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700";
const DISCONNECTED_ICON_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-full border border-transparent bg-gray-100 text-gray-400 dark:bg-gray-700/60 dark:text-gray-500";

function MethodTooltipContent({
  method,
  labels,
  value,
}: Readonly<{
  method: ContactMethod;
  labels: ContactTableLabels;
  value?: string;
}>) {
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">
          <MethodLogo
            method={method}
            label={labels.methodLabels[method]}
            size={20}
          />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            {labels.methodLabels[method]}
          </span>
          {value ? (
            <span className="truncate font-semibold text-gray-900 dark:text-white">
              {value}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-gray-500">
              <span className="h-1.5 w-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
              {labels.notConnected}
            </span>
          )}
        </div>
      </div>
      {value && (
        <div className="flex items-center gap-1.5 border-t border-gray-100 pt-1.5 text-[11px] font-medium text-gray-400 dark:border-gray-700 dark:text-gray-500">
          <HiOutlineClipboardCopy className="h-3.5 w-3.5" />
          {labels.clickToCopy}
        </div>
      )}
    </div>
  );
}

interface MethodIconProps {
  readonly method: ContactMethod;
  readonly labels: ContactTableLabels;
}

/** A method the contact has no address for: shown muted, hover explains
 *  it isn't connected, nothing to copy. */
function DisconnectedMethodIcon({ method, labels }: Readonly<MethodIconProps>) {
  const label = `${labels.methodLabels[method]}: ${labels.notConnected}`;
  return (
    <HoverTooltip
      content={<MethodTooltipContent method={method} labels={labels} />}
    >
      <span aria-label={label} role="img" className={DISCONNECTED_ICON_CLASS}>
        <span className="opacity-50">
          <MethodLogo method={method} label={label} size={20} />
        </span>
      </span>
    </HoverTooltip>
  );
}

/** A connected method: highlighted, hover shows the method and its address,
 *  click copies the address. */
function ConnectedMethodIcon({
  method,
  value,
  labels,
}: Readonly<MethodIconProps & { value: string }>) {
  const [copied, setCopied] = useState(false);
  const shown = displayValue(method, value);

  const handleCopy = () => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      ShowNotification({ type: "success", message: labels.copied });
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <HoverTooltip
      content={
        <MethodTooltipContent method={method} labels={labels} value={shown} />
      }
    >
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`${labels.methodLabels[method]}: ${shown}`}
        className={CONNECTED_ICON_CLASS}
      >
        {copied ? (
          <HiCheck className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
        ) : (
          <MethodLogo
            method={method}
            label={labels.methodLabels[method]}
            size={20}
          />
        )}
      </button>
    </HoverTooltip>
  );
}

/** Every method, in a fixed order, so rows line up: connected ones
 *  highlighted and copyable, the rest muted. */
function ContactMethods({
  contact,
  labels,
}: Readonly<{ contact: BookContact; labels: ContactTableLabels }>) {
  return (
    <div className="flex items-center gap-1.5">
      {TABLE_METHODS.map((m) => {
        const value = contactMethodValue(contact, m);
        if (value) {
          return (
            <ConnectedMethodIcon
              key={m}
              method={m}
              value={value}
              labels={labels}
            />
          );
        }
        return <DisconnectedMethodIcon key={m} method={m} labels={labels} />;
      })}
    </div>
  );
}

function RowMenu({
  labels,
  onEdit,
  onRemove,
}: Readonly<{
  labels: ContactTableLabels;
  onEdit: () => void;
  onRemove: () => void;
}>) {
  return (
    <KebabMenu
      label={labels.columns.actions}
      trigger={<HiDotsVertical className="h-4 w-4" />}
      triggerClassName="cursor-pointer p-1 text-gray-400 transition-colors duration-200 hover:text-gray-900 focus:outline-none focus-visible:text-gray-900 dark:text-gray-500 dark:hover:text-white dark:focus-visible:text-white"
      items={[
        { label: labels.edit, icon: HiOutlinePencil, onClick: onEdit },
        {
          label: labels.remove,
          icon: HiOutlineTrash,
          onClick: onRemove,
          danger: true,
        },
      ]}
    />
  );
}

const EMPTY_CELL = <span className="text-gray-300 dark:text-gray-600">—</span>;

/**
 * A RUT as it may be typed: as saved, without dots, without dots or hyphen,
 * and with dots, so a search finds it however it is written.
 */
export function rutForms(rut: string | null | undefined): string[] {
  if (!rut) return [];
  const bare = rut.replace(/[.\s]/g, "");
  const normalized = bare.replace(/^(\d{7,8})([\dkK])$/, "$1-$2");
  const [body, check] = normalized.split("-");
  const dotted = groupThousands(body);
  return [
    ...new Set([
      rut,
      normalized,
      bare.replace(/-/g, ""),
      check === undefined ? dotted : `${dotted}-${check}`,
    ]),
  ];
}

function badgesOf(
  contact: BookContact,
  badgesById: ReadonlyMap<string, ContactBadge>
): ContactBadge[] {
  return (contact.badgeIds ?? []).flatMap((id) => {
    const badge = badgesById.get(id);
    return badge ? [badge] : [];
  });
}

function roleKey(role: string): string {
  return role.trim().toLowerCase();
}

export function contactColumns({
  labels,
  onEdit,
  onRemove,
  badgesById,
  roles,
}: Readonly<{
  labels: ContactTableLabels;
  onEdit: (contact: BookContact) => void;
  onRemove: (id: string) => void;
  badgesById: ReadonlyMap<string, ContactBadge>;
  roles: readonly string[];
}>): BaseTableColumn<BookContact>[] {
  const roleLabels = new Map<string, string>();
  for (const role of roles) {
    const key = roleKey(role);
    if (key && !roleLabels.has(key)) roleLabels.set(key, role.trim());
  }
  const badgeText = (contact: BookContact) =>
    badgesOf(contact, badgesById)
      .map((badge) => badge.name)
      .join(", ");
  return [
    {
      key: "name",
      label: labels.columns.nameOrRut,
      filter: "search",
      // The name orders; the search also finds the description and the RUT,
      // written with or without its dots.
      value: (contact) => contact.name,
      searchText: (contact) =>
        [contact.name, contact.description, ...rutForms(contact.rut)]
          .filter(Boolean)
          .join(" "),
      render: (contact) => {
        const description = contact.description || contact.rut;
        return (
          <div className="flex items-center gap-3">
            <InitialIdentifier name={contact.name || "?"} size={32} />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onEdit(contact)}
                className="flex min-w-0 items-center gap-2 text-left focus-visible:underline"
              >
                <span className="truncate font-medium text-gray-900 hover:underline dark:text-white">
                  {contact.name}
                </span>
                <KindTag contact={contact} labels={labels} />
              </button>
              {description && (
                <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                  {description}
                </p>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "role",
      label: labels.columns.role,
      filter: "options",
      options: Array.from(roleLabels, ([value, label]) => ({ value, label })),
      values: (contact) => [roleKey(contact.role)],
      value: (contact) => contact.role,
      render: (contact) => contact.role || EMPTY_CELL,
    },
    {
      key: "company",
      label: labels.columns.companyOrRut,
      filter: "search",
      // The company orders; the search also finds its RUT, with or without dots.
      value: (contact) => contact.company,
      searchText: (contact) =>
        [contact.company, ...rutForms(contact.companyRut)]
          .filter(Boolean)
          .join(" "),
      render: (contact) =>
        contact.company || contact.companyRut ? (
          <div className="min-w-0">
            <p className="truncate">{contact.company || EMPTY_CELL}</p>
            {contact.companyRut && (
              <p className="truncate font-mono text-xs text-gray-500 dark:text-gray-400">
                {contact.companyRut}
              </p>
            )}
          </div>
        ) : (
          EMPTY_CELL
        ),
    },
    {
      key: "badges",
      label: labels.columns.badges,
      filter: "search",
      value: badgeText,
      searchText: (contact) => contact.tags?.join(", ") ?? badgeText(contact),
      render: (contact) => {
        const badges = badgesOf(contact, badgesById);
        return badges.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {badges.map((b) => (
              <span key={b.id} className={BADGE_CLASS}>
                {b.name}
              </span>
            ))}
          </div>
        ) : (
          EMPTY_CELL
        );
      },
    },
    {
      key: "methods",
      label: labels.columns.methods,
      filter: "search",
      value: (contact) =>
        TABLE_METHODS.flatMap((method) => {
          const address = contactMethodValue(contact, method);
          return address ? [labels.methodLabels[method], address] : [];
        }).join(", "),
      sortable: false,
      render: (contact) => <ContactMethods contact={contact} labels={labels} />,
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (contact) => (
        <div className="flex justify-end">
          <RowMenu
            labels={labels}
            onEdit={() => onEdit(contact)}
            onRemove={() => onRemove(contact.id)}
          />
        </div>
      ),
    },
  ];
}

/** Settings › Libreta de contactos as a list, in the app's table: initial,
 *  name (description underneath), role, company and its RUT, badges,
 *  contact methods with the email, and a row menu. Each header filters the
 *  contacts loaded so far. */
export default function ContactTable({
  contacts,
  roles = contacts.map((contact) => contact.role),
  badges,
  labels,
  onEdit,
  onRemove,
  dictionary,
  label,
  noMatchesLabel,
  controlled,
}: Readonly<{
  contacts: readonly BookContact[];
  roles?: readonly string[];
  badges: readonly ContactBadge[];
  labels: ContactTableLabels;
  onEdit: (contact: BookContact) => void;
  onRemove: (id: string) => void;
  /** The whole dictionary, for the table's own words. */
  dictionary: I18nRecord;
  /** What the table lists, for screen readers. */
  label: string;
  /** The filters and the order, when the cards share them. */
  noMatchesLabel?: string;
  controlled?: NonNullable<
    ComponentProps<typeof BaseTable<BookContact>>["controlled"]
  >;
}>) {
  const badgesById = new Map(badges.map((b) => [b.id, b]));
  return (
    // As tall as its rows: the page's column would stretch it.
    <div>
      <BaseTable
        label={label}
        columns={contactColumns({
          labels,
          onEdit,
          onRemove,
          badgesById,
          roles,
        })}
        rows={contacts}
        rowKey={(contact) => contact.id}
        dictionary={dictionary}
        striped
        noMatchesLabel={noMatchesLabel}
        controlled={controlled}
      />
    </div>
  );
}

/** A contact laid out like a rule or symptom card: initial, name and role,
 *  company, badges, and its contact methods at the foot. The card opens the
 *  contact; the menu edits or removes it. */
/** Whether the contact is a member of the organization or someone outside it. */
function KindTag({
  contact,
  labels,
}: Readonly<{ contact: BookContact; labels: ContactTableLabels }>) {
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
        contact.orgMemberId
          ? "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
          : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
      }`}
    >
      {contact.orgMemberId ? labels.card.member : labels.card.external}
    </span>
  );
}

/** One detail line of a card: an icon and its text, left out when there is no text. */
function CardLine({
  icon: Icon,
  label,
  children,
}: Readonly<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  children: ReactNode;
}>) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
      <Icon
        aria-label={label}
        className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500"
      />
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

/** Whether a communication rule can write to the contact: by email or WhatsApp. */
export function reachableByRules(contact: BookContact): boolean {
  return Boolean(contact.email || contact.channels?.whatsapp || contact.phone);
}

const REACH_SHOWN = 3;

/** The rules in force that write to the contact, each a link to its rule; one that depends on the event is dashed. */
function ContactReachLine({
  rules,
  labels,
  ruleHref,
}: Readonly<{
  rules: readonly ContactReachRule[];
  labels: ContactTableLabels;
  ruleHref: (ruleId: string) => string;
}>) {
  if (rules.length === 0) {
    return (
      <p className="text-xs text-gray-400 dark:text-gray-500">
        {labels.card.reachesNone}
      </p>
    );
  }
  const shown = rules.slice(0, REACH_SHOWN);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-gray-500 dark:text-gray-400">
        {labels.card.reaches}
      </span>
      {shown.map((r) => (
        <Link
          key={r.ruleId}
          href={ruleHref(r.ruleId)}
          title={
            r.always ? r.name : `${r.name} · ${labels.card.dependsOnEvent}`
          }
          className={`max-w-[12rem] truncate rounded-full border px-2 py-0.5 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-900/30 ${
            r.always
              ? "border-blue-200 bg-blue-50/60 dark:border-blue-800 dark:bg-blue-900/20"
              : "border-dashed border-blue-300 dark:border-blue-700"
          }`}
        >
          {r.name}
        </Link>
      ))}
      {rules.length > REACH_SHOWN && (
        <span
          className="text-gray-500 dark:text-gray-400"
          title={rules
            .slice(REACH_SHOWN)
            .map((r) => r.name)
            .join(", ")}
        >
          +{rules.length - REACH_SHOWN}
        </span>
      )}
    </div>
  );
}

export function ContactCard({
  contact,
  labels,
  onEdit,
  onRemove,
  badgesById,
  reach,
  ruleHref,
}: Readonly<{
  contact: BookContact;
  labels: ContactTableLabels;
  onEdit: (contact: BookContact) => void;
  onRemove: (id: string) => void;
  badgesById: ReadonlyMap<string, ContactBadge>;
  /** The rules that write to the contact; undefined while unknown. */
  reach?: readonly ContactReachRule[];
  ruleHref?: (ruleId: string) => string;
}>) {
  const badges = (contact.badgeIds ?? []).flatMap((id) => {
    const badge = badgesById.get(id);
    return badge ? [badge] : [];
  });
  const phone =
    contactMethodValue(contact, "phone") ||
    contactMethodValue(contact, "whatsapp");
  const subtitle = [contact.role, contact.position].filter(Boolean).join(" · ");
  const reachable = reachableByRules(contact);
  return (
    <div className="flex flex-col rounded-lg border border-gray-200 bg-white text-left transition hover:border-blue-400 hover:shadow-md dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-500">
      <div className="flex w-full items-start gap-3 px-4 pt-4">
        <InitialIdentifier name={contact.name || "?"} size={44} />
        <button
          type="button"
          className="min-w-0 flex-1 text-left focus:outline-none"
          onClick={() => onEdit(contact)}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold text-gray-900 hover:underline dark:text-white">
              {contact.name}
            </span>
            <KindTag contact={contact} labels={labels} />
            {contact.provisional && (
              <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                {labels.card.provisional}
              </span>
            )}
          </div>
          <div className="truncate text-xs text-gray-500 dark:text-gray-400">
            {subtitle || EMPTY_CELL}
          </div>
        </button>
        <RowMenu
          labels={labels}
          onEdit={() => onEdit(contact)}
          onRemove={() => onRemove(contact.id)}
        />
      </div>

      <div className="mt-3 flex flex-col gap-1.5 px-4">
        {(contact.company || contact.companyRut) && (
          <CardLine
            icon={HiOutlineOfficeBuilding}
            label={labels.columns.company}
          >
            {contact.company}
            {contact.companyRut && (
              <span className="ml-1.5 font-mono text-gray-400 dark:text-gray-500">
                {contact.companyRut}
              </span>
            )}
          </CardLine>
        )}
        {contact.rut && (
          <CardLine icon={HiOutlineIdentification} label={labels.card.rut}>
            <span className="font-mono">{contact.rut}</span>
          </CardLine>
        )}
        {contact.email && (
          <CardLine icon={HiOutlineMail} label={labels.methodLabels.email}>
            {contact.email}
          </CardLine>
        )}
        {phone && (
          <CardLine icon={HiOutlinePhone} label={labels.methodLabels.phone}>
            {formatChileanPhone(phone)}
          </CardLine>
        )}
      </div>

      {contact.description && (
        <p className="mt-3 line-clamp-2 px-4 text-xs text-gray-500 dark:text-gray-400">
          {contact.description}
        </p>
      )}

      {badges.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 px-4 text-xs">
          {badges.map((b) => (
            <span key={b.id} className={BADGE_CLASS}>
              {b.name}
            </span>
          ))}
        </div>
      )}
      {reach && ruleHref && (
        <div className="mt-3 px-4">
          <ContactReachLine rules={reach} labels={labels} ruleHref={ruleHref} />
        </div>
      )}
      {/* Keeps the footers of a row of cards on one line. */}
      <div className="min-h-4 flex-1" />
      <div className="flex w-full items-center gap-2 border-t border-gray-100 px-4 py-2.5 dark:border-gray-700/60">
        <ContactMethods contact={contact} labels={labels} />
        {!reachable && (
          <div className="ml-auto">
            <HoverTooltip content={labels.card.unreachable}>
              <span className="flex items-center text-amber-500">
                <HiExclamation
                  aria-label={labels.card.unreachable}
                  className="h-4 w-4"
                />
              </span>
            </HoverTooltip>
          </div>
        )}
      </div>
    </div>
  );
}
