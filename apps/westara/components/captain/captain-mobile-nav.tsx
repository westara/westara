"use client";

/**
 * Mobile bottom nav — primary habit loop only (Bridge, Accounts, Fleet, Spend).
 * The hamburger lists every sidebar link, including these four tabs.
 * Nested/overflow routes replace the hamburger with Back in CaptainsBar.
 *
 * Layout: icon + label centered in the content row. The home-indicator spacer
 * is CSS padding on `.captain-mobile-nav` (`--captain-mobile-home-inset`,
 * 42px on every iPhone portrait). Selected state is gold tint only — no
 * circle well. Planted paper, not glass.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import { useBridgeHomeHref } from "@/hooks/use-bridge-home-href";
import { useCaptainNav } from "@/hooks/use-captain-nav";
import { captainHapticTap } from "@/lib/captain/core/haptic-shared";
import { CAPTAIN_MOBILE_HOME_HREF } from "@/lib/captain/nav/captain-mobile-back-shared";
import { isCaptainNavActive } from "@/lib/captain/nav/captain-nav";
import { cn } from "@/lib/utils";

/** Mobile bottom nav — four primary destinations. */
export function CaptainMobileNav() {
  const pathname = usePathname();
  const tAria = useTranslations("nav.aria");
  const { captainMobileNav } = useCaptainNav();
  /**
   * Übersicht: the tab stays `/bridge` for its active state (both dashboards
   * light it) and links straight to the dashboard `/bridge` would open.
   */
  const bridgeHomeHref = useBridgeHomeHref();
  /** Columns track focus-filtered item count (e.g. household focus drops Fleet). */
  const tabCount = Math.max(captainMobileNav.length, 1);

  return (
    <nav
      className="captain-mobile-nav z-30 border-t border-border/30 bg-background md:hidden"
      aria-label={tAria("primaryNav")}
    >
      <ul
        className="captain-mobile-nav__list grid gap-0"
        style={{
          gridTemplateColumns: `repeat(${tabCount}, minmax(0, 1fr))`,
        }}
      >
        {captainMobileNav.map((item) => {
          const active = isCaptainNavActive(pathname, item);
          return (
            <li key={item.href} className="min-h-0">
              <Link
                href={
                  item.href === CAPTAIN_MOBILE_HOME_HREF
                    ? bridgeHomeHref
                    : item.href
                }
                aria-current={active ? "page" : undefined}
                onPointerDown={() => captainHapticTap()}
                className={cn(
                  "captain-mobile-nav__item captain-touch flex h-full min-h-11 flex-col items-center justify-center gap-0.5 px-0.5 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                  active && "captain-mobile-nav__item--active",
                )}
              >
                <CaptainNavGlyph
                  icon={item.icon}
                  active={active}
                  className={cn(
                    "captain-mobile-nav__icon size-6 shrink-0",
                    // Gold on the glyph — WebKit currentColor from <a> can paint black.
                    active && "text-[var(--captain-gold)]",
                  )}
                />
                <span className="captain-mobile-nav__label max-w-full truncate px-0.5">
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
