import Link from "next/link";

import { cn } from "@/lib/utils";

export type SettingsCrossNavLink = {
  href: string;
  label: string;
};

type SettingsCrossNavProps = {
  ariaLabel: string;
  links: SettingsCrossNavLink[];
  className?: string;
};

/** Shared class for in-settings text links (footer + inline CTAs). */
export const SETTINGS_CROSS_NAV_LINK_CLASS =
  "profile-settings-link captain-touch captain-focus-ring rounded-sm underline-offset-2 hover:text-foreground hover:underline";

/**
 * Bottom cross-links on settings surfaces (Profile · Household · Integrations · Billing).
 * One hairline + meta links so every settings page footer matches.
 */
export function SettingsCrossNav({
  ariaLabel,
  links,
  className,
}: SettingsCrossNavProps) {
  if (links.length === 0) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "flex flex-wrap gap-x-4 gap-y-2 border-t border-border/45 px-0.5 pt-5 captain-type-meta text-muted-foreground",
        className,
      )}
    >
      {links.map((link) => (
        <Link
          key={`${link.href}:${link.label}`}
          href={link.href}
          className={SETTINGS_CROSS_NAV_LINK_CLASS}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
