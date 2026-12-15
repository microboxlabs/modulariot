"use client";

import Link from "next/link";
import { LynxMark } from "@modulariot/ui/brand/logo";
import DomainLogo from "@/features/branding/domain-logo";
import { useUserSite } from "@/features/common/providers/client-api.provider";

interface HeaderBrandProps {
  /** The domain's logos, fetched on the server: shown until the site's load. */
  readonly initialLogo?: string | null;
  readonly initialLogoDark?: string | null;
  readonly alt: string;
}

function Owl() {
  return (
    <Link
      href="/"
      aria-label="ModularIoT"
      className="hidden text-gray-900 lg:block dark:text-white"
    >
      <LynxMark className="h-8 w-8" />
    </Link>
  );
}

/**
 * The header's brand from lg up: the client's logo or the owl, never both. A
 * logo belongs to a domain, so a client only ever changes their own; the owl
 * is what a domain without one shows.
 *
 * The user's site logo comes first, then the domain's. With a logo for one
 * theme only, both themes show it. A square logo fills the sidebar rail's width
 * exactly (12 + 32 + 11 + the cell's 1px border = 56px); a wider one expands
 * the cell.
 */
export function HeaderBrand({
  initialLogo,
  initialLogoDark,
  alt,
}: HeaderBrandProps) {
  const { data, error, logoUrlLight, logoUrlDark } = useUserSite();
  const hasSiteLogo = Boolean(logoUrlLight ?? logoUrlDark);
  const light = hasSiteLogo ? logoUrlLight : initialLogo;
  const dark = hasSiteLogo ? logoUrlDark : initialLogoDark;
  const logo = light ?? dark;
  if (!logo) {
    // Empty while the site loads, so the owl doesn't flash before the logo.
    return data || error ? <Owl /> : null;
  }

  return (
    <Link
      href="/"
      data-testid="client-logo"
      className="hidden shrink-0 items-center pr-[11px] pl-3 lg:flex"
    >
      <DomainLogo
        logoUrl={logo}
        logoUrlDark={dark}
        className="h-8 w-auto max-w-33 object-contain"
        alt={alt}
      />
    </Link>
  );
}
