"use client";

import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { NoticeToastLifetime } from "@/components/captain/notices/notice-toast-lifetime";
import { NoticeView } from "@/components/captain/notices/notice-views";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useNoticeHides } from "@/hooks/use-notice-hides";
import { noticeArt } from "@/lib/captain/notices/notice-art-shared";
import {
  isNoticeFixtureEnabled,
  type NoticeSurface,
  withNoticeFixture,
} from "@/lib/captain/notices/notice-sources-shared";
import {
  applyNoticeHide,
  type NoticeDraft,
  type NoticeHideMap,
  nextNoticeWakeMs,
  noticeIsAlert,
  noticeStaysAlert,
  selectPageNotices,
} from "@/lib/captain/notices/notices-shared";

type NoticeTranslator = ReturnType<typeof useTranslations<"notices">>;

function noticeFields(
  t: NoticeTranslator,
  draft: NoticeDraft,
): {
  title: string;
  sentence: string;
  actionLabel?: string;
  linkLabel?: string;
} {
  const name = draft.name?.trim() ?? "";
  switch (draft.copyKey) {
    case "sync": {
      const empty = draft.syncCause === "empty";
      const sentence = empty
        ? name
          ? t("sync.empty.sentence", { name })
          : t("sync.empty.sentencePlain")
        : name
          ? t("sync.sentence", { name })
          : t("sync.sentencePlain");
      return {
        title: t("sync.title"),
        sentence,
        actionLabel: draft.opensAccount
          ? t("sync.openAction")
          : t("sync.action"),
      };
    }
    case "reauth":
      return {
        title:
          draft.reauthPhase === "ended"
            ? t("reauth.endedTitle")
            : t("reauth.title"),
        sentence: reauthSentence(t, draft, name),
        actionLabel: t("reauth.action"),
      };
    case "importReview":
      return {
        title: t("importReview.title"),
        sentence: t("importReview.sentence"),
        actionLabel: t("importReview.action"),
      };
    case "payment":
      return {
        title: t("payment.title"),
        sentence: t("payment.sentence"),
        actionLabel: t("payment.action"),
      };
    case "family":
      return {
        title: t("family.title"),
        sentence: t("family.sentence"),
        linkLabel: t("family.link"),
      };
    case "file":
      return { title: t("file.title"), sentence: t("file.sentence") };
    case "budgetPace":
      return {
        title: t("budgetPace.title"),
        sentence: t("budgetPace.sentence", {
          spentPct: draft.nudgeSpentPct ?? 0,
          elapsedPct: draft.nudgeElapsedPct ?? 0,
        }),
        linkLabel: t("budgetPace.link"),
      };
    case "uncategorizedBacklog":
      return {
        title: t("uncategorizedBacklog.title"),
        sentence: t("uncategorizedBacklog.sentence", {
          count: draft.nudgeCount ?? 0,
        }),
        linkLabel: t("uncategorizedBacklog.link"),
      };
    case "staleBookings":
      return {
        title: t("staleBookings.title"),
        sentence: t("staleBookings.sentence", {
          days: draft.nudgeDays ?? 0,
        }),
        linkLabel: t("staleBookings.link"),
      };
    case "newRecurring":
      return {
        title: t("newRecurring.title"),
        sentence: t("newRecurring.sentence", {
          payee: draft.nudgePayee ?? "",
        }),
        linkLabel: t("newRecurring.link"),
      };
    default: {
      const _never: never = draft.copyKey;
      return _never;
    }
  }
}

function reauthSentence(
  t: NoticeTranslator,
  draft: NoticeDraft,
  name: string,
): string {
  const ended = draft.reauthPhase === "ended";
  const provider = draft.providerLabel?.trim() ?? "";
  if (ended && provider) {
    return name
      ? t("reauth.ended.sentence", { name, provider })
      : t("reauth.ended.sentencePlain", { provider });
  }
  if (ended) {
    return name
      ? t("reauth.endedNeutral.sentence", { name })
      : t("reauth.endedNeutral.sentencePlain");
  }
  if (provider) {
    return name
      ? t("reauth.sentence", { name, provider })
      : t("reauth.sentencePlain", { provider });
  }
  return name
    ? t("reauth.neutral.sentence", { name })
    : t("reauth.neutral.sentencePlain");
}

/** Visit hides win over a seen-but-not-snoozed store row. Persisted snoozes stay. */
function mergeVisitNoticeHides(
  persisted: NoticeHideMap,
  visit: NoticeHideMap,
): NoticeHideMap {
  const visitIds = Object.keys(visit);
  if (visitIds.length === 0) return persisted;
  const merged: NoticeHideMap = { ...persisted };
  for (const id of visitIds) {
    const visitEntry = visit[id];
    if (!visitEntry) continue;
    const stored = persisted[id];
    if (!stored) {
      merged[id] = visitEntry;
      continue;
    }
    const storedUntil = stored.hiddenUntil;
    const visitUntil = visitEntry.hiddenUntil;
    const hiddenUntil =
      storedUntil == null
        ? visitUntil
        : visitUntil == null
          ? storedUntil
          : Math.max(storedUntil, visitUntil);
    merged[id] = {
      kind: stored.kind,
      hiddenUntil,
      seenAt: stored.seenAt ?? visitEntry.seenAt,
    };
  }
  return merged;
}

/** Urgent rows that have not been marked seen yet. */
function unseenUrgentNoticeIds(
  selected: readonly NoticeDraft[],
  entries: NoticeHideMap,
): string[] {
  const ids: string[] = [];
  for (const item of selected) {
    if (
      noticeIsAlert({
        urgent: item.urgent,
        seenAt: entries[item.id]?.seenAt,
      })
    ) {
      ids.push(item.id);
    }
  }
  return ids;
}

/**
 * Dev screenshots use `?notices=1`. Read it from the address bar after
 * hydration. `useSearchParams()` would suspend this list, and the boundary
 * hydrates after the DOM node can already carry `aria-hidden`.
 */
function noticeFixtureFromLocation(): boolean {
  return isNoticeFixtureEnabled(
    process.env.NODE_ENV,
    new URLSearchParams(window.location.search).get("notices"),
  );
}

function subscribeNoticeFixture(onStoreChange: () => void): () => void {
  window.addEventListener("popstate", onStoreChange);
  return () => window.removeEventListener("popstate", onStoreChange);
}

function useNoticeFixture(): boolean {
  return useSyncExternalStore(
    subscribeNoticeFixture,
    noticeFixtureFromLocation,
    () => false,
  );
}

/**
 * Ids to keep on role=alert after seenAt is written this mount.
 * Null when the visit set already has every unseen urgent id.
 */
function rememberVisitAlertIds(
  current: ReadonlySet<string>,
  freshIds: readonly string[],
): ReadonlySet<string> | null {
  let missing = false;
  for (const id of freshIds) {
    if (!current.has(id)) {
      missing = true;
      break;
    }
  }
  if (!missing) return null;
  const next = new Set(current);
  for (const id of freshIds) next.add(id);
  return next;
}

export function CaptainNotices({
  surface,
  drafts,
  onAction,
  onHintLink,
}: {
  surface: NoticeSurface;
  drafts: readonly NoticeDraft[];
  onAction?: (draft: NoticeDraft) => void | Promise<void>;
  onHintLink?: (draft: NoticeDraft) => void;
}) {
  const t = useTranslations("notices");
  const { toastCaptainError } = useCaptainErrorToast();
  const { data: session } = useSession();
  const userId = session?.user?.id ?? "";
  const { entries, snooze, markSeen } = useNoticeHides(userId);
  const fixture = useNoticeFixture();
  const candidates = useMemo(
    () => withNoticeFixture(surface, drafts, fixture),
    [drafts, fixture, surface],
  );
  const [nowMs, setNowMs] = useState(0);
  const [visitHides, setVisitHides] = useState<NoticeHideMap>({});
  const hides = useMemo(
    () => mergeVisitNoticeHides(entries, visitHides),
    [entries, visitHides],
  );
  const selected = useMemo(
    () => selectPageNotices(candidates, hides, nowMs),
    [candidates, hides, nowMs],
  );
  const [live, setLive] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [visitAlertIds, setVisitAlertIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const handleHideMany = useCallback(
    (items: readonly NoticeDraft[]) => {
      if (items.length === 0) return;
      // Hide for this visit even before a user id exists, then persist when it does.
      const now = Date.now();
      setVisitHides((current) =>
        items.reduce(
          (acc, item) => applyNoticeHide(acc, item.id, item.kind, now),
          current,
        ),
      );
      if (userId) {
        for (const item of items) snooze(item.id, item.kind);
      }
      setLive(items[0]?.kind === "action" ? t("snoozed") : t("dismissed"));
    },
    [snooze, t, userId],
  );

  const handleHide = useCallback(
    (draft: NoticeDraft) => handleHideMany([draft]),
    [handleHideMany],
  );

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const wake = nextNoticeWakeMs(hides, now);
      if (wake == null) return;
      const delay = Math.min(wake - now + 20, 60 * 60 * 1000);
      timer = window.setTimeout(() => {
        tick();
        arm();
      }, delay);
    };
    arm();
    const onWake = () => {
      tick();
      arm();
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [hides]);

  useEffect(() => {
    if (!userId) return;
    const fresh = unseenUrgentNoticeIds(selected, entries);
    if (fresh.length === 0) return;
    markSeen(fresh.map((id) => ({ id, kind: "action" as const })));
  }, [entries, markSeen, selected, userId]);

  // Remember urgent ids for this mount before seenAt lands. Conditional
  // setState during render — same pattern as onboarding step memory.
  if (userId) {
    const nextVisitAlertIds = rememberVisitAlertIds(
      visitAlertIds,
      unseenUrgentNoticeIds(selected, entries),
    );
    if (nextVisitAlertIds) setVisitAlertIds(nextVisitAlertIds);
  }

  if (selected.length === 0 && !live) return null;

  async function handleAction(draft: NoticeDraft) {
    if (draft.id.startsWith("fixture.")) {
      setLive(t("fixtureStatus"));
      return;
    }
    if (!onAction) return;
    setBusyId(draft.id);
    try {
      await onAction(draft);
    } catch (err) {
      toastCaptainError(t("actionFailed"), err);
    } finally {
      setBusyId(null);
    }
  }

  const inFlow = selected.filter((item) => item.placement !== "toast");
  // Collapse visually identical action bars (e.g. multiple unnamed failed-sync accounts) into one bar.
  const collapsedInFlow: Array<{
    draft: NoticeDraft;
    group: NoticeDraft[];
  }> = [];
  const actionSignatureIndex = new Map<string, number>();
  for (const draft of inFlow) {
    if (draft.kind === "action") {
      const fields = noticeFields(t, draft);
      const sig = `${draft.copyKey}\0${fields.title}\0${fields.sentence}`;
      const existing = actionSignatureIndex.get(sig);
      if (existing !== undefined) {
        collapsedInFlow[existing]?.group.push(draft);
        continue;
      }
      actionSignatureIndex.set(sig, collapsedInFlow.length);
    }
    collapsedInFlow.push({ draft, group: [draft] });
  }
  const toast = selected.find((item) => item.placement === "toast") ?? null;

  return (
    <>
      {collapsedInFlow.length > 0 ? (
        <div className="flex flex-col gap-3">
          {collapsedInFlow.map(({ draft, group }) => (
            <NoticeRow
              key={draft.id}
              draft={draft}
              t={t}
              entriesSeenAt={entries[draft.id]?.seenAt}
              announcedThisVisit={visitAlertIds.has(draft.id)}
              busy={busyId === draft.id}
              onAction={() => void handleAction(draft)}
              onLater={() => handleHideMany(group)}
              onDismiss={() => handleHideMany(group)}
              onLink={
                onHintLink && (draft.copyKey === "family" || draft.href != null)
                  ? () => onHintLink(draft)
                  : undefined
              }
            />
          ))}
        </div>
      ) : null}
      {toast ? (
        <NoticeToastLifetime key={toast.id}>
          <NoticeRow
            draft={toast}
            t={t}
            entriesSeenAt={entries[toast.id]?.seenAt}
            announcedThisVisit={visitAlertIds.has(toast.id)}
            busy={false}
            onDismiss={() => handleHide(toast)}
          />
        </NoticeToastLifetime>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {live}
      </p>
    </>
  );
}

function NoticeRow({
  draft,
  t,
  entriesSeenAt,
  announcedThisVisit,
  busy,
  onAction,
  onLater,
  onDismiss,
  onLink,
}: {
  draft: NoticeDraft;
  t: NoticeTranslator;
  entriesSeenAt: number | null | undefined;
  announcedThisVisit: boolean;
  busy: boolean;
  onAction?: () => void;
  onLater?: () => void;
  onDismiss?: () => void;
  onLink?: () => void;
}) {
  const fields = noticeFields(t, draft);
  const eyebrow =
    draft.kind === "action" ? t("eyebrowAction") : t("eyebrowHint");
  const region = draft.kind === "action" ? t("regionAction") : t("regionHint");
  return (
    <NoticeView
      id={draft.id}
      kind={draft.kind}
      placement={draft.placement}
      icon={draft.icon}
      art={noticeArt(draft.copyKey) ?? undefined}
      eyebrow={eyebrow}
      title={fields.title}
      sentence={fields.sentence}
      alert={noticeStaysAlert({
        urgent: draft.urgent,
        seenAt: entriesSeenAt,
        announcedThisVisit,
      })}
      regionLabel={`${region}. ${fields.title}`}
      actionLabel={fields.actionLabel}
      laterLabel={draft.kind === "action" ? t("later") : undefined}
      laterAria={
        draft.kind === "action" ? `${t("later")} — ${fields.title}` : undefined
      }
      linkLabel={fields.linkLabel}
      dismissAria={
        draft.kind === "hint" ? `${t("dismiss")} — ${fields.title}` : undefined
      }
      busy={busy}
      onAction={onAction}
      onLater={onLater}
      onDismiss={onDismiss}
      onLink={onLink}
    />
  );
}
