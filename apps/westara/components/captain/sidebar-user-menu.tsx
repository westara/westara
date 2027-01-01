"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpCircle,
  ChevronsUpDown,
  LogOut,
  MonitorSmartphone,
  Settings,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AccountConnectionsMenu } from "@/components/captain/about/account-connections-menu";
import { AccountHelpMenu } from "@/components/captain/about/account-help-menu";
import { WestaraAboutSurface } from "@/components/captain/about/westara-about-surface";
import { WestaraChangelogSheet } from "@/components/captain/about/westara-changelog-sheet";
import { CaptainAvatar } from "@/components/captain/captain-avatar";
import { CaptainFocusToggle } from "@/components/captain/captain-focus-toggle";
import { CaptainLegalNav } from "@/components/captain/captain-legal-nav";
import { useFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import {
  clearAllReferralMenuFigureQueries,
  RecommendMenuFigure,
} from "@/components/captain/referral/recommend-menu-figure";
import { ThemeToggle } from "@/components/captain/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAppLegalPageHrefs } from "@/hooks/use-app-legal-hrefs";
import { useCalmHouseholdMenu } from "@/hooks/use-calm-household-menu";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-app-viewport";
import {
  clearAllCaptainAvatarQueries,
  useCaptainAvatarImage,
} from "@/hooks/use-captain-avatar";
import { useCaptainNav } from "@/hooks/use-captain-nav";
import { useDeployment, useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { useShellCopy } from "@/hooks/use-shell-copy";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { CAPTAIN_OPEN_ABOUT_EVENT } from "@/lib/captain/about/westara-about-shared";
import { openCaptainPwaInstall } from "@/lib/captain/core/pwa-install-shared";
import { partitionCaptainProfileMenu } from "@/lib/captain/nav/captain-nav";
import { CAPTAIN_OPEN_ACCOUNT_MENU_EVENT } from "@/lib/captain/profile/account-menu-shared";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

type CaptainSidebarUserMenuProps = {
  userEmail: string;
  userDisplayName?: string | null;
  /** Scopes avatar React Query cache (must not leak across accounts). */
  userId?: string | null;
  householdChrome?: HouseholdChromeSnapshot | null;
  isCollapsed?: boolean;
  /**
   * Phone: open account as a bottom sheet (captains bar only).
   * Sidebar stays dropdown-only so a single sheet owns mobile account chrome.
   */
  preferSheetOnMobile?: boolean;
  /**
   * Bar is the phone sheet. Rail is the desktop panel.
   * Only the visible surface listens for Über Westara.
   */
  surface?: "bar" | "rail";
};

const MENU_ITEM = "captain-sidebar-menu-item gap-2.5 text-sm text-foreground";

const SHEET_ITEM = cn(
  "captain-touch flex min-h-12 w-full items-center justify-start gap-3 rounded-xl px-3 py-3",
  "text-left text-base font-medium text-foreground transition-colors duration-150",
  "hover:bg-muted/50",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
);

const SHEET_SECTION_LABEL = cn("font-cta captain-type-label px-3", "pb-1.5");

/**
 * Account menu.
 * Phone bar: full sheet (settings, help, legal, install).
 * Desktop rail: panel to the right of the account row (`side="right"`), so it
 * uses full viewport height and avoids clipping narrow labels. Expanded mode
 * skips the duplicate name/email header already visible in the row beside it.
 * Datenschutz + Impressum sit in one quiet row above Sign out on both, so
 * they are two clicks away from every signed-in page.
 */
export function CaptainSidebarUserMenu({
  userEmail,
  userDisplayName,
  userId = null,
  householdChrome = null,
  isCollapsed = false,
  preferSheetOnMobile = false,
  surface = "rail",
}: CaptainSidebarUserMenuProps) {
  const runtime = useDeployment();
  const isMobile = useIsMobile();
  const useSheet = preferSheetOnMobile && isMobile;
  const ownsAbout = surface === "bar" ? isMobile : !isMobile;
  const shell = useShellCopy();
  const standalone = useCaptainStandaloneDisplay();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const feedback = useFeedbackSheet();
  const tUserMenu = useTranslations("nav.userMenu");
  const tLegal = useTranslations("nav.legalFooter");
  const legalHrefs = useAppLegalPageHrefs();
  const showsLegal = useShowsWestaraLegal();
  const householdCopy = useHouseholdCopy();
  const { captainProfileMenuNavItems } = useCaptainNav();
  const accountMenu = partitionCaptainProfileMenu(captainProfileMenuNavItems);
  const calm = useCalmHouseholdMenu(householdChrome);
  const tCalm = useTranslations("calmOnboarding.menu");
  const billingItem = accountMenu.primary.find((item) => item.id === "billing");
  // Calm menu: the rows people look for first stand right under the household.
  const leadingItems = calm
    ? [
        ...(calm.showUpgrade && billingItem
          ? [
              {
                id: "billing",
                href: billingItem.href,
                label: tCalm("upgrade"),
                icon: ArrowUpCircle,
                testId: "calm-menu-upgrade",
              },
            ]
          : []),
        {
          id: "profile",
          href: "/settings/profile",
          label: tUserMenu("settings"),
          icon: Settings,
          testId: "calm-menu-settings",
        },
        ...(calm.showInvite
          ? [
              {
                id: "invite",
                href: "/settings/household",
                label: tCalm("invite"),
                icon: UserPlus,
                testId: "calm-menu-invite",
              },
            ]
          : []),
      ]
    : [];
  const remainingItems = accountMenu.primary.filter(
    (item) => !leadingItems.some((lead) => lead.id === item.id),
  );
  const queryClient = useQueryClient();
  const { data: avatarImage } = useCaptainAvatarImage(userId);
  const displayName = resolveCaptainDisplayName({
    displayName: userDisplayName,
    email: userEmail,
  });
  const roleWhisper = householdChrome?.showRoleWhisper
    ? householdCopy.chrome.whisper(
        householdCopy.roleLabel(householdChrome.actorRole),
        householdChrome.householdName,
      )
    : null;

  const accountMenuAria = formatMessage(tUserMenu.raw("accountMenuAria"), {
    name: calm ? calm.householdName : displayName,
  });

  useEffect(() => {
    if (!useSheet) return;
    const onOpen = () => setSheetOpen(true);
    window.addEventListener(CAPTAIN_OPEN_ACCOUNT_MENU_EVENT, onOpen);
    return () =>
      window.removeEventListener(CAPTAIN_OPEN_ACCOUNT_MENU_EVENT, onOpen);
  }, [useSheet]);

  useEffect(() => {
    if (!ownsAbout) return;
    const onOpen = () => setAboutOpen(true);
    window.addEventListener(CAPTAIN_OPEN_ABOUT_EVENT, onOpen);
    return () => window.removeEventListener(CAPTAIN_OPEN_ABOUT_EVENT, onOpen);
  }, [ownsAbout]);

  const closeSheet = () => setSheetOpen(false);

  const openAbout = () => {
    setSheetOpen(false);
    setAboutOpen(true);
  };

  const openChangelog = () => {
    setSheetOpen(false);
    setChangelogOpen(true);
  };

  const openFeedbackFromAccount = () => {
    setSheetOpen(false);
    feedback.openFeedback();
  };

  const aboutSurface = (
    <>
      <WestaraAboutSurface open={aboutOpen} onOpenChange={setAboutOpen} />
      <WestaraChangelogSheet
        open={changelogOpen}
        onOpenChange={setChangelogOpen}
      />
    </>
  );

  const handleSignOut = () => {
    clearAllCaptainAvatarQueries(queryClient);
    clearAllReferralMenuFigureQueries(queryClient);
    void signOutCaptain();
  };

  const renderAvatar = () => (
    <CaptainAvatar
      email={userEmail}
      displayName={userDisplayName}
      image={avatarImage}
      size={isCollapsed || useSheet || calm ? "md" : "lg"}
    />
  );

  const renderIdentityHeader = () => (
    <div className="flex items-center gap-3">
      {renderAvatar()}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p
          className="truncate text-sm font-semibold leading-tight text-foreground"
          data-testid="captain-account-identity-name"
        >
          {calm?.isSharedHousehold ? calm.householdName : displayName}
        </p>
        <div className="flex min-w-0 items-center gap-1.5">
          <p
            className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
            data-testid={
              calm ? "calm-menu-email" : "captain-account-identity-detail"
            }
          >
            {userEmail}
          </p>
        </div>
        {calm && (useSheet || isCollapsed) ? (
          <p
            className="captain-type-meta mt-0.5 truncate text-muted-foreground"
            data-testid="captain-account-identity-detail"
          >
            {calm.summary}
          </p>
        ) : null}
        {roleWhisper ? (
          <p
            className="captain-type-meta mt-1 truncate text-muted-foreground"
            data-testid="household-role-whisper"
          >
            {calm && householdChrome
              ? householdCopy.roleLabel(householdChrome.actorRole)
              : roleWhisper}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (useSheet) {
    return (
      <>
        <button
          type="button"
          className={cn(
            /* Round like the photo inside it, same as the collapsed rail trigger. */
            "captain-button captain-button-outline mx-auto size-10 min-h-10 overflow-hidden rounded-full p-0",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--captain-gold)]/30",
            sheetOpen &&
              "border-[var(--captain-gold)]/35 shadow-[0_0_0_1px_color-mix(in_srgb,var(--captain-gold)_18%,transparent),var(--shadow-soft)]",
          )}
          aria-label={accountMenuAria}
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          onClick={() => setSheetOpen(true)}
        >
          {renderAvatar()}
        </button>

        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            dismiss="drag"
            className={cn(
              "captain-sheet captain-account-menu flex max-h-[min(92dvh,44rem)] flex-col gap-0 overflow-hidden p-0",
              "rounded-t-2xl border-border/70 md:hidden",
            )}
            showCloseButton
          >
            {/* Close is 2.75rem at a 0.75rem inset. 4.75rem keeps Lab off that well. */}
            <SheetHeader className="shrink-0 space-y-0 border-b border-border/50 px-4 pt-7 pb-3.5 pr-[4.75rem] text-left">
              <SheetTitle className="sr-only">
                {tUserMenu("settings")}
              </SheetTitle>
              <SheetDescription className="sr-only">
                {accountMenuAria}
              </SheetDescription>
              {renderIdentityHeader()}
              {runtime.mode === "sovereign" ? (
                <p
                  className="mt-2 text-xs font-medium tracking-wide text-muted-foreground"
                  data-testid="captain-sovereign-deployment-badge"
                >
                  {tUserMenu("sovereignDeployment")}
                </p>
              ) : null}
            </SheetHeader>

            {/* Bottom safe-area: sheet content [data-side=bottom] in globals. */}
            <div className="min-h-0 flex-1 space-y-0 overflow-y-auto overscroll-contain px-2 py-3">
              {leadingItems.length > 0 ? (
                <ul className="mb-4 space-y-0.5 border-b border-border/50 px-1 pb-3">
                  {leadingItems.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className={SHEET_ITEM}
                        data-testid={item.testId}
                        onClick={closeSheet}
                      >
                        <item.icon className="size-[1.125rem] shrink-0 text-muted-foreground" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <section className="space-y-1.5 px-1 pb-4">
                <p className={SHEET_SECTION_LABEL}>{tUserMenu("appearance")}</p>
                <div className="px-1">
                  <ThemeToggle variant="sidebar" systemAsText />
                </div>
              </section>

              <section className="space-y-1.5 border-t border-border/50 px-1 pb-4 pt-4">
                <p className={SHEET_SECTION_LABEL}>{tUserMenu("appFocus")}</p>
                <div className="px-1">
                  <CaptainFocusToggle />
                </div>
              </section>

              <section className="space-y-1.5 border-t border-border/50 px-1 pb-4 pt-4">
                <p className={SHEET_SECTION_LABEL}>{tUserMenu("settings")}</p>
                <ul className="space-y-0.5">
                  {remainingItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          className={SHEET_ITEM}
                          data-testid={item.testId}
                          onClick={closeSheet}
                        >
                          <Icon className="size-[1.125rem] shrink-0 text-muted-foreground" />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                  <AccountConnectionsMenu
                    variant="sheet"
                    items={accountMenu.connections}
                    onNavigate={closeSheet}
                    menuItemClassName={MENU_ITEM}
                    sheetItemClassName={SHEET_ITEM}
                    sheetLabelClassName={SHEET_SECTION_LABEL}
                  />
                  {accountMenu.support.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          className={SHEET_ITEM}
                          data-testid={item.testId}
                          onClick={closeSheet}
                        >
                          <Icon className="size-[1.125rem] shrink-0 text-muted-foreground" />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {!standalone ? (
                  <button
                    type="button"
                    className={SHEET_ITEM}
                    data-testid="captain-account-menu-pwa-install"
                    onClick={() => {
                      closeSheet();
                      openCaptainPwaInstall();
                    }}
                  >
                    <MonitorSmartphone className="size-[1.125rem] shrink-0 text-muted-foreground" />
                    <span>{shell.pwa.profile.title}</span>
                  </button>
                ) : null}
                {accountMenu.recommend.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className={SHEET_ITEM}
                      data-testid={item.testId}
                      onClick={closeSheet}
                    >
                      <Icon className="size-[1.125rem] shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">
                        {item.label}
                      </span>
                      <RecommendMenuFigure active={sheetOpen} userId={userId} />
                    </Link>
                  );
                })}
              </section>

              <AccountHelpMenu
                variant="sheet"
                onFeedback={openFeedbackFromAccount}
                onAbout={openAbout}
                onWhatsNew={openChangelog}
                onNavigate={closeSheet}
              />

              <section className="border-t border-border/50 px-1 pt-3">
                <CaptainLegalNav className="px-2 pb-1" />
                <button
                  type="button"
                  className={SHEET_ITEM}
                  data-testid="captain-account-menu-sign-out"
                  onClick={() => {
                    closeSheet();
                    handleSignOut();
                  }}
                >
                  <LogOut className="size-[1.125rem] shrink-0 text-muted-foreground" />
                  <span>{tUserMenu("signOut")}</span>
                </button>
              </section>
            </div>
          </SheetContent>
        </Sheet>
        {aboutSurface}
      </>
    );
  }

  const menuContent = (
    <DropdownMenuContent
      side="right"
      align="end"
      sideOffset={8}
      collisionPadding={8}
      className={cn(
        "captain-sidebar-menu captain-account-menu captain-account-menu-panel z-50 w-72 overscroll-contain rounded-[calc(var(--radius)*1.4)] p-1.5",
        "border border-(--account-menu-edge) bg-(--account-menu-bg) shadow-(--account-menu-shadow) ring-0 backdrop-blur-none",
      )}
    >
      {calm ? (
        <>
          <div className="px-2.5 pt-2 pb-2.5">{renderIdentityHeader()}</div>
          <DropdownMenuSeparator className="bg-border/50" />
          {leadingItems.map((item) => (
            <DropdownMenuItem
              key={item.id}
              className={MENU_ITEM}
              render={<Link href={item.href} />}
              data-testid={item.testId}
            >
              <item.icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator className="bg-border/50" />
        </>
      ) : isCollapsed || roleWhisper ? (
        <>
          <div className="px-2.5 py-1.5">
            {isCollapsed ? (
              <>
                <p
                  className="truncate text-sm font-semibold leading-tight text-foreground"
                  data-testid="captain-account-identity-name"
                >
                  {displayName}
                </p>
                <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {userEmail}
                  </p>
                </div>
              </>
            ) : null}
            {roleWhisper ? (
              <p
                className={cn(
                  "captain-type-meta truncate text-muted-foreground",
                  isCollapsed && "mt-1",
                )}
                data-testid="household-role-whisper"
              >
                {roleWhisper}
              </p>
            ) : null}
            {isCollapsed && runtime.mode === "sovereign" ? (
              <p
                className="mt-1 text-xs font-medium tracking-wide text-muted-foreground"
                data-testid="captain-sovereign-deployment-badge"
              >
                {tUserMenu("sovereignDeployment")}
              </p>
            ) : null}
          </div>

          <DropdownMenuSeparator className="bg-border/50" />
        </>
      ) : null}

      <div className="space-y-2 px-2.5 py-2">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <p className="captain-type-meta min-w-0 hyphens-auto break-words text-muted-foreground">
            {tUserMenu("appearance")}
          </p>
          <ThemeToggle
            variant="sidebar"
            iconsOnly
            className="captain-account-segment captain-account-theme captain-account-theme--icons w-[calc(6.5rem+2px)]"
          />
        </div>
        <div className="space-y-1">
          <p className="captain-type-meta text-muted-foreground">
            {tUserMenu("appFocus")}
          </p>
          <CaptainFocusToggle className="captain-account-segment" />
        </div>
      </div>

      <DropdownMenuSeparator className="bg-border/50" />

      {remainingItems.map((item) => {
        const Icon = item.icon;
        return (
          <DropdownMenuItem
            key={item.id}
            className={MENU_ITEM}
            render={<Link href={item.href} />}
            data-testid={item.testId}
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
          </DropdownMenuItem>
        );
      })}
      <AccountConnectionsMenu
        variant="dropdown"
        items={accountMenu.connections}
        menuItemClassName={MENU_ITEM}
        sheetItemClassName={SHEET_ITEM}
        sheetLabelClassName={SHEET_SECTION_LABEL}
      />
      {accountMenu.support.map((item) => {
        const Icon = item.icon;
        return (
          <DropdownMenuItem
            key={item.id}
            className={MENU_ITEM}
            render={<Link href={item.href} />}
            data-testid={item.testId}
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
          </DropdownMenuItem>
        );
      })}
      {!standalone ? (
        <DropdownMenuItem
          className={MENU_ITEM}
          data-testid="captain-account-menu-pwa-install"
          onClick={() => openCaptainPwaInstall()}
        >
          <MonitorSmartphone className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            {shell.pwa.profile.title}
          </span>
        </DropdownMenuItem>
      ) : null}
      {accountMenu.recommend.map((item) => {
        const Icon = item.icon;
        return (
          <DropdownMenuItem
            key={item.id}
            className={MENU_ITEM}
            render={<Link href={item.href} />}
            data-testid={item.testId}
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <RecommendMenuFigure active={menuOpen} userId={userId} />
          </DropdownMenuItem>
        );
      })}

      <DropdownMenuSeparator className="bg-border/50" />

      {/* The calm sidebar has its own help menu beside this one. */}
      {calm ? null : (
        <>
          <AccountHelpMenu
            variant="dropdown"
            onFeedback={openFeedbackFromAccount}
            onAbout={openAbout}
            onWhatsNew={openChangelog}
          />

          <DropdownMenuSeparator className="bg-border/50" />
        </>
      )}

      {showsLegal ? (
        <DropdownMenuGroup
          aria-label={tLegal("navAria")}
          className="flex items-center px-1"
          data-testid="captain-account-menu-legal"
        >
          {(
            [
              {
                id: "privacy",
                href: legalHrefs.privacyHref,
                label: tLegal("privacy"),
              },
              {
                id: "imprint",
                href: legalHrefs.imprintHref,
                label: tLegal("imprint"),
              },
              {
                id: "terms",
                href: legalHrefs.termsHref,
                label: tUserMenu("about.terms"),
              },
            ] as const
          ).map((link, index) => (
            <span key={link.id} className="flex items-center">
              {index > 0 ? (
                <span aria-hidden className="text-muted-foreground/60">
                  ·
                </span>
              ) : null}
              <DropdownMenuItem
                className="captain-type-meta min-h-8 rounded-md px-1.5 text-muted-foreground data-[highlighted]:text-foreground"
                render={
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
                data-testid={`captain-account-menu-${link.id}`}
              >
                {link.label}
                <span className="sr-only"> ({tLegal("opensInNewTab")})</span>
              </DropdownMenuItem>
            </span>
          ))}
        </DropdownMenuGroup>
      ) : null}

      <DropdownMenuItem
        className={MENU_ITEM}
        data-testid="captain-account-menu-sign-out"
        onClick={handleSignOut}
      >
        <LogOut className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{tUserMenu("signOut")}</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  const triggerFocus =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--captain-gold)]/30";

  if (isCollapsed) {
    return (
      <>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            className={cn(
              /* Match bar action hit (2.25rem); avoid mx-auto (skews flex gaps).
                 Round like the photo inside it, which it clips to its border. */
              "captain-button captain-button-outline size-9 min-h-9 overflow-hidden rounded-full p-0",
              triggerFocus,
            )}
            aria-label={accountMenuAria}
          >
            {renderAvatar()}
          </DropdownMenuTrigger>
          {menuContent}
        </DropdownMenu>
        {aboutSurface}
      </>
    );
  }

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          className={cn(
            "captain-sidebar-user-trigger group flex w-full min-w-0 items-center gap-2.5 px-[calc(var(--sidebar-pad-inline)+0.375rem)] py-1.5 text-left",
            triggerFocus,
          )}
          aria-label={accountMenuAria}
          aria-haspopup="menu"
        >
          {renderAvatar()}
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-semibold leading-tight text-foreground"
              data-testid="captain-account-identity-name"
            >
              {calm?.isSharedHousehold ? calm.householdName : displayName}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {calm ? calm.summary : userEmail}
            </p>
          </div>
          <ChevronsUpDown
            className="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground"
            aria-hidden
          />
        </DropdownMenuTrigger>
        {menuContent}
      </DropdownMenu>
      {aboutSurface}
    </>
  );
}
