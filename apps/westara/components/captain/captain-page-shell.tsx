import type { ReactNode } from "react";

import { CaptainPageInfoTip } from "@/components/captain/captain-page-info-tip";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type CaptainPageShellProps = {
  /**
   * Quiet gold label above the H1. Product pages ignore it — the sidebar
   * already says whose book this is. Übersicht (`rhythm="bridge"`) does not
   * pass one.
   */
  eyebrow?: string;
  title: string;
  /** Shorter H1 on phones; full `title` stays the accessible name. */
  titleCompact?: string;
  /** Optional chip next to H1 (e.g. household person). */
  titleBadge?: ReactNode;
  /**
   * Period under the H1 (`Oktober 2026`), as text or as its own control.
   * Product band only. The H1 stays the page name.
   */
  scope?: ReactNode;
  description?: string;
  /**
   * ⓘ beside the title. When set, it stays even if the subline is visible.
   * Omit to keep the old compact behaviour (description becomes the tip).
   */
  infoTip?: string;
  children?: ReactNode;
  className?: string;
  /** Wider layout for data-heavy pages (accounts, fleet tables) */
  wide?: boolean;
  /** Primary actions (CTA, overflow menu) on the title row */
  actions?: ReactNode;
  /**
   * Status line. Product pages place it in the actions cluster.
   * Übersicht keeps it under the title.
   */
  meta?: ReactNode;
  /**
   * Tighter header padding. By default also hides the description behind an
   * info tip — set `showDescription` to keep the subtitle visible.
   */
  compact?: boolean;
  /** Paint `description` as a subtitle even when `compact` is on. */
  showDescription?: boolean;
  /** Extra classes on the subtitle (e.g. `hidden md:block` to keep it desktop-only). */
  descriptionClassName?: string;
  /** Extra classes on the H1 (e.g. phone sr-only when the hero is the title). */
  titleClassName?: string;
  /** Extra classes on the info-tip wrapper (e.g. `max-md:hidden`). */
  infoTipClassName?: string;
  /**
   * `bridge` keeps the Übersicht header exactly as it is.
   * Every other page uses the shared band.
   */
  rhythm?: "product" | "bridge";
};

/**
 * Page chrome inside `<main>`: title, optional subline, actions on the title row.
 * Product pages share one band. Übersicht passes `rhythm="bridge"` and keeps
 * its own header. No decorative section icon.
 */
export function CaptainPageShell({
  eyebrow,
  title,
  titleCompact,
  titleBadge,
  scope,
  description,
  infoTip,
  children,
  className,
  wide = false,
  actions,
  meta,
  compact = false,
  showDescription = false,
  descriptionClassName,
  titleClassName,
  infoTipClassName,
  rhythm = "product",
}: CaptainPageShellProps) {
  const product = rhythm !== "bridge";
  const showEyebrow = !product && Boolean(eyebrow?.trim());
  const descriptionVisible =
    Boolean(description) && (!compact || showDescription);
  const scopeText = product && typeof scope === "string" ? scope.trim() : "";
  const scopeControl = product && typeof scope !== "string" ? scope : null;
  const explicitTip = infoTip?.trim() ?? "";
  const descriptionAsTip = Boolean(
    !explicitTip && compact && description && !showDescription,
  );
  const tipText = explicitTip || (descriptionAsTip ? description : "");
  /** Bridge only — product subline gap is the band row-gap token. */
  const titleStackGap = compact ? "mt-1 sm:mt-0.5" : "mt-1.5 sm:mt-1";
  const showActions = Boolean(actions) || (product && Boolean(meta));

  return (
    <div
      className={cn(
        /* Vertical air: .captain-page gap + .captain-page-header padding (globals). */
        "captain-page fleet-atmosphere",
        !wide && "captain-page-constrained",
        className,
      )}
    >
      <header
        className={cn(
          "fleet-stagger captain-page-header",
          compact && "captain-page-header--compact",
          showEyebrow && "captain-page-header--eyebrow",
          product && "captain-page-header--band",
        )}
      >
        {/*
          Title row left · actions on that same row.
          A subline, when present, is the second row across the header.
        */}
        <div
          className={cn(
            "captain-page-header__row",
            product &&
              descriptionVisible &&
              "captain-page-header__row--subline",
          )}
        >
          <div className="captain-page-header__titles min-w-0 flex-1">
            {showEyebrow ? (
              <p className="captain-type-label text-[var(--captain-gold-dim)]">
                {eyebrow}
              </p>
            ) : null}
            <div className={cn(showEyebrow && "mt-2 sm:mt-1.5")}>
              <div
                className={cn(
                  "flex min-w-0 flex-wrap items-center",
                  product
                    ? "captain-page-header__title-line"
                    : "captain-page-header__title-line--bridge gap-x-2.5 gap-y-1",
                )}
              >
                <h1
                  className={cn(
                    "captain-heading text-foreground",
                    product
                      ? "captain-page-header__heading font-[family-name:var(--font-captain-display)] font-semibold tracking-tight"
                      : "captain-page-header__heading--bridge text-[1.5rem] sm:text-[1.75rem]",
                    titleClassName,
                  )}
                  aria-label={title}
                >
                  {titleCompact ? (
                    <>
                      <span className="sm:hidden">{titleCompact}</span>
                      <span className="hidden sm:inline">{title}</span>
                    </>
                  ) : (
                    title
                  )}
                </h1>
                {product && tipText ? (
                  <span
                    className={cn(
                      "captain-page-header__info",
                      infoTipClassName,
                    )}
                  >
                    <CaptainPageInfoTip text={tipText} />
                  </span>
                ) : null}
                {titleBadge}
                {!product && tipText ? (
                  <span className={infoTipClassName}>
                    <CaptainPageInfoTip text={tipText} />
                  </span>
                ) : null}
              </div>
              {scopeText ? (
                <p
                  className="captain-page-header__scope"
                  data-testid="page-period-scope"
                >
                  {scopeText}
                </p>
              ) : null}
              {scopeControl ? (
                <div className="min-w-0" data-testid="page-period-scope">
                  {scopeControl}
                </div>
              ) : null}
              {descriptionVisible && !product ? (
                <p
                  className={cn(
                    "max-w-2xl text-muted-foreground",
                    titleStackGap,
                    compact
                      ? "text-[0.9375rem] leading-relaxed md:text-xs md:leading-snug"
                      : "line-clamp-2 text-[0.9375rem] leading-relaxed sm:text-sm",
                    descriptionClassName,
                  )}
                >
                  {description}
                </p>
              ) : null}
              {!product && meta ? (
                <div className={cn("captain-page-header__meta", titleStackGap)}>
                  {meta}
                </div>
              ) : null}
            </div>
          </div>
          {descriptionVisible && product ? (
            <p
              className={cn(
                "captain-page-header__subline max-w-2xl text-muted-foreground",
                compact
                  ? "text-[0.9375rem] leading-relaxed md:text-xs md:leading-snug"
                  : "text-[0.9375rem] leading-relaxed sm:text-sm",
                descriptionClassName,
              )}
            >
              {description}
            </p>
          ) : null}
          {showActions ? (
            <div className="captain-page-header__actions">
              {product && meta ? (
                <div className="captain-page-header__sync">{meta}</div>
              ) : null}
              {actions}
            </div>
          ) : null}
        </div>
      </header>

      <div className="captain-page-body fleet-stagger space-y-3 md:space-y-4">
        {children ?? (
          <Card className="fleet-command-panel border-card-line/70 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="font-[family-name:var(--font-captain-display)] text-lg">
                Coming aboard soon
              </CardTitle>
              <CardDescription>
                This module is on the roadmap. Your imported data is already in
                Neon — this view will light up when the phase ships.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Need it sooner? Prioritize in the phase plan or continue with
                Bridge, Fleet, Radar, and Activity in the meantime.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
