"use client";

import {
  collectRelatedHelpItemIds,
  findHelpItemById,
  HELP_PRODUCT_GRAMMAR_ITEM_ID,
  helpArticleCopyMarkdown,
  helpGuideExcerpt,
  helpLibraryToMarkdown,
  helpTopicToMarkdown,
  matchesHelpFaq,
  scoreHelpFaqMatch,
} from "@captain/marketing-shared/help-content-shared";
import { ArrowLeft, ChevronRight, Home } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EarlyAccessFeedbackLine } from "@/components/captain/early-access-feedback-line";
import { HelpCopyMarkdownButton } from "@/components/captain/help/help-copy-markdown-button";
import {
  buildHelpHref,
  collectionIcon,
  FaqAnswerLinks,
  HelpAnswerBody,
  HelpArticleArt,
  HelpBlatternNav,
  HelpCollectionMark,
  HelpTopicArt,
  helpReadingLabel,
  neighborsAt,
  normalizeQuery,
  softPinHelpIfScrolledPast,
  UsefulFeedback,
} from "@/components/captain/help/help-faq-parts";
import { HelpGuideAsk } from "@/components/captain/help/help-guide-ask";
import { HelpHomeContact } from "@/components/captain/help/help-home-contact";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useHelpFaq } from "@/hooks/use-help-faq";
import type {
  HelpFaqItem,
  HelpFaqSection,
} from "@/lib/captain/core/help-shared";
import { commitShallowSearch } from "@/lib/captain/core/search-draft-shared";
import { pickHelpStarterGuides } from "@/lib/captain/help/help-starter-guides-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type HelpMode = "home" | "topic" | "article" | "search" | "missing";

/**
 * Help & Learn center — stable topic map + in-place main panel.
 * Shareable deep links: ?item= · ?topic= · ?q=
 * Article and topic links stay on the Next router.
 * The search query is a shallow history write so typing does not re-render the page.
 */
export function HelpFaqPanel() {
  const {
    sections: allSections,
    resources: allResources,
    loading: helpLoading,
  } = useHelpFaq({
    enabled: true,
  });
  const t = useTranslations("help.ui");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const itemParam = searchParams.get("item");
  const topicParam = searchParams.get("topic");
  const urlQuery = searchParams.get("q") ?? "";

  /** Search field draft. Results use the deferred query; the URL uses the remote one. */
  const [query, setQuery] = useState(urlQuery);
  const [querySyncEpoch, setQuerySyncEpoch] = useState(0);
  const adoptSearchDraft = useCallback((value: string) => {
    setQuery(value);
  }, []);
  const search = useCaptainSearchQuery(query, {
    remoteDelayMs: 280,
    syncEpoch: querySyncEpoch,
    onDraft: adoptSearchDraft,
  });

  const homeScrollRef = useRef(0);
  const topicStripRef = useRef<HTMLElement | null>(null);
  /** Article and topic navigation own the URL. Skip the empty-query publish that would race them. */
  const suppressSearchPublishRef = useRef(false);

  const navigateHelp = useCallback(
    (
      opts: { q?: string; item?: string | null; topic?: string | null },
      historyMode: "push" | "replace",
    ) => {
      const href = buildHelpHref(pathname, opts);
      if (historyMode === "push") {
        router.push(href, { scroll: false });
      } else {
        router.replace(href, { scroll: false });
      }
    },
    [pathname, router],
  );

  /** Full library — no everyday/advanced depth filter. */
  const sections = allSections;
  const mapSections = allSections;
  const starterGuides = useMemo(
    () => pickHelpStarterGuides(sections),
    [sections],
  );

  const totalAnswers = useMemo(
    () => sections.reduce((n, section) => n + section.items.length, 0),
    [sections],
  );

  const itemIndex = useMemo(() => {
    const map = new Map<
      string,
      { item: HelpFaqItem; section: HelpFaqSection }
    >();
    for (const section of allSections) {
      for (const item of section.items) {
        map.set(item.id, { item, section });
      }
    }
    return map;
  }, [allSections]);

  const articleId = itemParam;
  const activeArticle = articleId ? (itemIndex.get(articleId) ?? null) : null;
  const missingArticle = !helpLoading && Boolean(articleId) && !activeArticle;

  const activeTopicId =
    activeArticle?.section.id ??
    (topicParam && mapSections.some((s) => s.id === topicParam)
      ? topicParam
      : null);

  // Two or more characters filter at once. The URL follows the remote query.
  const normalizedQuery = normalizeQuery(search.deferredQuery);
  const activeQuery = normalizedQuery.length >= 2 ? normalizedQuery : "";

  const mode: HelpMode = activeQuery
    ? "search"
    : missingArticle
      ? "missing"
      : activeArticle
        ? "article"
        : activeTopicId
          ? "topic"
          : "home";

  const searchMatches = useMemo(() => {
    if (!activeQuery) return [];
    const rows: Array<{ item: HelpFaqItem; section: HelpFaqSection }> = [];
    for (const section of allSections) {
      for (const item of section.items) {
        const haystack = `${item.keywords ?? ""} ${section.title}`;
        if (
          matchesHelpFaq(
            item.id,
            item.question,
            item.answer,
            haystack,
            activeQuery,
          )
        ) {
          rows.push({ item, section });
        }
      }
    }
    rows.sort((left, right) => {
      const leftHay = `${left.item.keywords ?? ""} ${left.section.title}`;
      const rightHay = `${right.item.keywords ?? ""} ${right.section.title}`;
      return (
        scoreHelpFaqMatch(
          right.item.id,
          right.item.question,
          right.item.answer,
          rightHay,
          activeQuery,
        ) -
        scoreHelpFaqMatch(
          left.item.id,
          left.item.question,
          left.item.answer,
          leftHay,
          activeQuery,
        )
      );
    });
    return rows;
  }, [activeQuery, allSections]);

  const topicSection = useMemo(() => {
    if (!activeTopicId) return null;
    return sections.find((s) => s.id === activeTopicId) ?? null;
  }, [activeTopicId, sections]);
  const topicNav = useMemo(() => {
    if (!activeTopicId) {
      return neighborsAt(mapSections, -1);
    }
    const idx = mapSections.findIndex((s) => s.id === activeTopicId);
    return neighborsAt(mapSections, idx);
  }, [mapSections, activeTopicId]);

  const guideNav = useMemo(() => {
    if (!activeArticle) {
      return neighborsAt([] as HelpFaqItem[], -1);
    }
    const items = activeArticle.section.items;
    const idx = items.findIndex((i) => i.id === activeArticle.item.id);
    return neighborsAt(items, idx);
  }, [activeArticle]);

  /** Horizontal only — keep active topic chip in the mobile strip. */
  useEffect(() => {
    if (!activeTopicId || mode === "search") return;
    const chip = topicStripRef.current?.querySelector<HTMLElement>(
      `[data-help-topic="${activeTopicId}"]`,
    );
    chip?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "nearest",
    });
  }, [activeTopicId, mode]);

  function handleQueryChange(nextQuery: string) {
    suppressSearchPublishRef.current = false;
    setQuery(nextQuery);
  }

  useEffect(() => {
    if (suppressSearchPublishRef.current) {
      suppressSearchPublishRef.current = false;
      return;
    }
    const published = search.remoteQuery.trim();
    const params = new URLSearchParams(window.location.search);
    const currentQ = params.get("q")?.trim() ?? "";
    const onArticle = Boolean(params.get("item") || params.get("topic"));
    if (!published && onArticle) return;
    if (published === currentQ && !onArticle) return;
    if (!published && !currentQ && !onArticle) return;
    commitShallowSearch((next) => {
      next.delete("item");
      next.delete("topic");
      if (published) next.set("q", published);
      else next.delete("q");
    });
  }, [search.remoteQuery]);

  useEffect(() => {
    function onPopState() {
      const params = new URLSearchParams(window.location.search);
      if (params.get("item") || params.get("topic")) {
        setQuery("");
      } else {
        setQuery(params.get("q") ?? "");
      }
      setQuerySyncEpoch((epoch) => epoch + 1);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const openArticle = useCallback(
    (id: string) => {
      suppressSearchPublishRef.current = true;
      setQuery("");
      navigateHelp({ item: id }, "push");
      requestAnimationFrame(() => softPinHelpIfScrolledPast());
    },
    [navigateHelp],
  );

  const openTopic = useCallback(
    (id: string | null) => {
      if (typeof window !== "undefined" && mode === "home") {
        homeScrollRef.current = window.scrollY;
      }
      suppressSearchPublishRef.current = true;
      setQuery("");
      if (id) navigateHelp({ topic: id }, "push");
      else navigateHelp({}, "push");
      requestAnimationFrame(() => softPinHelpIfScrolledPast());
    },
    [mode, navigateHelp],
  );

  const goHome = useCallback(() => {
    suppressSearchPublishRef.current = true;
    setQuery("");
    navigateHelp({}, "push");
    requestAnimationFrame(() => {
      window.scrollTo({ top: homeScrollRef.current, behavior: "auto" });
    });
  }, [navigateHelp]);

  const relatedGuides = useMemo(() => {
    if (!activeArticle) return [];
    const ids = collectRelatedHelpItemIds({
      currentId: activeArticle.item.id,
      links: activeArticle.item.links,
      sectionItemIds: activeArticle.section.items.map((item) => item.id),
      knownIds: new Set(itemIndex.keys()),
      limit: 4,
    });
    return ids
      .map((id) => itemIndex.get(id)?.item)
      .filter((item): item is HelpFaqItem => item != null);
  }, [activeArticle, itemIndex]);

  const grammarItem =
    findHelpItemById(sections, HELP_PRODUCT_GRAMMAR_ITEM_ID)?.item ?? null;
  const copyRelatedHeading = t("relatedHeading");
  const copyPreamble = t("copyPreamble");
  const copyCollectionLabel = t("copyCollection");

  const articleMarkdown = useMemo(() => {
    if (!activeArticle) return "";
    return helpArticleCopyMarkdown({
      item: activeArticle.item,
      collectionTitle: activeArticle.section.title,
      collectionLabel: copyCollectionLabel,
      grammar: grammarItem,
      preamble: copyPreamble,
      relatedHeading: copyRelatedHeading,
    });
  }, [
    activeArticle,
    copyCollectionLabel,
    copyPreamble,
    copyRelatedHeading,
    grammarItem,
  ]);

  const topicMarkdown = useMemo(() => {
    if (!topicSection) return "";
    return helpTopicToMarkdown({
      section: topicSection,
      grammar: grammarItem,
      preamble: copyPreamble,
      relatedHeading: copyRelatedHeading,
      collectionLabel: copyCollectionLabel,
    });
  }, [
    copyCollectionLabel,
    copyPreamble,
    copyRelatedHeading,
    grammarItem,
    topicSection,
  ]);

  const libraryMarkdown = useMemo(
    () =>
      helpLibraryToMarkdown({
        sections,
        grammar: grammarItem,
        preamble: copyPreamble,
        relatedHeading: copyRelatedHeading,
        collectionLabel: copyCollectionLabel,
      }),
    [
      copyCollectionLabel,
      copyPreamble,
      copyRelatedHeading,
      grammarItem,
      sections,
    ],
  );

  const copyButtonCopy = {
    copiedMessage: t("copyCopied"),
    failedTitle: t("copyFailedTitle"),
    failedDescription: t("copyFailedDescription"),
  };

  const showTopicMap = mode !== "search";

  return (
    <div
      className="help-center w-full min-w-0 max-w-full"
      data-testid="captain-help-faq"
    >
      <div className="help-center-layout">
        {/* Desktop rail — always the full topic map */}
        <aside
          className="help-rail captain-desktop-only"
          aria-label={t("railAria")}
        >
          <nav className="help-rail__nav sticky top-24 space-y-0.5">
            <button
              type="button"
              onClick={goHome}
              data-active={mode === "home" ? "true" : undefined}
              className="help-rail__item captain-focus-ring"
            >
              <Home className="size-3.5 shrink-0 opacity-70" aria-hidden />
              <span className="truncate">{t("railHome")}</span>
            </button>
            {mapSections.map((section) => {
              const Icon = collectionIcon(section.id);
              const active = activeTopicId === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => openTopic(section.id)}
                  data-active={active ? "true" : undefined}
                  data-help-topic={section.id}
                  className="help-rail__item captain-focus-ring"
                >
                  <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden />
                  <span className="truncate">{section.title}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div
          className="help-main min-w-0 max-w-full space-y-5 sm:space-y-6"
          id="help-main-panel"
          aria-busy={search.hintPending || undefined}
        >
          <HelpGuideAsk
            query={query}
            onQueryChange={handleQueryChange}
            compositionProps={search.compositionProps}
            matches={searchMatches.map(({ item, section }) => ({
              id: item.id,
              question: item.question,
              excerpt: helpGuideExcerpt(item.answer),
              meta: `${section.title} · ${helpReadingLabel(item.answer, t)}`,
            }))}
            filtering={Boolean(activeQuery)}
            onOpenArticle={openArticle}
            resultsLabel={
              activeQuery
                ? t("resultsCount", { count: searchMatches.length })
                : undefined
            }
          />

          <div className="space-y-3">
            {mode === "home" ? (
              <p
                className="captain-type-meta px-0.5 text-muted-foreground"
                aria-live="polite"
              >
                {t("topicsSummary", {
                  answers: totalAnswers,
                  topics: sections.length,
                })}
              </p>
            ) : null}

            {/* Mobile / tablet topic map — horizontal scroll, never widen the page */}
            {showTopicMap ? (
              <div className="help-topic-strip-wrap captain-mobile-only">
                <nav
                  ref={topicStripRef}
                  className="help-topic-strip"
                  aria-label={t("topicsNavAria")}
                >
                  <button
                    type="button"
                    onClick={goHome}
                    data-active={mode === "home" ? "true" : undefined}
                    className="help-topic-chip captain-touch captain-type-meta captain-focus-ring"
                  >
                    {t("railHome")}
                  </button>
                  {mapSections.map((section) => {
                    const active = activeTopicId === section.id;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => openTopic(section.id)}
                        data-active={active ? "true" : undefined}
                        data-help-topic={section.id}
                        className="help-topic-chip captain-touch captain-type-meta captain-focus-ring"
                      >
                        {section.title}
                      </button>
                    );
                  })}
                </nav>
              </div>
            ) : null}
          </div>

          {/* Panel body — swaps in place; no route remount */}
          <div
            className="help-main__body"
            key={
              mode === "search"
                ? "search"
                : mode === "home"
                  ? "home"
                  : `${mode}:${activeTopicId ?? ""}:${articleId ?? ""}`
            }
          >
            {/* MISSING deep link */}
            {mode === "missing" ? (
              <div className="rounded-xl border border-dashed border-border/60 bg-card/20 px-4 py-12 text-center">
                <p className="text-sm font-medium text-foreground">
                  {t("guideUnavailableTitle")}
                </p>
                <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
                  {t("guideUnavailableHint")}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={goHome}
                    className="captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                  >
                    {t("browseCollections")}
                  </button>
                </div>
              </div>
            ) : null}

            {/* HOME */}
            {mode === "home" ? (
              <div
                key="help-home"
                className="captain-whisper-enter space-y-7 sm:space-y-8"
              >
                <div className="space-y-2 px-0.5">
                  <p className="max-w-[36rem] text-sm leading-relaxed text-muted-foreground text-pretty">
                    {t("homeLead")}
                  </p>
                  <HelpCopyMarkdownButton
                    markdown={libraryMarkdown}
                    label={t("copyLibrary")}
                    variant="text"
                    testId="help-copy-library"
                    {...copyButtonCopy}
                  />
                </div>

                {starterGuides.length > 0 ? (
                  <section
                    aria-labelledby="help-starter-heading"
                    className="space-y-3"
                  >
                    <h2
                      id="help-starter-heading"
                      className="px-0.5 text-sm font-semibold tracking-tight text-foreground"
                    >
                      {t("starterHeading")}
                    </h2>
                    <ul className="help-faq-panel divide-y divide-border/40">
                      {starterGuides.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => openArticle(item.id)}
                            className="help-guide-row captain-touch captain-focus-ring"
                          >
                            <span className="min-w-0 flex-1 text-left text-[0.9375rem] font-medium leading-snug text-foreground sm:text-sm">
                              {item.question}
                            </span>
                            <ChevronRight
                              className="size-4 shrink-0 text-muted-foreground/70"
                              aria-hidden
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <section
                  aria-labelledby="help-collections-heading"
                  className="space-y-3"
                >
                  <h2
                    id="help-collections-heading"
                    className="px-0.5 text-sm font-semibold tracking-tight text-foreground"
                  >
                    {t("collectionsHeading")}
                  </h2>
                  <ul className="help-collection-grid">
                    {sections.map((section) => (
                      <li key={section.id}>
                        <button
                          type="button"
                          onClick={() => openTopic(section.id)}
                          className="help-collection-card captain-focus-ring captain-touch"
                        >
                          <HelpCollectionMark sectionId={section.id} />
                          <span className="help-collection-card__body">
                            <span className="block text-sm font-medium leading-snug text-foreground">
                              {section.title}
                            </span>
                            {section.description ? (
                              <span className="help-collection-card__desc captain-type-meta text-muted-foreground text-pretty">
                                {section.description}
                              </span>
                            ) : (
                              <span
                                className="help-collection-card__desc"
                                aria-hidden
                              />
                            )}
                            <span className="help-collection-card__meta captain-type-meta text-muted-foreground/80">
                              {t("guidesCount", {
                                count: section.items.length,
                              })}
                            </span>
                          </span>
                          <ChevronRight
                            className="help-collection-card__chevron size-4 shrink-0 text-muted-foreground/60"
                            aria-hidden
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            ) : null}

            {/* TOPIC */}
            {mode === "topic" && topicSection ? (
              <section
                key={`help-topic-${topicSection.id}`}
                aria-labelledby={`help-section-${topicSection.id}-title`}
                className="captain-whisper-enter space-y-4"
                id={`help-section-${topicSection.id}`}
              >
                <div className="space-y-2 px-0.5">
                  <div className="flex items-center gap-3">
                    <HelpTopicArt sectionId={topicSection.id} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-3">
                        <h2
                          id={`help-section-${topicSection.id}-title`}
                          className="min-w-0 flex-1 text-base font-semibold tracking-tight text-foreground sm:text-lg"
                        >
                          {topicSection.title}
                        </h2>
                        <p className="captain-type-meta shrink-0 text-muted-foreground">
                          {t("guidesCount", {
                            count: topicSection.items.length,
                          })}
                        </p>
                      </div>
                      {topicSection.description ? (
                        <p className="mt-0.5 max-w-[40rem] text-sm leading-relaxed text-muted-foreground text-pretty">
                          {topicSection.description}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <HelpCopyMarkdownButton
                    markdown={topicMarkdown}
                    label={t("copyTopic")}
                    variant="text"
                    testId="help-copy-topic"
                    {...copyButtonCopy}
                  />
                </div>

                <ul className="help-faq-panel divide-y divide-border/40">
                  {topicSection.items.map((item) => {
                    const excerpt = helpGuideExcerpt(item.answer);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => openArticle(item.id)}
                          className="help-guide-row captain-touch captain-focus-ring"
                          aria-label={formatMessage(t.raw("openGuideAria"), {
                            title: item.question,
                          })}
                        >
                          <span className="min-w-0 flex-1 text-left">
                            <span className="block text-[0.9375rem] font-medium leading-snug text-foreground sm:text-sm">
                              {item.question}
                            </span>
                            {excerpt ? (
                              <span className="mt-0.5 line-clamp-2 block captain-type-meta text-muted-foreground text-pretty">
                                {excerpt}
                              </span>
                            ) : null}
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 captain-type-meta text-muted-foreground/80">
                              <span>{helpReadingLabel(item.answer, t)}</span>
                            </span>
                          </span>
                          <ChevronRight
                            className="size-4 shrink-0 text-muted-foreground/70"
                            aria-hidden
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <HelpBlatternNav
                  ariaLabel={t("topicBrowseAria")}
                  positionLabel={t("topicPosition", {
                    current: topicNav.current,
                    total: topicNav.total,
                  })}
                  prevLabel={t("prevTopic")}
                  nextLabel={t("nextTopic")}
                  hasPrev={Boolean(topicNav.prev)}
                  hasNext={Boolean(topicNav.next)}
                  prevTitle={topicNav.prev?.title}
                  nextTitle={topicNav.next?.title}
                  onPrev={() => {
                    if (topicNav.prev) openTopic(topicNav.prev.id);
                  }}
                  onNext={() => {
                    if (topicNav.next) openTopic(topicNav.next.id);
                  }}
                />
              </section>
            ) : null}

            {/* ARTICLE */}
            {mode === "article" && activeArticle ? (
              <article
                key={`help-article-${activeArticle.item.id}`}
                id="help-article"
                className="help-article captain-whisper-enter space-y-5"
                aria-labelledby="help-article-title"
              >
                {/* Reading stage — title + body only; feedback / blättern / related stay chrome */}
                <div className="help-article__stage">
                  <header className="help-article__stage-header space-y-2">
                    <HelpArticleArt itemId={activeArticle.item.id} />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openTopic(activeArticle.section.id)}
                        className="captain-focus-ring inline-flex items-center gap-1 rounded-sm captain-type-meta font-medium text-muted-foreground hover:text-foreground"
                      >
                        <ArrowLeft className="size-3.5" aria-hidden />
                        {t("backToCollection")}
                      </button>
                    </div>
                    <h2
                      id="help-article-title"
                      className="text-xl font-semibold tracking-tight text-foreground text-pretty sm:text-[1.35rem]"
                    >
                      {activeArticle.item.question}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 captain-type-meta text-muted-foreground">
                      <span>
                        {helpReadingLabel(activeArticle.item.answer, t)}
                      </span>
                      <span className="text-muted-foreground/70">
                        · {activeArticle.section.title}
                      </span>
                      <HelpCopyMarkdownButton
                        markdown={articleMarkdown}
                        label={t("copyAsMarkdownAria")}
                        testId="help-copy-article"
                        {...copyButtonCopy}
                      />
                    </div>
                  </header>

                  <div className="help-article__body">
                    <HelpAnswerBody answer={activeArticle.item.answer} />
                    {activeArticle.item.links?.length ? (
                      <FaqAnswerLinks links={activeArticle.item.links} />
                    ) : null}
                  </div>
                </div>

                <div className="pt-0.5">
                  <UsefulFeedback itemId={activeArticle.item.id} />
                </div>

                <HelpBlatternNav
                  ariaLabel={t("guideBrowseAria")}
                  positionLabel={t("guidePosition", {
                    current: guideNav.current,
                    total: guideNav.total,
                  })}
                  prevLabel={t("prevGuide")}
                  nextLabel={t("nextGuide")}
                  hasPrev={Boolean(guideNav.prev)}
                  hasNext={Boolean(guideNav.next)}
                  prevTitle={guideNav.prev?.question}
                  nextTitle={guideNav.next?.question}
                  onPrev={() => {
                    if (guideNav.prev) openArticle(guideNav.prev.id);
                  }}
                  onNext={() => {
                    if (guideNav.next) openArticle(guideNav.next.id);
                  }}
                />

                {relatedGuides.length > 0 ? (
                  <section
                    aria-labelledby="help-related-heading"
                    className="space-y-2 border-t border-border/40 pt-5"
                  >
                    <h3
                      id="help-related-heading"
                      className="px-0.5 text-sm font-semibold tracking-tight text-foreground"
                    >
                      {t("relatedHeading")}
                    </h3>
                    <ul className="help-faq-panel divide-y divide-border/40">
                      {relatedGuides.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => openArticle(item.id)}
                            className="help-guide-row captain-touch captain-focus-ring"
                          >
                            <span className="min-w-0 flex-1 text-left text-[0.9375rem] font-medium leading-snug text-foreground sm:text-sm">
                              {item.question}
                            </span>
                            <ChevronRight
                              className="size-4 shrink-0 text-muted-foreground/70"
                              aria-hidden
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* After last guide — offer next topic */}
                {!guideNav.next && topicNav.next ? (
                  <div className="border-t border-border/40 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        const next = topicNav.next;
                        if (next) openTopic(next.id);
                      }}
                      className="help-blatttern__btn help-blatttern__btn--next captain-focus-ring captain-touch w-full justify-between sm:w-auto"
                    >
                      <span className="help-blatttern__label min-w-0 text-left">
                        <span className="block captain-type-meta text-muted-foreground">
                          {t("nextTopic")}
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-sm font-medium leading-snug text-foreground">
                          {topicNav.next.title}
                        </span>
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    </button>
                  </div>
                ) : null}
              </article>
            ) : null}
          </div>

          <div className="border-t border-border/40 px-0.5 pt-5">
            {mode === "home" ? (
              <HelpHomeContact resources={allResources} />
            ) : (
              <EarlyAccessFeedbackLine compact />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
