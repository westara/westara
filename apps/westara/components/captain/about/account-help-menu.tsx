"use client";

import {
  CircleHelp,
  Download,
  ExternalLink,
  Info,
  LifeBuoy,
  ListChecks,
  Mail,
  MessageCircle,
  Newspaper,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useDataExportDownload } from "@/hooks/use-data-export-download";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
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
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type AccountHelpMenuProps = {
  variant: "sheet" | "dropdown";
  onFeedback: () => void;
  onAbout: () => void;
  onWhatsNew: () => void;
  /** Sheet: close the account sheet when a row leaves it. */
  onNavigate?: () => void;
};

function UnreadDot({ label }: { label: string }) {
  return (
    <span
      className="size-1.5 shrink-0 rounded-full bg-[var(--captain-gold)]"
      role="img"
      aria-label={label}
      data-testid="captain-changelog-unread"
    />
  );
}

const MENU_ITEM = "captain-sidebar-menu-item gap-2.5 text-sm text-foreground";

const SHEET_ITEM = cn(
  "captain-touch flex min-h-12 w-full items-center justify-start gap-3 rounded-xl px-3 py-3",
  "text-left text-base font-medium text-foreground transition-colors duration-150",
  "hover:bg-muted/50",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
);

const SHEET_SECTION_LABEL = cn(
  "font-cta captain-type-label px-3 text-muted-foreground/80",
  "pb-1.5",
);

const ROW_ICON = "size-[1.125rem] shrink-0 text-muted-foreground";

/**
 * Support. Desktop is a flyout to the right, without Help & learn and
 * Feedback: the sidebar beside it shows both. Phone is plain rows with them,
 * no nested menu.
 */
export function AccountHelpMenu({
  variant,
  onFeedback,
  onAbout,
  onWhatsNew,
  onNavigate,
}: AccountHelpMenuProps) {
  const t = useTranslations("nav.userMenu");
  const tItems = useTranslations("nav.items");
  const router = useRouter();
  const familyWealth = useFamilyWealthCopy();
  const runtime = useOptionalDeploymentRuntime();
  const isSovereign = runtime?.mode === "sovereign";
  const calm = runtime?.calmOnboardingEnabled === true;
  const tExport = useTranslations("household.export");
  const downloadExport = useDataExportDownload();
  const showWhatsNew = !isSovereign;
  const showContact = !isSovereign;
  const unread = useChangelogUnread();
  const showDot = showWhatsNew && unread;

  function openSetup() {
    resumeActivationChecklist();
    window.dispatchEvent(new Event(BRIDGE_SETUP_OPEN_EVENT));
    onNavigate?.();
    router.push(BRIDGE_SETUP_HREF);
  }

  if (variant === "sheet") {
    return (
      <section
        className="space-y-1.5 border-t border-border/50 px-1 pt-4 pb-4"
        data-testid="captain-account-menu-help"
      >
        <p className={cn(SHEET_SECTION_LABEL, "flex items-center gap-2")}>
          <span>{t("helpSupport")}</span>
          {showDot ? <UnreadDot label={t("whatsNewUnread")} /> : null}
        </p>
        <ul className="space-y-0.5">
          <li>
            <button
              type="button"
              className={SHEET_ITEM}
              data-testid="captain-account-menu-view-setup"
              onClick={openSetup}
            >
              <ListChecks className={ROW_ICON} aria-hidden />
              <span className="min-w-0">
                {familyWealth.activationResumeCta}
              </span>
            </button>
          </li>
          {showWhatsNew ? (
            <li>
              <button
                type="button"
                className={SHEET_ITEM}
                data-testid="captain-account-menu-whats-new"
                onClick={() => {
                  onNavigate?.();
                  onWhatsNew();
                }}
              >
                <Newspaper className={ROW_ICON} aria-hidden />
                <span className="min-w-0">{t("whatsNew")}</span>
                {showDot ? (
                  <span className="ml-auto">
                    <UnreadDot label={t("whatsNewUnread")} />
                  </span>
                ) : null}
              </button>
            </li>
          ) : null}
          <li>
            <Link
              href={WESTARA_HELP_LEARN_HREF}
              className={SHEET_ITEM}
              data-testid="captain-account-menu-help-learn"
              onClick={onNavigate}
            >
              <CircleHelp className={ROW_ICON} aria-hidden />
              <span className="min-w-0">{tItems("helpFaq")}</span>
            </Link>
          </li>
          {showContact ? (
            <li>
              <Link
                href="/settings/kontakt"
                className={SHEET_ITEM}
                data-testid="captain-account-menu-help-contact"
                onClick={onNavigate}
              >
                <LifeBuoy className={ROW_ICON} aria-hidden />
                <span className="min-w-0">{tItems("helpContact")}</span>
              </Link>
            </li>
          ) : null}
          <li>
            {isSovereign ? (
              <a
                href={WESTARA_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={SHEET_ITEM}
                data-testid="captain-account-menu-report-issue"
                onClick={onNavigate}
              >
                <MessageCircle className={ROW_ICON} aria-hidden />
                <span className="min-w-0">{t("reportIssue")}</span>
                <ExternalLink
                  className="ml-auto size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </a>
            ) : (
              <button
                type="button"
                className={SHEET_ITEM}
                data-testid="captain-account-menu-feedback"
                onClick={onFeedback}
              >
                <MessageCircle className={ROW_ICON} aria-hidden />
                <span>{t("sendFeedback")}</span>
              </button>
            )}
          </li>
          {calm ? (
            <li>
              <button
                type="button"
                className={SHEET_ITEM}
                data-testid="calm-help-export"
                onClick={downloadExport}
              >
                <Download className={ROW_ICON} aria-hidden />
                <span>{tExport("download")}</span>
              </button>
            </li>
          ) : null}
          <li>
            <button
              type="button"
              className={SHEET_ITEM}
              data-testid="captain-account-menu-about"
              onClick={onAbout}
            >
              <Info className={ROW_ICON} aria-hidden />
              <span>{t("aboutWestara")}</span>
            </button>
          </li>
        </ul>
      </section>
    );
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className={cn(MENU_ITEM, "w-full")}
        data-testid="captain-account-menu-help"
      >
        <LifeBuoy className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">{t("support")}</span>
        {showDot ? <UnreadDot label={t("whatsNewUnread")} /> : null}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        side="right"
        sideOffset={8}
        align="start"
        className={cn(
          "captain-sidebar-menu captain-account-menu z-50 min-w-[13.75rem] rounded-[calc(var(--radius)*1.15)] p-1.5",
          "shadow-[var(--shadow-elevated)]",
        )}
        data-testid="captain-account-menu-help-flyout"
      >
        <DropdownMenuItem
          className={MENU_ITEM}
          data-testid="captain-account-menu-view-setup"
          onClick={openSetup}
        >
          <ListChecks className="size-4 shrink-0 text-muted-foreground" />
          {familyWealth.activationResumeCta}
        </DropdownMenuItem>
        {showWhatsNew ? (
          <DropdownMenuItem
            className={MENU_ITEM}
            data-testid="captain-account-menu-whats-new"
            onClick={onWhatsNew}
          >
            <Newspaper className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">{t("whatsNew")}</span>
            {showDot ? <UnreadDot label={t("whatsNewUnread")} /> : null}
          </DropdownMenuItem>
        ) : null}
        {showContact ? (
          <DropdownMenuItem
            className={MENU_ITEM}
            data-testid="captain-account-menu-help-contact"
            render={<Link href="/settings/kontakt" />}
          >
            <Mail className="size-4 shrink-0 text-muted-foreground" />
            {tItems("helpContact")}
          </DropdownMenuItem>
        ) : null}
        {isSovereign ? (
          <DropdownMenuItem
            className={MENU_ITEM}
            data-testid="captain-account-menu-report-issue"
            render={
              <a
                href={WESTARA_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <MessageCircle className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">{t("reportIssue")}</span>
            <ExternalLink
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden
            />
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className={MENU_ITEM}
          data-testid="captain-account-menu-about"
          onClick={onAbout}
        >
          <Info className="size-4 shrink-0 text-muted-foreground" />
          {t("aboutWestara")}
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
