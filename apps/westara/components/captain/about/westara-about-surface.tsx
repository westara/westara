"use client";

import { Dialog } from "@base-ui/react/dialog";
import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { ChevronDown, ExternalLink, XIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  useState,
} from "react";

import { CaptainMark } from "@/components/captain/captain-mark";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAppLegalPageHrefs } from "@/hooks/use-app-legal-hrefs";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  buildWestaraAboutCopyPayload,
  formatWestaraCopyright,
  WESTARA_ABOUT_LEGAL_LINKS,
  WESTARA_SOFTWARE_NAME,
  type WestaraAboutLegalLinkId,
} from "@/lib/captain/about/westara-about-shared";
import { readWestaraBuildIdentity } from "@/lib/captain/about/westara-build-identity-public";
import {
  isOssSourceLinkEnabled,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type WestaraAboutSurfaceProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const TITLE_CLASS =
  "mt-3 text-center text-[1.0625rem] font-semibold leading-snug tracking-tight text-foreground";

const VERSION_CLASS = "mt-1 text-center font-mono tabular-nums";

type CloseProps = ComponentProps<typeof Dialog.Close>;

function AboutClose({
  label,
  Close,
  className,
}: {
  label: string;
  Close: ComponentType<CloseProps>;
  className?: string;
}) {
  return (
    <Close
      data-testid="westara-about-close"
      render={
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "captain-sheet-dismiss captain-touch absolute top-2 right-2 z-30",
            className,
          )}
        />
      }
    >
      <XIcon />
      <span className="sr-only">{label}</span>
    </Close>
  );
}

export function WestaraAboutSurface({
  open,
  onOpenChange,
}: WestaraAboutSurfaceProps) {
  const isMobile = useIsMobile();
  const t = useTranslations("nav.userMenu.about");
  const tLegal = useTranslations("nav.legalFooter");
  const tCancel = useTranslations("kuendigen");
  const locale = useLocale();
  const legalHrefs = useAppLegalPageHrefs();
  const showsLegal = useShowsWestaraLegal();
  const identity = readWestaraBuildIdentity();
  const [licensesOpen, setLicensesOpen] = useState(false);
  const year = new Date().getFullYear();

  function handleOpenChange(next: boolean) {
    if (!next) setLicensesOpen(false);
    onOpenChange(next);
  }

  async function copyVersionInfo() {
    const payload = buildWestaraAboutCopyPayload({
      productVersion: WESTARA_PRODUCT_VERSION,
      buildLine: identity.line,
      userAgent: navigator.userAgent,
      device: isMobile ? "phone" : "desktop",
      locale,
      labels: {
        browser: t("browser"),
        device: t("device"),
        desktop: t("desktop"),
        phone: t("phone"),
        language: t("language"),
      },
    });
    try {
      await navigator.clipboard.writeText(payload);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  const rowClass = cn(
    "captain-focus-ring flex w-full items-center gap-2 border-t border-border/60 text-left text-foreground",
    isMobile ? "min-h-11 text-base" : "min-h-10 text-sm",
  );

  function legalLabel(id: WestaraAboutLegalLinkId): string {
    if (id === "imprint") return t("imprint");
    if (id === "privacy") return t("privacy");
    return t("terms");
  }

  function legalHref(id: WestaraAboutLegalLinkId): string {
    if (id === "imprint") return legalHrefs.imprintHref;
    if (id === "privacy") return legalHrefs.privacyHref;
    return legalHrefs.termsHref;
  }

  const versionBlock = (
    <>
      <span
        className="captain-type-meta block text-foreground"
        data-testid="westara-about-version"
      >
        {WESTARA_PRODUCT_VERSION}
      </span>
      <span
        className="captain-type-meta mt-0.5 block"
        data-testid="westara-about-build"
      >
        {identity.line}
      </span>
    </>
  );

  const card = (close: ReactNode, title: ReactNode, description: ReactNode) => (
    <div className={cn("relative px-5 pb-4", isMobile ? "pt-6" : "pt-3")}>
      {close}
      <div className="flex justify-center pt-1">
        <CaptainMark size={48} framed={false} title={WESTARA_SOFTWARE_NAME} />
      </div>
      {title}
      {description}
      <button
        type="button"
        className="captain-button captain-button-outline captain-touch mt-4 w-full"
        data-testid="westara-about-copy"
        onClick={() => void copyVersionInfo()}
      >
        {t("copyVersion")}
      </button>
      <div className="mt-4">
        {showsLegal ? (
          <>
            {WESTARA_ABOUT_LEGAL_LINKS.map((link) => (
              <a
                key={link.id}
                href={legalHref(link.id)}
                target="_blank"
                rel="noopener noreferrer"
                className={rowClass}
                data-testid={`westara-about-${link.id}`}
              >
                <span className="min-w-0 flex-1">
                  {legalLabel(link.id)}
                  <span className="sr-only"> ({tLegal("opensInNewTab")})</span>
                </span>
                <ExternalLink
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </a>
            ))}
            <Link
              href="/kuendigen"
              className={rowClass}
              data-testid="westara-about-cancel-contracts"
            >
              <span className="min-w-0 flex-1">
                {tCancel("cancelContractsHere")}
              </span>
            </Link>
          </>
        ) : null}
        {isOssSourceLinkEnabled() ? (
          <a
            href={WESTARA_SOURCE_CODE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={rowClass}
            data-testid="westara-about-source-code"
          >
            <span className="min-w-0 flex-1">
              {tLegal("sourceCode")}
              <span className="sr-only"> ({tLegal("opensInNewTab")})</span>
            </span>
            <ExternalLink
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden
            />
          </a>
        ) : null}

        <button
          type="button"
          className={rowClass}
          data-testid="westara-about-licenses"
          aria-expanded={licensesOpen}
          aria-controls="westara-about-licenses-panel"
          onClick={() => setLicensesOpen((openLicenses) => !openLicenses)}
        >
          <span className="min-w-0 flex-1">{t("licenses")}</span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-captain-whisper ease-captain-calm motion-reduce:transition-none",
              licensesOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        {licensesOpen ? (
          <div id="westara-about-licenses-panel" className="space-y-1 py-2">
            <p className="captain-type-meta">{t("licenseAgpl")}</p>
            <p className="captain-type-meta">{t("licenseInter")}</p>
            <p className="captain-type-meta">{t("licenseGeist")}</p>
            <p className="captain-type-meta">{t("licenseMore")}</p>
          </div>
        ) : null}
      </div>
      <p className="captain-type-meta mt-4 text-center">
        {formatWestaraCopyright(year)}
      </p>
    </div>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          dismiss="drag"
          showCloseButton={false}
          data-testid="westara-about"
          className="captain-sheet gap-0 overflow-y-auto rounded-t-2xl border-border/70 p-0"
        >
          {card(
            <AboutClose
              label={t("close")}
              Close={SheetClose}
              className="size-11"
            />,
            <SheetTitle className={TITLE_CLASS}>
              {WESTARA_SOFTWARE_NAME}
            </SheetTitle>,
            <SheetDescription className={VERSION_CLASS}>
              {versionBlock}
            </SheetDescription>,
          )}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop
          className={cn(
            "fixed inset-0 z-[60] bg-black/10 duration-captain-whisper ease-captain-calm",
            "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            "supports-backdrop-filter:backdrop-blur-xs motion-reduce:animate-none",
          )}
        />
        <Dialog.Popup
          data-testid="westara-about"
          className={cn(
            "fixed top-1/2 left-1/2 z-[60] w-[min(21rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2",
            "max-h-[min(40rem,calc(100dvh-2rem))] overflow-y-auto",
            "rounded-xl bg-popover text-popover-foreground shadow-[var(--shadow-elevated)] ring-1 ring-foreground/10 outline-none",
            "duration-captain-whisper ease-captain-calm",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
            "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            "motion-reduce:animate-none",
          )}
        >
          {card(
            <AboutClose
              label={t("close")}
              Close={Dialog.Close}
              className="size-10"
            />,
            <Dialog.Title className={TITLE_CLASS}>
              {WESTARA_SOFTWARE_NAME}
            </Dialog.Title>,
            <Dialog.Description className={VERSION_CLASS}>
              {versionBlock}
            </Dialog.Description>,
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
