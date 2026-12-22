"use client";

import {
  estimateHelpReading,
  parseHelpAnswerBlocks,
  splitHelpInlineBold,
} from "@captain/marketing-shared/help-content-shared";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  type LucideIcon,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Illustration } from "@/components/captain/illustration";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import {
  type HelpContentResource,
  isHelpResourceExternal,
} from "@/lib/captain/core/help-faq-loader";
import type { HelpFaqItem } from "@/lib/captain/core/help-shared";
import { HELP_COLLECTION_ICONS } from "@/lib/captain/help/help-collection-icons-shared";
import {
  helpArticleArt,
  helpSectionArt,
} from "@/lib/captain/help/help-illustrations-shared";
import { helpUsefulSessionStorageKey } from "@/lib/captain/help/help-useful-shared";

/**
 * Topic cards use the round learn tile. The desktop rail stays Lucide.
 * A topic header shows its tile once. Home does not pick a single scene.
 */

export function collectionIcon(sectionId: string): LucideIcon {
  return (
    HELP_COLLECTION_ICONS[sectionId as keyof typeof HELP_COLLECTION_ICONS] ??
    BookOpen
  );
}

/** Round learn art on every topic card. Neutral disc when no SVG exists. */
export function HelpCollectionMark({ sectionId }: { sectionId: string }) {
  return <Illustration name={helpSectionArt(sectionId) ?? "placeholder"} />;
}

/** Still picture at the top of a topic that has a learn tile. */
export function HelpTopicArt({ sectionId }: { sectionId: string }) {
  const art = helpSectionArt(sectionId);
  if (!art) return null;
  return <Illustration name={art} className="size-20" />;
}

/**
 * Same empty picture as Sparziele with no goal. Help keeps it on the article.
 */
export function HelpArticleArt({ itemId }: { itemId: string }) {
  const art = helpArticleArt(itemId);
  if (itemId === "household-savings-goals") {
    return (
      <div className="flex flex-col items-center gap-3">
        <Illustration name="no-goals" />
        {art ? <Illustration name={art} className="size-16" /> : null}
      </div>
    );
  }
  if (!art) return null;
  return <Illustration name={art} className="size-20" />;
}

export function HelpSearchEmpty({
  title,
  hint,
  clearLabel,
  browseLabel,
  onClear,
  onBrowse,
  contactLabel,
  onContact,
  contactHref,
}: {
  title: string;
  hint: string;
  clearLabel: string;
  browseLabel: string;
  onClear: () => void;
  onBrowse: () => void;
  contactLabel?: string;
  onContact?: () => void;
  contactHref?: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border/60 bg-card/20 px-4 py-12 text-center">
      <Illustration name="search-no-results" className="mb-4" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
        {hint}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onBrowse}
          className="captain-focus-ring captain-touch inline-flex h-11 items-center captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
        >
          {browseLabel}
        </button>
        {onContact ? (
          <button
            type="button"
            onClick={onContact}
            className="captain-focus-ring captain-touch inline-flex h-11 items-center captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {contactLabel}
          </button>
        ) : contactHref && contactLabel ? (
          <a
            href={contactHref}
            className="captain-focus-ring captain-touch inline-flex h-11 items-center captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {contactLabel}
          </a>
        ) : null}
        <button
          type="button"
          onClick={onClear}
          className="captain-focus-ring captain-touch inline-flex h-11 items-center captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {clearLabel}
        </button>
      </div>
    </div>
  );
}

/** Localized reading meta for guide lists + article chrome. */
export function helpReadingLabel(
  answer: string,
  t: (key: string, values?: Record<string, number>) => string,
): string {
  const estimate = estimateHelpReading(answer);
  if (estimate.kind === "quick") return t("articleMinReadQuick");
  return t("articleMinRead", { minutes: estimate.minutes });
}

/** Neighbor index for sequential blättern (topics or guides). */
export function neighborsAt<T>(
  list: T[],
  index: number,
): {
  prev: T | null;
  next: T | null;
  current: number;
  total: number;
} {
  return {
    prev: index > 0 ? (list[index - 1] ?? null) : null,
    next:
      index >= 0 && index < list.length - 1 ? (list[index + 1] ?? null) : null,
    current: index >= 0 ? index + 1 : 0,
    total: list.length,
  };
}

/** Stable React keys for hand-authored FAQ lines (dedupe identical rows). */
function helpAnswerKeys(prefix: string, texts: string[]): string[] {
  const seen = new Map<string, number>();
  return texts.map((text) => {
    const base = `${prefix}:${text.slice(0, 64)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

/** Render FAQ answer paragraphs + lists with quiet inline **bold**. */
export function HelpAnswerBody({ answer }: { answer: string }) {
  const blocks = parseHelpAnswerBlocks(answer);
  const blockKeys = helpAnswerKeys(
    "block",
    blocks.map((b) =>
      b.type === "paragraph" || b.type === "heading"
        ? b.text
        : b.type === "table"
          ? b.rows
              .map((row) => `${row.action}\u0001${row.credits}`)
              .join("\u0002")
          : b.items.join("\u0001"),
    ),
  );
  return (
    <div className="help-answer">
      {blocks.map((block, blockIndex) => {
        const blockKey = blockKeys[blockIndex] ?? `block:${blockIndex}`;
        if (block.type === "heading") {
          return (
            <h3 key={blockKey} className="help-answer__h">
              {block.text}
            </h3>
          );
        }
        if (block.type === "paragraph") {
          return (
            <p
              key={blockKey}
              className="help-answer__p text-[0.9375rem] leading-relaxed text-pretty"
            >
              {renderHelpInline(block.text)}
            </p>
          );
        }
        if (block.type === "table") {
          return (
            <table key={blockKey} className="help-answer-table">
              <tbody>
                {block.rows.map((row) => (
                  <tr key={`${blockKey}:${row.action}`}>
                    <th scope="row">{renderHelpInline(row.action)}</th>
                    <td>{row.credits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
        const itemKeys = helpAnswerKeys(blockKey, block.items);
        if (block.type === "ul") {
          return (
            <ul
              key={blockKey}
              className="help-answer-list help-answer-list--ul"
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemKeys[itemIndex] ?? item}>
                  {renderHelpInline(item)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <ol key={blockKey} className="help-answer-list help-answer-list--ol">
            {block.items.map((item, itemIndex) => (
              <li key={itemKeys[itemIndex] ?? item}>
                {renderHelpInline(item)}
              </li>
            ))}
          </ol>
        );
      })}
    </div>
  );
}

function renderHelpInline(text: string): ReactNode {
  return splitHelpInlineBold(text).map((seg) =>
    seg.type === "bold" ? (
      <strong key={`b:${seg.value}`} className="font-medium text-foreground">
        {seg.value}
      </strong>
    ) : (
      <span key={`t:${seg.value}`}>{seg.value}</span>
    ),
  );
}

export function normalizeQuery(value: string) {
  return value.trim().toLowerCase();
}

/** Build shareable /help href. Item wins over q; topic only when neither. */
export function buildHelpHref(
  pathname: string,
  opts: { q?: string; item?: string | null; topic?: string | null },
): string {
  const params = new URLSearchParams();
  const item = opts.item?.trim() || null;
  const q = opts.q?.trim() || "";
  const topic = opts.topic?.trim() || null;
  if (item) {
    params.set("item", item);
  } else if (q) {
    params.set("q", q);
  } else if (topic) {
    params.set("topic", topic);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Only correct scroll when the help root scrolled fully off-screen upward.
 * Never force a jump-to-top on normal topic/guide selection.
 */
export function softPinHelpIfScrolledPast() {
  if (typeof window === "undefined") return;
  const root = document.querySelector<HTMLElement>(
    '[data-testid="captain-help-faq"]',
  );
  if (!root) return;
  const top = root.getBoundingClientRect().top;
  const stickyFloor = 88;
  if (top >= stickyFloor - 4) return;
  const y = window.scrollY + top - stickyFloor;
  window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
}

export function HelpResourceLink({
  resource,
}: {
  resource: HelpContentResource;
}) {
  const className =
    "captain-focus-ring flex min-h-11 items-start gap-3 rounded-[inherit] px-4 py-3 transition-colors duration-[var(--duration-captain-whisper)] hover:bg-muted/20";
  const label = (
    <span className="min-w-0 flex-1">
      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-medium leading-snug text-foreground">
        {resource.label}
        {isHelpResourceExternal(resource) ? (
          <ExternalLink
            className="size-3.5 shrink-0 text-muted-foreground/80"
            aria-hidden
          />
        ) : (
          <ArrowRight
            className="size-3.5 shrink-0 text-muted-foreground/80"
            aria-hidden
          />
        )}
      </span>
      <span className="mt-0.5 block captain-type-meta leading-snug text-muted-foreground text-pretty">
        {resource.description}
      </span>
    </span>
  );

  if (isHelpResourceExternal(resource)) {
    return (
      <a
        href={resource.href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {label}
      </a>
    );
  }

  if (resource.href.startsWith("mailto:")) {
    return (
      <a href={resource.href} className={className}>
        {label}
      </a>
    );
  }

  return (
    <Link href={resource.href} className={className}>
      {label}
    </Link>
  );
}

export function FaqAnswerLinks({
  links,
}: {
  links: NonNullable<HelpFaqItem["links"]>;
}) {
  if (!links.length) return null;
  return (
    <ul className="mt-5 flex flex-wrap gap-2">
      {links.map((link) => {
        const chipClass =
          "inline-flex h-9 min-h-9 items-center gap-1 rounded-full border border-border/50 bg-background/60 px-3 captain-type-meta font-medium text-foreground/90 transition-colors duration-[var(--duration-captain-whisper)] hover:border-[var(--captain-gold)]/30 hover:text-foreground";
        const body = (
          <>
            {link.label}
            {isHelpResourceExternal(link) ? (
              <ExternalLink className="size-3" aria-hidden />
            ) : (
              <ArrowRight className="size-3" aria-hidden />
            )}
          </>
        );
        return (
          <li key={`${link.href}-${link.label}`}>
            {isHelpResourceExternal(link) ? (
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={chipClass}
              >
                {body}
              </a>
            ) : link.href.startsWith("mailto:") ? (
              <a href={link.href} className={chipClass}>
                {body}
              </a>
            ) : (
              <Link href={link.href} className={chipClass}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function UsefulFeedback({ itemId }: { itemId: string }) {
  const t = useTranslations("help.ui");
  const storageKey = helpUsefulSessionStorageKey(itemId);
  /**
   * Never read storage on mount (hydration-safe). The pill turns gold while
   * the save is in flight. Thanks and sessionStorage only after a real 200.
   */
  const [voted, setVoted] = useState<"yes" | "no" | null>(null);
  const [pending, setPending] = useState<"yes" | "no" | null>(null);
  const [voteForItem, setVoteForItem] = useState(itemId);
  if (voteForItem !== itemId) {
    setVoteForItem(itemId);
    setVoted(null);
    setPending(null);
  }

  async function vote(value: "yes" | "no") {
    if (voted || pending) return;
    setPending(value);
    const result = await captainFetchResult("/api/help/useful", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, value }),
    });
    if (!result.ok) {
      setPending(null);
      return;
    }
    try {
      window.sessionStorage.setItem(storageKey, value);
    } catch {
      /* ignore */
    }
    setVoted(value);
    setPending(null);
  }

  if (voted) {
    return (
      <p className="captain-type-meta text-muted-foreground" role="status">
        {t("usefulThanks")}
      </p>
    );
  }

  const pill =
    "help-useful captain-focus-ring captain-touch inline-flex h-9 items-center gap-1.5 rounded-full border border-border/55 bg-background/50 px-3 captain-type-meta font-medium text-foreground/90 hover:border-[var(--captain-gold)]/30 hover:text-foreground";

  return (
    <div className="help-useful flex flex-wrap items-center gap-2.5">
      <p className="captain-type-meta text-muted-foreground">
        {t("usefulPrompt")}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void vote("yes")}
          aria-pressed={pending === "yes"}
          className={pill}
        >
          <ThumbsUp className="size-3.5" aria-hidden />
          {t("usefulYes")}
        </button>
        <button
          type="button"
          onClick={() => void vote("no")}
          aria-pressed={pending === "no"}
          className={pill}
        >
          <ThumbsDown className="size-3.5" aria-hidden />
          {t("usefulNo")}
        </button>
      </div>
    </div>
  );
}

/** Prev / next strip — topics or guides. */
export function HelpBlatternNav({
  ariaLabel,
  positionLabel,
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  prevTitle,
  nextTitle,
}: {
  ariaLabel: string;
  positionLabel: string;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  prevTitle?: string;
  nextTitle?: string;
}) {
  if (!hasPrev && !hasNext) return null;
  return (
    <nav
      className="help-blatttern"
      aria-label={ariaLabel}
      data-testid="help-blatttern"
    >
      <button
        type="button"
        onClick={onPrev}
        disabled={!hasPrev}
        className="help-blatttern__btn captain-focus-ring captain-touch"
        aria-label={prevTitle ? `${prevLabel}: ${prevTitle}` : prevLabel}
      >
        <ChevronLeft
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span className="help-blatttern__label min-w-0">
          <span className="block captain-type-meta text-muted-foreground">
            {prevLabel}
          </span>
          {prevTitle && hasPrev ? (
            <span className="mt-0.5 line-clamp-1 block text-sm font-medium leading-snug text-foreground">
              {prevTitle}
            </span>
          ) : null}
        </span>
      </button>
      <p className="help-blatttern__pos captain-type-meta text-muted-foreground tabular-nums">
        {positionLabel}
      </p>
      <button
        type="button"
        onClick={onNext}
        disabled={!hasNext}
        className="help-blatttern__btn help-blatttern__btn--next captain-focus-ring captain-touch"
        aria-label={nextTitle ? `${nextLabel}: ${nextTitle}` : nextLabel}
      >
        <span className="help-blatttern__label min-w-0">
          <span className="block captain-type-meta text-muted-foreground">
            {nextLabel}
          </span>
          {nextTitle && hasNext ? (
            <span className="mt-0.5 line-clamp-1 block text-sm font-medium leading-snug text-foreground">
              {nextTitle}
            </span>
          ) : null}
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </button>
    </nav>
  );
}
