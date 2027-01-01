"use client";

import { getChangelogEntries } from "@captain/marketing-shared/changelog-shared";
import {
  ChevronRight,
  CircleHelp,
  Download,
  Ellipsis,
  ExternalLink,
  Info,
  ListChecks,
  Mail,
  MessageCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { WestaraChangelogSheet } from "@/components/captain/about/westara-changelog-sheet";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDataExportDownload } from "@/hooks/use-data-export-download";
import { useIsSovereign } from "@/hooks/use-deployment";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  CAPTAIN_OPEN_ABOUT_EVENT,
  WESTARA_HELP_LEARN_HREF,
  WESTARA_ISSUES_URL,
} from "@/lib/captain/about/westara-about-shared";
import { useChangelogUnread } from "@/lib/captain/about/westara-changelog-seen";
import {
  BRIDGE_SETUP_HREF,
  BRIDGE_SETUP_OPEN_EVENT,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { resumeActivationChecklist } from "@/lib/captain/bridge/bridge-activation-client-shared";
import { cn } from "@/lib/utils";

const MENU_ITEM = "captain-sidebar-menu-item gap-2.5 text-sm text-foreground";
const ICON = "size-4 shrink-0 text-muted-foreground";
const PANEL = cn(
  "captain-sidebar-menu captain-account-menu captain-account-menu-panel z-50 rounded-[calc(var(--radius)*1.4)] p-1.5",
  "border border-(--account-menu-edge) bg-(--account-menu-bg) shadow-(--account-menu-shadow) ring-0 backdrop-blur-none",
);
const NEWS_SHOWN = 2;

/**
 * Quiet help at the foot of the sidebar: help and contact first, everything
 * rarer under "More", and the latest updates below. Rows without a real page
 * (status, keyboard shortcuts) are left out.
 */
export function CalmHelpMenu({ isCollapsed }: { isCollapsed: boolean }) {
  const t = useTranslations("nav.userMenu");
  const tItems = useTranslations("nav.items");
  const tExport = useTranslations("household.export");
  const locale = useLocale();
  const router = useRouter();
  const familyWealth = useFamilyWealthCopy();
  const isSovereign = useIsSovereign();
  const downloadExport = useDataExportDownload();
  const unread = useChangelogUnread();
  const [newsOpen, setNewsOpen] = useState(false);
  const label = t("helpSupport");
  const news = isSovereign ? [] : getChangelogEntries(locale, NEWS_SHOWN);
  const showDot = news.length > 0 && unread;

  function openSetup() {
    resumeActivationChecklist();
    window.dispatchEvent(new Event(BRIDGE_SETUP_OPEN_EVENT));
    router.push(BRIDGE_SETUP_HREF);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-collapsed={isCollapsed ? "true" : undefined}
          data-testid="sidebar-help-menu"
          className={cn(
            "captain-sidebar-nav-item group relative flex text-left text-sm",
            "items-center text-muted-foreground hover:text-foreground",
            isCollapsed
              ? "mx-auto size-10 justify-center gap-0 px-0"
              : "gap-2.5 pr-1.5",
          )}
        >
          <span className="captain-sidebar-nav-icon inline-flex size-8 shrink-0 items-center justify-center text-muted-foreground">
            <CaptainNavGlyph icon={CircleHelp} />
          </span>
          <span
            className={
              isCollapsed
                ? "sr-only"
                : "min-w-0 flex-1 truncate text-sm font-medium"
            }
          >
            {label}
          </span>
          {showDot ? (
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full bg-[var(--captain-gold)]",
                isCollapsed && "absolute top-2 right-2",
              )}
              role="img"
              aria-label={t("whatsNewUnread")}
            />
          ) : null}
          {!isCollapsed ? (
            <ChevronRight
              className="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground"
              aria-hidden
            />
          ) : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          className={cn(PANEL, "w-72")}
          data-testid="calm-help-panel"
        >
          <DropdownMenuItem
            className={MENU_ITEM}
            render={<Link href={WESTARA_HELP_LEARN_HREF} />}
            data-testid="calm-help-learn"
          >
            <CircleHelp className={ICON} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{t("helpCenter")}</span>
          </DropdownMenuItem>
          {isSovereign ? (
            <DropdownMenuItem
              className={MENU_ITEM}
              data-testid="calm-help-report-issue"
              render={
                <a
                  href={WESTARA_ISSUES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <MessageCircle className={ICON} aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {t("reportIssue")}
              </span>
              <ExternalLink
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              className={MENU_ITEM}
              render={<Link href="/settings/kontakt" />}
              data-testid="calm-help-contact"
            >
              <Mail className={ICON} aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {tItems("helpContact")}
              </span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              className={cn(MENU_ITEM, "w-full")}
              data-testid="calm-help-more"
            >
              <Ellipsis className={ICON} aria-hidden />
              <span className="min-w-0 flex-1">{tItems("more")}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent
              side="right"
              sideOffset={8}
              align="start"
              className={cn(PANEL, "min-w-60")}
              data-testid="calm-help-more-panel"
            >
              <DropdownMenuItem
                className={MENU_ITEM}
                onClick={openSetup}
                data-testid="calm-help-setup"
              >
                <ListChecks className={ICON} aria-hidden />
                <span className="min-w-0 flex-1">
                  {familyWealth.activationResumeCta}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                className={MENU_ITEM}
                onClick={downloadExport}
                data-testid="calm-help-export"
              >
                <Download className={ICON} aria-hidden />
                <span className="min-w-0 flex-1">{tExport("download")}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-border/50" />
              <DropdownMenuItem
                className={MENU_ITEM}
                onClick={() =>
                  window.dispatchEvent(new Event(CAPTAIN_OPEN_ABOUT_EVENT))
                }
                data-testid="calm-help-about"
              >
                <Info className={ICON} aria-hidden />
                <span className="min-w-0 flex-1">{t("aboutWestara")}</span>
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {news.length > 0 ? (
            <>
              <DropdownMenuSeparator className="bg-border/50" />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="captain-type-meta flex items-center gap-2 px-2.5 pt-1.5 pb-1 font-normal text-muted-foreground">
                  {t("whatsNew")}
                </DropdownMenuLabel>
                {news.map((entry) => (
                  <DropdownMenuItem
                    key={entry.id}
                    className={MENU_ITEM}
                    onClick={() => setNewsOpen(true)}
                    data-testid="calm-help-news"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {entry.headline}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <WestaraChangelogSheet open={newsOpen} onOpenChange={setNewsOpen} />
    </>
  );
}
