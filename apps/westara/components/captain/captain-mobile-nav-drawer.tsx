"use client";

/**
 * Mobile hamburger — the full sidebar list, including the four bottom tabs.
 * Opens from the top-bar menu on tab roots; habit destinations stay in the
 * bottom bar. Overflow/nested routes use Back in the bar instead.
 * Suche is the first row (phone has no header loop). Account / settings /
 * import live on the profile sheet (avatar), not here.
 */

import type { LucideIcon } from "lucide-react";
import { CircleHelp, Gauge, MessageCircle, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { CaptainLegalNav } from "@/components/captain/captain-legal-nav";
import { CaptainMark } from "@/components/captain/captain-mark";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import { useFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { NavHintsCallout } from "@/components/captain/nav-hints-callout";
import { ContractActionLinkList } from "@/components/legal/contract-action-links";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBridgeHomeHref } from "@/hooks/use-bridge-home-href";
import { useCaptainNav } from "@/hooks/use-captain-nav";
import { useNavHintForHref } from "@/hooks/use-nav-hint-for-href";
import { useNavHintsEligibility } from "@/hooks/use-nav-hints";
import {
  type CaptainNavGroup,
  isCaptainNavActiveInGroup,
} from "@/lib/captain/nav/captain-nav";
import { openCaptainAccountMenu } from "@/lib/captain/profile/account-menu-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

export type CaptainMobileNavDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onboardingCompletedAt?: string | null;
  /** Showcase and other is_demo households hide the lines under nav items. */
  demoHousehold?: boolean;
  hasOpsAccess?: boolean;
  /** When set, show Account row that opens the mobile profile sheet. */
  hasAccount?: boolean;
};

function DrawerNavLink({
  href,
  label,
  icon,
  active,
  navHint,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  navHint?: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "captain-touch flex min-h-11 gap-3 rounded-xl px-3 py-2 font-medium transition-colors",
        navHint ? "items-start" : "items-center",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
        active
          ? "bg-[var(--captain-gold)]/12 text-foreground"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center",
          navHint && "mt-0.5",
          active ? "text-[var(--captain-gold)]" : "text-muted-foreground",
        )}
        aria-hidden
      >
        <CaptainNavGlyph icon={icon} active={active} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug">{label}</span>
        {navHint ? (
          <span className="captain-type-meta mt-0.5 block font-normal text-muted-foreground">
            {navHint}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function DrawerNavSection({
  group,
  pathname,
  showNavHints,
  onNavigate,
  navHintForHref,
}: {
  group: CaptainNavGroup;
  pathname: string;
  showNavHints: boolean;
  onNavigate: () => void;
  navHintForHref: (href: string) => string | undefined;
}) {
  return (
    <section className="space-y-0.5">
      {group.label ? (
        <h3 className="font-cta captain-type-label px-3 pb-1 pt-1 text-muted-foreground/80">
          {group.label}
        </h3>
      ) : null}
      <ul className="space-y-0">
        {group.items.map((item) => {
          const Icon = item.icon;
          const active = isCaptainNavActiveInGroup(pathname, item, group);
          return (
            <li key={item.href}>
              <DrawerNavLink
                href={item.href}
                label={item.label}
                icon={Icon}
                active={active}
                navHint={showNavHints ? navHintForHref(item.href) : undefined}
                onNavigate={onNavigate}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function CaptainMobileNavDrawer({
  open,
  onOpenChange,
  onboardingCompletedAt = null,
  demoHousehold = false,
  hasOpsAccess = false,
  hasAccount = false,
}: CaptainMobileNavDrawerProps) {
  const pathname = usePathname();
  const { captainMobileMoreGroups } = useCaptainNav();
  /** The brand opens the dashboard `/bridge` would, without the hop. */
  const homeHref = useBridgeHomeHref();
  const showNavHints = useNavHintsEligibility(
    onboardingCompletedAt,
    demoHousehold,
  );
  const navHintForHref = useNavHintForHref();
  const tItems = useTranslations("nav.items");
  const tAria = useTranslations("nav.aria");
  const tFeedback = useTranslations("nav.feedback");
  const tMeta = useTranslations("metadata");
  const { openFeedback } = useFeedbackSheet();
  const deployment = useOptionalDeploymentRuntime();
  const showOpsNav = hasOpsAccess && deployment?.mode !== "sovereign";
  const close = () => onOpenChange(false);

  // Desktop uses the sidebar — drop open state when viewport hits md+.
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = () => {
      if (mq.matches) onOpenChange(false);
    };
    mq.addEventListener("change", onChange);
    if (mq.matches) onOpenChange(false);
    return () => mq.removeEventListener("change", onChange);
  }, [open, onOpenChange]);

  const brandAria = formatMessage(tMeta.raw("brandLinkAria"), {
    appTitle: tMeta("appTitle"),
    defaultTitle: tMeta("captainDefaultTitle"),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="captain-mobile-nav-drawer captain-sheet flex h-full w-[min(100vw-2.5rem,20rem)] max-w-sm flex-col gap-0 border-r border-border/70 bg-background p-0 md:hidden"
        showCloseButton
      >
        {/* Top/bottom safe-area: globals on [data-slot=sheet-content][data-side=left]. */}
        {/* px-2 + brand px-3 matches nav (px-2 + link px-3) so mark lines up with item icons. */}
        <SheetHeader className="shrink-0 space-y-0 border-b border-border/50 px-2 py-3.5 text-left">
          <div className="flex items-center pr-8">
            <Link
              href={homeHref}
              onClick={close}
              className="captain-touch flex min-w-0 items-end gap-1.5 rounded-lg px-3 outline-offset-2"
              aria-label={brandAria}
            >
              {/* 50% larger than base 32px; bare mark matches bar/sidebar. */}
              <CaptainMark size={48} framed={false} className="shrink-0" />
              {/* -translate-y: mark PNG has bottom padding; lift wordmark to glyph baseline. */}
              <div className="min-w-0 -translate-y-[11px]">
                <SheetTitle className="captain-wordmark truncate text-[1.375rem] leading-none">
                  {tMeta("appTitle")}
                </SheetTitle>
                {/* Description is sr-only — no visible “Navigate / Navigation” chrome. */}
                <SheetDescription className="sr-only">
                  {tAria("navigation")}
                </SheetDescription>
              </div>
            </Link>
          </div>
        </SheetHeader>

        <nav
          aria-label={tAria("navigation")}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-2 py-4"
        >
          {showNavHints ? (
            <div className="px-1">
              <NavHintsCallout eligible compact />
            </div>
          ) : null}

          {captainMobileMoreGroups.map((group) => (
            <DrawerNavSection
              key={group.id}
              group={group}
              pathname={pathname}
              showNavHints={showNavHints}
              navHintForHref={navHintForHref}
              onNavigate={close}
            />
          ))}

          <section className="space-y-0.5 border-t border-border/50 pt-3">
            <h3 className="font-cta captain-type-label px-3 pb-1 text-muted-foreground/80">
              {tItems("drawerMore")}
            </h3>
            <ul className="space-y-0">
              {hasAccount ? (
                <li>
                  <button
                    type="button"
                    data-testid="mobile-nav-drawer-account"
                    onClick={() => {
                      close();
                      // Let the drawer close animation settle before sheet opens.
                      window.setTimeout(() => openCaptainAccountMenu(), 120);
                    }}
                    className={cn(
                      "captain-touch flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 font-medium text-muted-foreground transition-colors",
                      "hover:bg-muted/50 hover:text-foreground",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                    )}
                  >
                    <span
                      className="inline-flex size-9 shrink-0 items-center justify-center text-muted-foreground"
                      aria-hidden
                    >
                      <UserRound className="size-[1.125rem]" />
                    </span>
                    <span className="text-base leading-snug">
                      {tItems("account")}
                    </span>
                  </button>
                </li>
              ) : null}
              <li>
                <DrawerNavLink
                  href="/help"
                  label={tItems("helpFaq")}
                  icon={CircleHelp}
                  active={pathname === "/help" || pathname.startsWith("/help/")}
                  onNavigate={close}
                />
              </li>
              {showOpsNav ? (
                <li>
                  <DrawerNavLink
                    href="/ops"
                    label={tItems("ops")}
                    icon={Gauge}
                    active={pathname === "/ops" || pathname.startsWith("/ops/")}
                    onNavigate={close}
                  />
                </li>
              ) : null}
              <li>
                <button
                  type="button"
                  data-testid="mobile-nav-drawer-feedback"
                  aria-label={tFeedback("ariaLabel")}
                  onClick={() => {
                    close();
                    openFeedback();
                  }}
                  className={cn(
                    "captain-touch flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 font-medium text-muted-foreground transition-colors",
                    "hover:bg-muted/50 hover:text-foreground",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
                  )}
                >
                  <span
                    className="inline-flex size-9 shrink-0 items-center justify-center text-muted-foreground"
                    aria-hidden
                  >
                    <MessageCircle className="size-[1.125rem]" />
                  </span>
                  <span className="text-base leading-snug">
                    {tItems("feedback")}
                  </span>
                </button>
              </li>
            </ul>
          </section>
          {/* § 312k / § 356a — always reachable in the logged-in shell. */}
          <ContractActionLinkList
            className="mt-4 space-y-1 border-t border-border/60 px-3 pt-3 text-sm"
            linkClassName="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          />
        </nav>
        <CaptainLegalNav className="shrink-0 border-t border-border/60 px-5 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]" />
      </SheetContent>
    </Sheet>
  );
}
