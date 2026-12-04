"use client";

import Link from "next/link";
import { LynxMark } from "@modulariot/ui/brand/logo";
import DomainLogo from "@/features/branding/domain-logo";
import { useUserSite } from "@/features/common/providers/client-api.provider";

interface ClientLogoProps {
  /** The domain's logos, fetched on the server: shown until the site's load. */
  readonly initialLogo?: string | null;
  readonly initialLogoDark?: string | null;
  readonly alt: string;
}

interface HeaderBrandProps extends ClientLogoProps {
  /** Coordinador shows the client's logo; ModularIoT always shows the owl. */
  readonly isClientBranded: boolean;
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
 * The user's site logo, else the domain's, else the owl. With a logo for one
 * theme only, both themes show it. A square logo fills the sidebar rail's width
 * exactly (12 + 32 + 11 + the cell's 1px border = 56px); a wider one expands
 * the cell.
 */
function ClientLogo({ initialLogo, initialLogoDark, alt }: ClientLogoProps) {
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

/** The header's brand from lg up: the owl or the client's logo, never both. */
export function HeaderBrand({
  isClientBranded,
  ...logo
}: Readonly<HeaderBrandProps>) {
  return isClientBranded ? <ClientLogo {...logo} /> : <Owl />;
}
