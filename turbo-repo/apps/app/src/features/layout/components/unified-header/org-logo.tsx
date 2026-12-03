"use client";

import Link from "next/link";
import { twMerge } from "tailwind-merge";
import DomainLogo from "@/features/branding/domain-logo";
import { useUserSite } from "@/features/common/providers/client-api.provider";

interface OrgLogoProps {
  /** The domain's logos, fetched on the server: shown until the site's load. */
  readonly initialLogo?: string | null;
  readonly initialLogoDark?: string | null;
  readonly alt: string;
}

/**
 * The client's logo (e.g. Mintral), beside the owl and never instead of it. The
 * user's site logo comes first, then the domain's; nothing without either. A
 * site with a logo for one theme only shows it in that theme. Hidden below lg,
 * where the header has no room for it.
 */
export function OrgLogo({ initialLogo, initialLogoDark, alt }: OrgLogoProps) {
  const site = useUserSite();
  const hasSiteLogo = Boolean(site.logoUrlLight ?? site.logoUrlDark);
  const light = hasSiteLogo ? site.logoUrlLight : initialLogo;
  const dark = hasSiteLogo ? site.logoUrlDark : (initialLogoDark ?? light);
  const logo = light ?? dark;
  if (!logo) return null;

  return (
    <Link
      href="/"
      data-testid="org-logo"
      className={twMerge(
        "mr-2 hidden shrink-0 items-center border-r border-gray-200 pr-4 dark:border-gray-700",
        light && "lg:flex",
        dark ? "lg:dark:flex" : "lg:dark:hidden"
      )}
    >
      <DomainLogo
        logoUrl={logo}
        logoUrlDark={dark}
        className="h-7 w-auto max-w-[140px] object-contain"
        alt={alt}
      />
    </Link>
  );
}
